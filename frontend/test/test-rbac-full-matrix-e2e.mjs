/**
 * E2E Verification: Full Role-Based Access Control (RBAC) Matrix & Enforcement
 *   - Roles & Access Directory: Global/Branch scope pills, Image-1 circular badges, Scope filter, Active/Inactive toggle
 *   - Role Matrix Modal: Access Scope toggle, Universal Full Access, Branch-wide Default, View/Edit/Delete/Own-Only checkboxes & read-only locks
 *   - Branch Admin Enforcement: Allowed Accounts/HR/Clients (Bandra), blocked Settings & Role Management (Access Restricted)
 *   - View-Only & Own-Only UI Gating: Delete hidden (.rbac-hide), New/Edit disabled ([data-rbac-locked]), Own-Only record isolation
 *   - Inactive Role Rejection: Toggling role Inactive blocks login (ROLE_INACTIVE)
 *
 * Run: node test/test-rbac-full-matrix-e2e.mjs (requires FE :1234 + BE :5001)
 */
import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../../test-reports/rbac-full-matrix');
fs.mkdirSync(OUT, { recursive: true });

const FE = process.env.FE_URL || 'http://localhost:1234';
const BE = process.env.BE_URL || 'http://localhost:5001';
const STAMP = Date.now().toString().slice(-6);

const CUSTOM_ROLE_NAME = `MatrixTester ${STAMP}`;
const EMP_BA_USER = `ba.e2e.${STAMP}`;
const EMP_VO_USER = `vo.e2e.${STAMP}`;
const EMP_PASS = 'RbacE2EPass123!';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
let adminToken = '';
const cleanupRoleIds = [];
const cleanupStaffIds = [];
const cleanupClientIds = [];
const cleanupDealIds = [];

async function api(method, reqPath, body = null, token = adminToken) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BE}${reqPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, ok: res.ok, data };
}

function record(id, name, status, detail = '') {
  results.push({ id, name, status, detail });
  console.log(`${status === 'PASS' ? '✓ [PASS]' : '✗ [FAIL]'} ${id}: ${name}${detail ? ` — ${detail}` : ''}`);
}

