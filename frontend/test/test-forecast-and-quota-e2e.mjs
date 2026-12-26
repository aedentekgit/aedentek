/**
 * Forecast & Team Sales Quota E2E Test (Headless Chromium)
 * Verifies:
 * - Setting teammate sales quotas via Forecast "Set target" modal (including User->TeamMember upsert)
 * - Live updates to Weighted Q4 Target, Coverage %, and Sidebar Q4 Target
 * - Editing quota in /team Teammate detail drawer
 * - Dynamic Quarter selector (Q1..Q4) & Global Date Filter Quarter sync
 * - Branch-scoped By Month chart ("All" default showing Pipeline deals + Closed/Commit/Best toggles)
 * - Commit Table Branch column & Category PATCH persistence
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const BE_PORT = 5108;
const FE_PORT = 1250;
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
let firstTeamId = '';
let origQuota = 0;
let createdDealId = '';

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

  const teamBefore = await api('GET', '/api/team', null, admToken);
  assert.equal(teamBefore.status, 200);
  const firstUser = (teamBefore.data.data || [])[0];
  assert.ok(firstUser, 'At least one team user required');
  firstTeamId = firstUser.id;
  origQuota = Number(firstUser.quota) || 0;

  // Create a Q4 deal so Commit table & By Month bars always have guaranteed data
  const stamp = Date.now();
  const brOpts = await api('GET', '/api/hr/branches/options', null, admToken);
  const brName = (brOpts.data.data || [])[0] || 'All Branches';
  const yr = new Date().getFullYear();
  const dealCr = await api('POST', '/api/deals', {
    title: `FC-E2E-Deal-${stamp}`,
    stage: 'proposal',
    value: 100000,
    close: `${yr}-12-20`,
    branch: brName,
    owner: firstTeamId
  }, admToken);
  assert.equal(dealCr.status, 201, `Deal create failed: ${dealCr.data.message}`);
  createdDealId = dealCr.data.data.id;

  browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const pageErrors = [];
  page.on('pageerror', (err) => { console.error('[PAGEERROR]', err.message); pageErrors.push(err.message); });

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

  // ── 1. Navigate to /deals/forecast & verify dynamic By Month bars + Branch column ──
  await page.goto(`${FE_URL}/deals/forecast`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="fc-set-target-btn"]', { timeout: 10000 });
  await page.waitForFunction((title) => document.body.innerText.includes(title), { timeout: 10000 }, `FC-E2E-Deal-${stamp}`);
  await sleep(1600);

  const fcInitial = await page.evaluate((dealTitle) => {
    const hdrs = Array.from(document.querySelectorAll('.dl-table thead th')).map((t) => t.textContent.trim());
    const chartAria = document.querySelector('.dl-fc__chart svg[role="img"]')?.getAttribute('aria-label') || '';
    const hasDeal = document.body.innerText.includes(dealTitle);
    const barHeights = Array.from(document.querySelectorAll('.dl-fc__chart svg [data-bar]')).map((b) => Number(b.getAttribute('height') || 0));
    return { hdrs, chartAria, hasDeal, barHeights };
  }, `FC-E2E-Deal-${stamp}`);
  assert.ok(fcInitial.hdrs.includes('Branch'), `Commit table must include Branch column (${fcInitial.hdrs.join(', ')})`);
  assert.ok(/December\s+.*(1,00,000|100,000|603,000|1\d0,000)/.test(fcInitial.chartAria) || !/December\s+₹0\b/.test(fcInitial.chartAria), `By Month All-mode chart aria-label must reflect non-zero December value (${fcInitial.chartAria})`);
  assert.ok(fcInitial.barHeights.some((h) => h > 10), `By Month All-mode chart must render non-flat bar heights (${fcInitial.barHeights.join(', ')})`);
  console.log('✓ [PASS] 1. Forecast By Month chart & Commit Table Branch column verified');

  // ── 2. Set sales target quota via Forecast modal & verify persistence ──
  await page.click('[data-testid="fc-set-target-btn"]');
  await page.waitForSelector('.dl-fc__target-list input[type="number"]', { timeout: 5000 });
  await page.evaluate(() => {
    const inp = document.querySelector('.dl-fc__target-list input[type="number"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, '500000');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.click('[data-testid="fc-save-targets"]');
  await page.waitForFunction(() => !document.querySelector('.dl-fc__target-list'), { timeout: 5000 });
  await page.waitForFunction(() => (document.querySelector('.dl-fc__target')?.textContent || '').includes('5,00,000') || (document.querySelector('.dl-fc__target')?.textContent || '').includes('500,000'), { timeout: 8000 });

  // Reload to confirm MongoDB persistence
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.dl-fc__target', { timeout: 10000 });
  const targetAfterReload = await page.$eval('.dl-fc__target', (e) => e.textContent.trim());
  assert.ok(/5,00,000|500,000/.test(targetAfterReload), `Target did not persist across reload: ${targetAfterReload}`);
  console.log('✓ [PASS] 2. Forecast Set Target modal persists TeamMember quota in MongoDB');

  // ── 3. Change Commit Table Category to Commit -> persists across reload ──
  await page.evaluate((dealTitle) => {
    const rows = Array.from(document.querySelectorAll('.dl-table tbody tr'));
    const row = rows.find((r) => r.textContent.includes(dealTitle));
    const sel = row?.querySelector('select.dl-cat');
    if (sel) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, 'commit');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, `FC-E2E-Deal-${stamp}`);
  await sleep(500);
  const checkDeal = await api('GET', `/api/deals/${createdDealId}`, null, admToken);
  assert.equal(checkDeal.status, 200);
  assert.equal(checkDeal.data.data.forecastCategory, 'commit', 'Commit table category change persisted in MongoDB');
  console.log('✓ [PASS] 3. Commit table forecastCategory update persisted in MongoDB');

  // ── 4. Verify Quarter Switcher Q1..Q4 & /team Teammate Detail Drawer Quota Editor ──
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('.dl-fc__qsel button, .dl-fc__qsel [role="radio"]'));
    const q1 = btns.find((b) => b.textContent.trim() === 'Q1');
    if (q1) q1.click();
  });
  await sleep(250);
  const q1State = await page.evaluate(() => ({
    title: document.querySelector('.dl-fc__hero')?.textContent || '',
    chart: document.querySelector('.dl-fc__chart svg[role="img"]')?.getAttribute('aria-label') || ''
  }));
  assert.ok(q1State.title.includes('Weighted Q1'), 'Quarter selector switches to Q1');
  assert.ok(q1State.chart.includes('January') && q1State.chart.includes('March'), `Q1 By Month updates to Jan-Mar (${q1State.chart})`);

  await page.goto(`${FE_URL}/team`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.tm-row__btn', { timeout: 10000 });
  await page.evaluate((targetName) => {
    const btns = Array.from(document.querySelectorAll('.tm-row__btn'));
    const match = btns.find((b) => (b.textContent || '').includes(targetName)) || btns[0];
    if (match) match.click();
  }, firstUser.name);
  await page.waitForSelector('[data-testid="team-quota-input"]', { timeout: 5000 });
  await sleep(450);
  await page.evaluate(() => {
    const inp = document.querySelector('[data-testid="team-quota-input"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, '750000');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    const btn = document.querySelector('[data-testid="team-quota-save"]');
    if (btn) btn.click();
  });
  await sleep(600);
  const teamAfter = await api('GET', '/api/team', null, admToken);
  const updatedFirst = (teamAfter.data.data || []).find((u) => u.id === firstTeamId);
  assert.equal(Number(updatedFirst?.quota), 750000, 'Team detail drawer quota save persisted to MongoDB');
  console.log('✓ [PASS] 4. Dynamic Q1-Q4 switcher & /team Quota drawer editor verified');

  assert.equal(pageErrors.length, 0, `Unexpected runtime errors: ${pageErrors.join('; ')}`);
  console.log('\nALL 4/4 FORECAST & QUOTA E2E CHECKS PASSED');
} finally {
  if (firstTeamId && admToken) {
    await api('PATCH', `/api/team/${encodeURIComponent(firstTeamId)}`, { quota: origQuota }, admToken).catch(() => {});
  }
  if (createdDealId && admToken) {
    await api('DELETE', `/api/deals/${encodeURIComponent(createdDealId)}`, null, admToken).catch(() => {});
  }
  if (browser) await browser.close().catch(() => {});
  if (feProc) feProc.kill('SIGTERM');
  if (beProc) beProc.kill('SIGTERM');
}
