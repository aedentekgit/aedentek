import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { authPage, apiLogin } from './helpers/session.mjs';

const FE_URL = process.env.E2E_BASE || 'http://localhost:1234';
const API_URL = process.env.E2E_API || 'http://localhost:5001';
const OUT = path.resolve('test-reports/roles-superadmin-branch-e2e');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
let passed = 0;
let failed = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function record(id, moduleName, detail, ok, actual = '') {
  results.push({ id, moduleName, detail, status: ok ? 'PASS' : 'FAIL', actual });
  if (ok) {
    passed++;
    console.log(`✓ [PASS] ${id} (${moduleName}): ${detail}`);
  } else {
    failed++;
    console.error(`✗ [FAIL] ${id} (${moduleName}): ${detail} — ${actual}`);
  }
}

async function api(method, endpoint, token, body) {
  const res = await fetch(`${API_URL}${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

const stamp = Date.now().toString().slice(-6);
const customRoleName = `BranchOps_${stamp}`;
let createdRoleId = null;
let tempBranchId = null;

const loginRes = await apiLogin('Admin');
const token = loginRes.token;

// Ensure at least 2 active branches exist so we can verify cross-branch filtering cleanly
const brListRes = await api('GET', '/api/hr/branches', token);
let activeBranches = (brListRes.data?.data || []).filter((b) => b.status === 'Active');
if (activeBranches.length < 2) {
  const newBrName = `TempBr_${stamp}`;
  const crBr = await api('POST', '/api/hr/branches', token, {
    name: newBrName,
    code: `TB${stamp.slice(-2)}`,
    city: 'Chennai',
    status: 'Active'
  });
  assert.equal(crBr.status, 201, `Failed creating temp second branch: ${JSON.stringify(crBr.data)}`);
  tempBranchId = crBr.data?.data?._id;
  const brRefetch = await api('GET', '/api/hr/branches', token);
  activeBranches = (brRefetch.data?.data || []).filter((b) => b.status === 'Active');
}
const branchA = activeBranches[0].name;
const branchB = activeBranches[1].name;
console.log(`Using branches for E2E filtering test: branchA="${branchA}", branchB="${branchB}"`);

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
const page = await browser.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));

try {
  await authPage(page, { forwardApi: false });
  await page.setViewport({ width: 1440, height: 920 });

  // -------------------------------------------------------------------------
  // TC-RL-01: Table columns (Type removed) & Admin -> Super Admin
  // -------------------------------------------------------------------------
  await page.goto(`${FE_URL}/hr/roles`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.rl-roles-table', { timeout: 10000 });
  await sleep(400);

  const tableCheck = await page.evaluate(() => {
    const ths = [...document.querySelectorAll('.rl-roles-table thead th')].map((th) => th.textContent.trim().toUpperCase());
    const typeCells = document.querySelectorAll('.rl-roles-table .rl-type-cell, .rl-roles-table .rl-type-pill').length;
    const roleNames = [...document.querySelectorAll('.rl-roles-table tbody tr')].map((tr) => tr.getAttribute('data-role-name') || '');
    const superAdminRow = document.querySelector('.rl-roles-table tbody tr[data-role-name="Super Admin"]');
    const usersText = superAdminRow ? superAdminRow.textContent : '';
    return { ths, typeCells, roleNames, hasSuperAdmin: Boolean(superAdminRow), hasOldAdmin: roleNames.includes('Admin'), usersText };
  });

  record(
    'TC-RL-01',
    'Roles & Access Table',
    'TYPE column removed & Admin renamed to Super Admin',
    !tableCheck.ths.includes('TYPE') &&
      tableCheck.typeCells === 0 &&
      tableCheck.ths.join('|') === 'S NO|ROLE|SCOPE|BRANCHES|CLIENT SECTIONS|ALLOWED PAGES|USERS|STATUS|ACTIONS' &&
      tableCheck.hasSuperAdmin &&
      !tableCheck.hasOldAdmin &&
      /\d+\s+users?/i.test(tableCheck.usersText),
    JSON.stringify(tableCheck)
  );
  await page.screenshot({ path: path.join(OUT, '01-roles-table.png'), fullPage: false });

  // -------------------------------------------------------------------------
  // TC-RL-02: Edit Super Admin Modal -> Name is Super Admin, Global hides Branch, Matrix Removed
  // -------------------------------------------------------------------------
  await page.evaluate(() => {
    const row = document.querySelector('.rl-roles-table tbody tr[data-role-name="Super Admin"]');
    row?.querySelector('button[aria-label*="Edit"], button[title*="Edit"], .hr-row-actions button')?.click();
  });
  await page.waitForSelector('.rl-modal', { timeout: 8000 });
  await sleep(300);

  const superModal = await page.evaluate(() => {
    const title = document.querySelector('.rl-modal__title')?.textContent?.trim() || '';
    const roleNameVal = document.querySelector('.rl-modal input[name="roleName"]')?.value || '';
    const hasBranchField = Boolean(document.querySelector('[data-testid="branch-dropdown-trigger"]'));
    const hasMatrix = document.querySelectorAll('.rl-presets-bar, .rl-perm-grid').length >= 2;
    const matrixPageRows = document.querySelectorAll('.rl-perm-grid [data-matrix-row]').length;
    const clientSecCount = document.querySelectorAll('.rl-modal input[data-testid^="client-sec-"]').length;
    return { title, roleNameVal, hasBranchField, hasMatrix, matrixPageRows, clientSecCount };
  });

  record(
    'TC-RL-02',
    'Edit Super Admin Modal',
    'Shows Super Admin, hides Allowed Branches in Global mode, and renders full Page-Wise Permissions Matrix + Client Sections',
    superModal.roleNameVal === 'Super Admin' &&
      superModal.title.includes('Super Admin') &&
      !superModal.hasBranchField &&
      superModal.hasMatrix &&
      superModal.matrixPageRows >= 30 &&
      superModal.clientSecCount === 9,
    JSON.stringify(superModal)
  );
  await page.screenshot({ path: path.join(OUT, '02-edit-super-admin-modal.png'), fullPage: false });
  await page.click('.rl-modal button[aria-label="Close modal"]');
  await sleep(250);

  // -------------------------------------------------------------------------
  // TC-RL-03: Create New Role -> Global hides branch; Branch Restricted shows multi-select branches (no All Branches)
  // -------------------------------------------------------------------------
  await page.click('[data-testid="new-role-btn"]');
  await page.waitForSelector('.rl-modal', { timeout: 8000 });
  await sleep(250);

  const createGlobalCheck = await page.evaluate(() => ({
    globalActive: document.querySelector('[data-testid="scope-global"]')?.classList.contains('is-on') || false,
    branchDdVisible: Boolean(document.querySelector('[data-testid="branch-dropdown-trigger"]')),
    matrixCount: document.querySelectorAll('.rl-perm-grid [data-matrix-row]').length
  }));
  await page.screenshot({ path: path.join(OUT, '03-create-role-global-no-branch.png'), fullPage: false });

  await page.click('[data-testid="scope-branch"]');
  await sleep(200);
  const afterSwitchBranch = await page.evaluate(() => {
    const statusEl = document.querySelector('.rl-modal select[name="roleStatus"]');
    const branchEl = document.querySelector('[data-testid="branch-dropdown-trigger"]');
    const sRect = statusEl?.getBoundingClientRect();
    const bRect = branchEl?.getBoundingClientRect();
    return {
      branchActive: document.querySelector('[data-testid="scope-branch"]')?.classList.contains('is-on') || false,
      branchDdVisible: Boolean(branchEl),
      placeholderText: branchEl?.textContent?.trim() || '',
      noColorSwatches: !document.querySelector('.rl-swatches') && !(document.querySelector('.rl-identity-card')?.textContent || '').includes('Badge Color'),
      branchAlignedWithStatusRow: Boolean(sRect && bRect && Math.abs(sRect.top - bRect.top) <= 6)
    };
  });

  await page.click('[data-testid="branch-dropdown-trigger"]');
  await sleep(200);
  const ddOptions = await page.evaluate(() => {
    const opts = [...document.querySelectorAll('.rl-branch-dd__menu [data-branch-opt]')].map((el) => el.getAttribute('data-branch-opt'));
    return { opts, hasAllOption: opts.some((o) => /^all/i.test(o || '')) };
  });

  // Select branchA ONLY
  await page.evaluate((target) => {
    document.querySelector(`.rl-branch-dd__menu [data-branch-opt="${target}"]`)?.click();
  }, branchA);
  await sleep(200);
  await page.screenshot({ path: path.join(OUT, '04-create-role-branch-restricted-dropdown.png'), fullPage: false });

  // Fill Role Name + Status, test Universal Full Access ON -> OFF unchecks all pages, then save
  await page.click('.rl-modal input[name="roleName"]');
  await page.type('.rl-modal input[name="roleName"]', customRoleName);
  await page.select('.rl-modal select[name="roleStatus"]', 'Active');

  await page.click('[data-testid="toggle-has-full-access"]');
  await sleep(150);
  const fullOnState = await page.evaluate(() => ({
    checkedFlag: document.querySelector('[data-testid="toggle-has-full-access"]')?.checked || false,
    pill: document.querySelector('.rl-presets-bar .rl-count-pill')?.textContent?.trim() || '',
    viewChecked: [...document.querySelectorAll('.rl-perm-grid input[data-page-path]')].filter((c) => c.checked).length,
    totalRows: document.querySelectorAll('.rl-perm-grid [data-matrix-row]').length,
    csecVisible: Boolean(document.querySelector('[data-testid="client-sections-inline"]'))
  }));

  await page.click('[data-testid="toggle-has-full-access"]');
  await sleep(150);
  const fullOffState = await page.evaluate(() => ({
    checkedFlag: document.querySelector('[data-testid="toggle-has-full-access"]')?.checked || false,
    pill: document.querySelector('.rl-presets-bar .rl-count-pill')?.textContent?.trim() || '',
    anyCheckedInMatrix: [...document.querySelectorAll('.rl-perm-grid input[type="checkbox"]')].some((c) => c.checked),
    csecHidden: !document.querySelector('[data-testid="client-sections-inline"]')
  }));
  await page.screenshot({ path: path.join(OUT, '04b-full-access-off-all-unchecked.png'), fullPage: false });

  await page.click('[data-testid="save-role-btn"]');
  await sleep(250);
  const blockedZeroPages = await page.evaluate(() => ({
    modalOpen: Boolean(document.querySelector('.rl-modal')),
    toastHasMsg: (document.body.textContent || '').includes('Select at least one allowed page for this role')
  }));

  // Restore Staff Preset + All Client Sections so role saves as branch-scoped role for next tests
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.rl-presets-bar__btns button')];
    btns.find((b) => b.textContent.includes('Staff Preset'))?.click();
  });
  await sleep(150);
  await page.click('[data-testid="client-sections-select-all"]');
  await page.click('[data-testid="save-role-btn"]');
  await sleep(600);

  const savedInTable = await page.evaluate((rName) => {
    const row = document.querySelector(`.rl-roles-table tbody tr[data-role-name="${rName}"]`);
    return { modalClosed: !document.querySelector('.rl-modal'), rowFound: Boolean(row), rowText: row?.textContent || '' };
  }, customRoleName);

  const rolesListRes = await api('GET', '/api/roles', token);
  const createdDoc = (rolesListRes.data?.data || []).find((r) => r.name === customRoleName);
  createdRoleId = createdDoc?._id || null;

  record(
    'TC-RL-03',
    'Create Role Scope, Full Access Off Uncheck & Branch Picker',
    'Global hides branch dd; Branch Restricted shows multi-select without All Branches; toggling Universal Full Access OFF unchecks all pages (0 / 33) & blocks 0-page submit',
    createGlobalCheck.globalActive &&
      !createGlobalCheck.branchDdVisible &&
      createGlobalCheck.matrixCount >= 30 &&
      afterSwitchBranch.branchActive &&
      afterSwitchBranch.branchDdVisible &&
      afterSwitchBranch.noColorSwatches &&
      afterSwitchBranch.branchAlignedWithStatusRow &&
      afterSwitchBranch.placeholderText.includes('Select allowed branch') &&
      !ddOptions.hasAllOption &&
      ddOptions.opts.includes(branchA) &&
      ddOptions.opts.includes(branchB) &&
      fullOnState.checkedFlag &&
      fullOnState.viewChecked === fullOnState.totalRows &&
      fullOnState.csecVisible &&
      !fullOffState.checkedFlag &&
      fullOffState.pill.startsWith('0 / ') &&
      !fullOffState.anyCheckedInMatrix &&
      fullOffState.csecHidden &&
      blockedZeroPages.modalOpen &&
      blockedZeroPages.toastHasMsg &&
      savedInTable.modalClosed &&
      savedInTable.rowFound &&
      Boolean(createdDoc) &&
      createdDoc.accessScope === 'branch' &&
      createdDoc.branches.length === 1 &&
      createdDoc.branches[0] === branchA,
    JSON.stringify({ createGlobalCheck, afterSwitchBranch, ddOptions, fullOnState, fullOffState, blockedZeroPages, savedInTable, createdDocBranches: createdDoc?.branches })
  );

  // -------------------------------------------------------------------------
  // TC-RL-04: API GET /api/roles/options?branch=... filters roles strictly by branch
  // -------------------------------------------------------------------------
  const optA = await api('GET', `/api/roles/options?branch=${encodeURIComponent(branchA)}`, token);
  const optB = await api('GET', `/api/roles/options?branch=${encodeURIComponent(branchB)}`, token);
  const namesA = (optA.data?.data || []).map((r) => r.name);
  const namesB = (optB.data?.data || []).map((r) => r.name);

  record(
    'TC-RL-04',
    'Roles Options API',
    `?branch=${branchA} includes ${customRoleName}; ?branch=${branchB} excludes it; both include Super Admin`,
    optA.status === 200 &&
      optB.status === 200 &&
      namesA.includes(customRoleName) &&
      !namesB.includes(customRoleName) &&
      namesA.includes('Super Admin') &&
      namesB.includes('Super Admin'),
    JSON.stringify({ namesA, namesB })
  );

  // -------------------------------------------------------------------------
  // TC-RL-05: Login Accounts (/hr/logins) -> Role options filtered by selected branch + API rejection
  // -------------------------------------------------------------------------
  await page.goto(`${FE_URL}/hr/logins`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('button', { timeout: 10000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /create login|new login|\+.*login/i.test(b.textContent || ''))?.click());
  await page.waitForSelector('.rl-modal', { timeout: 8000 });
  await sleep(300);

  const initialLoginRole = await page.evaluate(() => {
    const sel = document.querySelector('.rl-modal select[name="loginRole"]');
    return { val: sel?.value || '', opts: [...(sel?.options || [])].map((o) => ({ v: o.value, t: o.textContent })) };
  });

  await page.select('.rl-modal select[name="loginBranch"]', branchA);
  await sleep(200);
  const roleOptsA = await page.evaluate(() => {
    const sel = document.querySelector('.rl-modal select[name="loginRole"]');
    return [...(sel?.options || [])].map((o) => o.value).filter(Boolean);
  });
  await page.select('.rl-modal select[name="loginRole"]', customRoleName);
  await sleep(150);
  await page.screenshot({ path: path.join(OUT, '05-logins-branchA-roles.png'), fullPage: false });

  await page.select('.rl-modal select[name="loginBranch"]', branchB);
  await sleep(200);
  const roleAfterSwitchB = await page.evaluate(() => {
    const sel = document.querySelector('.rl-modal select[name="loginRole"]');
    return { val: sel?.value || '', opts: [...(sel?.options || [])].map((o) => o.value).filter(Boolean) };
  });
  await page.screenshot({ path: path.join(OUT, '06-logins-branchB-filtered.png'), fullPage: false });

  // Direct API rejection when assigning branchA-restricted role to branchB user
  const badLoginApi = await api('POST', '/api/hr/logins', token, {
    name: 'Invalid Branch Role User',
    username: `badbr_${stamp}`,
    password: 'Password123!',
    branch: branchB,
    accessLevel: customRoleName,
    active: true
  });

  record(
    'TC-RL-05',
    'Login Accounts Role-Branch Filter',
    'Role empty before branch selection, shows branch-valid roles, resets on branch change, and rejects mismatch via API',
    initialLoginRole.val === '' &&
      initialLoginRole.opts.length <= 1 &&
      roleOptsA.includes(customRoleName) &&
      roleOptsA.includes('Super Admin') &&
      !roleAfterSwitchB.opts.includes(customRoleName) &&
      roleAfterSwitchB.val === '' &&
      badLoginApi.status === 400,
    JSON.stringify({ initialLoginRole, roleOptsA, roleAfterSwitchB, badLoginApiStatus: badLoginApi.status, badLoginMsg: badLoginApi.data?.message })
  );

  await page.click('.rl-modal button[aria-label="Close modal"]');
  await sleep(200);

  // -------------------------------------------------------------------------
  // TC-RL-06: Add Employee (/hr/staff/new) -> Login role options filtered by selected branch + API rejection
  // -------------------------------------------------------------------------
  await page.goto(`${FE_URL}/hr/staff/new`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#hr-staff-form', { timeout: 10000 });
  await sleep(400);

  await page.evaluate(() => [...document.querySelectorAll('#hr-staff-form button, .wz-step, [role="tab"]')].find((b) => /portal access/i.test(b.textContent || ''))?.click());
  await sleep(250);
  const staffNoBrRoles = await page.evaluate(() => {
    const sel = document.querySelector('#hr-staff-form select[name="accessLevel"]');
    return [...(sel?.options || [])].map((o) => o.value).filter(Boolean);
  });

  await page.evaluate(() => [...document.querySelectorAll('#hr-staff-form button, .wz-step, [role="tab"]')].find((b) => /employment/i.test(b.textContent || ''))?.click());
  await sleep(200);
  await page.select('#hr-staff-form select[name="branch"]', branchA);
  await sleep(250);
  await page.evaluate(() => [...document.querySelectorAll('#hr-staff-form button, .wz-step, [role="tab"]')].find((b) => /portal access/i.test(b.textContent || ''))?.click());
  await sleep(250);
  const staffBrARoles = await page.evaluate(() => {
    const sel = document.querySelector('#hr-staff-form select[name="accessLevel"]');
    return [...(sel?.options || [])].map((o) => o.value).filter(Boolean);
  });
  await page.select('#hr-staff-form select[name="accessLevel"]', customRoleName);
  await sleep(150);
  await page.screenshot({ path: path.join(OUT, '07-staff-branchA-roles.png'), fullPage: false });

  await page.evaluate(() => [...document.querySelectorAll('#hr-staff-form button, .wz-step, [role="tab"]')].find((b) => /employment/i.test(b.textContent || ''))?.click());
  await sleep(200);
  await page.select('#hr-staff-form select[name="branch"]', branchB);
  await sleep(250);
  await page.evaluate(() => [...document.querySelectorAll('#hr-staff-form button, .wz-step, [role="tab"]')].find((b) => /portal access/i.test(b.textContent || ''))?.click());
  await sleep(250);
  const staffBrBRoles = await page.evaluate(() => {
    const sel = document.querySelector('#hr-staff-form select[name="accessLevel"]');
    return { val: sel?.value || '', opts: [...(sel?.options || [])].map((o) => o.value).filter(Boolean) };
  });

  const badStaffApi = await api('POST', '/api/staff', token, {
    firstName: 'InvalidBrRole',
    branch: branchB,
    joiningDate: '2026-12-06',
    createLogin: true,
    username: `staffbad_${stamp}`,
    password: 'Password123!',
    accessLevel: customRoleName
  });

  record(
    'TC-RL-06',
    'Add Employee Role-Branch Filter',
    'Login role empty without branch, includes branch role for allowed branch, removes & clears on incompatible branch, and rejects mismatch via API',
    staffNoBrRoles.length === 0 &&
      staffBrARoles.includes(customRoleName) &&
      staffBrARoles.includes('Super Admin') &&
      !staffBrBRoles.opts.includes(customRoleName) &&
      staffBrBRoles.val === '' &&
      badStaffApi.status === 400,
    JSON.stringify({ staffNoBrRoles, staffBrARoles, staffBrBRoles, badStaffApiStatus: badStaffApi.status, badStaffMsg: badStaffApi.data?.message })
  );

  record('TC-RL-JS-01', 'Runtime Console Check', 'Zero uncaught pageerrors across Role, Login, and Staff routes', pageErrors.length === 0, pageErrors.join(' | '));

  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ passed, failed, results }, null, 2));
  console.log(`\n================================================`);
  console.log(`ROLES SUPER ADMIN & BRANCH FILTER E2E: ${passed}/${passed + failed} PASSED (${failed} FAILED)`);
  console.log(`================================================\n`);
  if (failed > 0) process.exit(1);
} finally {
  if (createdRoleId) {
    await api('DELETE', `/api/roles/${createdRoleId}`, token).catch(() => {});
  }
  if (tempBranchId) {
    await api('DELETE', `/api/hr/branches/${tempBranchId}`, token).catch(() => {});
  }
  await browser.close();
}
