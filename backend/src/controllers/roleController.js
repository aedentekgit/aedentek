import mongoose from 'mongoose';
import Role from '../models/Role.js';
import { recordAudit } from '../utils/auditLogger.js';
import User from '../models/User.js';
import Branch from '../models/Branch.js';
import Staff from '../models/Staff.js';
import { parseBranchQueryFilter, userAllowedBranches, splitBranchList } from '../utils/branchHelper.js';
import {
  ROLES,
  ROLE_ALLOWED_PAGES,
  RBAC_PERMISSIONS,
  isSuperAdminUser,
  hasFullAccessGrant,
  pageAccess
} from '../middleware/rbac.js';
import {
  PAGE_CATALOG,
  ALL_CATALOG_PATHS,
  ADMIN_ONLY_PAGES,
  READ_ONLY_PAGES,
  SHARED_MASTER_PAGES,
  OWN_SCOPABLE_PAGES,
  MASTER_PATHS,
  RESERVED_ROLE_NAMES,
  CLIENT_SECTIONS,
  CLIENT_SECTION_IDS,
  normalizeClientSections,
  normalizeAccess,
  navFromAccess,
  buildAccessFromPages
} from '../config/pages.js';

export { PAGE_CATALOG, ALL_CATALOG_PATHS };

/**
 * Derive structured API module permissions from a role's selected allowedPages / access matrix.
 */
export function derivePermissionsFromPages(pages = [], isAdminRole = false, access = {}) {
  const set = new Set(Array.isArray(pages) ? pages : []);
  if (isAdminRole) {
    return JSON.parse(JSON.stringify(RBAC_PERMISSIONS[ROLES.ADMIN]));
  }
  const canEdit = (p) => (access && access[p] ? Boolean(access[p].edit) : set.has(p));
  const canDel = (p) => (access && access[p] ? Boolean(access[p].delete) : false);

  const wsPages = ['/today', '/clients', '/tasks', '/projects', '/deals', '/reports', '/inbox', '/team-chat', '/social-calendar', '/calendar', '/outreach'];
  const hasWorkspace = wsPages.some((p) => set.has(p));
  const wsWrite = ['/clients', '/tasks', '/projects', '/deals', '/reports', '/inbox', '/team-chat', '/social-calendar', '/calendar', '/outreach'].some((p) => canEdit(p));
  const wsDel = ['/clients', '/tasks', '/projects', '/deals', '/reports', '/inbox', '/team-chat', '/social-calendar', '/calendar', '/outreach'].some((p) => canDel(p));

  const hasFinance = set.has('/finance');
  const hasFinanceSettings = set.has('/finance/settings');
  const hasAccounts = set.has('/accounts');
  const hrCorePages = ['/hr', '/hr/staff', '/hr/offer-letters', '/hr/attendance', '/hr/daily-reports', '/hr/leave'];
  const hasHrCore = hrCorePages.some((p) => set.has(p));
  const hrWrite = ['/hr/staff', '/hr/offer-letters', '/hr/attendance', '/hr/daily-reports', '/hr/leave'].some((p) => canEdit(p));
  const hasSalary = set.has('/hr/salary');
  const hasPayroll = set.has('/hr/payroll') || set.has('/hr/advances') || set.has('/hr/adjustments');
  const hasMasters = set.has('/masters') || MASTER_PATHS.some((p) => set.has(p));
  const mastersWrite = MASTER_PATHS.some((p) => canEdit(p));
  const hasSettings = set.has('/settings');
  const hasTeam = set.has('/team');

  return {
    workspace: { read: hasWorkspace, write: wsWrite, delete: wsDel },
    finance: { read: hasFinance || hasFinanceSettings, write: canEdit('/finance'), delete: canDel('/finance'), settings: hasFinanceSettings },
    accounts: { read: hasAccounts, write: canEdit('/accounts'), delete: canDel('/accounts'), reports: hasAccounts },
    hr: { read: hasHrCore || hasSalary || hasPayroll, write: hrWrite, delete: canDel('/hr/staff'), payroll: hasPayroll, salary: hasSalary },
    masters: { read: hasMasters, write: mastersWrite, delete: false },
    settings: { read: hasSettings, write: canEdit('/settings'), reset: false },
    team: { read: hasTeam, write: canEdit('/team') }
  };
}

function normalizeAllowedPages(rawPages = []) {
  const valid = new Set(ALL_CATALOG_PATHS);
  const out = new Set();
  for (const p of Array.isArray(rawPages) ? rawPages : []) {
    const clean = String(p || '').trim();
    if (valid.has(clean)) out.add(clean);
  }
  if (['/hr/staff', '/hr/offer-letters', '/hr/attendance', '/hr/daily-reports', '/hr/leave', '/hr/salary', '/hr/advances', '/hr/adjustments', '/hr/payroll'].some((p) => out.has(p))) {
    out.add('/hr');
  }
  if (MASTER_PATHS.some((p) => out.has(p))) {
    out.add('/masters');
  }
  return [...out];
}

const escapeRx = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Validates and normalizes role branch scope.
 * - Admin role is always locked to ['All Branches'].
 */
