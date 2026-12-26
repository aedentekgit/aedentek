import Branch from '../models/Branch.js';
import Client from '../models/Client.js';
import Invoice from '../models/Invoice.js';
import Propagation from '../models/Propagation.js';
import ServiceType from '../models/ServiceType.js';
import ProjectStage from '../models/ProjectStage.js';
import OfferLetterTemplate from '../models/OfferLetterTemplate.js';
import { GstTaxRate } from '../models/GstTaxRate.js';
import { SettingsProfile } from '../models/SettingsProfile.js';
import {
  Deal, Touchpoint, WorkspaceProject, InboxThread, CalendarTask,
  OutreachSequence, OutreachTemplate, Playbook, SupportTicket, TeamMember,
  WorkspacePerson, WorkspaceCompany
} from '../models/Workspace.js';

const BRANCH_CHARS_RX = /^[a-zA-Z0-9\s\-&().,/]+$/;
const ALL_BRANCH_RX = /^all(\s+branches)?$/i;
const HEX24_RX = /^[0-9a-fA-F]{24}$/;

/**
 * Splits a branch selection (comma-separated String or Array) into unique canonical tokens.
 * If any token represents All Branches, returns ['All Branches'].
 */
export function splitBranchList(rawBranch) {
  const items = Array.isArray(rawBranch)
    ? rawBranch
    : (typeof rawBranch === 'string'
        ? rawBranch.split(',')
        : (rawBranch == null ? [] : [String(rawBranch)]));
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const clean = String(item ?? '').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    if (ALL_BRANCH_RX.test(clean)) return ['All Branches'];
    const low = clean.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      out.push(clean);
    }
  }
  return out;
}

