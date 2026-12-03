import Branch from '../models/Branch.js';
import Client from '../models/Client.js';
import Invoice from '../models/Invoice.js';
import Propagation from '../models/Propagation.js';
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
  const primaryName = defaultDoc ? defaultDoc.name : 'Bandra';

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

/** Idempotent startup migration: ensures any pre-existing CRM documents have a valid branch field. */
export async function backfillMissingBranches() {
  const defaultDoc = await Branch.findOne({ status: 'Active' }).sort({ isDefault: -1, name: 1 }).lean();
  const primary = defaultDoc?.name || 'Bandra';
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
}