async function normalizeRoleBranches(rawBranches, { isAdmin = false, allowDefaultAll = true } = {}) {
  if (isAdmin) return { ok: true, branches: ['All Branches'], accessScope: 'global' };
  if (rawBranches === undefined || rawBranches === null) {
    if (allowDefaultAll) return { ok: true, branches: ['All Branches'], accessScope: 'global' };
    return { ok: false, message: 'Select at least one branch or All Branches for this role' };
  }
  const list = (Array.isArray(rawBranches) ? rawBranches : [rawBranches])
    .map((b) => String(b ?? '').trim().replace(/\s+/g, ' '))
    .filter(Boolean);

  if (!list.length) {
    return { ok: false, message: 'Select at least one branch or All Branches for this role' };
  }
  if (list.some((b) => /^all(\s+branches)?$/i.test(b))) {
    return { ok: true, branches: ['All Branches'], accessScope: 'global' };
  }

  const docs = await Branch.find().sort({ isDefault: -1, name: 1 }).lean();
  const activeDocs = docs.filter((d) => d.status === 'Active');
  const inactiveDocs = docs.filter((d) => d.status !== 'Active');
  const resolved = [];
  const seen = new Set();

  for (const raw of list) {
    const lower = raw.toLowerCase();
    const inactiveMatch = inactiveDocs.find((d) => d.name.toLowerCase() === lower || (d.code && d.code.toLowerCase() === lower));
    if (inactiveMatch) {
      return { ok: false, message: `Branch '${inactiveMatch.name}' is currently inactive. Choose an active branch.` };
    }
    const activeMatch = activeDocs.find((d) => d.name.toLowerCase() === lower || (d.code && d.code.toLowerCase() === lower));
    if (activeMatch) {
      if (!seen.has(activeMatch.name.toLowerCase())) {
        seen.add(activeMatch.name.toLowerCase());
        resolved.push(activeMatch.name);
      }
      continue;
    }
    if (docs.length > 0) {
      return {
        ok: false,
        message: `Branch '${raw}' does not exist in active Branches (${activeDocs.map((d) => d.name).join(', ') || 'none'}).`
      };
    }
    if (!seen.has(lower)) {
      seen.add(lower);
      resolved.push(raw);
    }
  }

  return { ok: true, branches: resolved, accessScope: 'branch' };
}

// ---------------------------------------------------------------------------
// Privilege Escalation & Ceiling Guards
// ---------------------------------------------------------------------------

/**
 * Checks whether a non-Super-Admin actor is trying to grant permissions or pages
 * beyond what they hold themselves. Returns an error string or null.
 */
export function grantDenial(actor, targetRolePayload) {
  if (!actor || isSuperAdminUser(actor)) return null;

  const targetName = String(targetRolePayload?.name || '').trim().toLowerCase();
  if (targetName && RESERVED_ROLE_NAMES.has(targetName)) {
    return `Role name '${targetRolePayload.name}' is reserved for Super Admins.`;
  }
  if (targetRolePayload?.hasFullAccess || (Array.isArray(targetRolePayload?.permissionTokens) && targetRolePayload.permissionTokens.includes('*'))) {
    return 'Only a Super Admin can grant universal full access.';
  }
  if (targetRolePayload?.branchUniversalAccess === true && actor.accessScope === 'branch' && actor.branchUniversalAccess === false) {
    return 'You cannot grant branch-wide default access when your own role is Own-Only.';
  }

  const targetAccess = targetRolePayload?.access || {};
  for (const [page, perms] of Object.entries(targetAccess)) {
    if (!perms || !perms.view) continue;
    if (ADMIN_ONLY_PAGES.has(page)) {
      return `Only a Super Admin can grant access to ${page}.`;
    }
    if (!pageAccess(actor, page, 'view')) {
      return `You cannot grant view access to ${page} because your role lacks it.`;
    }
    if (perms.edit && !pageAccess(actor, page, 'edit')) {
      return `You cannot grant edit access to ${page} because your role lacks it.`;
    }
    if (perms.delete && !pageAccess(actor, page, 'delete')) {
      return `You cannot grant delete access to ${page} because your role lacks it.`;
    }
    if (OWN_SCOPABLE_PAGES.has(page) && perms.own === false && pageAccess(actor, page, 'own')) {
      return `You cannot grant branch-wide access on ${page} because your role is Own-Only.`;
    }
  }
  return null;
}

/**
 * Checks whether a non-Super-Admin actor can assign the specified branches to a role/user.
 */
export function roleBranchesDenial(actor, targetBranches = []) {
  if (!actor || isSuperAdminUser(actor)) return null;
  const actorAllowed = userAllowedBranches(actor);
  if (!actorAllowed) return null;

  const list = Array.isArray(targetBranches) ? targetBranches : [];
  if (!list.length || list.some((b) => /^all(\s+branches)?$/i.test(String(b)))) {
    return 'Only a Super Admin can assign All Branches scope.';
  }
  const allowedLower = new Set(actorAllowed.map((b) => String(b).toLowerCase()));
  for (const b of list) {
    if (!allowedLower.has(String(b).toLowerCase())) {
      return `You cannot assign branch '${b}' outside your own allowed branches.`;
    }
  }
  return null;
}

/**
 * Checks whether an actor can assign `targetRoleDoc` to another user.
 * Assigning the actor's own role to a same-branch peer is permitted for non-Admin roles.
 */
export function roleAssignDenial(actor, targetRoleDoc) {
  if (!actor || isSuperAdminUser(actor)) return null;
  if (!targetRoleDoc) return 'Target role does not exist.';
  if (hasFullAccessGrant(targetRoleDoc) || targetRoleDoc.key === 'admin' || targetRoleDoc.slug === 'admin') {
    return 'Only a Super Admin can assign an Admin or full-access role.';
  }
  if (String(targetRoleDoc.name).toLowerCase() === String(actor.role || '').toLowerCase()) {
    return null;
  }
  return grantDenial(actor, {
    name: targetRoleDoc.name,
    hasFullAccess: targetRoleDoc.hasFullAccess,
    permissionTokens: targetRoleDoc.permissionTokens,
    branchUniversalAccess: targetRoleDoc.branchUniversalAccess,
    access: targetRoleDoc.access || buildAccessFromPages(targetRoleDoc.allowedPages || [])
  });
}