/** Builds a token-boundary regex matching a branch inside single or comma-separated branch strings. */
export function branchTokenRegex(branchName) {
  const esc = String(branchName || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|,\\s*)${esc}(?:\\s*,|$)`, 'i');
}

/**
 * Builds a MongoDB filter matching any doc whose `branch` field contains at least one
 * of the given branch(es) (including comma-separated multi-branch strings).
 * Returns null if unfiltered ('All Branches' or empty).
 */
export function branchMatchFilter(branchOrList, { includeAllBranchesDocs = false } = {}) {
  const tokens = splitBranchList(branchOrList);
  if (!tokens.length || tokens.some((b) => ALL_BRANCH_RX.test(b))) {
    return null;
  }
  const rxs = tokens.map((b) => branchTokenRegex(b));
  if (includeAllBranchesDocs) rxs.push(/^All Branches$/i);
  return rxs.length === 1 ? rxs[0] : { $in: rxs };
}

/**
 * Validates and resolves single or multiple branch selections against active Branch documents in MongoDB.
 * Accepts a single branch string, comma-separated string ('Bandra, Bengaluru'), 'All Branches', or Array.
 *
 * Options:
 *  - allowAll: when true, accepts 'All Branches' / 'all' -> normalized to 'All Branches'
 *  - required: when true and rawBranch is blank, rejects unless defaultToPrimary fills it
 *  - defaultToPrimary: when true and rawBranch is omitted/blank, resolves to default active branch (or 'All Branches' if allowAll && fallbackAll)
 *  - fallbackAll: if true and defaultToPrimary is used with allowAll, blank defaults to 'All Branches'
 *  - strictDb: when true (default), rejects unknown branch names when Branch collection has records
 */
export async function validateBranchSelection(rawBranch, {
  allowAll = true,
  allowMultiple = true,
  required = false,
  defaultToPrimary = true,
  fallbackAll = false,
  strictDb = true,
  branchIds = null
} = {}) {
  const docs = await Branch.find().sort({ isDefault: -1, name: 1 }).lean();
  const activeDocs = docs.filter((d) => d.status === 'Active');
  const inactiveDocs = docs.filter((d) => d.status !== 'Active');
  const defaultDoc = activeDocs.find((d) => d.isDefault) || activeDocs[0] || null;
  const primaryName = defaultDoc ? defaultDoc.name : '';

  const effectiveInput = (Array.isArray(branchIds) && branchIds.length) ? branchIds : rawBranch;

  // Support single literal branch name or single ObjectId
  const rawStr = !Array.isArray(effectiveInput) ? String(effectiveInput ?? '').trim().replace(/\s+/g, ' ') : '';
  if (rawStr && !ALL_BRANCH_RX.test(rawStr) && rawStr.toUpperCase() !== 'ALL') {
    const exactActive = activeDocs.find((d) => String(d._id) === rawStr || d.name.toLowerCase() === rawStr.toLowerCase());
    if (exactActive) {
      return { ok: true, branch: exactActive.name, branches: [exactActive.name], branchIds: [exactActive._id], allBranches: false };
    }
    const exactInactive = inactiveDocs.find((d) => String(d._id) === rawStr || d.name.toLowerCase() === rawStr.toLowerCase());
    if (exactInactive) {
      return {
        ok: false,
        message: `Branch '${exactInactive.name}' is currently inactive. Choose an active branch.`
      };
    }
  }

  const tokens = splitBranchList(effectiveInput);

  if (!tokens.length) {
    if (required && !defaultToPrimary) {
      return { ok: false, message: 'Branch is required.' };
    }
    if (defaultToPrimary) {
      const useAll = Boolean(allowAll && fallbackAll);
      const def = useAll ? 'All Branches' : primaryName;
      return {
        ok: true,
        branch: def,
        branches: def ? [def] : [],
        branchIds: (!useAll && defaultDoc) ? [defaultDoc._id] : [],
        allBranches: useAll
      };
    }
    return { ok: true, branch: '', branches: [], branchIds: [], allBranches: false };
  }

  if (tokens.some((t) => ALL_BRANCH_RX.test(t) || /^all$/i.test(t))) {
    if (!allowAll) {
      return { ok: false, message: 'Please select a specific active branch (All Branches is not allowed here).' };
    }
    return { ok: true, branch: 'All Branches', branches: ['All Branches'], branchIds: [], allBranches: true };
  }

  const resolved = [];
  const resolvedIds = [];
  const seen = new Set();
  for (const token of tokens) {
    if (token.length > 80) {
      return { ok: false, message: 'Branch name must be 80 characters or fewer.' };
    }
    if (!BRANCH_CHARS_RX.test(token)) {
      return { ok: false, message: 'Branch name contains invalid characters.' };
    }
    const isHexId = HEX24_RX.test(token);
    const inactiveMatch = inactiveDocs.find((d) => (isHexId ? String(d._id) === token : d.name.toLowerCase() === token.toLowerCase()));
    if (inactiveMatch) {
      return {
        ok: false,
        message: `Branch '${inactiveMatch.name}' is currently inactive. Choose an active branch.`
      };
    }
    const activeMatch = activeDocs.find((d) => (isHexId ? String(d._id) === token : d.name.toLowerCase() === token.toLowerCase()));
    let name = token;
    if (activeMatch) {
      name = activeMatch.name;
    } else if (strictDb && docs.length > 0) {
      return {
        ok: false,
        message: `Branch '${token}' does not exist in active Branches (${activeDocs.map((d) => d.name).join(', ') || 'none'}).`
      };
    }
    const low = name.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      resolved.push(name);
      if (activeMatch) resolvedIds.push(activeMatch._id);
    }
  }

  if (!allowMultiple && resolved.length > 1) {
    return { ok: false, message: 'Only 1 branch can be selected.' };
  }

  return { ok: true, branch: resolved.join(', '), branches: resolved, branchIds: resolvedIds, allBranches: false };
}

/** Normalize optional ?branch query param for filtering ('All Branches' or 'all' => null = no filter). */
export function parseBranchQueryFilter(rawQuery) {
  const tokens = splitBranchList(rawQuery);
  if (!tokens.length || tokens.some((b) => ALL_BRANCH_RX.test(b))) return null;
  return tokens.join(', ');
}

/** True when a record's branch (single, multi, or 'All Branches') intersects the active filter. */
export function matchesBranch(recordBranch, filterBranch) {
  const filterTokens = splitBranchList(filterBranch);
  if (!filterTokens.length || filterTokens.some((b) => ALL_BRANCH_RX.test(b))) return true;
  const recTokens = splitBranchList(recordBranch);
  if (!recTokens.length) return false;
  if (recTokens.some((b) => ALL_BRANCH_RX.test(b))) return true;
  const fLow = new Set(filterTokens.map((b) => b.toLowerCase()));
  return recTokens.some((b) => fLow.has(b.toLowerCase()));
}

/**
 * Computes effective allowed branches for an authenticated user + role policy.
 * - Super Admin: unrestricted (['All Branches']).
 * - Explicitly multi-branch role (e.g. ['Branch A', 'Branch B']): returns those branches.
 * - Any non-Super-Admin login assigned specific branch(es) on user.branch: strictly locked to them.
 * - Single-branch role fallback: returns roleBranches.
 */
export function resolveEffectiveAllowedBranches(userObj, policy = null) {
  const isSA = Boolean(policy ? policy.isSuperAdmin : userObj?.isSuperAdmin);
  if (isSA) return ['All Branches'];

  const roleBranches = Array.isArray(policy?.allowedBranches)
    ? policy.allowedBranches
    : (Array.isArray(userObj?.allowedBranches) ? userObj.allowedBranches : []);
  const cleanRoleBranches = roleBranches.map((b) => String(b || '').trim()).filter(Boolean);
  const roleHasAll = !cleanRoleBranches.length || cleanRoleBranches.some((b) => ALL_BRANCH_RX.test(b));

  if (!roleHasAll && cleanRoleBranches.length > 1) {
    return cleanRoleBranches;
  }

  const loginTokens = splitBranchList(userObj?.branch).filter((b) => !ALL_BRANCH_RX.test(b));
  if (loginTokens.length) {
    return loginTokens;
  }

  if (!roleHasAll && cleanRoleBranches.length) {
    return cleanRoleBranches;
  }

  return ['All Branches'];
}

/**
 * Returns `null` when the user has cross-branch access ('All Branches'),
 * or an array of allowed branch names (e.g. ['Bandra']) when branch-scoped.
 */
export function userAllowedBranches(user) {
  if (!user) return null;
  const eff = resolveEffectiveAllowedBranches(user, null);
  if (!eff.length || eff.some((b) => ALL_BRANCH_RX.test(String(b || '')))) {
    return null;
  }
  return eff;
}

/**
 * Resolves effective branch filter for a request:
 * - If user is unrestricted: honors `requestedBranch` (or null).
 * - If user is branch-restricted: intersects `requestedBranch` with `allowed`;
 *   if `requestedBranch` is outside `allowed`, returns `{ unauthorized: true, branches: [] }`.
 */
export function resolveUserBranchScope(user, requestedBranch) {
  const allowed = userAllowedBranches(user);
  const reqBr = parseBranchQueryFilter(requestedBranch);
  if (!allowed) return { unauthorized: false, allowed: null, filterBranch: reqBr };

  const allowedLower = new Set(allowed.map((b) => String(b).toLowerCase()));
  const reqTokens = reqBr ? splitBranchList(reqBr) : [];
  if (reqTokens.length) {
    const matched = reqTokens.filter((t) => allowedLower.has(t.toLowerCase()));
    if (!matched.length) {
      return { unauthorized: true, allowed, filterBranch: null };
    }
    return { unauthorized: false, allowed, filterBranch: matched.join(', ') };
  }
  return { unauthorized: false, allowed, filterBranch: allowed.length === 1 ? allowed[0] : null };
}

export function canUserAccessBranch(user, recordBranch) {
  const allowed = userAllowedBranches(user);
  if (!allowed) return true;
  const tokens = splitBranchList(recordBranch);
  if (!tokens.length || tokens.some((b) => ALL_BRANCH_RX.test(b))) return true;
  const allowedLower = new Set(allowed.map((b) => b.toLowerCase()));
  return tokens.some((t) => allowedLower.has(t.toLowerCase()));
}

/** Strict branch check for mutations/branch-owned records: disallows 'All Branches' & other branches for branch-scoped users. */
export function canUserWriteBranch(user, targetBranch) {
  const allowed = userAllowedBranches(user);
  if (!allowed) return true;
  const tokens = splitBranchList(targetBranch);
  if (!tokens.length || tokens.some((b) => ALL_BRANCH_RX.test(b))) return false;
  const allowedLower = new Set(allowed.map((b) => b.toLowerCase()));
  return tokens.every((t) => allowedLower.has(t.toLowerCase()));
}

/** When a branch-scoped user creates a record without specifying a branch, default to their first allowed branch. */
export function resolveScopedWriteBranch(user, requestedBranch) {
  const raw = Array.isArray(requestedBranch) ? requestedBranch.join(', ') : String(requestedBranch ?? '').trim();
  if (raw) return raw;
  const allowed = userAllowedBranches(user);
  return allowed && allowed.length ? allowed[0] : requestedBranch;
}

/**
 * Builds a case-insensitive Mongoose branch condition for both single-branch and multi-branch restricted users.
 * Supports comma-separated multi-branch strings stored on documents.
 * Returns `{ unauthorized, filter, scope }`.
 */
export function branchScopeMongoFilter(user, requestedBranch, { includeAllBranchesDocs = false } = {}) {
  const scope = resolveUserBranchScope(user, requestedBranch);
  if (scope.unauthorized) return { unauthorized: true, filter: null, scope };
  if (scope.filterBranch) {
    return {
      unauthorized: false,
      filter: branchMatchFilter(scope.filterBranch, { includeAllBranchesDocs }),
      scope
    };
  }
  if (Array.isArray(scope.allowed) && scope.allowed.length) {
    return {
      unauthorized: false,
      filter: branchMatchFilter(scope.allowed, { includeAllBranchesDocs }),
      scope
    };
  }
  return { unauthorized: false, filter: null, scope };
}

export function denyBranchAccess(res, req, targetBranch, entityLabel = 'record') {
  return res.status(403).json({
    success: false,
    error: 'Forbidden',
    code: 'BRANCH_ACCESS_DENIED',
    message: `Access restricted: Role '${req.user?.role}' cannot access or modify ${entityLabel} in branch '${targetBranch || 'unassigned'}'.`
  });
}

/** Idempotent startup migration: ensures any pre-existing CRM documents have a valid branch field. */
export async function backfillMissingBranches() {
  const defaultDoc = await Branch.findOne({ status: 'Active' }).sort({ isDefault: -1, name: 1 }).lean();
  const primary = defaultDoc?.name || '';
  if (!primary) return;
  const secondaryDoc = await Branch.findOne({ status: 'Active', name: { $ne: primary } }).lean();
  const secondary = secondaryDoc?.name || primary;

  const missingFilter = { $or: [{ branch: { $exists: false } }, { branch: '' }, { branch: null }] };
  const models = [
    Client, Invoice, Propagation, Deal, Touchpoint, WorkspaceProject,
    InboxThread, CalendarTask, OutreachSequence, SupportTicket,
    TeamMember, WorkspacePerson, WorkspaceCompany
  ];

  // Deterministic split across active branches for legacy records missing branch
  for (const Model of models) {
    const docs = await Model.find(missingFilter).select('_id companyId id').lean();
    if (!docs.length) continue;
    for (let i = 0; i < docs.length; i++) {
      const assign = (docs.length > 1 && i % 2 === 1) ? secondary : primary;
      await Model.updateOne({ _id: docs[i]._id }, { $set: { branch: assign } });
    }
  }
  await OutreachTemplate.updateMany(missingFilter, { $set: { branch: 'All Branches' } });
  await Playbook.updateMany(missingFilter, { $set: { branch: 'All Branches' } });
  await ServiceType.updateMany(missingFilter, { $set: { branch: 'All Branches' } });
  await ProjectStage.updateMany(missingFilter, { $set: { branch: 'All Branches' } });
  await OfferLetterTemplate.updateMany(missingFilter, { $set: { branch: 'All Branches' } });
  await GstTaxRate.updateMany(missingFilter, { $set: { branch: 'All Branches' } });
  await SettingsProfile.updateMany(missingFilter, { $set: { branch: 'All Branches' } });
}
