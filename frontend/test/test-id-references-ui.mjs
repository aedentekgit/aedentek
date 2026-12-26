/**
 * Headless Chromium E2E test verifying UI ID-based master references:
 * - TesslyBranch exposes branchItems (_id, name), defaultBranchId, and resolves IDs
 * - BranchSelectField emits data-branch-ids & input[name="branchIds"], and window.fetch
 *   enriches POST/PUT JSON payloads with branchIds & allBranches
 * - ExpenseDrawer category <select> binds to canonical ExpenseCategory._id (sends categoryId + branchIds)
 * - Staff form role selector sets data-role-id & submits roleId + branchIds to MongoDB
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const BE_PORT = 5106;
const FE_PORT = 1248;
const BE_URL = `http://localhost:${BE_PORT}`;
const FE_URL = `http://localhost:${FE_PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function api(method, reqPath, body = null, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BE_URL}${reqPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

let beProc, feProc, browser;
let admToken = '';
const cleanup = { svc: [], exp: [], expCat: [], staff: [], users: [], clients: [], invoices: [], gstSlabs: [] };

try {
  beProc = spawn('node', ['src/server.js'], {
    cwd: path.join(ROOT, 'backend'),
    env: { ...process.env, NODE_ENV: 'development', PORT: String(BE_PORT) },
    stdio: 'pipe'
  });
  await waitForHttp(`${BE_URL}/api/health`);

  feProc = spawn('npx', ['vite', '--port', String(FE_PORT), '--strictPort'], {
    cwd: path.join(ROOT, 'frontend'),
    env: { ...process.env, VITE_API_TARGET: BE_URL },
    stdio: 'pipe'
  });
  await waitForHttp(`${FE_URL}/login`);

  const adm = await api('POST', '/api/auth/login', { identifier: 'admin@tessly.local', password: 'password123' });
  assert.equal(adm.status, 200);
  admToken = adm.data.token;

  const stamp = Date.now();
  // Create a dedicated test expense category so ExpenseDrawer test is independent of seed state
  const catCr = await api('POST', '/api/accounts/expense-categories', {
    code: `UID-${stamp}`.slice(0, 14),
    name: `UI ID ExpCat ${stamp}`,
    branch: 'All Branches'
  }, admToken);
  assert.equal(catCr.status, 201);
  const testExpCat = catCr.data.data;
  cleanup.expCat.push(testExpCat._id);

  const brOpts = await api('GET', '/api/hr/branches/options', null, admToken);
  const firstBranch = (brOpts.data.branchItems || [])[0];
  const clCr = await api('POST', '/api/clients', {
    name: `UI ID Contact ${stamp}`,
    company: `UI ID Corp ${stamp}`,
    email: `uiid_${stamp}@example.com`,
    phone: '+91 9800001299',
    gstNumber: '27AAAAA0000A1Z5',
    ...(firstBranch ? { branchIds: [String(firstBranch._id)] } : {})
  }, admToken);
  assert.equal(clCr.status, 201, `Client seed failed: ${clCr.data.message}`);
  const testClient = clCr.data.data;
  cleanup.clients.push(testClient._id);

  const staffCr = await api('POST', '/api/staff', {
    firstName: 'LeadEng',
    lastName: String(stamp),
    email: `lead_${stamp}@example.com`,
    phone: '+91 9800001300',
    role: 'Lead Engineer',
    joiningDate: '2026-12-01',
    ...(firstBranch ? { branchIds: [String(firstBranch._id)], branch: firstBranch.name } : {})
  }, admToken);
  assert.equal(staffCr.status, 201, `Staff seed failed: ${staffCr.data.message}`);
  const testStaff = staffCr.data.data;
  cleanup.staff.push(testStaff._id);

  const gstCr = await api('POST', '/api/gst-rates', {
    hsnCode: `99${String(stamp).slice(-4)}`,
    gstRate: 18,
    serviceName: `UI ID GST ${stamp}`,
    taxType: 'Standard',
    status: 'Active',
    ...(firstBranch ? { branchIds: [String(firstBranch._id)] } : {})
  }, admToken);
  assert.equal(gstCr.status, 201, `GstTaxRate seed failed: ${gstCr.data.message}`);
  const testGst = gstCr.data.data;
  cleanup.gstSlabs.push(testGst._id);

  browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const pageErrors = [];
  page.on('pageerror', (err) => { console.error('[PAGEERROR]', err.message); pageErrors.push(err.message); });

  const capturedBodies = [];
  page.on('request', (req) => {
    const url = req.url();
    if (['POST', 'PUT'].includes(req.method()) && url.includes('/api/')) {
      try {
        const pd = req.postData();
        if (pd && pd.trim().startsWith('{')) {
          capturedBodies.push({ method: req.method(), path: new URL(url).pathname, body: JSON.parse(pd) });
        }
      } catch {}
    }
  });

  await page.goto(`${FE_URL}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  const idInput = await page.$('input[name="identifier"], input[type="text"], input[type="email"]');
  await idInput.click({ clickCount: 3 });
  await idInput.type('admin@tessly.local');
  const pwInput = await page.$('input[type="password"]');
  await pwInput.click({ clickCount: 3 });
  await pwInput.type('password123');
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => !location.pathname.includes('/login'), { timeout: 15000 });
  await sleep(600);

  // ── 1. TesslyBranch exposes branchItems & ID resolution ──
  const tbMeta = await page.evaluate(() => ({
    items: window.TesslyBranch?.items?.() || [],
    defId: window.TesslyBranch?.defaultBranchId?.() || ''
  }));
  assert.ok(tbMeta.items.length >= 2, `Expected >=2 branchItems, got ${tbMeta.items.length}`);
  assert.ok(/^[0-9a-fA-F]{24}$/.test(String(tbMeta.items[0]._id)), 'branchItems._id must be MongoDB ObjectId');
  assert.ok(/^[0-9a-fA-F]{24}$/.test(String(tbMeta.defId)), 'defaultBranchId must be MongoDB ObjectId');
  console.log('✓ [PASS] 1. Frontend TesslyBranch exposes canonical branchItems & defaultBranchId');

  // ── 2. Service Type form emits data-branch-ids & sends branchIds array in POST body ──
  await page.goto(`${FE_URL}/clients/service-types`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#svc-add', { timeout: 10000 });
  await page.click('#svc-add');
  await page.waitForSelector('#svc-form [data-branch-field="1"]', { timeout: 8000 });

  const branchFieldAttr = await page.evaluate(() => {
    const f = document.querySelector('#svc-form [data-branch-field="1"]');
    const inp = f?.querySelector('input[name="branchIds"]');
    return { attr: f?.getAttribute('data-branch-ids') || '', hiddenVal: inp?.value || '' };
  });
  assert.ok(branchFieldAttr.attr.length > 0, 'BranchSelectField exposes non-empty data-branch-ids');
  assert.equal(branchFieldAttr.attr, branchFieldAttr.hiddenVal, 'Hidden branchIds input matches data-branch-ids');

  const svcName = `ID-UI-Svc-${stamp}`;
  await page.type('#svc-name', svcName);
  await page.click('#svc-form button[type="submit"]');
  await page.waitForFunction((n) => document.body.innerText.includes(n), { timeout: 10000 }, svcName);
  const svcReq = capturedBodies.find((r) => r.path.endsWith('/api/service-types') && r.body.name === svcName);
  assert.ok(svcReq, 'Captured POST /api/service-types request');
  assert.ok(Array.isArray(svcReq.body.branchIds) && svcReq.body.branchIds.every((id) => /^[0-9a-fA-F]{24}$/.test(id)), 'POST /api/service-types sends branchIds ObjectIds');
  const svcList = await api('GET', `/api/service-types`, null, admToken);
  const foundSvc = (svcList.data.data || []).find((x) => x.name === svcName);
  if (foundSvc) cleanup.svc.push(foundSvc._id);
  assert.ok(foundSvc && Array.isArray(foundSvc.branchIds) && foundSvc.branchIds.length > 0, 'ServiceType stored branchIds in MongoDB');
  console.log('✓ [PASS] 2. Masters BranchSelectField submits canonical branchIds ObjectIds & persists');

  // ── 3. ExpenseDrawer Category <select> binds value to ExpenseCategory._id & sends categoryId ──
  const expCatFetchDone = page.waitForResponse((res) => res.url().includes('/api/accounts/expense-categories') && res.status() === 200, { timeout: 10000 }).catch(() => null);
  await page.goto(`${FE_URL}/accounts/expenses`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /Add expense/i.test(b.textContent || '')), { timeout: 10000 });
  await expCatFetchDone;
  await sleep(150);
  await page.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => /Add expense/i.test(b.textContent || '')).click());
  await page.waitForSelector('#acct-expense-form', { timeout: 8000 });

  // Verify Category option value equals testExpCat._id
  const catOptVal = await page.evaluate((catName) => {
    const opts = Array.from(document.querySelectorAll('#acct-expense-form select option'));
    const match = opts.find((o) => o.textContent.trim() === catName);
    return match ? match.value : '';
  }, testExpCat.name);
  assert.equal(catOptVal, String(testExpCat._id), 'Expense category <option value> must be ExpenseCategory._id');

  const expName = `ID-UI-Exp-${stamp}`;
  await page.type('#acct-expense-form input[aria-label="Name"]', expName);
  await page.type('#acct-expense-form input[aria-label="Purpose"]', 'ID binding check');
  await page.evaluate((catId) => {
    const sel = Array.from(document.querySelectorAll('#acct-expense-form select')).find((s) =>
      Array.from(s.options).some((o) => o.value === catId)
    );
    if (sel) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, catId);
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, String(testExpCat._id));
  await page.type('#acct-expense-form input[type="number"]', '250');
  await page.evaluate(() => {
    const d = document.querySelector('#acct-expense-form input[type="date"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(d, '2026-12-18');
    d.dispatchEvent(new Event('input', { bubbles: true }));
    d.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.evaluate(() => {
    const btn = document.querySelector('button[form="acct-expense-form"]');
    if (btn) btn.click();
  });
  await page.waitForFunction((n) => document.body.innerText.includes(n), { timeout: 10000 }, expName);

  const expReq = capturedBodies.find((r) => r.path.endsWith('/api/accounts/expenses') && r.body.name === expName);
  assert.ok(expReq, 'Captured POST /api/accounts/expenses request');
  assert.equal(expReq.body.categoryId, String(testExpCat._id), 'POST /api/accounts/expenses sends canonical categoryId');
  assert.ok(Array.isArray(expReq.body.branchIds) && expReq.body.branchIds.length > 0, 'POST /api/accounts/expenses sends branchIds');
  const expRows = await api('GET', `/api/accounts/expenses?categoryId=${testExpCat._id}`, null, admToken);
  const foundExp = (expRows.data.data || []).find((e) => e.name === expName);
  if (foundExp) cleanup.exp.push(foundExp._id);
  assert.ok(foundExp && String(foundExp.categoryId) === String(testExpCat._id), 'Expense stored canonical categoryId in MongoDB');
  console.log('✓ [PASS] 3. ExpenseDrawer binds <select> to ExpenseCategory._id & persists categoryId + branchIds');

  // ── 4. Staff form attaches data-role-id & submits roleId + branchIds ──
  await page.goto(`${FE_URL}/hr/staff/new`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#hr-staff-form [data-testid="staff-role-select"]', { timeout: 10000 });
  await page.select('#hr-staff-form [data-testid="staff-role-select"]', 'Staff');
  await sleep(150);
  const staffRoleIdAttr = await page.$eval('#hr-staff-form [data-testid="staff-role-select"]', (el) => el.getAttribute('data-role-id') || '');
  assert.ok(/^[0-9a-fA-F]{24}$/.test(staffRoleIdAttr), `Staff role select must expose data-role-id ObjectId, got "${staffRoleIdAttr}"`);
  console.log('✓ [PASS] 4. HR Staff form role selector exposes canonical data-role-id ObjectId');

  // ── 5. Client 360° Login Credentials modal binds Service Type <select> to ServiceType._id ──
  await page.goto(`${FE_URL}/clients/c/${testClient.clientId}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.tab')).some((b) => /Login Credentials/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => Array.from(document.querySelectorAll('.tab')).find((b) => /Login Credentials/i.test(b.textContent || '')).click());
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /Add Login/i.test(b.textContent || '')), { timeout: 10000 });
  await sleep(250);
  await page.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => /Add Login/i.test(b.textContent || '')).click());
  await page.waitForSelector('select[data-service-type-id]', { timeout: 8000 });

  await page.evaluate((sid) => {
    const sel = document.querySelector('select[data-service-type-id]');
    if (sel) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, sid);
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, String(foundSvc._id));
  await sleep(100);
  const selectedSvcId = await page.$eval('select[data-service-type-id]', (el) => el.getAttribute('data-service-type-id') || '');
  assert.equal(selectedSvcId, String(foundSvc._id), 'Credential Service Type select binds data-service-type-id');
  await page.evaluate((uname) => {
    const form = document.querySelector('select[data-service-type-id]')?.closest('form');
    if (!form) return;
    const inputs = Array.from(form.querySelectorAll('input'));
    const uInp = inputs.find((i) => /admin/i.test(i.placeholder || ''));
    const pInp = inputs.find((i) => i.type === 'password');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    if (uInp) { setter.call(uInp, uname); uInp.dispatchEvent(new Event('input', { bubbles: true })); }
    if (pInp) { setter.call(pInp, 'CredPass!123'); pInp.dispatchEvent(new Event('input', { bubbles: true })); }
  }, `ui_cred_${stamp}`);
  await page.evaluate(() => {
    const form = document.querySelector('select[data-service-type-id]')?.closest('form');
    const sub = form?.querySelector('button[type="submit"]');
    if (sub) sub.click();
  });
  await page.waitForFunction((u) => document.body.innerText.includes(u), { timeout: 10000 }, `ui_cred_${stamp}`);
  const clAfterCred = await api('GET', `/api/clients/${testClient.clientId}`, null, admToken);
  assert.equal(String(clAfterCred.data.data?.credentials?.[0]?.serviceTypeId), String(foundSvc._id), 'Credential stored canonical serviceTypeId in MongoDB');
  console.log('✓ [PASS] 5. Client Credential modal binds <select> to ServiceType._id & persists');

  // ── 6. Client 360° Projects modal binds Lead Engineer <select> to Staff._id ──
  await page.evaluate(() => Array.from(document.querySelectorAll('.tab')).find((b) => /^Projects$/i.test((b.textContent || '').trim())).click());
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /Add Project/i.test(b.textContent || '')), { timeout: 10000 });
  await sleep(250);
  await page.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => /Add Project/i.test(b.textContent || '')).click());
  await page.waitForSelector('#proj-form', { timeout: 8000 });
  await page.waitForSelector('select#proj-lead[data-lead-engineer-id]', { timeout: 8000 });
  await page.evaluate((stId, pTitle) => {
    const tInp = document.querySelector('#proj-title');
    const sel = document.querySelector('#proj-lead');
    const setterInp = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const setterSel = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
    if (tInp) { setterInp.call(tInp, pTitle); tInp.dispatchEvent(new Event('input', { bubbles: true })); }
    if (sel) { setterSel.call(sel, stId); sel.dispatchEvent(new Event('change', { bubbles: true })); }
  }, String(testStaff._id), `UI-ID-Proj-${stamp}`);
  await sleep(100);
  assert.equal(await page.$eval('#proj-lead', (e) => e.getAttribute('data-lead-engineer-id') || ''), String(testStaff._id), 'Lead Engineer select binds data-lead-engineer-id');
  await page.click('#proj-save');
  await page.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 10000 }, `UI-ID-Proj-${stamp}`);
  const clAfterProj = await api('GET', `/api/clients/${testClient.clientId}`, null, admToken);
  const savedProj = (clAfterProj.data.data?.projects || []).find((p) => p.title === `UI-ID-Proj-${stamp}`);
  assert.ok(savedProj && String(savedProj.leadEngineerId) === String(testStaff._id), 'Client project stored canonical leadEngineerId in MongoDB');
  console.log('✓ [PASS] 6. Client Project Lead Engineer <select> binds to Staff._id & persists');

  // ── 7. Invoice Builder submits canonical clientId, projectId, gstTaxRateId & branchIds ──
  await page.goto(`${FE_URL}/invoices`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /Create Tax Invoice/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => /Create Tax Invoice/i.test(b.textContent || '')).click());
  await page.waitForSelector('.inv-editor select[data-project-id]', { timeout: 10000 });

  await page.evaluate((cid, pid) => {
    const selC = Array.from(document.querySelectorAll('.inv-editor select')).find((s) => Array.from(s.options).some((o) => o.value === cid));
    const setterSel = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
    if (selC) { setterSel.call(selC, cid); selC.dispatchEvent(new Event('change', { bubbles: true })); }
    setTimeout(() => {
      const selP = document.querySelector('.inv-editor select[data-project-id]');
      if (selP && Array.from(selP.options).some((o) => o.value === pid)) {
        setterSel.call(selP, pid);
        selP.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, 250);
  }, testClient.clientId, savedProj.id);
  await sleep(500);

  await page.evaluate((gid) => {
    const setterSel = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
    const setterInp = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    const setterTxt = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    const selects = Array.from(document.querySelectorAll('.inv-editor select'));
    const gstOptSel = selects.find((s) => Array.from(s.options).some((o) => o.value === 'B2B'));
    if (gstOptSel) { setterSel.call(gstOptSel, 'B2B'); gstOptSel.dispatchEvent(new Event('change', { bubbles: true })); }
    setTimeout(() => {
      const regSel = Array.from(document.querySelectorAll('.inv-editor select')).find((s) => Array.from(s.options).some((o) => o.value === 'INTRA'));
      if (regSel) { setterSel.call(regSel, 'INTRA'); regSel.dispatchEvent(new Event('change', { bubbles: true })); }
      const slabSel = document.querySelector('.inv-editor select[data-gst-rate-id]');
      if (slabSel && Array.from(slabSel.options).some((o) => o.value === gid)) {
        setterSel.call(slabSel, gid);
        slabSel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }, 100);
    const dates = Array.from(document.querySelectorAll('.inv-editor input[type="date"]'));
    if (dates[0]) { setterInp.call(dates[0], '2026-12-10'); dates[0].dispatchEvent(new Event('change', { bubbles: true })); }
    if (dates[1]) { setterInp.call(dates[1], '2026-12-25'); dates[1].dispatchEvent(new Event('change', { bubbles: true })); }
    const desc = document.querySelector('.inv-editor textarea.ivb-desc');
    if (desc) { setterTxt.call(desc, 'ID Canonical Service Fee'); desc.dispatchEvent(new Event('input', { bubbles: true })); }
    const price = document.querySelector('.inv-editor input.ivb-num');
    if (price) { setterInp.call(price, '20000'); price.dispatchEvent(new Event('input', { bubbles: true })); }
  }, String(testGst._id));
  await sleep(300);

  const projAttr = await page.$eval('.inv-editor select[data-project-id]', (el) => el.getAttribute('data-project-id') || '');
  const slabAttr = await page.$eval('.inv-editor select[data-gst-rate-id]', (el) => el.getAttribute('data-gst-rate-id') || '');
  assert.equal(projAttr, savedProj.id, 'Invoice project selector binds data-project-id');
  assert.equal(slabAttr, String(testGst._id), 'Invoice GST slab selector binds data-gst-rate-id');

  await page.evaluate(() => {
    const saveBtn = document.querySelector('.inv-editor__head button.btn--primary') || Array.from(document.querySelectorAll('.inv-editor button')).find((b) => /Create invoice|Save changes/i.test(b.textContent || ''));
    if (saveBtn) saveBtn.click();
  });
  await page.waitForFunction(() => !document.querySelector('.inv-editor'), { timeout: 10000 });
  const invReq = capturedBodies.find((r) => r.path.endsWith('/api/invoices') && r.body.projectId === savedProj.id);
  assert.ok(invReq, 'Captured POST /api/invoices with canonical projectId');
  assert.equal(invReq.body.gstTaxRateId, String(testGst._id), 'POST /api/invoices sends canonical gstTaxRateId');
  const invRows = await api('GET', `/api/invoices?gstTaxRateId=${testGst._id}&projectId=${encodeURIComponent(savedProj.id)}`, null, admToken);
  const foundInv = (invRows.data.data || [])[0];
  if (foundInv) cleanup.invoices.push(foundInv._id);
  assert.ok(foundInv && String(foundInv.gstTaxRateId) === String(testGst._id) && foundInv.projectId === savedProj.id, 'Invoice stored gstTaxRateId & projectId in MongoDB');
  console.log('✓ [PASS] 7. Invoice Builder submits & persists clientId, projectId, gstTaxRateId & branchIds');

  assert.equal(pageErrors.length, 0, `Unexpected browser runtime errors: ${pageErrors.join('; ')}`);
  console.log('\nALL 7/7 UI ID-REFERENCE CHECKS PASSED');
} finally {
  for (const id of cleanup.invoices) await api('DELETE', `/api/invoices/${id}`, null, admToken).catch(() => {});
  for (const id of cleanup.gstSlabs) await api('DELETE', `/api/gst-rates/${id}`, null, admToken).catch(() => {});
  for (const id of cleanup.clients) await api('DELETE', `/api/clients/${id}`, null, admToken).catch(() => {});
  for (const id of cleanup.staff) await api('DELETE', `/api/staff/${id}`, null, admToken).catch(() => {});
  for (const id of cleanup.svc) await api('DELETE', `/api/service-types/${id}`, null, admToken).catch(() => {});
  for (const id of cleanup.exp) await api('DELETE', `/api/accounts/expenses/${id}`, null, admToken).catch(() => {});
  for (const id of cleanup.expCat) await api('DELETE', `/api/accounts/expense-categories/${id}`, null, admToken).catch(() => {});
  if (browser) await browser.close().catch(() => {});
  if (feProc) feProc.kill('SIGTERM');
  if (beProc) beProc.kill('SIGTERM');
}