export function roleSupportsBranch(roleDoc, branchName) {
  if (!roleDoc) return false;
  if (roleDoc.isSystem && (roleDoc.key === 'branchadmin' || roleDoc.slug === 'branch-admin')) return true;
  const targets = splitBranchList(branchName);
  if (!targets.length || targets.some((t) => /^all(\s+branches)?$/i.test(t))) return true;
  const branches = Array.isArray(roleDoc.branches) ? roleDoc.branches : [];
  const scope = roleDoc.accessScope || (branches.some((b) => /^all(\s+branches)?$/i.test(String(b || ''))) ? 'global' : 'branch');
  if (scope === 'global') return true;
  if (!branches.length || branches.some((b) => /^all(\s+branches)?$/i.test(String(b || '')))) return true;
  const allowedLow = new Set(branches.map((b) => String(b || '').trim().toLowerCase()));
  return targets.every((t) => allowedLow.has(t.toLowerCase()));
}

// ---------------------------------------------------------------------------
// Seeded System Role Blueprints
// ---------------------------------------------------------------------------

const BRANCH_ADMIN_PAGES = ALL_CATALOG_PATHS.filter((p) => !ADMIN_ONLY_PAGES.has(p));

const SYSTEM_ROLE_SEEDS = [
  {
    name: 'Super Admin',
    slug: 'admin',
    key: 'admin',
    baseRole: ROLES.ADMIN,
    isSystem: true,
    isActive: true,
    status: 'Active',
    color: 'primary',
    accessScope: 'global',
    branches: ['All Branches'],
    branchUniversalAccess: true,
    hasFullAccess: true,
    permissionTokens: ['*'],
    access: buildAccessFromPages(ALL_CATALOG_PATHS, { edit: true, del: true, isSuperAdmin: true }),
    allowedPages: [...new Set([...ROLE_ALLOWED_PAGES[ROLES.ADMIN], '/hr/roles', '/hr/offer-letter-templates'])],
    allowedClientSections: [...CLIENT_SECTION_IDS],
    permissions: RBAC_PERMISSIONS[ROLES.ADMIN]
  },
  {
    name: 'Branch Admin',
    slug: 'branch-admin',
    key: 'branchadmin',
    baseRole: ROLES.MANAGER,
    isSystem: true,
    isActive: true,
    status: 'Active',
    color: 'cobalt',
    accessScope: 'branch',
    branches: ['Bandra'],
    branchUniversalAccess: true,
    hasFullAccess: true,
    permissionTokens: ['*'],
    access: buildAccessFromPages(BRANCH_ADMIN_PAGES, { edit: true, del: true, isSuperAdmin: false }),
    allowedPages: normalizeAllowedPages(BRANCH_ADMIN_PAGES),
    allowedClientSections: [...CLIENT_SECTION_IDS],
    permissions: derivePermissionsFromPages(BRANCH_ADMIN_PAGES, false, buildAccessFromPages(BRANCH_ADMIN_PAGES, { edit: true, del: true, isSuperAdmin: false }))
  },
  {
    name: ROLES.MANAGER,
    slug: 'manager',
    key: 'manager',
    baseRole: ROLES.MANAGER,
    isSystem: true,
    isActive: true,
    status: 'Active',
    color: 'amber',
    accessScope: 'global',
    branches: ['All Branches'],
    branchUniversalAccess: true,
    hasFullAccess: false,
    permissionTokens: [],
    access: (() => {
      const a = buildAccessFromPages(ROLE_ALLOWED_PAGES[ROLES.MANAGER], { edit: true, del: false, isSuperAdmin: false });
      for (const wp of ['/clients', '/projects', '/deals', '/inbox', '/team-chat', '/calendar', '/outreach']) {
        if (a[wp]) a[wp].delete = true;
      }
      return a;
    })(),
    allowedPages: ROLE_ALLOWED_PAGES[ROLES.MANAGER],
    allowedClientSections: [...CLIENT_SECTION_IDS],
    permissions: RBAC_PERMISSIONS[ROLES.MANAGER]
  },
  {
    name: ROLES.STAFF,
    slug: 'staff',
    key: 'staff',
    baseRole: ROLES.STAFF,
    isSystem: true,
    isActive: true,
    status: 'Active',
    color: 'teal',
    accessScope: 'global',
    branches: ['All Branches'],
    branchUniversalAccess: true,
    hasFullAccess: false,
    permissionTokens: [],
    access: buildAccessFromPages(ROLE_ALLOWED_PAGES[ROLES.STAFF], { edit: true, del: false, isSuperAdmin: false }),
    allowedPages: ROLE_ALLOWED_PAGES[ROLES.STAFF],
    allowedClientSections: [...CLIENT_SECTION_IDS],
    permissions: RBAC_PERMISSIONS[ROLES.STAFF]
  },
  {
    name: 'Accountant',
    slug: 'accountant',
    key: 'accountant',
    baseRole: ROLES.MANAGER,
    isSystem: true,
    isActive: true,
    status: 'Active',
    color: 'good',
    accessScope: 'global',
    branches: ['All Branches'],
    branchUniversalAccess: true,
    hasFullAccess: false,
    permissionTokens: [],
    access: buildAccessFromPages(['/today', '/finance', '/accounts', '/hr/salary', '/hr/advances', '/hr/adjustments', '/hr/payroll', '/profile', '/support'], { edit: true, del: false, isSuperAdmin: false }),
    allowedPages: normalizeAllowedPages(['/today', '/finance', '/accounts', '/hr/salary', '/hr/advances', '/hr/adjustments', '/hr/payroll', '/profile', '/support']),
    allowedClientSections: [...CLIENT_SECTION_IDS],
    permissions: derivePermissionsFromPages(['/today', '/finance', '/accounts', '/hr/salary', '/hr/advances', '/hr/adjustments', '/hr/payroll', '/profile', '/support'], false)
  }
];

