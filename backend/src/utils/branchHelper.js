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

/**
 * Validates and resolves a branch name against active Branch documents in MongoDB.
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
  required = false,
  defaultToPrimary = true,
  fallbackAll = false,
  strictDb = true
} = {}) {
  const docs = await Branch.find().sort({ isDefault: -1, name: 1 }).lean();
  const activeDocs = docs.filter((d) => d.status === 'Active');
  const inactiveDocs = docs.filter((d) => d.status !== 'Active');
  const defaultDoc = activeDocs.find((d) => d.isDefault) || activeDocs[0] || null;
  const primaryName = defaultDoc ? defaultDoc.name : '';

  const trimmed = String(rawBranch ?? '').trim().replace(/\s+/g, ' ');

  if (!trimmed) {
    if (required && !defaultToPrimary) {
      return { ok: false, message: 'Branch is required.' };
    }
    if (defaultToPrimary) {
      return {
        ok: true,
        branch: (allowAll && fallbackAll) ? 'All Branches' : primaryName
      };
    }
    return { ok: true, branch: '' };
  }

  if (trimmed.length > 80) {
    return { ok: false, message: 'Branch name must be 80 characters or fewer.' };
  }
  if (!BRANCH_CHARS_RX.test(trimmed)) {
    return { ok: false, message: 'Branch name contains invalid characters.' };
  }

  if (/^all(\s+branches)?$/i.test(trimmed)) {
    if (!allowAll) {
      return { ok: false, message: 'Please select a specific active branch (All Branches is not allowed here).' };
    }
    return { ok: true, branch: 'All Branches' };
  }

  const inactiveMatch = inactiveDocs.find((d) => d.name.toLowerCase() === trimmed.toLowerCase());
  if (inactiveMatch) {
    return {
      ok: false,
      message: `Branch '${inactiveMatch.name}' is currently inactive. Choose an active branch.`
    };
  }

  const activeMatch = activeDocs.find((d) => d.name.toLowerCase() === trimmed.toLowerCase());
  if (activeMatch) {
    return { ok: true, branch: activeMatch.name };
  }

  if (strictDb && docs.length > 0) {
    return {
      ok: false,
      message: `Branch '${trimmed}' does not exist in active Branches (${activeDocs.map((d) => d.name).join(', ') || 'none'}).`
    };
  }

  return { ok: true, branch: trimmed };
}

/** Normalize optional ?branch query param for filtering ('All Branches' or 'all' => null = no filter). */
export function parseBranchQueryFilter(rawQuery) {
  const s = String(rawQuery ?? '').trim();
  if (!s || /^all(\s+branches)?$/i.test(s)) return null;
  return s;
}

/** True when a record's branch satisfies the active filter. */
export function matchesBranch(recordBranch, filterBranch) {
  if (!filterBranch) return true;
  const b = String(recordBranch || '').trim();
  return b.toLowerCase() === filterBranch.toLowerCase() || b === 'All Branches';
}

const ALL_BRANCH_RX = /^all(\s+branches)?$/i;

/**
 * Computes effective allowed branches for an authenticated user + role policy.
 * - Super Admin: unrestricted (['All Branches']).
 * - Explicitly multi-branch role (e.g. ['Branch A', 'Branch B']): returns those branches.
 * - Any non-Super-Admin login assigned a specific user.branch: strictly locked to [user.branch].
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

  const loginBranch = String(userObj?.branch || '').trim();
  if (loginBranch && !ALL_BRANCH_RX.test(loginBranch)) {
    return [loginBranch];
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
  if (reqBr) {
    if (!allowedLower.has(reqBr.toLowerCase())) {
      return { unauthorized: true, allowed, filterBranch: null };
    }
    return { unauthorized: false, allowed, filterBranch: reqBr };
  }
  return { unauthorized: false, allowed, filterBranch: allowed.length === 1 ? allowed[0] : null };
}

export function canUserAccessBranch(user, recordBranch) {
  const allowed = userAllowedBranches(user);
  if (!allowed) return true;
  const b = String(recordBranch || '').trim();
  if (!b || /^all(\s+branches)?$/i.test(b)) return true;
  return allowed.some((ab) => ab.toLowerCase() === b.toLowerCase());
}

/** Strict branch check for mutations/branch-owned records: disallows 'All Branches' & other branches for branch-scoped users. */
export function canUserWriteBranch(user, targetBranch) {
  const allowed = userAllowedBranches(user);
  if (!allowed) return true;
  const b = String(targetBranch || '').trim();
  if (!b || /^all(\s+branches)?$/i.test(b)) return false;
  return allowed.some((ab) => ab.toLowerCase() === b.toLowerCase());
}

/** When a branch-scoped user creates a record without specifying a branch, default to their first allowed branch. */
export function resolveScopedWriteBranch(user, requestedBranch) {
  const raw = String(requestedBranch ?? '').trim();
  if (raw) return raw;
  const allowed = userAllowedBranches(user);
  return allowed && allowed.length ? allowed[0] : requestedBranch;
}

/**
 * Builds a case-insensitive Mongoose branch condition for both single-branch and multi-branch restricted users.
 * Returns `{ unauthorized, filter, scope }`.
 */
export function branchScopeMongoFilter(user, requestedBranch, { includeAllBranchesDocs = false } = {}) {
  const scope = resolveUserBranchScope(user, requestedBranch);
  if (scope.unauthorized) return { unauthorized: true, filter: null, scope };
  const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (scope.filterBranch) {
    const rx = new RegExp(`^${esc(scope.filterBranch)}$`, 'i');
    return {
      unauthorized: false,
      filter: includeAllBranchesDocs ? { $in: [rx, /^All Branches$/i] } : rx,
      scope
    };
  }
  if (Array.isArray(scope.allowed) && scope.allowed.length) {
    const rxs = scope.allowed.map((b) => new RegExp(`^${esc(b)}$`, 'i'));
    if (includeAllBranchesDocs) rxs.push(/^All Branches$/i);
    return { unauthorized: false, filter: { $in: rxs }, scope };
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