async function loginInBrowser(page, ident, pass) {
  await page.goto(`${FE}/login`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => {
    try {
      sessionStorage.clear();
      localStorage.removeItem('tessly:rememberedIdent');
    } catch {}
  });
  await page.reload({ waitUntil: 'networkidle2' });
  await page.waitForSelector('input[name="email"]', { timeout: 10000 });
  await page.evaluate((u, p) => {
    const emailEl = document.querySelector('input[name="email"]');
    const passEl = document.querySelector('input[type="password"], input[autocomplete="current-password"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    if (emailEl) {
      setter.call(emailEl, u);
      emailEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (passEl) {
      setter.call(passEl, p);
      passEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, ident, pass);
  await Promise.all([
    page.waitForFunction(() => !location.pathname.startsWith('/login'), { timeout: 12000 }).catch(() => null),
    page.evaluate(() => {
      const btn = document.querySelector('button.submit-btn, .lg-submit, button[type="submit"]');
      if (btn) btn.click();
    })
  ]);
  await sleep(900);
}

async function logoutInBrowser(page) {
  await page.evaluate(() => {
    if (typeof window.__performLogout === 'function') window.__performLogout();
    try {
      sessionStorage.clear();
      localStorage.removeItem('tessly:rememberedIdent');
    } catch {}
  });
  await sleep(500);
}

async function run() {
  let browser;
  const pageErrors = [];
  try {
    // Authenticate admin via API for setup/cleanup
    const loginRes = await api('POST', '/api/auth/login', {
      identifier: 'admin@tessly.local',
      password: 'password123'
    }, null);
    assert.equal(loginRes.status, 200, `Admin API login failed: ${JSON.stringify(loginRes.data)}`);
    adminToken = loginRes.data.token || loginRes.data.authKey;

    browser = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--window-size=1440,960']
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 960 });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // ------------------------------------------------------------------
    // TC-RBAC-UI-01: Super Admin views /hr/roles directory with scope, circles, and toggle
    // ------------------------------------------------------------------
    await loginInBrowser(page, 'admin@tessly.local', 'password123');
    await page.goto(`${FE}/hr/roles`, { waitUntil: 'networkidle2' });
    await page.waitForSelector('table.rl-table tbody tr', { timeout: 12000 });
    await sleep(600);

    const dirInfo = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('table.rl-table tbody tr'));
      const names = rows.map((r) => r.getAttribute('data-role-name') || '');
      const hasAllCircle = Boolean(document.querySelector('.rl-circle--all'));
      const hasBranchBadges = document.querySelectorAll('[data-circle-kind="branches"]').length > 0;
      const hasScopeFilter = Boolean(document.querySelector('[data-testid="role-scope-filter"]'));
      const hasStatusToggles = document.querySelectorAll('[data-testid="toggle-role-active"]').length > 0;
      return { names, hasAllCircle, hasBranchBadges, hasScopeFilter, hasStatusToggles };
    });

    assert(dirInfo.names.includes('Admin') && dirInfo.names.includes('Branch Admin'), `Expected Admin & Branch Admin in directory, got ${dirInfo.names.join(', ')}`);
    assert(dirInfo.hasAllCircle && dirInfo.hasBranchBadges, 'Expected overlapping circular badge stacks');
    assert(dirInfo.hasScopeFilter && dirInfo.hasStatusToggles, 'Expected scope filter and inline status toggle switches');
    await page.screenshot({ path: path.join(OUT, '01-roles-directory-matrix.png'), fullPage: false });
    record('TC-RBAC-UI-01', 'Super Admin views /hr/roles directory with Scope pills, Image-1 circles, and Active toggles', 'PASS', `Found ${dirInfo.names.length} roles`);

    // ------------------------------------------------------------------
    // TC-RBAC-UI-02: Open Create Role Matrix Modal & inspect Scope / FullAccess / V-E-D-Own controls
    // ------------------------------------------------------------------
    await page.click('[data-testid="new-role-btn"]');
    await page.waitForSelector('.rl-modal', { timeout: 6000 });
    await sleep(400);

    const modalControls = await page.evaluate(() => ({
      hasScopeGlobal: Boolean(document.querySelector('[data-testid="scope-global"]')),
      hasScopeBranch: Boolean(document.querySelector('[data-testid="scope-branch"]')),
      hasFullAccessToggle: Boolean(document.querySelector('[data-testid="toggle-has-full-access"]')),
      todayEditDisabled: Boolean(document.querySelector('[data-page-edit="/today"]')?.disabled),
      todayDelDisabled: Boolean(document.querySelector('[data-page-delete="/today"]')?.disabled),
      dealsHasOwn: Boolean(document.querySelector('[data-page-own="/deals"]')),
      payrollHasOwn: Boolean(document.querySelector('[data-page-own="/hr/payroll"]'))
    }));
    assert(modalControls.hasScopeGlobal && modalControls.hasScopeBranch && modalControls.hasFullAccessToggle, 'Modal RBAC controls missing');
    assert(modalControls.todayEditDisabled && modalControls.todayDelDisabled, '/today Edit & Delete must be disabled (RO)');
    assert(modalControls.dealsHasOwn && !modalControls.payrollHasOwn, '/deals must expose Own Only toggle while /hr/payroll does not');

    // Switch to Branch Restricted -> open themed branch dropdown & pick Bandra
    await page.click('[data-testid="scope-branch"]');
    await sleep(200);
    await page.click('[data-testid="branch-dropdown-trigger"]');
    await page.waitForSelector('[data-branch-opt="Bandra"]', { timeout: 4000 });
    await page.click('[data-branch-opt="Bandra"]');
    await page.click('[data-testid="branch-dropdown-trigger"]');
    await sleep(200);

    // Clear all via Minimal preset, then configure View-Only /clients + Edit-NoDel-Own /deals
    await page.evaluate(() => {
      const minBtn = Array.from(document.querySelectorAll('.rl-presets-bar__btns button')).find((b) => b.textContent.trim() === 'Minimal');
      if (minBtn) minBtn.click();
    });
    await sleep(250);

    // Enable /clients View + Own (keep Edit & Delete OFF), enable /deals View + Edit + Own (keep Delete OFF)
    await page.click('[data-page-path="/clients"]');
    await page.click('[data-page-own="/clients"]');
    await page.click('[data-page-path="/deals"]');
    await page.click('[data-page-edit="/deals"]');
    await page.click('[data-page-own="/deals"]');

    // Scroll back up to Role Name and type it via keyboard so React state updates cleanly
    await page.evaluate(() => {
      const inp = document.querySelector('input[name="roleName"]');
      if (inp) inp.scrollIntoView({ block: 'center' });
    });
    await page.focus('input[name="roleName"]');
    await page.keyboard.type(CUSTOM_ROLE_NAME);
    await page.select('select[name="roleStatus"]', 'Active');
    await sleep(300);
    await page.screenshot({ path: path.join(OUT, '02-role-matrix-modal.png'), fullPage: false });
    record('TC-RBAC-UI-02', 'Create Role Matrix modal renders Global/Branch scope, Full Access, Read-Only locks, and V/E/D/Own columns', 'PASS', 'Configured View-Only Clients + Own-Only Deals role');

    // ------------------------------------------------------------------
    // TC-RBAC-UI-03: Save custom role via UI modal and verify persisted row + DB payload
    // ------------------------------------------------------------------
    await page.click('[data-testid="save-role-btn"]');
    await page.waitForFunction((n) => Boolean(document.querySelector(`tr[data-role-name="${n}"]`)), { timeout: 10000 }, CUSTOM_ROLE_NAME);
    const rolesRes = await api('GET', '/api/roles');
    const createdRole = (rolesRes.data.data || []).find((r) => r.name === CUSTOM_ROLE_NAME);
    assert(createdRole, 'Custom role must exist in DB after UI save');
    cleanupRoleIds.push(createdRole._id);
    assert.equal(createdRole.accessScope, 'branch');
    assert.deepEqual(createdRole.branches, ['Bandra']);
    assert.equal(createdRole.access['/clients'].view, true);
    assert.equal(createdRole.access['/clients'].edit, false);
    assert.equal(createdRole.access['/clients'].delete, false);
    assert.equal(createdRole.access['/clients'].own, true);
    assert.equal(createdRole.access['/deals'].edit, true);
    assert.equal(createdRole.access['/deals'].delete, false);
    assert.equal(createdRole.access['/deals'].own, true);
    record('TC-RBAC-UI-03', 'Custom RBAC matrix role persists V/E/D/Own and Branch scope to MongoDB', 'PASS', `${createdRole.name} (${createdRole._id})`);

    // Create Branch Admin user + View-Only/Own-Only user + test records via API
    const baStaff = await api('POST', '/api/staff', {
      firstName: 'Branch',
      lastName: `Admin ${STAMP}`,
      email: `${EMP_BA_USER}@example.com`,
      phone: '9820099901',
      branch: 'Bandra',
      department: 'Operations',
      role: 'Branch Coordinator',
      joiningDate: '2026-11-01',
      status: 'Active',
      accessLevel: 'Branch Admin',
      createLogin: true,
      username: EMP_BA_USER,
      password: EMP_PASS
    });
    assert.equal(baStaff.status, 201, `Branch Admin staff create failed: ${JSON.stringify(baStaff.data)}`);
    cleanupStaffIds.push(baStaff.data.data._id);

    const voStaff = await api('POST', '/api/staff', {
      firstName: 'ViewOwn',
      lastName: `E2E ${STAMP}`,
      email: `${EMP_VO_USER}@example.com`,
      phone: '9820099902',
      branch: 'Bandra',
      department: 'Sales',
      role: 'Sales Analyst',
      joiningDate: '2026-11-01',
      status: 'Active',
      accessLevel: CUSTOM_ROLE_NAME,
      createLogin: true,
      username: EMP_VO_USER,
      password: EMP_PASS
    });
    assert.equal(voStaff.status, 201, `ViewOwn staff create failed: ${JSON.stringify(voStaff.data)}`);
    cleanupStaffIds.push(voStaff.data.data._id);

    // Seed two Bandra clients: one owned by ViewOwn user, one owned by someone else
    const ownCl = await api('POST', '/api/clients', {
      company: `OwnBandra Client ${STAMP}`,
      name: 'Own Contact',
      email: `own.${STAMP}@example.com`,
      phone: '9820088801',
      branch: 'Bandra',
      accountManager: `ViewOwn E2E ${STAMP}`
    });
    const otherCl = await api('POST', '/api/clients', {
      company: `OtherBandra Client ${STAMP}`,
      name: 'Other Contact',
      email: `other.${STAMP}@example.com`,
      phone: '9820088802',
      branch: 'Bandra',
      accountManager: 'Someone Else'
    });
    assert.equal(ownCl.status, 201);
    assert.equal(otherCl.status, 201);
    cleanupClientIds.push(ownCl.data.data._id, otherCl.data.data._id);

    // ------------------------------------------------------------------
    // TC-RBAC-UI-04: Branch Admin blocked from /settings & /hr/roles, allowed on /accounts
    // ------------------------------------------------------------------
    await logoutInBrowser(page);
    await loginInBrowser(page, EMP_BA_USER, EMP_PASS);
    assert(!page.url().includes('/login'), 'Branch Admin should sign in cleanly');

    await page.goto(`${FE}/settings`, { waitUntil: 'networkidle2' });
    await sleep(600);
    const settingsBlocked = await page.evaluate(() => document.body.innerText.includes('Access Restricted') || document.body.innerText.includes('Restricted'));
    assert(settingsBlocked, 'Branch Admin must see Access Restricted on /settings');
    await page.screenshot({ path: path.join(OUT, '03-branch-admin-settings-blocked.png'), fullPage: false });

    await page.goto(`${FE}/hr/roles`, { waitUntil: 'networkidle2' });
    await sleep(500);
    const rolesBlocked = await page.evaluate(() => document.body.innerText.includes('Access Restricted') || document.body.innerText.includes('Restricted'));
    assert(rolesBlocked, 'Branch Admin must see Access Restricted on /hr/roles');

    await page.goto(`${FE}/accounts`, { waitUntil: 'networkidle2' });
    await sleep(700);
    const accAllowed = await page.evaluate(() => !document.body.innerText.includes('Access Restricted'));
    assert(accAllowed, 'Branch Admin must access /accounts');
    await page.screenshot({ path: path.join(OUT, '04-branch-admin-accounts-allowed.png'), fullPage: false });
    record('TC-RBAC-UI-04', 'Branch Admin blocked on /settings and /hr/roles while allowed on operational modules', 'PASS', 'Sidebar & route guards enforced');

    // ------------------------------------------------------------------
    // TC-RBAC-UI-05: View-Only & Own-Only role gates UI buttons & filters records
    // ------------------------------------------------------------------
    await logoutInBrowser(page);
    await loginInBrowser(page, EMP_VO_USER, EMP_PASS);
    await page.goto(`${FE}/clients`, { waitUntil: 'networkidle2' });
    await sleep(900);

    const clientsUi = await page.evaluate((ownCo, otherCo) => {
      const txt = document.body.innerText;
      const seesOwn = txt.includes(ownCo);
      const seesOther = txt.includes(otherCo);
      const lockedBtns = Array.from(document.querySelectorAll('#main [data-rbac-locked="1"]')).length;
      const visibleDeleteBtns = Array.from(document.querySelectorAll('#main button')).filter((b) => {
        if (b.classList.contains('rbac-hide') || getComputedStyle(b).display === 'none') return false;
        const t = ((b.textContent || '') + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase();
        return /\b(delete|remove)\b/.test(t);
      }).length;
      const canEditClient = typeof window.canPage === 'function' ? window.canPage('/clients', 'edit') : null;
      const isOwnClients = typeof window.isPageOwnOnly === 'function' ? window.isPageOwnOnly('/clients') : null;
      return { seesOwn, seesOther, lockedBtns, visibleDeleteBtns, canEditClient, isOwnClients };
    }, `OwnBandra Client ${STAMP}`, `OtherBandra Client ${STAMP}`);

    assert.equal(clientsUi.canEditClient, false, 'canPage(/clients, edit) must be false');
    assert.equal(clientsUi.isOwnClients, true, 'isPageOwnOnly(/clients) must be true');
    assert(clientsUi.seesOwn && !clientsUi.seesOther, `Own-Only must show ${STAMP} own client and hide other user's client`);
    assert(clientsUi.lockedBtns > 0, 'Expected New/Edit controls to be RBAC-locked on View-Only /clients');
    assert.equal(clientsUi.visibleDeleteBtns, 0, 'Delete buttons must be hidden (.rbac-hide) on View-Only /clients');
    await page.screenshot({ path: path.join(OUT, '05-view-only-ui-gating.png'), fullPage: false });
    record('TC-RBAC-UI-05', 'View-Only & Own-Only user sees only own clients, New/Edit buttons locked, Delete hidden', 'PASS', `${clientsUi.lockedBtns} controls locked, ${clientsUi.visibleDeleteBtns} delete btns visible`);

    // ------------------------------------------------------------------
    // TC-RBAC-UI-06: Super Admin toggles custom role Inactive -> user login blocked with ROLE_INACTIVE
    // ------------------------------------------------------------------
    await logoutInBrowser(page);
    await loginInBrowser(page, 'admin@tessly.local', 'password123');
    await page.goto(`${FE}/hr/roles`, { waitUntil: 'networkidle2' });
    await page.waitForSelector(`tr[data-role-name="${CUSTOM_ROLE_NAME}"]`, { timeout: 10000 });
    await page.evaluate((roleName) => {
      const row = document.querySelector(`tr[data-role-name="${roleName}"]`);
      const btn = row?.querySelector('[data-testid="toggle-role-active"]');
      if (btn) btn.click();
    }, CUSTOM_ROLE_NAME);
    await page.waitForFunction((roleName) => {
      const row = document.querySelector(`tr[data-role-name="${roleName}"]`);
      return row?.querySelector('[data-testid="toggle-role-active"]')?.textContent?.includes('Inactive');
    }, { timeout: 8000 }, CUSTOM_ROLE_NAME);

    await logoutInBrowser(page);
    await loginInBrowser(page, EMP_VO_USER, EMP_PASS);
    await sleep(600);
    const loginErrText = await page.evaluate(() => document.body.innerText);
    assert(page.url().includes('/login'), 'User with inactive role must remain on /login');
    assert(/inactive|administrator/i.test(loginErrText), `Expected inactive role message, got: ${loginErrText.slice(0, 120)}`);
    await page.screenshot({ path: path.join(OUT, '06-inactive-role-login-blocked.png'), fullPage: false });
    record('TC-RBAC-UI-06', 'Toggling custom role Inactive immediately blocks user login on UI', 'PASS', 'Remained on /login with inactive message');

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
    console.log(`\nALL FULL RBAC MATRIX E2E TESTS PASSED (${results.filter((r) => r.status === 'PASS').length}/${results.length})`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const cid of cleanupClientIds) await api('DELETE', `/api/clients/${cid}`).catch(() => {});
    for (const sid of cleanupStaffIds) await api('DELETE', `/api/staff/${sid}`).catch(() => {});
    for (const rid of cleanupRoleIds) await api('DELETE', `/api/roles/${rid}`).catch(() => {});
  }
}

run().catch((err) => {
  console.error('\nFULL RBAC MATRIX E2E FAILED:', err);
  process.exit(1);
});