export const seedRoles = async () => {
  try {
    // Resolve primary branch for Branch Admin seed if available
    const defaultBr = await Branch.findOne({ status: 'Active' }).sort({ isDefault: -1, name: 1 }).lean().catch(() => null);
    const primaryBrName = defaultBr?.name || 'Bandra';

    for (const seed of SYSTEM_ROLE_SEEDS) {
      const effectiveSeed = seed.key === 'branchadmin' ? { ...seed, branches: [primaryBrName] } : seed;
      const existing = await Role.findOne(
        effectiveSeed.slug === 'admin'
          ? { $or: [{ slug: 'admin' }, { key: 'admin' }, { name: 'Super Admin' }, { name: ROLES.ADMIN }] }
          : { $or: [{ slug: effectiveSeed.slug }, { name: effectiveSeed.name }] }
      );
      if (!existing) {
        await Role.create(effectiveSeed);
      } else {
        let dirty = false;
        if (effectiveSeed.slug === 'admin' && existing.name !== 'Super Admin') {
          existing.name = 'Super Admin';
          dirty = true;
        }
        if (!existing.key) {
          existing.key = effectiveSeed.key;
          dirty = true;
        }
        if (existing.isActive === undefined) {
          existing.isActive = existing.status !== 'Inactive';
          dirty = true;
        }
        if (!Array.isArray(existing.branches) || !existing.branches.length) {
          existing.branches = effectiveSeed.branches;
          dirty = true;
        }
        if (!existing.access || !Object.keys(existing.access).length) {
          existing.access = effectiveSeed.access;
          dirty = true;
        }
        if (!Array.isArray(existing.allowedClientSections) || !existing.allowedClientSections.length) {
          existing.allowedClientSections = [...CLIENT_SECTION_IDS];
          dirty = true;
        } else if (
          existing.allowedClientSections.length === CLIENT_SECTION_IDS.length - 1 &&
          ['Expenses', 'Estimations', 'Complaints', 'Pnl'].some((addedSec) =>
            !existing.allowedClientSections.includes(addedSec) &&
            CLIENT_SECTION_IDS.filter((s) => s !== addedSec).every((s) => existing.allowedClientSections.includes(s))
          )
        ) {
          existing.allowedClientSections = [...CLIENT_SECTION_IDS];
          dirty = true;
        }
        if (effectiveSeed.slug === 'admin') {
          const requiredAdmin = [...new Set([...ROLE_ALLOWED_PAGES[ROLES.ADMIN], '/hr/roles', '/hr/logins', '/hr/offer-letter-templates'])];
          const missing = requiredAdmin.some((p) => !existing.allowedPages.includes(p));
          if (missing) {
            existing.allowedPages = [...new Set([...existing.allowedPages, ...requiredAdmin])];
            dirty = true;
          }
          if (!existing.hasFullAccess) {
            existing.hasFullAccess = true;
            dirty = true;
          }
          if (JSON.stringify(existing.allowedClientSections || []) !== JSON.stringify(CLIENT_SECTION_IDS)) {
            existing.allowedClientSections = [...CLIENT_SECTION_IDS];
            dirty = true;
          }
          if (!existing.branches.includes('All Branches')) {
            existing.branches = ['All Branches'];
            dirty = true;
          }
          existing.access = effectiveSeed.access;
        }
        if (effectiveSeed.key === 'branchadmin') {
          if (!existing.allowedPages.includes('/hr/logins')) {
            existing.allowedPages = [...new Set([...existing.allowedPages, '/hr/logins'])];
            dirty = true;
          }
          if (!existing.access || !existing.access['/hr/logins']) {
            existing.access = { ...(existing.access || {}), '/hr/logins': { view: true, edit: true, delete: true, own: false } };
            dirty = true;
          }
        }
        if (['branchadmin', 'manager', 'staff'].includes(effectiveSeed.key) && existing.allowedPages?.includes('/inbox') && (!existing.access || !existing.access['/team-chat'])) {
          if (!existing.allowedPages.includes('/team-chat')) {
            existing.allowedPages = [...existing.allowedPages, '/team-chat'];
          }
          existing.access = {
            ...(existing.access || {}),
            '/team-chat': {
              view: true,
              edit: true,
              delete: effectiveSeed.key === 'branchadmin' || effectiveSeed.key === 'manager'
            }
          };
          dirty = true;
        }
        if (['branchadmin', 'manager', 'staff'].includes(effectiveSeed.key)) {
          for (const np of ['/tasks', '/social-calendar', '/reports', '/hr/attendance', '/hr/daily-reports']) {
            if (!existing.allowedPages?.includes(np)) {
              existing.allowedPages = [...(existing.allowedPages || []), np];
              dirty = true;
            }
            if (!existing.access || !existing.access[np]) {
              existing.access = {
                ...(existing.access || {}),
                [np]: {
                  view: true,
                  edit: np === '/hr/attendance' ? effectiveSeed.key !== 'staff' : true,
                  delete: effectiveSeed.key === 'branchadmin' || effectiveSeed.key === 'manager',
                  ...(np === '/hr/daily-reports' && effectiveSeed.key === 'staff' ? { own: true } : {})
                }
              };
              dirty = true;
            }
          }
        }
        if (dirty) await existing.save();
      }
    }

    // Backfill legacy custom roles missing branches, key, or access matrix
    const legacy = await Role.find({
      $or: [
        { branches: { $exists: false } },
        { branches: { $size: 0 } },
        { access: { $exists: false } },
        { key: { $exists: false } }
      ]
    });
    for (const r of legacy) {
      if (!Array.isArray(r.branches) || !r.branches.length) r.branches = ['All Branches'];
      if (!r.access || !Object.keys(r.access).length) {
        r.access = buildAccessFromPages(r.allowedPages || [], { edit: true, del: false, isSuperAdmin: false });
      }
      await r.save();
    }
    // Remove legacy description field if present directly at collection level
    await Role.collection.updateMany({ description: { $exists: true } }, { $unset: { description: '' } }).catch(() => {});
  } catch (err) {
    console.error('[Seed] Error seeding Roles:', err.message);
  }
};

const toSlug = (name) =>
  String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// ---------------------------------------------------------------------------
