/**
 * Headless Chromium E2E test verifying that whichever Branch is set as Default
 * automatically populates and displays on EVERY new form across the entire CRM,
 * updates dynamically when Default changes, preserves saved branches on Edit,
 * and respects manual chip clearing.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const BE_PORT = 5103;
const FE_PORT = 1245;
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

async function spaGo(page, routePath) {
  await page.evaluate((p) => {
    if (window.__navigate) window.__navigate(p);
    else { history.pushState(null, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }
  }, routePath);
}

async function readBranchValue(page, containerSel = 'body') {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel) || document;
    const ms = root.querySelector('.tl-branch-ms');
    if (!ms) return null;
    return {
      val: ms.getAttribute('data-branch-value') || '',
      hidden: ms.querySelector('input[type="hidden"]')?.value || '',
      chips: Array.from(ms.querySelectorAll('.tl-branch-ms__chip')).map((c) => c.textContent.replace('×', '').trim())
    };
  }, containerSel);
}

async function assertShowsDefault(page, expectedBranch, label, containerSel = 'body') {
  try {
    await page.waitForFunction(
      (sel, exp) => {
        const root = document.querySelector(sel) || document;
        const ms = root.querySelector('.tl-branch-ms');
        return ms && (ms.getAttribute('data-branch-value') || '').trim() === exp;
      },
      { timeout: 10000 },
      containerSel,
      expectedBranch
    );
  } catch (err) {
    const actual = await readBranchValue(page, containerSel);
    throw new Error(`${label}: expected "${expectedBranch}", actual=${JSON.stringify(actual)} (${err.message})`);
  }
  const res = await readBranchValue(page, containerSel);
  assert.ok(res, `${label}: missing .tl-branch-ms`);
  assert.equal(res.val, expectedBranch, `${label}: expected val "${expectedBranch}", got "${res.val}"`);
  assert.equal(res.hidden, expectedBranch, `${label}: expected hidden "${expectedBranch}", got "${res.hidden}"`);
  assert.deepEqual(res.chips, [expectedBranch], `${label}: expected chip [${expectedBranch}], got ${JSON.stringify(res.chips)}`);
}

let beProc, feProc, browser;
let admToken = '';
let origDefaultId = null;
const cleanupSvc = [];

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

  const brRes = await api('GET', '/api/hr/branches?status=Active', null, admToken);
  const activeList = (brRes.data.data || []).filter((b) => b.status === 'Active');
  assert.ok(activeList.length >= 2, `Need >= 2 active branches, got ${activeList.length}`);
  const curDef = activeList.find((b) => b.isDefault) || activeList[0];
  origDefaultId = String(curDef._id);

  // Pick two distinct branches to verify switching default propagates globally
  const br1 = activeList[0];
  const br2 = activeList[1];

  // Start with br1 as default
  const set1Res = await api('PUT', `/api/hr/branches/${br1._id}/default`, {}, admToken);
  assert.equal(set1Res.status, 200, `Failed to set ${br1.name} as default: ${JSON.stringify(set1Res.data)}`);
  const optCheck = await api('GET', '/api/hr/branches/options', null, admToken);
  assert.equal(optCheck.data.defaultBranch, br1.name, `API defaultBranch mismatch after PUT: ${JSON.stringify(optCheck.data)}`);

  browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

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

  // Verify default branch is br1.name across ALL modules' new forms:
  // 1. Service Type Master (+ Add Service Type modal) & save non-default record for later Edit check
  await spaGo(page, '/clients/service-types');
  await page.waitForSelector('#svc-add', { timeout: 10000 });
  await page.click('#svc-add');
  await page.waitForSelector('#svc-form', { timeout: 5000 });
  await assertShowsDefault(page, br1.name, 'Service Type Add', '#svc-form');
  const svcName = `E2E_DefSvc_${Date.now()}`;
  await page.type('#svc-name', svcName);
  await page.click('#svc-save');
  await page.waitForFunction((n) => document.body.innerText.includes(n), { timeout: 8000 }, svcName);
  const svcList = await api('GET', `/api/service-types?q=${encodeURIComponent(svcName)}`, null, admToken);
  const savedSvc = (svcList.data.data || []).find((x) => x.name === svcName);
  assert.equal(savedSvc.branch, br1.name);
  cleanupSvc.push(savedSvc._id);
  console.log(`✓ [PASS] 1. Service Type new form defaults to "${br1.name}" and persists`);

  // 2. Project Stages (+ Add Stage modal)
  await spaGo(page, '/clients/project-stages');
  await page.waitForSelector('#stg-add', { timeout: 10000 });
  await page.click('#stg-add');
  await page.waitForSelector('#stg-form', { timeout: 5000 });
  await assertShowsDefault(page, br1.name, 'Project Stage Add', '#stg-form');
  await page.click('#stg-form .btn--ghost');

  // 3. New Client (/clients/new)
  await spaGo(page, '/clients/new');
  await page.waitForSelector('form .tl-branch-ms', { timeout: 10000 });
  await assertShowsDefault(page, br1.name, 'New Client Form', 'form');

  // 4. Create Tax Invoice (/finance/invoices -> Create Tax Invoice)
  await spaGo(page, '/finance/invoices');
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /Create Tax Invoice/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => /Create Tax Invoice/i.test(b.textContent || '')).click());
  await page.waitForSelector('[data-err-key="crmBranch"] .tl-branch-ms', { timeout: 10000 });
  await assertShowsDefault(page, br1.name, 'Invoice Builder', '[data-err-key="crmBranch"]');

  // 5. Finance Tax Settings (+ Add Slab & Invoice Sender)
  await spaGo(page, '/finance/settings');
  await page.waitForSelector('.tabs button, .tabs a', { timeout: 10000 });
  await page.evaluate(() => {
    const tab = Array.from(document.querySelectorAll('.tabs button, .tabs a')).find((b) => /GST/i.test(b.textContent || ''));
    if (tab) tab.click();
  });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /Add Slab/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => /Add Slab/i.test(b.textContent || '')).click());
  await page.waitForSelector('.tl-form-modal .tl-branch-ms', { timeout: 5000 });
  await assertShowsDefault(page, br1.name, 'GST Slab Add', '.tl-form-modal');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('.tl-form-modal .tl-dialog__btn')?.click?.());
  console.log(`✓ [PASS] 2. Project Stages, New Client, Invoice Builder & GST Slabs default to "${br1.name}"`);

  // 6. Accounts Expense Categories & Expenses drawers
  await spaGo(page, '/accounts/expense-categories');
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /Add expense category/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => /Add expense category/i.test(b.textContent || '')).click());
  await page.waitForSelector('.drawer .tl-branch-ms', { timeout: 10000 });
  await assertShowsDefault(page, br1.name, 'Accounts Expense Category', '.drawer');
  await page.evaluate(() => document.querySelector('.drawer__close, .scrim, .backdrop')?.click?.());
  await sleep(250);

  await spaGo(page, '/accounts/expenses');
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /Add expense/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => /Add expense/i.test(b.textContent || '')).click());
  await page.waitForSelector('.drawer .tl-branch-ms', { timeout: 10000 });
  await assertShowsDefault(page, br1.name, 'Accounts Expense', '.drawer');
  await page.evaluate(() => document.querySelector('.drawer__close, .scrim, .backdrop')?.click?.());
  await sleep(250);

  // 7. HR Shifts, Leave Types & Employees
  await spaGo(page, '/hr/shifts');
  await page.waitForSelector('form .tl-branch-ms', { timeout: 10000 });
  await assertShowsDefault(page, br1.name, 'HR Shifts Form', 'form');

  await spaGo(page, '/hr/employees/new');
  await page.waitForSelector('#hr-staff-form .tl-branch-ms', { timeout: 10000 });
  await assertShowsDefault(page, br1.name, 'HR Employee New', '#hr-staff-form');

  // 8. Deals modal
  await spaGo(page, '/deals/board');
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /New deal/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => Array.from(document.querySelectorAll('button')).find((b) => /New deal/i.test(b.textContent || '')).click());
  await page.waitForSelector('.modal .tl-branch-ms', { timeout: 10000 });
  await assertShowsDefault(page, br1.name, 'Deals New Modal', '.modal');
  await page.evaluate(() => document.querySelector('.modal .btn--ghost, .backdrop')?.click?.());
  console.log(`✓ [PASS] 3. Accounts, HR & Workspace Deals forms all default to "${br1.name}"`);

  // 9. Dynamically switch Default Branch to br2 via Branches UI Star button (without page reload)
  await spaGo(page, '/hr/branches');
  await page.waitForFunction((b2n) => Array.from(document.querySelectorAll('tr[data-row]')).some((tr) => (tr.textContent || '').includes(b2n)), { timeout: 10000 }, br2.name);
  const clickedStar = await page.evaluate((b2Name) => {
    const row = Array.from(document.querySelectorAll('tr[data-row]')).find((tr) => (tr.textContent || '').includes(b2Name));
    const starBtn = row && row.querySelector('button[title="Set as default branch"], button[aria-label="Set as default branch"]');
    if (!starBtn) return false;
    starBtn.scrollIntoView({ block: 'center', inline: 'center' });
    starBtn.click();
    return true;
  }, br2.name);
  assert.ok(clickedStar, `Star button not found for "${br2.name}"`);
  await page.waitForFunction((b2Name) => {
    const snap = window.TesslyBranch?.snapshot?.();
    return snap && snap.defaultBranch === b2Name;
  }, { timeout: 10000 }, br2.name);

  // Immediately verify new forms show br2.name, while Edit of savedSvc preserves br1.name, and chip clear stays cleared
  await spaGo(page, '/clients/service-types');
  await page.waitForSelector('#svc-add', { visible: true, timeout: 10000 });
  await sleep(250);
  await page.evaluate(() => document.querySelector('#svc-add')?.click());
  await page.waitForSelector('#svc-form', { timeout: 5000 });
  await assertShowsDefault(page, br2.name, 'Service Type Add after switching default', '#svc-form');

  // Clear chip via × and verify it does NOT snap back to br2.name
  await page.click(`#svc-form span[aria-label="Remove ${br2.name}"]`);
  await sleep(200);
  const cleared = await readBranchValue(page, '#svc-form');
  assert.equal(cleared.val, '', `Cleared chip should stay empty, got "${cleared.val}"`);
  await page.evaluate(() => document.querySelector('#svc-form .btn--ghost')?.click());
  await page.waitForFunction(() => !document.querySelector('#svc-form'), { timeout: 5000 });

  // Edit existing savedSvc (which has br1.name) and verify it preserves br1.name
  await page.waitForSelector(`tr[data-svc="${svcName}"] .ibtn`, { visible: true, timeout: 8000 });
  await page.evaluate((n) => document.querySelector(`tr[data-svc="${n}"] .ibtn`)?.click(), svcName);
  await page.waitForSelector('#svc-form', { timeout: 5000 });
  await assertShowsDefault(page, br1.name, 'Service Type Edit preservation', '#svc-form');
  await page.evaluate(() => document.querySelector('#svc-form .btn--ghost')?.click());

  await spaGo(page, '/clients/new');
  await page.waitForSelector('form .tl-branch-ms', { timeout: 10000 });
  await assertShowsDefault(page, br2.name, 'New Client after switching default', 'form');

  assert.equal(pageErrors.length, 0, `Unexpected page errors: ${JSON.stringify(pageErrors)}`);
  console.log(`✓ [PASS] 4. Switching default to "${br2.name}" updates new forms live, Edit keeps "${br1.name}", and chip clear holds`);
  console.log('\nALL DEFAULT BRANCH GLOBAL E2E TESTS PASSED (4/4)');
} finally {
  if (admToken) {
    for (const id of cleanupSvc) await api('DELETE', `/api/service-types/${id}`, null, admToken).catch(() => {});
    if (origDefaultId) await api('PUT', `/api/hr/branches/${origDefaultId}/default`, {}, admToken).catch(() => {});
  }
  if (browser) await browser.close().catch(() => {});
  if (feProc) feProc.kill('SIGTERM');
  if (beProc) beProc.kill('SIGTERM');
}
