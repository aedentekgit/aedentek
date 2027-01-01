/**
 * Authoritative RBAC Page Catalog, Action Tiers, and Normalization Helpers.
 */

export const PAGE_CATALOG = [
  {
    group: 'Workspace',
    pages: [
      { path: '/today', label: 'Dashboard', desc: 'Main daily workspace overview', readOnly: true, ownScopable: true },
      { path: '/clients', label: 'Clients', desc: 'Client directory, profiles & onboarding', ownScopable: true },
      { path: '/tasks', label: 'Tasks & Workflow', desc: 'Client tasks, assignments, deliverables, reviews & revisions', ownScopable: true },
      { path: '/projects', label: 'Projects', desc: 'Client project timelines & milestones', ownScopable: true },
      { path: '/deals', label: 'Deals', desc: 'Sales pipeline board & Q4 forecast', ownScopable: true },
      { path: '/reports', label: 'Monthly Reports', desc: 'Client monthly & review report file repository' }
    ]
  },
  {
    group: 'Reach',
    pages: [
      { path: '/inbox', label: 'Inbox', desc: 'Client messages & threads', ownScopable: true },
      { path: '/team-chat', label: 'Team Chat', desc: 'Internal Cliq-style channels, direct messages & mentions' },
      { path: '/social-calendar', label: 'Social Calendar', desc: 'Client social media schedule, approvals & auto-publishing' },
      { path: '/calendar', label: 'Calendar', desc: 'Tasks, calls & schedule', ownScopable: true },
      { path: '/outreach', label: 'Outreach', desc: 'Email sequences & templates', ownScopable: true }
    ]
  },
  {
    group: 'Money & Invoice',
    pages: [
      { path: '/finance', label: 'Invoices & Proposals', desc: 'Invoices, proposals, commissions & templates' },
      { path: '/finance/settings', label: 'Tax & Banking Settings', desc: 'GST tax rates & invoice bank configuration' }
    ]
  },
  {
    group: 'Accounts',
    pages: [
      { path: '/accounts', label: 'Accounts & Reports', desc: 'Overview, inward, expenses, EMI, assets, credit notes & reports' }
    ]
  },
  {
    group: 'Human Resources',
    pages: [
      { path: '/hr/staff', label: 'Employees', desc: 'Employee directory & onboarding' },
      { path: '/hr/offer-letters', label: 'Offer Letters', desc: 'Issue & manage candidate offer letters' },
      { path: '/hr/attendance', label: 'Attendance', desc: 'Daily attendance & biometric logs' },
      { path: '/hr/daily-reports', label: 'Daily Reports', desc: 'Employee check-in/out & daily work logs', ownScopable: true },
      { path: '/hr/leave', label: 'Leave Requests', desc: 'Leave applications & approvals' },
      { path: '/hr/salary', label: 'Salary Structures', desc: 'Employee compensation templates' },
      { path: '/hr/advances', label: 'Salary Advances', desc: 'Advance requests & EMI recovery' },
      { path: '/hr/adjustments', label: 'Payroll Adjustments', desc: 'Bonuses, deductions & overrides' },
      { path: '/hr/payroll', label: 'Payroll & Payslips', desc: 'Run, finalize & pay monthly payroll' }
    ]
  },
  {
    group: 'Masters',
    pages: [
      { path: '/clients/service-types', label: 'Service Types', desc: 'Client credential service types', sharedMaster: true },
      { path: '/clients/project-stages', label: 'Project Stages', desc: 'Project milestone stages', sharedMaster: true },
      { path: '/accounts/expense-categories', label: 'Expense Categories', desc: 'Accounts expense heads', sharedMaster: true },
      { path: '/accounts/expense-types', label: 'Expense Types', desc: 'Custom expense types & preset name lists', sharedMaster: true },
      { path: '/accounts/asset-categories', label: 'Asset Categories', desc: 'Fixed asset categories', sharedMaster: true },
      { path: '/hr/leave-types', label: 'Leave Types', desc: 'Paid / unpaid leave quotas', sharedMaster: true },
      { path: '/hr/branches', label: 'Branches', desc: 'Company office locations', sharedMaster: true },
      { path: '/hr/shifts', label: 'Shifts', desc: 'Work shift schedules & grace periods' },
      { path: '/hr/roles', label: 'Roles & Access', desc: 'Manage roles and page restrictions', adminOnly: true },
      { path: '/hr/offer-letter-templates', label: 'Offer Letter Templates', desc: 'Configure candidate offer letter templates & terms', sharedMaster: true }
    ]
  },
  {
    group: 'Studio & System',
    pages: [
      { path: '/team', label: 'Team', desc: 'Team directory & quota overview' },
      { path: '/hr/logins', label: 'Login Accounts', desc: 'Manage portal logins, roles, branch access & passwords', ownScopable: true },
      { path: '/library', label: 'Playbooks', desc: 'Sales playbooks & SOPs' },
      { path: '/settings', label: 'Admin Settings', desc: 'Platform settings, SMTP, Razorpay & theme', adminOnly: true },
      { path: '/audit-log', label: 'Audit Log', desc: 'Security, login, task & role activity history', adminOnly: true },
      { path: '/profile', label: 'Profile', desc: 'Personal profile settings' },
      { path: '/support', label: 'Support', desc: 'Help center & documentation' }
    ]
  }
];