// GET /api/roles
// ---------------------------------------------------------------------------
export const getAllRoles = async (req, res, next) => {
  try {
    await seedRoles();
    const { q, status, branch, scope, kind } = req.query || {};
    const branchFilter = parseBranchQueryFilter(branch);
    const branchClause = branchFilter
      ? {
          $or: [
            { branches: { $in: [new RegExp(`^${escapeRx(branchFilter)}$`, 'i'), 'All Branches'] } },
            { branches: { $exists: false } },
            { branches: { $size: 0 } }
          ]
        }
      : null;

    const conditions = [];
    if (status && status !== 'All') conditions.push({ status });
    if (scope === 'global' || scope === 'branch') conditions.push({ accessScope: scope });
    if (kind === 'system') conditions.push({ isSystem: true });
    if (kind === 'custom') conditions.push({ isSystem: false });
    if (branchClause) conditions.push(branchClause);
    if (q && String(q).trim()) {
      const rx = new RegExp(escapeRx(String(q).trim()), 'i');
      conditions.push({ $or: [{ name: rx }, { key: rx }, { branches: rx }] });
    }
    const query = conditions.length ? (conditions.length === 1 ? conditions[0] : { $and: conditions }) : {};
    const kpiQuery = branchClause || {};

    const [roles, scopedRoles, userCounts, activeBranches] = await Promise.all([
      Role.find(query).sort({ isSystem: -1, name: 1 }),
      Role.find(kpiQuery),
      User.aggregate([
        { $match: { active: { $ne: false } } },
        { $group: { _id: '$role', count: { $sum: 1 } } }
      ]),
      Branch.find({ status: 'Active' }).sort({ isDefault: -1, name: 1 }).lean()
    ]);

    const countMap = new Map(userCounts.map((u) => [String(u._id || '').toLowerCase(), u.count]));
    const countUsersForRole = (r) => {
      const nLower = String(r.name || '').toLowerCase();
      const base = countMap.get(nLower) || 0;
      if ((r.slug === 'admin' || r.key === 'admin') && nLower !== 'admin') {
        return base + (countMap.get('admin') || 0);
      }
      return base;
    };
    const enriched = roles.map((r) => {
      const obj = r.toObject();
      obj.branches = Array.isArray(obj.branches) && obj.branches.length ? obj.branches : ['All Branches'];
      obj.accessScope = obj.accessScope || (obj.branches.some((b) => /^all(\s+branches)?$/i.test(String(b))) ? 'global' : 'branch');
      obj.access = obj.access && Object.keys(obj.access).length ? obj.access : buildAccessFromPages(obj.allowedPages || [], { edit: true, del: false });
      const hasClients = obj.hasFullAccess || (Array.isArray(obj.allowedPages) && obj.allowedPages.includes('/clients'));
      obj.allowedClientSections = !hasClients
        ? []
        : (Array.isArray(obj.allowedClientSections) && obj.allowedClientSections.length
            ? normalizeClientSections(obj.allowedClientSections)
            : [...CLIENT_SECTION_IDS]);
      obj.userCount = countUsersForRole(r);
      return obj;
    });

    const totalAssigned = branchFilter
      ? scopedRoles.reduce((s, r) => s + countUsersForRole(r), 0)
      : userCounts.reduce((s, u) => s + u.count, 0);

    const branchCatalog = activeBranches.map((b) => ({
      _id: b._id,
      name: b.name,
      code: b.code || '',
      themeColor: String(b.themeColor || '').trim(),
      secondaryColor: String(b.secondaryColor || '').trim(),
      isDefault: Boolean(b.isDefault)
    }));

    return res.status(200).json({
      success: true,
      message: 'Roles retrieved successfully',
      data: enriched,
      pageCatalog: PAGE_CATALOG,
      clientSectionCatalog: CLIENT_SECTIONS,
      branchCatalog,
      ownScopablePages: [...OWN_SCOPABLE_PAGES],
      readOnlyPages: [...READ_ONLY_PAGES],
      sharedMasterPages: [...SHARED_MASTER_PAGES],
      adminOnlyPages: [...ADMIN_ONLY_PAGES],
      kpis: {
        total: scopedRoles.length,
        active: scopedRoles.filter((r) => r.status === 'Active' && r.isActive !== false).length,
        custom: scopedRoles.filter((r) => !r.isSystem).length,
        assignedUsers: totalAssigned
      }
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/roles/options & /api/roles/active
export const getRoleOptions = async (req, res, next) => {
  try {
    await seedRoles();
    const roles = await Role.find({ status: 'Active', isActive: { $ne: false } }).sort({ isSystem: -1, name: 1 });
    const callerIsSuperAdmin = isSuperAdminUser(req.user);
    const branchParam = parseBranchQueryFilter(req.query?.branch);
    const filtered = roles
      .filter((r) => {
        if (!callerIsSuperAdmin && (hasFullAccessGrant(r) || r.slug === 'admin' || r.key === 'admin')) return false;
        if (branchParam && !roleSupportsBranch(r, branchParam)) return false;
        return true;
      })
      .map((r) => ({
        _id: r._id,
        name: r.name,
        slug: r.slug,
        key: r.key,
        isSystem: r.isSystem,
        color: r.color,
        accessScope: r.accessScope || 'global',
        branches: Array.isArray(r.branches) && r.branches.length ? r.branches : ['All Branches'],
        branchUniversalAccess: r.branchUniversalAccess !== false,
        hasFullAccess: Boolean(r.hasFullAccess),
        access: r.access || {},
        allowedPages: r.allowedPages,
        allowedClientSections: !(r.hasFullAccess || (Array.isArray(r.allowedPages) && r.allowedPages.includes('/clients')))
          ? []
          : (Array.isArray(r.allowedClientSections) && r.allowedClientSections.length
              ? normalizeClientSections(r.allowedClientSections)
              : [...CLIENT_SECTION_IDS])
      }));

    return res.status(200).json({
      success: true,
      data: filtered
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/roles/:id
export const getRoleById = async (req, res, next) => {
  try {
    const id = req.params.id;
    const role = mongoose.Types.ObjectId.isValid(id)
      ? await Role.findById(id)
      : await Role.findOne({ $or: [{ slug: id.toLowerCase() }, { key: id.toLowerCase() }, { name: new RegExp(`^${escapeRx(id)}$`, 'i') }] });
    if (!role) return res.status(404).json({ success: false, message: 'Role not found' });
    return res.status(200).json({
      success: true,
      data: role,
      pageCatalog: PAGE_CATALOG,
      clientSectionCatalog: CLIENT_SECTIONS,
      ownScopablePages: [...OWN_SCOPABLE_PAGES],
      readOnlyPages: [...READ_ONLY_PAGES],
      sharedMasterPages: [...SHARED_MASTER_PAGES],
      adminOnlyPages: [...ADMIN_ONLY_PAGES]
    });
  } catch (err) {
    return next(err);
  }
};

// ---------------------------------------------------------------------------
// POST /api/roles
// ---------------------------------------------------------------------------
export const createRole = async (req, res, next) => {
  try {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    if (!name || name.length < 2) {
      return res.status(400).json({ success: false, message: 'Role name must be at least 2 characters' });
    }
    const slug = toSlug(name);
    if (!slug) {
      return res.status(400).json({ success: false, message: 'Role name must include letters or numbers' });
    }

    const actorIsSuperAdmin = isSuperAdminUser(req.user);
    if (RESERVED_ROLE_NAMES.has(name.toLowerCase())) {
      return res.status(actorIsSuperAdmin ? 400 : 403).json({
        success: false,
        message: `Role name "${name}" is reserved and cannot be used for a custom role.`
      });
    }

    const clash = await Role.findOne({
      $or: [{ slug }, { name: new RegExp(`^${escapeRx(name)}$`, 'i') }]
    });
    if (clash) {
      return res.status(400).json({ success: false, message: `Role "${name}" already exists` });
    }

    const branchRes = await normalizeRoleBranches(body.branches, { isAdmin: false, allowDefaultAll: true });
    if (!branchRes.ok) {
      return res.status(400).json({ success: false, message: branchRes.message });
    }

    const branchErr = roleBranchesDenial(req.user, branchRes.branches);
    if (branchErr) {
      return res.status(403).json({ success: false, message: branchErr });
    }

    const wantsFullAccess = Boolean(body.hasFullAccess);
    const hasExplicitAccess = body.access && typeof body.access === 'object' && Object.keys(body.access).length > 0;
    const rawPages = Array.isArray(body.allowedPages) && body.allowedPages.length
      ? body.allowedPages
      : (wantsFullAccess ? ALL_CATALOG_PATHS : (hasExplicitAccess ? [] : ROLE_ALLOWED_PAGES[ROLES.STAFF]));

    const access = normalizeAccess(hasExplicitAccess ? body.access : {}, {
      isSuperAdmin: actorIsSuperAdmin && wantsFullAccess && branchRes.accessScope === 'global',
      fallbackPages: hasExplicitAccess ? null : rawPages
    });

    const allowedPages = hasExplicitAccess
      ? navFromAccess(access)
      : normalizeAllowedPages(wantsFullAccess ? ALL_CATALOG_PATHS.filter((p) => actorIsSuperAdmin || !ADMIN_ONLY_PAGES.has(p)) : rawPages);

    if (!allowedPages.length && !wantsFullAccess) {
      return res.status(400).json({ success: false, message: 'Select at least one allowed page for this role' });
    }

    const hasClientsAccess = allowedPages.includes('/clients') || (wantsFullAccess && (!access['/clients'] || access['/clients'].view !== false));
    const hasExplicitClientSections = body.allowedClientSections !== undefined;
    const allowedClientSections = !hasClientsAccess
      ? []
      : (hasExplicitClientSections
          ? normalizeClientSections(body.allowedClientSections, { isFullAccess: false })
          : [...CLIENT_SECTION_IDS]);
    if (hasClientsAccess && hasExplicitClientSections && !allowedClientSections.length) {
      return res.status(400).json({ success: false, message: 'Select at least 1 Client header section (0 / 9 selected).' });
    }
    if (!actorIsSuperAdmin && hasExplicitClientSections && allowedClientSections.length) {
      const actorSecs = new Set(Array.isArray(req.user?.allowedClientSections) ? req.user.allowedClientSections : CLIENT_SECTION_IDS);
      const excessSec = allowedClientSections.find((s) => !actorSecs.has(s));
      if (excessSec) {
        return res.status(403).json({ success: false, message: `You cannot grant Client section '${excessSec}' because your role lacks it.` });
      }
    }

    const candidatePayload = {
      name,
      hasFullAccess: wantsFullAccess,
      permissionTokens: wantsFullAccess ? ['*'] : [],
      branchUniversalAccess: body.branchUniversalAccess !== false,
      access
    };
    const gErr = grantDenial(req.user, candidatePayload);
    if (gErr) {
      return res.status(403).json({ success: false, message: gErr });
    }

    const permissions = derivePermissionsFromPages(allowedPages, false, access);
    const derivedBase = (permissions.settings.write || permissions.hr.payroll || permissions.masters.write)
      ? ROLES.ADMIN
      : (permissions.finance.read || permissions.accounts.read || permissions.hr.read)
        ? ROLES.MANAGER
        : ROLES.STAFF;

    const activeFlag = body.isActive !== undefined ? Boolean(body.isActive) : (body.status !== 'Inactive');

    const role = await Role.create({
      name,
      slug,
      baseRole: ['Admin', 'Manager', 'Staff'].includes(body.baseRole) ? body.baseRole : derivedBase,
      isSystem: false,
      isActive: activeFlag,
      status: activeFlag ? 'Active' : 'Inactive',
      color: ['primary', 'cobalt', 'teal', 'amber', 'good', 'slate'].includes(body.color) ? body.color : 'primary',
      accessScope: branchRes.accessScope,
      branches: branchRes.branches,
      branchUniversalAccess: body.branchUniversalAccess !== false,
      hasFullAccess: wantsFullAccess,
      permissionTokens: wantsFullAccess ? ['*'] : [],
      access,
      allowedPages,
      allowedClientSections,
      permissions
    });

    await recordAudit(req, {
      action: 'ROLE_CREATE',
      entityType: 'Role',
      entityId: String(role._id),
      entityLabel: role.name,
      details: { branches: role.branches, allowedPages: role.allowedPages?.length || 0 }
    });
    return res.status(201).json({
      success: true,
      message: `Role '${role.name}' created successfully`,
      data: role
    });
  } catch (err) {
    return next(err);
  }
};

// ---------------------------------------------------------------------------
// PUT / PATCH /api/roles/:id
// ---------------------------------------------------------------------------
export const updateRole = async (req, res, next) => {
  try {
    const id = req.params.id;
    const role = mongoose.Types.ObjectId.isValid(id)
      ? await Role.findById(id)
      : await Role.findOne({ $or: [{ slug: String(id).toLowerCase() }, { key: String(id).toLowerCase() }] });
    if (!role) return res.status(404).json({ success: false, message: 'Role not found' });

    const body = req.body || {};
    const oldName = role.name;
    const actorIsSuperAdmin = isSuperAdminUser(req.user);

    // Non-Super Admins cannot edit their own assigned role or any full-access / system admin role
    if (!actorIsSuperAdmin) {
      if (String(role.name).toLowerCase() === String(req.user?.role || '').toLowerCase()) {
        return res.status(403).json({ success: false, message: 'You cannot edit the role assigned to your own account.' });
      }
      if (hasFullAccessGrant(role) || role.slug === 'admin' || role.key === 'admin' || role.key === 'branchadmin') {
        return res.status(403).json({ success: false, message: 'Only a Super Admin can modify Admin or full-access roles.' });
      }
    }

    if (body.name !== undefined && String(body.name).trim() !== role.name) {
      if (role.isSystem) {
        return res.status(400).json({ success: false, message: 'Built-in system roles cannot be renamed' });
      }
      const nextName = String(body.name).trim();
      if (nextName.length < 2) {
        return res.status(400).json({ success: false, message: 'Role name must be at least 2 characters' });
      }
      if (!actorIsSuperAdmin && RESERVED_ROLE_NAMES.has(nextName.toLowerCase())) {
        return res.status(403).json({ success: false, message: `Role name "${nextName}" is reserved for Super Admins.` });
      }
      const nextSlug = toSlug(nextName);
      const clash = await Role.findOne({
        _id: { $ne: role._id },
        $or: [{ slug: nextSlug }, { name: new RegExp(`^${escapeRx(nextName)}$`, 'i') }]
      });
      if (clash) {
        return res.status(400).json({ success: false, message: `Role "${nextName}" already exists` });
      }
      role.name = nextName;
      role.slug = nextSlug;
    }

    if (body.color !== undefined && ['primary', 'cobalt', 'teal', 'amber', 'good', 'slate'].includes(body.color)) {
      role.color = body.color;
    }

    if (body.status !== undefined || body.isActive !== undefined) {
      const nextActive = body.isActive !== undefined ? Boolean(body.isActive) : (body.status !== 'Inactive');
      if ((role.slug === 'admin' || role.key === 'admin') && !nextActive) {
        return res.status(400).json({ success: false, message: 'The Super Admin role cannot be deactivated' });
      }
      role.isActive = nextActive;
      role.status = nextActive ? 'Active' : 'Inactive';
    }

    if (body.branches !== undefined) {
      const branchRes = await normalizeRoleBranches(body.branches, {
        isAdmin: role.slug === 'admin' || role.key === 'admin',
        allowDefaultAll: false
      });
      if (!branchRes.ok) {
        return res.status(400).json({ success: false, message: branchRes.message });
      }
      const branchErr = roleBranchesDenial(req.user, branchRes.branches);
      if (branchErr) {
        return res.status(403).json({ success: false, message: branchErr });
      }
      role.branches = branchRes.branches;
      role.accessScope = branchRes.accessScope;
    }

    if (body.branchUniversalAccess !== undefined) {
      role.branchUniversalAccess = Boolean(body.branchUniversalAccess);
    }

    if (body.hasFullAccess !== undefined) {
      if (!actorIsSuperAdmin && body.hasFullAccess) {
        return res.status(403).json({ success: false, message: 'Only a Super Admin can grant universal full access.' });
      }
      role.hasFullAccess = role.slug === 'admin' ? true : Boolean(body.hasFullAccess);
    }

    const hasExplicitAccess = body.access !== undefined && body.access && typeof body.access === 'object';
    if (hasExplicitAccess || body.allowedPages !== undefined) {
      const isTargetSuper = role.slug === 'admin' || role.key === 'admin';
      if (isTargetSuper) {
        const strippedFromAccess = hasExplicitAccess && (
          (body.access['/hr/roles'] && body.access['/hr/roles'].view === false) ||
          (body.access['/settings'] && body.access['/settings'].view === false) ||
          (!Object.prototype.hasOwnProperty.call(body.access, '/hr/roles') && Object.keys(body.access).length > 0 && !role.hasFullAccess)
        );
        const strippedFromPages = Array.isArray(body.allowedPages) && body.allowedPages.length > 0 && (
          !body.allowedPages.includes('/hr/roles') || !body.allowedPages.includes('/settings')
        );
        if (strippedFromAccess || strippedFromPages) {
          return res.status(400).json({
            success: false,
            message: 'Root Admin cannot lose /hr/roles or /settings access (system lockout protection).'
          });
        }
      }
      const allowAdminPages = actorIsSuperAdmin && (isTargetSuper || (role.accessScope === 'global' && role.key !== 'branchadmin'));
      const access = normalizeAccess(hasExplicitAccess ? body.access : {}, {
        isSuperAdmin: allowAdminPages,
        fallbackPages: hasExplicitAccess ? null : body.allowedPages
      });

      if (isTargetSuper) {
        access['/hr/roles'] = { view: true, edit: true, delete: true };
        access['/settings'] = { view: true, edit: true, delete: true };
        access['/today'] = { view: true, edit: false, delete: false };
      }

      if (role.key === 'branchadmin') {
        delete access['/hr/roles'];
        delete access['/settings'];
      }

      let allowedPages = hasExplicitAccess ? navFromAccess(access) : normalizeAllowedPages(body.allowedPages);
      if (isTargetSuper) {
        allowedPages = [...new Set([...allowedPages, ...ALL_CATALOG_PATHS, '/hr', '/masters'])];
      }
      if (role.key === 'branchadmin') {
        allowedPages = allowedPages.filter((p) => !ADMIN_ONLY_PAGES.has(p));
      }

      if (!allowedPages.length && !role.hasFullAccess) {
        return res.status(400).json({ success: false, message: 'Select at least one allowed page for this role' });
      }

      const gErr = grantDenial(req.user, {
        name: role.name,
        hasFullAccess: role.hasFullAccess,
        branchUniversalAccess: role.branchUniversalAccess,
        access
      });
      if (gErr) {
        return res.status(403).json({ success: false, message: gErr });
      }

      role.access = access;
      role.allowedPages = allowedPages;
      role.permissions = derivePermissionsFromPages(allowedPages, isTargetSuper, access);
    }

    const hasClientsAccessFinal = (Array.isArray(role.allowedPages) && role.allowedPages.includes('/clients')) ||
      (role.hasFullAccess && (!role.access?.['/clients'] || role.access['/clients'].view !== false));
    if (!hasClientsAccessFinal) {
      role.allowedClientSections = [];
    } else if (body.allowedClientSections !== undefined) {
      const nextSections = normalizeClientSections(body.allowedClientSections, { isFullAccess: false });
      if (!nextSections.length) {
        return res.status(400).json({ success: false, message: 'Select at least 1 Client header section (0 / 9 selected).' });
      }
      if (!actorIsSuperAdmin) {
        const actorSecs = new Set(Array.isArray(req.user?.allowedClientSections) ? req.user.allowedClientSections : CLIENT_SECTION_IDS);
        const excessSec = nextSections.find((s) => !actorSecs.has(s));
        if (excessSec) {
          return res.status(403).json({ success: false, message: `You cannot grant Client section '${excessSec}' because your role lacks it.` });
        }
      }
      role.allowedClientSections = nextSections;
    } else if (!Array.isArray(role.allowedClientSections) || !role.allowedClientSections.length) {
      role.allowedClientSections = [...CLIENT_SECTION_IDS];
    }

    await role.save();

    if (!role.isSystem && oldName !== role.name) {
      await User.updateMany(
        { $or: [{ roleId: role._id }, { role: oldName }] },
        { $set: { role: role.name, accessLevel: role.name, roleId: role._id } }
      );
      await Staff.updateMany(
        { $or: [{ roleId: role._id }, { accessLevel: oldName }] },
        { $set: { accessLevel: role.name, roleId: role._id } }
      );
    }

    await recordAudit(req, {
      action: 'ROLE_UPDATE',
      entityType: 'Role',
      entityId: String(role._id),
      entityLabel: role.name,
      details: { branches: role.branches, allowedPages: role.allowedPages?.length || 0 }
    });
    return res.status(200).json({
      success: true,
      message: `Role '${role.name}' updated successfully`,
      data: role
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/roles/:id/toggle-active
export const toggleRoleActive = async (req, res, next) => {
  try {
    const id = req.params.id;
    const role = mongoose.Types.ObjectId.isValid(id)
      ? await Role.findById(id)
      : await Role.findOne({ $or: [{ slug: String(id).toLowerCase() }, { key: String(id).toLowerCase() }] });
    if (!role) return res.status(404).json({ success: false, message: 'Role not found' });

    if (role.slug === 'admin' || role.key === 'admin') {
      return res.status(400).json({ success: false, message: 'The Super Admin role cannot be deactivated' });
    }
    const nextActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : !(role.isActive !== false && role.status === 'Active');
    role.isActive = nextActive;
    role.status = nextActive ? 'Active' : 'Inactive';
    await role.save();

    await recordAudit(req, {
      action: 'ROLE_STATUS_TOGGLE',
      entityType: 'Role',
      entityId: String(role._id),
      entityLabel: role.name,
      details: { status: role.status }
    });
    return res.status(200).json({
      success: true,
      message: `Role '${role.name}' is now ${role.status}`,
      data: role
    });
  } catch (err) {
    return next(err);
  }
};

// DELETE /api/roles/:id
export const deleteRole = async (req, res, next) => {
  try {
    const id = req.params.id;
    const role = mongoose.Types.ObjectId.isValid(id)
      ? await Role.findById(id)
      : await Role.findOne({ $or: [{ slug: String(id).toLowerCase() }, { key: String(id).toLowerCase() }] });
    if (!role) return res.status(404).json({ success: false, message: 'Role not found' });

    if (role.isSystem || role.key === 'admin' || role.key === 'branchadmin' || (role.hasFullAccess && role.isSystem)) {
      return res.status(400).json({ success: false, message: `Built-in role '${role.name}' cannot be deleted` });
    }

    const assignedCount = await User.countDocuments({ role: role.name, active: { $ne: false } });
    if (assignedCount > 0) {
      return res.status(409).json({
        success: false,
        message: `Cannot delete role '${role.name}': ${assignedCount} active user account(s) are currently assigned to it.`
      });
    }

    await Role.findByIdAndDelete(role._id);
    await recordAudit(req, {
      action: 'ROLE_DELETE',
      entityType: 'Role',
      entityId: String(role._id),
      entityLabel: role.name
    });
    return res.status(200).json({
      success: true,
      message: `Role '${role.name}' deleted successfully`,
      data: { id: role._id }
    });
  } catch (err) {
    return next(err);
  }
};
