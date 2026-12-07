import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { authPage, apiLogin } from './helpers/session.mjs';

const FE_URL = process.env.E2E_BASE || 'http://localhost:1234';
const API_URL = process.env.E2E_API || 'http://localhost:5001';
const OUT = path.resolve('test-reports/roles-client-sections-e2e');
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
const roleName = `ClientSec_${stamp}`;
const testUsername = `csec_u_${stamp}`;
const testPw = 'ClientSec#2026';

let createdRoleId = null;
let createdUserId = null;
let createdClientId = null;
let createdClientMongoId = null;
let createdInvoiceId = null;

const adminLogin = await apiLogin('Admin');
const adminToken = adminLogin.token;

// Resolve active branch
const brRes = await api('GET', '/api/hr/branches', adminToken);
const activeBranch = (brRes.data?.data || []).find((b) => b.status === 'Active')?.name || 'Bandra';

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });

try {
  // -------------------------------------------------------------------------
  // Browser 1: Admin session on /hr/roles
  // -------------------------------------------------------------------------
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await authPage(page, { forwardApi: false });
  await page.setViewport({ width: 1440, height: 920 });

  // TC-CS-01: Roles Table CLIENT SECTIONS column & Edit Super Admin 9/9 unlocked + min-1 validation
  await page.goto(`${FE_URL}/hr/roles`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.rl-roles-table', { timeout: 10000 });
  await sleep(400);

  const tc01 = await page.evaluate(() => {
    const ths = [...document.querySelectorAll('.rl-roles-table thead th')].map((th) => th.textContent.trim().toUpperCase());
    const saRow = document.querySelector('.rl-roles-table tbody tr[data-role-name="Super Admin"]');
    const saSecPill = saRow?.querySelector('[data-testid="role-client-sec-count"]')?.textContent?.trim() || '';
    return { ths, saSecPill };
  });

  await page.evaluate(() => {
    const row = document.querySelector('.rl-roles-table tbody tr[data-role-name="Super Admin"]');
    row?.querySelector('button[aria-label*="Edit"], .hr-row-actions button')?.click();
  });
  await page.waitForSelector('.rl-modal', { timeout: 8000 });
  await sleep(250);

  const saModalSecs = await page.evaluate(() => {
    const separatePanels = document.querySelectorAll('.rl-csec-panel').length;
    const inlineEl = document.querySelector('[data-testid="client-sections-inline"]');
    const isInsideMatrix = Boolean(inlineEl && inlineEl.closest('.rl-perm-group__list'));
    const countText = document.querySelector('[data-testid="client-sections-count"]')?.textContent?.trim() || '';
    const hasSelectAll = Boolean(document.querySelector('[data-testid="client-sections-select-all"]'));
    const hasClearAll = Boolean(document.querySelector('[data-testid="client-sections-clear-all"]'));
    const checks = [...document.querySelectorAll('.rl-modal input[data-testid^="client-sec-"]')];
    const allCheckedAndEnabled = checks.length === 9 && checks.every((c) => c.checked && !c.disabled);
    return { separatePanels, isInsideMatrix, countText, hasSelectAll, hasClearAll, checkboxCount: checks.length, allCheckedAndEnabled };
  });

  const inlineElHandle = await page.$('[data-testid="client-sections-inline"]');
  if (inlineElHandle) await inlineElHandle.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await sleep(150);
  await page.screenshot({ path: path.join(OUT, '00-super-admin-client-sections-enabled.png') });

  // Verify Super Admin enforces >= 1 client section validation in UI + Backend API
  await page.click('[data-testid="client-sections-clear-all"]');
  await sleep(150);
  const saClearedCount = await page.$eval('[data-testid="client-sections-count"]', (el) => el.textContent.trim());
  await page.click('[data-testid="save-role-btn"]');
  await sleep(300);
  const saBlockedInUi = await page.evaluate(() => Boolean(document.querySelector('.rl-modal')) && (document.body.textContent || '').includes('Select at least 1 Client header section'));

  const rolesListRes = await api('GET', '/api/roles', adminToken);
  const saRoleObj = (rolesListRes.data?.data || rolesListRes.data || []).find((r) => r.name === 'Super Admin');
  const saApiEmptyRes = saRoleObj
    ? await api('PUT', `/api/roles/${saRoleObj._id}`, adminToken, { allowedClientSections: [] })
    : { status: 0, data: null };

  // Restore All 9 for Super Admin before closing modal
  await page.click('[data-testid="client-sections-select-all"]');
  await sleep(150);
  const saRestoredCount = await page.$eval('[data-testid="client-sections-count"]', (el) => el.textContent.trim());

  record(
    'TC-CS-01',
    'Roles Table & Super Admin Sections',
    'CLIENT SECTIONS shows All 9; Super Admin inline checkboxes & All/Clear are enabled and enforce >= 1 validation in UI + API',
    tc01.ths.includes('CLIENT SECTIONS') &&
      tc01.saSecPill === 'All 9' &&
      saModalSecs.separatePanels === 0 &&
      saModalSecs.isInsideMatrix &&
      saModalSecs.countText === '9 / 9' &&
      saModalSecs.hasSelectAll &&
      saModalSecs.hasClearAll &&
      saModalSecs.allCheckedAndEnabled &&
      saClearedCount === '0 / 9' &&
      saBlockedInUi &&
      saApiEmptyRes.status === 400 &&
      saRestoredCount === '9 / 9',
    JSON.stringify({ tc01, saModalSecs, saClearedCount, saBlockedInUi, saApiStatus: saApiEmptyRes.status, saApiMsg: saApiEmptyRes.data?.message, saRestoredCount })
  );
  await page.click('.rl-modal button[aria-label="Close modal"]');
  await sleep(250);

  // TC-CS-02: Zero defaults (0 / 9) & minimum-1 Client section validation (UI + Backend API)
  await page.click('[data-testid="new-role-btn"]');
  await page.waitForSelector('.rl-modal', { timeout: 8000 });
  await sleep(250);

  const hiddenInitially = await page.evaluate(() => !document.querySelector('[data-testid="client-sections-inline"]'));

  // Toggle Clients View ON -> compact section list appears at 0 / 9; toggling OFF hides it; back ON shows it
  await page.click('[data-page-path="/clients"]');
  await sleep(150);
  const initialModalState = await page.evaluate(() => {
    const countText = document.querySelector('[data-testid="client-sections-count"]')?.textContent?.trim() || '';
    const checked = [...document.querySelectorAll('.rl-modal input[data-testid^="client-sec-"]')].filter((c) => c.checked).length;
    return { countText, checked };
  });
  await page.click('[data-page-path="/clients"]');
  await sleep(150);
  const hiddenWhenNoClients = await page.evaluate(() => !document.querySelector('[data-testid="client-sections-inline"]'));
  await page.click('[data-page-path="/clients"]');
  await sleep(150);
  const visibleWhenClientsOn = await page.evaluate(() => Boolean(document.querySelector('[data-testid="client-sections-inline"]')));

  await page.type('.rl-modal input[name="roleName"]', roleName);
  await page.select('.rl-modal select[name="roleStatus"]', 'Active');
  await page.click('[data-testid="save-role-btn"]');
  await sleep(400);

  const blockedUi = await page.evaluate(() => ({
    modalStillOpen: Boolean(document.querySelector('.rl-modal')),
    toastText: document.body.textContent || ''
  }));
  await page.screenshot({ path: path.join(OUT, '01-role-validation-zero-client-sections.png'), fullPage: false });

  const badRoleApi = await api('POST', '/api/roles', adminToken, {
    name: `${roleName}_ZeroApi`,
    status: 'Active',
    accessScope: 'global',
    branches: ['All Branches'],
    hasFullAccess: false,
    allowedPages: ['/today', '/clients'],
    allowedClientSections: []
  });

  // Role without /clients access saves cleanly with allowedClientSections: []
  const noClientsApi = await api('POST', '/api/roles', adminToken, {
    name: `${roleName}_NoClients`,
    status: 'Active',
    accessScope: 'global',
    branches: ['All Branches'],
    hasFullAccess: false,
    allowedPages: ['/today'],
    allowedClientSections: []
  });
  const noClientsId = noClientsApi.data?.data?._id;
  if (noClientsId) await api('DELETE', `/api/roles/${noClientsId}`, adminToken).catch(() => {});

  record(
    'TC-CS-02',
    'Conditional Display & Min-1 Validation',
    'Compact list hides when Clients unchecked (API allows 0 sections without Clients), shows at 0 / 9 when checked, blocks 0-section submit (UI + API 400)',
    hiddenInitially &&
      initialModalState.countText === '0 / 9' &&
      initialModalState.checked === 0 &&
      hiddenWhenNoClients &&
      visibleWhenClientsOn &&
      blockedUi.modalStillOpen &&
      /at least 1 Client header section/i.test(blockedUi.toastText) &&
      badRoleApi.status === 400 &&
      noClientsApi.status === 201,
    JSON.stringify({ hiddenInitially, initialModalState, hiddenWhenNoClients, visibleWhenClientsOn, blockedUiModalOpen: blockedUi.modalStillOpen, badRoleApiStatus: badRoleApi.status, noClientsStatus: noClientsApi.status, badMsg: badRoleApi.data?.message })
  );

  // Re-enable Edit on /clients (since unchecking View cleared Edit), select Websites & Projects (2 / 9) and save Role
  await page.click('[data-page-edit="/clients"]');
  await page.click('[data-testid="client-sec-Websites"]');
  await page.click('[data-testid="client-sec-Projects"]');
  await sleep(200);
  const twoSecText = await page.evaluate(() => document.querySelector('[data-testid="client-sections-count"]')?.textContent?.trim() || '');
  await page.screenshot({ path: path.join(OUT, '02-role-modal-2-of-9-sections.png'), fullPage: false });

  await page.click('[data-testid="save-role-btn"]');
  await sleep(700);

  const savedTableCheck = await page.evaluate((rn) => {
    const row = document.querySelector(`.rl-roles-table tbody tr[data-role-name="${rn}"]`);
    return {
      modalClosed: !document.querySelector('.rl-modal'),
      countBadge: row?.querySelector('[data-testid="role-client-sec-count"]')?.textContent?.trim() || ''
    };
  }, roleName);

  const rolesList = await api('GET', '/api/roles', adminToken);
  const createdRole = (rolesList.data?.data || []).find((r) => r.name === roleName);
  createdRoleId = createdRole?._id || null;

  record(
    'TC-CS-03',
    'Save Subset Client Sections (2 / 9)',
    'Live counter updates to 2 / 9 inline, saves role, and Roles table shows 2 / 9 badge',
    twoSecText === '2 / 9' &&
      savedTableCheck.modalClosed &&
      savedTableCheck.countBadge === '2 / 9' &&
      Boolean(createdRole) &&
      JSON.stringify(createdRole.allowedClientSections) === JSON.stringify(['Websites', 'Projects']),
    JSON.stringify({ twoSecText, savedTableCheck, savedSections: createdRole?.allowedClientSections })
  );
  await page.close();

  // Seed a Login Account with this restricted role + Client with financial/project/website/credential data
  const loginCreate = await api('POST', '/api/hr/logins', adminToken, {
    name: `CSec User ${stamp}`,
    username: testUsername,
    email: `${testUsername}@example.com`,
    password: testPw,
    branch: activeBranch,
    accessLevel: roleName,
    active: true
  });
  assert.equal(loginCreate.status, 201, `Failed creating login: ${JSON.stringify(loginCreate.data)}`);
  createdUserId = loginCreate.data?.data?._id;

  const clientCreate = await api('POST', '/api/clients', adminToken, {
    company: `CSecClient ${stamp} Pvt Ltd`,
    name: `Lead ${stamp}`,
    email: `lead_${stamp}@csec.test`,
    phone: '9820012345',
    category: 'Enterprise',
    branch: activeBranch,
    status: 'Active',
    website: `https://csec-${stamp}.example.com`,
    city: 'Mumbai',
    accountManager: `AM ${stamp}`
  });
  assert.equal(clientCreate.status, 201, `Failed creating client: ${JSON.stringify(clientCreate.data)}`);
  createdClientMongoId = clientCreate.data?.data?._id;
  createdClientId = clientCreate.data?.data?.clientId || createdClientMongoId;

  // Populate sub-sections on client (project, invoice/payment summary, billing)
  await api('POST', `/api/clients/${createdClientId}/projects`, adminToken, {
    title: `CSec Project ${stamp}`,
    contractValue: 150000,
    totalMilestones: 3,
    milestonesCompleted: 1,
    status: 'In Progress'
  });
  await api('POST', `/api/clients/${createdClientId}/credentials`, adminToken, {
    type: 'AWS Cloud',
    label: 'Secret AWS',
    username: 'vault_user',
    password: 'SecretVaultPassword!'
  });
  await api('PUT', `/api/clients/${createdClientId}/billing`, adminToken, {
    amount: 25000,
    gstMode: 'Without GST',
    gstRate: 0
  });
  // Direct invoice record inside Finance for financialSummary totals
  const invRes = await api('POST', '/api/invoices', adminToken, {
    clientName: clientCreate.data.data.company,
    clientId: createdClientId,
    branch: activeBranch,
    issueDate: '2026-12-06',
    dueDate: '2026-12-20',
    isGst: false,
    gstCategory: 'N/A',
    gstType: 'Exempted',
    status: 'Sent',
    items: [{ description: 'Advisory', qty: 1, price: 50000 }]
  });
  assert.equal(invRes.status, 201, `Failed creating invoice: ${JSON.stringify(invRes.data)}`);
  createdInvoiceId = invRes.data?.data?._id || null;
  if (createdInvoiceId) {
    await api('POST', `/api/invoices/${createdInvoiceId}/payment`, adminToken, {
      amount: 20000,
      mode: 'NEFT',
      date: '2026-12-06',
      reference: `UTR${stamp}`
    });
  }

  // -------------------------------------------------------------------------
  // Browser 2: Log in as restricted user (2 / 9 Client Sections)
  // -------------------------------------------------------------------------
  const userLogin = await api('POST', '/api/auth/login', null, { username: testUsername, password: testPw });
  assert.equal(userLogin.status, 200, `User login failed: ${JSON.stringify(userLogin.data)}`);
  const uTok = userLogin.data.token;
  const uUser = userLogin.data.user;

  const uPage = await browser.newPage();
  const uErrors = [];
  uPage.on('pageerror', (e) => uErrors.push(e.message));
  await uPage.evaluateOnNewDocument((tok, user) => {
    const exp = Date.now() + 24 * 60 * 60 * 1000;
    sessionStorage.setItem('tessly:jwt', tok);
    sessionStorage.setItem('tessly:token', tok);
    sessionStorage.setItem('tessly:authKey', tok);
    sessionStorage.setItem('tessly:tokenExp', String(exp));
    sessionStorage.setItem('tessly:role', user.role || '');
    sessionStorage.setItem('tessly:allowedPages', JSON.stringify(user.allowedPages || []));
    sessionStorage.setItem('tessly:me', String(user.id || ''));
    sessionStorage.setItem('tessly:rbac', JSON.stringify(user));
  }, uTok, uUser);
  await uPage.setViewport({ width: 1440, height: 920 });

  // TC-CS-04: Client Directory KPIs & Table Restricted Values
  await uPage.goto(`${FE_URL}/clients`, { waitUntil: 'networkidle0' });
  await sleep(500);
  const dirCheck = await uPage.evaluate((comp) => {
    const billedKpi = [...document.querySelectorAll('.kpi')].find((k) => /Portfolio Gross Billed/i.test(k.textContent || ''));
    const row = [...document.querySelectorAll('tbody tr')].find((tr) => (tr.textContent || '').includes(comp));
    return {
      loginAllowedSections: window.getClientSections ? window.getClientSections() : null,
      billedKpiText: billedKpi?.textContent?.trim() || '',
      rowText: row?.textContent?.trim() || ''
    };
  }, `CSecClient ${stamp}`);
  await uPage.screenshot({ path: path.join(OUT, '03-client-directory-restricted-kpis.png'), fullPage: false });

  record(
    'TC-CS-04',
    'Client Directory KPI Restriction',
    'Auth session carries 2/9 Client sections and Client Directory masks Billed/Due as Restricted',
    JSON.stringify(uUser.allowedClientSections) === JSON.stringify(['Websites', 'Projects']) &&
      /Restricted/i.test(dirCheck.billedKpiText) &&
      /Restricted/i.test(dirCheck.rowText),
    JSON.stringify(dirCheck)
  );

  // TC-CS-05: Client 360 Header Tabs (Only Websites & Projects) & Financial KPI Count Restrictions
  await uPage.goto(`${FE_URL}/clients/c/${createdClientId}`, { waitUntil: 'networkidle0' });
  await sleep(600);

  const c360Check = await uPage.evaluate(() => {
    const tabs = [...document.querySelectorAll('[role="tablist"] button[data-client-tab]')].map((b) => b.getAttribute('data-client-tab'));
    const activeTab = document.querySelector('[role="tablist"] button[data-client-tab].is-active')?.getAttribute('data-client-tab') || '';
    const invKpi = document.querySelector('[data-kpi-section="Invoices"]')?.textContent?.trim() || '';
    const payKpi = document.querySelector('[data-kpi-section="Payments"]')?.textContent?.trim() || '';
    const dueKpi = document.querySelector('[data-kpi-section="BalanceDue"]')?.textContent?.trim() || '';
    const genKpi = document.querySelector('[data-kpi-section="General"]')?.textContent?.trim() || '';
    const secPill = document.querySelector('[data-testid="client-sections-access-pill"]')?.textContent?.trim() || '';
    return { tabs, activeTab, invKpi, payKpi, dueKpi, genKpi, secPill, hasSecCount: /2\s*\/\s*9\s*sections/i.test(secPill) };
  });
  await uPage.screenshot({ path: path.join(OUT, '04-client-360-restricted-tabs-and-kpis.png'), fullPage: false });

  record(
    'TC-CS-05',
    'Client 360 Header Tabs & KPI Masking',
    'Shows only [Websites, Projects] tabs, selects Websites first, and masks restricted KPI totals',
    JSON.stringify(c360Check.tabs) === JSON.stringify(['Websites', 'Projects']) &&
      c360Check.activeTab === 'Websites' &&
      c360Check.hasSecCount &&
      /Restricted/i.test(c360Check.invKpi) &&
      /Restricted/i.test(c360Check.payKpi) &&
      /Restricted/i.test(c360Check.dueKpi) &&
      /Restricted/i.test(c360Check.genKpi),
    JSON.stringify(c360Check)
  );

  // TC-CS-06: Backend API Section Enforcement (200 on allowed, 403 CLIENT_SECTION_RESTRICTED on denied, null KPIs on GET /:id)
  const [getMain, listWeb, listProj, listCred, listInv, listPay, getBill, postDoc] = await Promise.all([
    api('GET', `/api/clients/${createdClientId}`, uTok),
    api('GET', `/api/clients/${createdClientId}/lists/websites`, uTok),
    api('GET', `/api/clients/${createdClientId}/lists/projects`, uTok),
    api('GET', `/api/clients/${createdClientId}/lists/credentials`, uTok),
    api('GET', `/api/clients/${createdClientId}/lists/invoices`, uTok),
    api('GET', `/api/clients/${createdClientId}/lists/payments`, uTok),
    api('GET', `/api/clients/${createdClientId}/billing`, uTok),
    api('POST', `/api/clients/${createdClientId}/documents`, uTok, { name: 'ForbiddenDoc' })
  ]);

  const cd = getMain.data?.data || {};
  record(
    'TC-CS-06',
    'Backend API Client Section Restrictions',
    'Permitted sections return 200 & data; restricted sections return 403 CLIENT_SECTION_RESTRICTED and stripped/null KPIs on GET /:id',
    getMain.status === 200 &&
      (cd.websites || []).length >= 1 &&
      (cd.projects || []).length >= 1 &&
      (cd.credentials || []).length === 0 &&
      (cd.invoices || []).length === 0 &&
      cd.financialSummary?.totalBilled === null &&
      cd.financialSummary?.totalPaid === null &&
      cd.financialSummary?.totalOutstanding === null &&
      listWeb.status === 200 &&
      listProj.status === 200 &&
      listCred.status === 403 && listCred.data?.code === 'CLIENT_SECTION_RESTRICTED' &&
      listInv.status === 403 && listInv.data?.code === 'CLIENT_SECTION_RESTRICTED' &&
      listPay.status === 403 && listPay.data?.code === 'CLIENT_SECTION_RESTRICTED' &&
      getBill.status === 403 && getBill.data?.code === 'CLIENT_SECTION_RESTRICTED' &&
      postDoc.status === 403 && postDoc.data?.code === 'CLIENT_SECTION_RESTRICTED',
    JSON.stringify({
      mainStatus: getMain.status,
      webLen: cd.websites?.length,
      projLen: cd.projects?.length,
      credLen: cd.credentials?.length,
      fin: cd.financialSummary,
      statuses: { listWeb: listWeb.status, listProj: listProj.status, listCred: listCred.status, listInv: listInv.status, listPay: listPay.status, getBill: getBill.status, postDoc: postDoc.status }
    })
  );

  // TC-CS-07: Expand Role to 4 / 9 (+ Invoices, Payments) -> unlocks tabs, KPIs & APIs immediately
  const updRole = await api('PUT', `/api/roles/${createdRoleId}`, adminToken, {
    allowedClientSections: ['Websites', 'Projects', 'Invoices', 'Payments']
  });
  assert.equal(updRole.status, 200, `Role update failed: ${JSON.stringify(updRole.data)}`);

  // Re-verify /api/auth/verify & reload Client 360 as user
  await uPage.reload({ waitUntil: 'networkidle0' });
  await uPage.waitForFunction(() => /50,000/.test(document.querySelector('[data-kpi-section="Invoices"]')?.textContent || ''), { timeout: 6000 });
  await sleep(250);

  const unlockedCheck = await uPage.evaluate(() => {
    const tabs = [...document.querySelectorAll('[role="tablist"] button[data-client-tab]')].map((b) => b.getAttribute('data-client-tab'));
    const invKpi = document.querySelector('[data-kpi-section="Invoices"]')?.textContent?.trim() || '';
    const payKpi = document.querySelector('[data-kpi-section="Payments"]')?.textContent?.trim() || '';
    const dueKpi = document.querySelector('[data-kpi-section="BalanceDue"]')?.textContent?.trim() || '';
    const genKpi = document.querySelector('[data-kpi-section="General"]')?.textContent?.trim() || '';
    const secPill = document.querySelector('[data-testid="client-sections-access-pill"]')?.textContent?.trim() || '';
    return { tabs, invKpi, payKpi, dueKpi, genKpi, secPill, hasSecCount: /4\s*\/\s*9\s*sections/i.test(secPill) };
  });
  await uPage.screenshot({ path: path.join(OUT, '05-client-360-4-of-9-unlocked.png'), fullPage: false });
  const invAfter = await api('GET', `/api/clients/${createdClientId}/lists/invoices`, uTok);

  record(
    'TC-CS-07',
    'Dynamic Role Expansion (4 / 9)',
    'Expanding role to [Websites, Projects, Invoices, Payments] unlocks tabs, live INR KPIs & /lists/invoices (200)',
    JSON.stringify(unlockedCheck.tabs) === JSON.stringify(['Websites', 'Projects', 'Invoices', 'Payments']) &&
      unlockedCheck.hasSecCount &&
      !/Restricted/i.test(unlockedCheck.invKpi) &&
      /50,000/.test(unlockedCheck.invKpi) &&
      /20,000/.test(unlockedCheck.payKpi) &&
      /30,000/.test(unlockedCheck.dueKpi) &&
      /Restricted/i.test(unlockedCheck.genKpi) &&
      invAfter.status === 200,
    JSON.stringify({ unlockedCheck, invAfterStatus: invAfter.status })
  );

  record('TC-CS-JS-01', 'Runtime Console Check', 'Zero uncaught pageerrors during Roles & Client Section testing', pageErrors.length === 0 && uErrors.length === 0, [...pageErrors, ...uErrors].join(' | '));
  await uPage.close();

  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ passed, failed, results }, null, 2));
  console.log(`\n================================================`);
  console.log(`ROLES CLIENT HEADER SECTIONS E2E: ${passed}/${passed + failed} PASSED (${failed} FAILED)`);
  console.log(`================================================\n`);
  if (failed > 0) process.exitCode = 1;
} finally {
  if (createdInvoiceId) await api('DELETE', `/api/invoices/${createdInvoiceId}`, adminToken).catch(() => {});
  if (createdUserId) await api('DELETE', `/api/hr/logins/${createdUserId}`, adminToken).catch(() => {});
  if (createdClientMongoId) await api('DELETE', `/api/clients/${createdClientMongoId}`, adminToken).catch(() => {});
  if (createdRoleId) await api('DELETE', `/api/roles/${createdRoleId}`, adminToken).catch(() => {});
  await browser.close();
}