export const ALL_CATALOG_PATHS = PAGE_CATALOG.flatMap((g) => g.pages.map((p) => p.path));
export const CATALOG_PATH_SET = new Set(ALL_CATALOG_PATHS);

export const ADMIN_ONLY_PAGES = new Set(['/settings', '/hr/roles', '/audit-log']);
export const READ_ONLY_PAGES = new Set(['/today']);
export const SHARED_MASTER_PAGES = new Set([
  '/clients/service-types',
  '/clients/project-stages',
  '/accounts/expense-categories',
  '/accounts/expense-types',
  '/accounts/asset-categories',
  '/hr/leave-types',
  '/hr/branches',
  '/hr/offer-letter-templates'
]);

export const OWN_SCOPABLE_PAGES = new Set([
  '/today',
  '/clients',
  '/tasks',
  '/projects',
  '/deals',
  '/inbox',
  '/calendar',
  '/outreach',
  '/hr/daily-reports',
  '/hr/logins'
]);

export const HR_SUB_PAGES = [
  '/hr/staff', '/hr/offer-letters', '/hr/attendance', '/hr/daily-reports', '/hr/leave',
  '/hr/salary', '/hr/advances', '/hr/adjustments', '/hr/payroll'
];

export const MASTER_PATHS = PAGE_CATALOG.find((g) => g.group === 'Masters').pages.map((p) => p.path);

export const RESERVED_ROLE_NAMES = new Set(['admin', 'superadmin', 'super admin', 'owner']);

/**
 * Normalize a page-wise access matrix `{ [pagePath]: { view, edit, delete, own? } }`.
 * - Enforces that `edit`, `delete`, and `own` all require `view: true`.
 * - Forces `edit: false, delete: false` on READ_ONLY_PAGES.
 * - Preserves `own` only on OWN_SCOPABLE_PAGES.
 */
export function normalizeAccess(rawAccess = {}, { isSuperAdmin = false, fallbackPages = null } = {}) {
  const out = {};
  const src = rawAccess && typeof rawAccess === 'object' && !Array.isArray(rawAccess) ? rawAccess : {};

  for (const [rawKey, val] of Object.entries(src)) {
    const key = String(rawKey || '').trim();
    if (!CATALOG_PATH_SET.has(key) || !val || typeof val !== 'object') continue;
    if (ADMIN_ONLY_PAGES.has(key) && !isSuperAdmin) continue;

    const view = Boolean(val.view || val.edit || val.delete || val.own);
    if (!view) {
      out[key] = { view: false, edit: false, delete: false };
      if (OWN_SCOPABLE_PAGES.has(key)) out[key].own = false;
      continue;
    }

    const readOnly = READ_ONLY_PAGES.has(key);
    const sharedMasterLocked = SHARED_MASTER_PAGES.has(key) && !isSuperAdmin;
    const edit = (readOnly || sharedMasterLocked) ? false : Boolean(val.edit);
    const del = (readOnly || sharedMasterLocked) ? false : Boolean(val.delete);

    const entry = { view: true, edit, delete: del };
    if (OWN_SCOPABLE_PAGES.has(key) && typeof val.own === 'boolean') {
      entry.own = val.own;
    }
    out[key] = entry;
  }

  // If no explicit access entries were supplied, seed from fallbackPages list
  if (!Object.keys(out).length && Array.isArray(fallbackPages)) {
    for (const rawPage of fallbackPages) {
      const key = String(rawPage || '').trim();
      if (!CATALOG_PATH_SET.has(key)) continue;
      if (ADMIN_ONLY_PAGES.has(key) && !isSuperAdmin) continue;
      const readOnly = READ_ONLY_PAGES.has(key);
      const sharedMasterLocked = SHARED_MASTER_PAGES.has(key) && !isSuperAdmin;
      out[key] = {
        view: true,
        edit: !(readOnly || sharedMasterLocked),
        delete: !(readOnly || sharedMasterLocked) && isSuperAdmin
      };
    }
  }

  return out;
}

