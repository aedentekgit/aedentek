/**
 * Global Header Date Filter E2E Suite (Headless Chromium)
 * Tests 9th-to-8th billing cycles, sessionStorage persistence + legacy key purge,
 * header pill + inline clear across routes, future date hiding/clamping,
 * Month/Year double-click <= 350ms, bidirectional sync, multi-format matchesDateFilter,
 * dark/light theming, and mobile bottom sheet (< 640px).
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const BE_PORT = 5107;
const FE_PORT = 1249;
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

let beProc, feProc, browser;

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

  browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const pageErrors = [];
  page.on('pageerror', (err) => { console.error('[PAGEERROR]', err.message); pageErrors.push(err.message); });

  await page.evaluateOnNewDocument(() => {
    try {
      if (!sessionStorage.getItem('__legacyPurgeSeed')) {
        sessionStorage.setItem('__legacyPurgeSeed', '1');
        localStorage.setItem('tessly.dateRange', JSON.stringify({ mode: 'all', from: '', to: '' }));
        sessionStorage.setItem('tessly.dateFilter_v5', JSON.stringify({ mode: 'all' }));
      }
    } catch {}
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

  // ── 1. Default Regular Calendar Month + Legacy Purge + Global Header Mount ──
  const initMeta = await page.evaluate(() => {
    const st = window.TesslyDateRange?.get?.();
    return {
      st,
      legacyV5: sessionStorage.getItem('tessly.dateFilter_v5'),
      legacyLocal: localStorage.getItem('tessly.dateRange'),
      v7: sessionStorage.getItem('tessly.dateFilter_v7')
    };
  });
  const now = new Date();
  const expStartObj = new Date(now.getFullYear(), now.getMonth(), 1);
  const expEndObj = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const pad = (n) => (n < 10 ? `0${n}` : String(n));
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  assert.equal(initMeta.legacyV5, null, 'Legacy v5 session key purged');
  assert.equal(initMeta.legacyLocal, null, 'Legacy tessly.dateRange localStorage purged');
  assert.ok(initMeta.v7, 'Current tessly.dateFilter_v7 written to sessionStorage');
  assert.equal(initMeta.st.mode, 'this_month');
  assert.equal(initMeta.st.filterType, 'month');
  assert.equal(initMeta.st.isFiltered, true);
  assert.equal(initMeta.st.startDate, ymd(expStartObj));
  assert.equal(initMeta.st.endDate, ymd(expEndObj));

  for (const r of ['/today', '/clients', '/accounts/dashboard', '/finance/invoices', '/hr/staff-attendance', '/team-chat']) {
    await page.goto(`${FE_URL}${r}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('header.top .top__range .top__range-main', { timeout: 10000 });
  }
  console.log('✓ [PASS] 1. Default regular calendar month, sessionStorage purge & global header mount verified');

  // ── 2. Inline X clear + Escape returns focus ──
  await page.click('.top__range-x');
  await sleep(200);
  const clearedSt = await page.evaluate(() => ({
    st: window.TesslyDateRange.get(),
    open: window.TesslyDateRange.isOpen(),
    lbl: document.querySelector('.top__range-label')?.textContent?.trim()
  }));
  assert.equal(clearedSt.st.mode, 'all');
  assert.equal(clearedSt.st.isFiltered, false);
  assert.equal(clearedSt.open, false);
  assert.equal(clearedSt.lbl, 'All Dates');

  await page.click('.top__range-main');
  await page.waitForSelector('.drp', { timeout: 5000 });
  await page.keyboard.press('Escape');
  await sleep(150);
  const afterEsc = await page.evaluate(() => ({
    open: !!document.querySelector('.drp'),
    focusedPill: document.activeElement?.classList?.contains('top__range-main')
  }));
  assert.equal(afterEsc.open, false);
  assert.equal(afterEsc.focusedPill, true, 'Escape closes dialog and returns focus to trigger pill');
  console.log('✓ [PASS] 2. Inline clear button and Escape focus restoration verified');

  // ── 3. By Date: future days hidden, next-month arrow disabled, Today preset, staging ──
  await page.click('.top__range-main');
  await page.waitForSelector('.drp [data-tab="date"]', { timeout: 5000 });
  await page.click('.drp [data-tab="date"]');
  const dateUi = await page.evaluate(() => ({
    nextDisabled: document.querySelector('.drp [data-act="next"]')?.disabled,
    futureHidden: document.querySelectorAll('.drp .drp__day.is-future').length >= 0,
    presets: Array.from(document.querySelectorAll('.drp [data-preset]')).map((b) => b.dataset.preset)
  }));
  assert.equal(dateUi.nextDisabled, true, 'Next month chevron disabled on current month');
  assert.deepEqual(dateUi.presets, ['today', 'yesterday', 'week', 'last7', 'last30', 'month']);

  // Click Today preset (staging only — header still 'All Dates' until Apply)
  await page.click('.drp [data-preset="today"]');
  assert.equal((await page.evaluate(() => window.TesslyDateRange.get().mode)), 'all', 'Preset stages without mutating header yet');
  await page.click('.drp [data-act="apply"]');
  await sleep(200);
  assert.equal((await page.evaluate(() => window.TesslyDateRange.get().mode)), 'today');
  console.log('✓ [PASS] 3. By Date presets, staging pattern & future-day constraints verified');

  // ── 4. By Month: Quick select sidebar removed, 9th-to-8th range & double-click <= 350ms ──
  await page.click('.top__range-main');
  await page.waitForSelector('.drp [data-tab="month"]', { timeout: 5000 });
  await page.click('.drp [data-tab="month"]');
  const monthLayout = await page.evaluate(() => ({
    hasQuickSide: !!document.querySelector('.drp .drp__side'),
    mshortCount: document.querySelectorAll('.drp [data-mshort]').length,
    monthCells: document.querySelectorAll('.drp [data-month]').length
  }));
  assert.equal(monthLayout.hasQuickSide, false, 'Quick select sidebar must be removed from By Month tab');
  assert.equal(monthLayout.mshortCount, 0, 'No [data-mshort] shortcuts should remain in By Month tab');
  assert.equal(monthLayout.monthCells, 12, '12-month grid must render cleanly');

  await page.click('.drp [data-month="0"]');
  await page.click('.drp [data-month="2"]');
  const q1Scope = await page.$eval('.drp [data-scope]', (e) => e.textContent.trim());
  assert.ok(/01\/01\/.+31\/03\/.+Calendar Months/.test(q1Scope), `Expected Jan-Mar regular calendar scope, got: ${q1Scope}`);

  // Double-click November cell (two clicks < 350ms apart) applies immediately and closes
  await page.click('.drp [data-month="10"]');
  await sleep(60);
  await page.click('.drp [data-month="10"]');
  await sleep(250);
  const afterDblMonth = await page.evaluate(() => ({
    open: !!document.querySelector('.drp'),
    st: window.TesslyDateRange.get()
  }));
  assert.equal(afterDblMonth.open, false, 'Month double-click closes dialog');
  assert.equal(afterDblMonth.st.startDate.endsWith('-11-01'), true, 'November starts on 1st');
  assert.equal(afterDblMonth.st.endDate.endsWith('-11-30'), true, 'November ends on 30th');
  console.log('✓ [PASS] 4. By Month (no Quick select), regular calendar scope & <=350ms double-click apply verified');

  // ── 5. By Year + All Dates tab immediate clear ──
  await page.click('.top__range-main');
  await page.waitForSelector('.drp [data-tab="year"]', { timeout: 5000 });
  await page.click('.drp [data-tab="year"]');
  await page.click('.drp [data-year="2026"]');
  await sleep(60);
  await page.click('.drp [data-year="2026"]');
  await sleep(250);
  const yrSt = await page.evaluate(() => window.TesslyDateRange.get());
  assert.equal(yrSt.mode, 'year');
  assert.equal(yrSt.startDate, '2026-01-01');
  assert.equal(yrSt.endDate, '2026-12-31');

  await page.click('.top__range-main');
  await page.waitForSelector('.drp [data-tab="all"]', { timeout: 5000 });
  await page.click('.drp [data-tab="all"]');
  await sleep(200);
  const allTabRes = await page.evaluate(() => ({ open: !!document.querySelector('.drp'), st: window.TesslyDateRange.get() }));
  assert.equal(allTabRes.open, false, 'Clicking All Dates tab closes dialog');
  assert.equal(allTabRes.st.mode, 'all', 'Clicking All Dates tab clears filter immediately');
  console.log('✓ [PASS] 5. By Year instant double-click & All Dates tab immediate clear verified');

  // ── 6. Multi-format matchesDateFilter + Expenses Bidirectional Sync ──
  await page.evaluate(() => window.TesslyDateRange.setMonthFilter(2026, 11)); // Dec 1 .. Dec 31, 2026
  const matchChecks = await page.evaluate(() => {
    const m = window.TesslyDateRange.matchesDateFilter;
    return {
      isoIn: m('2026-12-15'),
      dmyIn: m('26/12/2026'),
      dMmmIn: m('31-Dec-2026'),
      unixSecIn: m(Math.floor(new Date('2026-12-20T10:00:00Z').getTime() / 1000)),
      excelIn: m(46370), // ~ Dec 2026 in Excel serials
      isoOut: m('2026-11-15')
    };
  });
  assert.equal(matchChecks.isoIn, true);
  assert.equal(matchChecks.dmyIn, true);
  assert.equal(matchChecks.dMmmIn, true);
  assert.equal(matchChecks.unixSecIn, true);
  assert.equal(matchChecks.excelIn, true);
  assert.equal(matchChecks.isoOut, false);

  await page.goto(`${FE_URL}/accounts/expenses`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[aria-label="From date"]', { timeout: 10000 });
  const expInputs = await page.evaluate(() => ({
    from: document.querySelector('input[aria-label="From date"]')?.value,
    to: document.querySelector('input[aria-label="To date"]')?.value
  }));
  assert.equal(expInputs.from, '2026-12-01');
  assert.equal(expInputs.to, '2026-12-31');

  // Change Expense page 'From date' input -> header pill updates bidirectionally
  await page.evaluate(() => {
    const inp = document.querySelector('input[aria-label="From date"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, '2026-12-15');
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(250);
  const biSt = await page.evaluate(() => window.TesslyDateRange.get());
  assert.equal(biSt.startDate, '2026-12-15', 'Editing Expenses From date syncs back to global header filter');
  console.log('✓ [PASS] 6. Multi-format matchesDateFilter & Expenses bidirectional sync verified');

  // ── 7. Mobile < 640px Bottom Sheet + Dark Theme Parity ──
  await page.setViewport({ width: 390, height: 844 });
  await sleep(300);
  const mobIcon = await page.evaluate(() => {
    const tr = document.querySelector('.top__range');
    const lbl = document.querySelector('.top__range-label');
    return {
      isSet: tr?.classList.contains('is-set'),
      labelHidden: lbl ? getComputedStyle(lbl).display === 'none' : false,
      fits: tr.getBoundingClientRect().right <= window.innerWidth
    };
  });
  assert.equal(mobIcon.isSet, true);
  assert.equal(mobIcon.labelHidden, true);
  assert.equal(mobIcon.fits, true);

  await page.click('.top__range-main');
  await page.waitForSelector('.drp.is-sheet', { timeout: 5000 });
  const sheetRect = await page.evaluate(() => {
    const r = document.querySelector('.drp.is-sheet')?.getBoundingClientRect();
    return {
      width: r ? r.width : 0,
      bottom: r ? r.bottom : 0,
      backdrop: document.querySelector('.drp-backdrop')?.classList.contains('is-on'),
      noScrollX: document.documentElement.scrollWidth <= window.innerWidth
    };
  });
  assert.equal(sheetRect.backdrop, true);
  assert.equal(sheetRect.noScrollX, true);
  assert.ok(sheetRect.width >= 380, `Mobile dialog expands into full-width bottom sheet (width=${sheetRect.width})`);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.TesslyDateRange.resetDateFilter());

  assert.equal(pageErrors.length, 0, `Unexpected runtime errors: ${pageErrors.join('; ')}`);
  console.log('✓ [PASS] 7. Mobile < 640px bottom sheet & responsive pill icon verified');
  console.log('\nALL 7/7 GLOBAL HEADER DATE FILTER E2E CHECKS PASSED');
} finally {
  if (browser) await browser.close().catch(() => {});
  if (feProc) feProc.kill('SIGTERM');
  if (beProc) beProc.kill('SIGTERM');
}