/**
 * Derive viewable `allowedPages` (including `/hr` and `/masters` umbrella entries) from `access`.
 */
export function navFromAccess(access = {}) {
  const out = new Set();
  for (const [page, perms] of Object.entries(access || {})) {
    if (CATALOG_PATH_SET.has(page) && perms && perms.view) {
      out.add(page);
    }
  }
  if (HR_SUB_PAGES.some((p) => out.has(p))) out.add('/hr');
  if (MASTER_PATHS.some((p) => out.has(p))) out.add('/masters');
  return [...out];
}

/**
 * Build a full access matrix from a list of allowed page paths and action defaults.
 */
export function buildAccessFromPages(pages = [], { edit = true, del = false, own = undefined, isSuperAdmin = false } = {}) {
  const out = {};
  for (const p of Array.isArray(pages) ? pages : []) {
    if (!CATALOG_PATH_SET.has(p)) continue;
    if (ADMIN_ONLY_PAGES.has(p) && !isSuperAdmin) continue;
    const readOnly = READ_ONLY_PAGES.has(p);
    const sharedLocked = SHARED_MASTER_PAGES.has(p) && !isSuperAdmin;
    const entry = {
      view: true,
      edit: (readOnly || sharedLocked) ? false : Boolean(edit),
      delete: (readOnly || sharedLocked) ? false : Boolean(del)
    };
    if (OWN_SCOPABLE_PAGES.has(p) && typeof own === 'boolean') {
      entry.own = own;
    }
    out[p] = entry;
  }
  return out;
}

/**
 * Authoritative Client 360° Header Section Catalog (9 tabs in /clients/c/:id).
 */
export const CLIENT_SECTIONS = [
  { id: 'General', label: 'General', desc: 'Corporate coordinates, contacts & timeline' },
  { id: 'Projects', label: 'Projects', desc: 'Project timelines, budgets & stages' },
  { id: 'Credentials', label: 'Login Credentials', desc: 'Encrypted vault logins & keys' },
  { id: 'Social', label: 'Social Media', desc: 'Connected social & GitHub channels' },
  { id: 'Complaints', label: 'Complaints', desc: 'Project-wise client issues, priority & resolution tracking' },
  { id: 'Invoices', label: 'Invoices', desc: 'Statutory tax invoices & demand totals' },
  { id: 'Payments', label: 'Transaction History', desc: 'Transaction history, receipts & settled ledger' },
  { id: 'Expenses', label: 'Expenses', desc: 'Client-tagged expenses & spend ledger' },
  { id: 'Billing', label: 'Monthly Billing', desc: 'Retainer schedule & GST billing setup' },
  { id: 'Estimations', label: 'Project Estimation', desc: 'Project-wise quoted cost, GST & remaining estimate' },
  { id: 'Pnl', label: 'Client & Project P/L', desc: 'Inward receipts vs. client expenses, project estimations & net P/L' },
  { id: 'Documents', label: 'Contracts & Documents', desc: 'Signed agreements & file repository' }
];

export const CLIENT_SECTION_IDS = CLIENT_SECTIONS.map((s) => s.id);

const CLIENT_SECTION_CANONICAL = new Map(
  CLIENT_SECTIONS.flatMap((s) => [
    [s.id.toLowerCase(), s.id],
    [s.label.toLowerCase(), s.id]
  ])
);

export function normalizeClientSections(raw, { isFullAccess = false, fallbackAll = false } = {}) {
  if (isFullAccess) return [...CLIENT_SECTION_IDS];
  if (raw === undefined || raw === null) {
    return fallbackAll ? [...CLIENT_SECTION_IDS] : [];
  }
  const list = Array.isArray(raw) ? raw : [raw];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const canon = CLIENT_SECTION_CANONICAL.get(String(item || '').trim().toLowerCase());
    if (canon && !seen.has(canon)) {
      seen.add(canon);
      out.push(canon);
    }
  }
  return out;
}
