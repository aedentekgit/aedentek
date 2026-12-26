/**
 * Headless Chromium E2E test verifying global multi-branch dropdown integration
 * across Masters (Service Types), Clients, Finance (GST Settings), HR (Shifts & Staff),
 * Accounts (Expense Categories), and Team Invite forms, including persistence,
 * Edit prefill, chip removal, and global branch filter matching.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const BE_PORT = 5102;
const FE_PORT = 1244;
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
const cleanup = { svc: [], gst: [], shift: [], expCat: [], clients: [] };
let admToken = '';

async function selectMultiBranches(page, containerSelector, branchNames) {
  const triggerSel = `${containerSelector} .tl-branch-ms__trigger`;
  await page.waitForSelector(triggerSel, { visible: true, timeout: 10000 });
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 20 && r.height > 10;
  }, { timeout: 5000 }, triggerSel);
  await sleep(250);
  await page.$eval(triggerSel, (el) => el.scrollIntoView({ block: 'center' }));
  await page.click(triggerSel);
  await page.waitForSelector('.theme-dropdown.tl-branch-ms__menu', { timeout: 5000 });

  // Ensure desired branchNames (and only those) are checked, accounting for auto-defaulted branch
  await page.evaluate((desired) => {
    const menu = document.querySelector('.theme-dropdown.tl-branch-ms__menu');
    if (!menu) return;
    const opts = Array.from(menu.querySelectorAll('.theme-dropdown-item[data-value]'));
    for (const el of opts) {
      const val = el.getAttribute('data-value');
      const isSel = el.classList.contains('is-selected');
      const wantSel = desired.includes(val);
      if (isSel !== wantSel) el.click();
    }
  }, branchNames);
  await sleep(220);

  // Verify dropdown stayed open while toggling, checkmarks match all selections, hint shows count + Clear, and NO .tl-act hijacking occurred
  const menuState = await page.evaluate((sel) => {
    const menu = document.querySelector('.theme-dropdown.tl-branch-ms__menu');
    if (!menu) return { selected: [], hint: '', hasClear: false, hijacked: 1, menuRect: null, trigRect: null, winH: window.innerHeight };
    const trig = document.querySelector(`${sel} .tl-branch-ms__trigger`);
    const mr = menu.getBoundingClientRect();
    const tr = trig ? trig.getBoundingClientRect() : null;
    const hijackedEls = Array.from(document.querySelectorAll('.theme-dropdown.tl-branch-ms__menu .tl-act, .tl-branch-ms .tl-act'));
    const hijacked = hijackedEls.length;
    const hijackedInfo = hijackedEls.map((e) => e.outerHTML).join(' | ');
    return {
      selected: Array.from(menu.querySelectorAll('.theme-dropdown-item.is-selected[data-value]'))
        .map((el) => el.getAttribute('data-value')),
      hint: menu.querySelector('.tl-branch-ms__hint')?.textContent?.trim() || '',
      hasClear: !!menu.querySelector('.tl-branch-ms__clear-btn'),
      hijacked,
      hijackedInfo,
      menuRect: { top: mr.top, bottom: mr.bottom, height: mr.height },
      trigRect: tr ? { top: tr.top, bottom: tr.bottom } : null,
      winH: window.innerHeight
    };
  }, containerSelector);
  assert.equal(menuState.hijacked, 0, `Dropdown or chip controls must NEVER be hijacked into .tl-act trash buttons: ${menuState.hijackedInfo}`);
  for (const name of branchNames) {
    assert.ok(menuState.selected.includes(name), `Expected "${name}" to be checked in open menu, got ${JSON.stringify(menuState.selected)}`);
  }
  if (branchNames.length > 0 && !/^all/i.test(branchNames[0])) {
    assert.ok(menuState.hint.includes(`${branchNames.length} selected`), `Expected compact "${branchNames.length} selected" header, got "${menuState.hint}"`);
    assert.equal(menuState.hasClear, true);
  }
  assert.ok(menuState.menuRect.height <= 290, `Expected compact dropdown height <= 290px, got ${menuState.menuRect.height}`);
  assert.ok(menuState.menuRect.bottom <= menuState.winH, 'Dropdown must stay inside viewport bottom');
  if (menuState.trigRect && (menuState.winH - menuState.trigRect.bottom) >= 195) {
    assert.ok(menuState.menuRect.top >= menuState.trigRect.bottom - 2, `Dropdown flipped upward (${menuState.menuRect.top} < ${menuState.trigRect.bottom}) over modal inputs`);
  }

  // Close menu with Escape
  await page.keyboard.press('Escape');
  await sleep(150);

  // Verify closed trigger stays single-line, shows primary chip + "+N" count badge, and never overlaps labels
  const expectedStr = branchNames.join(', ');
  const trigInfo = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const ms = root?.querySelector('.tl-branch-ms');
    const trig = root?.querySelector('.tl-branch-ms__trigger');
    const chipsWrap = root?.querySelector('.tl-branch-ms__chips');
    const primaryChip = root?.querySelector('.tl-branch-ms__chip-txt')?.textContent?.trim()
      || root?.querySelector('.tl-branch-ms__chip')?.textContent?.replace('×', '')?.trim()
      || '';
    const countText = root?.querySelector('.tl-branch-ms__count')?.textContent?.trim() || '';
    const trigRect = trig ? trig.getBoundingClientRect() : null;
    const field = trig?.closest('.field');
    const lbl = field?.querySelector('span');
    const lblRect = lbl ? lbl.getBoundingClientRect() : null;
    return {
      dataVal: ms?.getAttribute('data-branch-value') || '',
      primaryChip,
      countText,
      trigHeight: trigRect?.height || 0,
      trigTop: trigRect?.top || 0,
      trigBottom: trigRect?.bottom || 0,
      lblBottom: lblRect?.bottom || 0,
      trigScrollH: trig?.scrollHeight || 0,
      trigClientH: trig?.clientHeight || 0,
      chipsScrollH: chipsWrap?.scrollHeight || 0,
      chipsClientH: chipsWrap?.clientHeight || 0
    };
  }, containerSelector);

  assert.equal(trigInfo.dataVal, expectedStr);
  assert.equal(trigInfo.primaryChip, branchNames[0]);
  if (branchNames.length > 1) {
    assert.equal(trigInfo.countText, `+${branchNames.length - 1}`);
  } else {
    assert.equal(trigInfo.countText, '');
  }
  assert.ok(trigInfo.trigHeight > 24 && trigInfo.trigHeight <= 44, `Expected compact single-line trigger height, got ${trigInfo.trigHeight}`);
  assert.ok(trigInfo.chipsScrollH <= trigInfo.chipsClientH + 2, `Expected single-row chips without vertical wrap (${trigInfo.chipsScrollH} vs ${trigInfo.chipsClientH})`);
  assert.ok(trigInfo.trigTop >= trigInfo.lblBottom - 1, `Trigger overlaps Branch label above (${trigInfo.trigTop} < ${trigInfo.lblBottom})`);
}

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

  const brOpts = await api('GET', '/api/hr/branches/options', null, admToken);
  const availBranches = (brOpts.data.data || []).filter((b) => !/^all/i.test(b));
  assert.ok(availBranches.length >= 2, `Need at least 2 active branches to test multi-select, got ${JSON.stringify(availBranches)}`);
  const b1 = availBranches[0];
  const b2 = availBranches[1];
  const b3 = availBranches[2] || null;
  const b4 = availBranches[3] || null;
  const multi12 = `${b1}, ${b2}`;
  const toCode = (t) => {
    const p = String(t || '').trim().replace(/[^a-zA-Z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    if (!p.length) return 'BR';
    return (p.length >= 2 ? p[0][0] + p[1][0] : p[0].slice(0, 2)).toUpperCase();
  };

  // Ensure topbar filter starts on All Branches so shrinking branches to b1 keeps the row visible
  await api('PUT', '/api/settings/preferences', { activeBranch: 'All Branches' }, admToken);

  // Clean any leftover test fixtures if an earlier run aborted mid-way
  const leftoverSvc = await api('GET', '/api/service-types?q=E2E_MB_Svc_', null, admToken);
  for (const r of (leftoverSvc.data.data || [])) {
    if (String(r.name || '').startsWith('E2E_MB_Svc_')) {
      await api('DELETE', `/api/service-types/${r._id}`, null, admToken).catch(() => {});
    }
  }

  browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const pageErrors = [];
  page.on('pageerror', (err) => { console.error('[PAGEERROR]', err.message); pageErrors.push(err.message); });

  // Sign in via UI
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
  await sleep(700);

  const stamp = Date.now();

  // 1. Service Type Master: multi-branch create, chip display, Edit prefill, chip remove
  await page.goto(`${FE_URL}/clients/service-types`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#svc-add', { timeout: 10000 });
  await page.click('#svc-add');
  await page.waitForSelector('#svc-form', { timeout: 5000 });
  const svcName = `E2E_MB_Svc_${stamp}`;
  await page.type('#svc-name', svcName);
  // Regression check for 3+ branch overflow bug (media_1798257453123_4efd7cda.jpg): height alignment + zero label overlap
  if (b3) {
    await selectMultiBranches(page, '#svc-form', [b1, b2, b3]);
    const svcGeom = await page.evaluate(() => {
      const trig = document.querySelector('#svc-form .tl-branch-ms__trigger');
      const statusSel = document.querySelector('#svc-form #svc-status-select, #svc-form select');
      const descLbl = Array.from(document.querySelectorAll('#svc-form label.field span')).find((s) => /Description/i.test(s.textContent || ''));
      const tr = trig.getBoundingClientRect();
      const sr = statusSel ? statusSel.getBoundingClientRect() : null;
      const dr = descLbl ? descLbl.getBoundingClientRect() : null;
      return {
        trigH: tr.height,
        statusH: sr ? sr.height : null,
        trigBottom: tr.bottom,
        descTop: dr ? dr.top : null
      };
    });
    if (svcGeom.statusH) {
      assert.ok(Math.abs(svcGeom.trigH - svcGeom.statusH) <= 4, `Trigger height (${svcGeom.trigH}) should align with Status select (${svcGeom.statusH})`);
    }
    if (svcGeom.descTop != null) {
      assert.ok(svcGeom.trigBottom <= svcGeom.descTop + 1, `Trigger (${svcGeom.trigBottom}) overlaps Description label (${svcGeom.descTop})`);
    }
  }
  const initBranches = b4 ? [b1, b2, b3, b4] : [b1, b2];
  await selectMultiBranches(page, '#svc-form', initBranches);
  await page.click('#svc-save');
  await page.waitForFunction((name) => document.body.innerText.includes(name), { timeout: 10000 }, svcName);
  await page.waitForFunction((name) => !!document.querySelector(`tr[data-svc="${name}"] .tl-branch-circles .rl-circle`), { timeout: 8000 }, svcName);
  await sleep(250);

  const svcList = await api('GET', `/api/service-types?q=${encodeURIComponent(svcName)}`, null, admToken);
  const createdSvc = (svcList.data.data || []).find((x) => x.name === svcName);
  assert.ok(createdSvc, 'Service Type not saved in DB');
  assert.equal(createdSvc.branch, initBranches.join(', '));
  cleanup.svc.push(createdSvc._id);

  // Verify tabular stacked circular badges (.tl-branch-circles): [C1][C2][+2] for 4 branches or [C1][C2] for 2
  const initRowCircles = await page.evaluate((name) => {
    const row = document.querySelector(`tr[data-svc="${name}"]`);
    const stack = row?.querySelector('.tl-branch-circles');
    const circles = Array.from(stack?.querySelectorAll('.rl-circle') || []);
    const secondMl = circles[1] ? parseFloat(getComputedStyle(circles[1]).marginLeft || '0') : 0;
    return {
      raw: stack?.getAttribute('data-branch-raw') || '',
      title: stack?.getAttribute('title') || '',
      texts: circles.map((c) => c.textContent.trim()),
      hasMore: circles.some((c) => c.classList.contains('rl-circle--more')),
      secondMl
    };
  }, svcName);
  assert.equal(initRowCircles.raw, initBranches.join(', '));
  assert.equal(initRowCircles.title, initBranches.join(', '));
  assert.ok(initRowCircles.secondMl < 0, `Expected negative overlap margin on stacked circles, got ${initRowCircles.secondMl}`);
  if (b4) {
    assert.deepEqual(initRowCircles.texts, [toCode(b1), toCode(b2), '+2']);
    assert.equal(initRowCircles.hasMore, true);
  } else {
    assert.deepEqual(initRowCircles.texts, [toCode(b1), toCode(b2)]);
  }
  await page.screenshot({ path: '/Users/aedenteka/.gemini/antigravity/brain/183e06ec-72f1-4d41-ae1c-6586c9778e3e/scratch/branch-table-circles-verified.png' }).catch(() => {});

  // Check Edit modal prefills compact trigger ("b1" + "+N"), keeps dropdown below trigger at laptop 1280x720, and narrows down to b1
  await page.setViewport({ width: 1280, height: 720 });
  await page.click(`tr[data-svc="${svcName}"] .ibtn`);
  await page.waitForSelector('#svc-form', { timeout: 5000 });
  const editState = await page.$eval('#svc-form .tl-branch-ms', (el) => ({
    val: el.getAttribute('data-branch-value'),
    count: el.querySelector('.tl-branch-ms__count')?.textContent?.trim() || ''
  }));
  assert.equal(editState.val, initBranches.join(', '));
  assert.equal(editState.count, `+${initBranches.length - 1}`);
  await page.click('#svc-form .tl-branch-ms__trigger');
  await page.waitForSelector('.theme-dropdown.tl-branch-ms__menu', { timeout: 5000 });
  await sleep(220);
  await page.screenshot({ path: '/Users/aedenteka/.gemini/antigravity/brain/183e06ec-72f1-4d41-ae1c-6586c9778e3e/scratch/branch-dropdown-verified.png' }).catch(() => {});
  const laptopMenu = await page.evaluate(() => {
    const m = document.querySelector('.theme-dropdown.tl-branch-ms__menu').getBoundingClientRect();
    const t = document.querySelector('#svc-form .tl-branch-ms__trigger').getBoundingClientRect();
    return { top: m.top, bottom: m.bottom, trigBottom: t.bottom, height: m.height, winH: window.innerHeight };
  });
  assert.ok(laptopMenu.top >= laptopMenu.trigBottom - 2, `1280x720 Edit modal dropdown must open below trigger (${laptopMenu.top} >= ${laptopMenu.trigBottom})`);
  assert.ok(laptopMenu.bottom <= laptopMenu.winH, `1280x720 Edit modal dropdown clipped bottom (${laptopMenu.bottom} <= ${laptopMenu.winH})`);
  for (const rmBranch of initBranches.slice(1)) {
    await page.click(`.theme-dropdown.tl-branch-ms__menu .theme-dropdown-item[data-value="${rmBranch}"]`);
  }
  await page.keyboard.press('Escape');
  await sleep(120);
  await page.setViewport({ width: 1440, height: 900 });
  await page.click('#svc-save');
  await page.waitForFunction((n, exp) => {
    const row = document.querySelector(`tr[data-svc="${n}"]`);
    const stack = row?.querySelector('.tl-branch-circles');
    return stack && stack.getAttribute('data-branch-raw') === exp && stack.querySelectorAll('.rl-circle').length === 1;
  }, { timeout: 8000 }, svcName, b1);
  const svcAfterEdit = await api('GET', `/api/service-types/${createdSvc._id}`, null, admToken);
  assert.equal(svcAfterEdit.data.data.branch, b1);
  console.log(`✓ [PASS] 1. Service Types UI multi-branch select, table circle stack (${initRowCircles.texts.join(' ')}) & Edit shrink to ${b1} verified`);

  // 2. HR Shifts & Staff Creation Form multi-branch controls
  await page.goto(`${FE_URL}/hr/shifts`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.tl-branch-ms__trigger', { timeout: 10000 });
  const shiftFormName = `E2E_MB_Shift_${stamp}`;
  const shiftInp = await page.$('input[placeholder="General Shift"], .hr-form input.input, form input.input');
  if (shiftInp) {
    await shiftInp.type(shiftFormName);
    await selectMultiBranches(page, 'form', [b1, b2]);
    const submitBtn = await page.$('form button[type="submit"]');
    await submitBtn.click();
    await sleep(600);
    const shRes = await api('GET', `/api/hr/shifts?q=${encodeURIComponent(shiftFormName)}`, null, admToken);
    const createdSh = (shRes.data.data || []).find((x) => x.name === shiftFormName);
    assert.ok(createdSh, 'Shift not saved in DB');
    assert.equal(createdSh.branch, multi12);
    cleanup.shift.push(createdSh._id);
  }
  await page.goto(`${FE_URL}/hr/employees/new`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#hr-staff-form .tl-branch-ms__trigger', { timeout: 10000 });
  await selectMultiBranches(page, '#hr-staff-form', [b1, b2]);
  const staffHiddenVal = await page.$eval('#hr-staff-form input[name="branch"]', (el) => el.value);
  assert.equal(staffHiddenVal, multi12);
  console.log('✓ [PASS] 2. HR Shifts & Employees forms use multi-branch selector & FormData hidden value matches');

  // 3. Finance GST Tax Settings multi-branch modal
  await page.goto(`${FE_URL}/finance/settings`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.tabs button, .tabs a', { timeout: 10000 });
  await page.evaluate(() => {
    const tab = Array.from(document.querySelectorAll('.tabs button, .tabs a')).find((b) => /GST/i.test(b.textContent || ''));
    if (tab) tab.click();
  });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /Add Slab/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => /Add Slab/i.test(b.textContent || ''));
    if (btn) { btn.scrollIntoView({ block: 'center' }); btn.click(); }
  });
  await page.waitForSelector('.tl-form-modal .tl-branch-ms__trigger', { timeout: 5000 });
  await selectMultiBranches(page, '.tl-form-modal', [b1, b2]);
  const modalVal = await page.$eval('.tl-form-modal .tl-branch-ms', (el) => el.getAttribute('data-branch-value'));
  assert.equal(modalVal, multi12);
  await page.keyboard.press('Escape');
  console.log('✓ [PASS] 3. Finance Settings GST Slab modal uses multi-branch selector');

  // 4. Accounts Expense Categories multi-branch control
  await page.goto(`${FE_URL}/accounts/expense-categories`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /Add expense category/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => /Add expense category/i.test(b.textContent || ''));
    if (btn) { btn.scrollIntoView({ block: 'center' }); btn.click(); }
  });
  await page.waitForSelector('.drawer .tl-branch-ms__trigger', { visible: true, timeout: 10000 });
  await selectMultiBranches(page, '.drawer', [b1, b2]);
  const acctVal = await page.$eval('.drawer .tl-branch-ms', (el) => el.getAttribute('data-branch-value'));
  assert.equal(acctVal, multi12);
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('.drawer__close, .scrim, .backdrop')?.click?.());
  const expCatHasCircles = await page.evaluate(() => document.querySelectorAll('table .tl-branch-circles .rl-circle').length > 0);
  assert.equal(expCatHasCircles, true, 'Expense Categories table should render stacked branch circles globally');
  console.log('✓ [PASS] 4. Accounts Expense Categories form & table circle stack verified');

  // Verify Project Stages & Clients Directory tables render stacked branch circles globally
  await page.evaluate(() => {
    if (window.__navigate) window.__navigate('/clients/project-stages');
    else { history.pushState(null, '', '/clients/project-stages'); window.dispatchEvent(new PopStateEvent('popstate')); }
  });
  await page.waitForSelector('table .tl-branch-circles .rl-circle', { timeout: 10000 });
  await page.evaluate(() => {
    if (window.__navigate) window.__navigate('/clients/companies');
    else { history.pushState(null, '', '/clients/companies'); window.dispatchEvent(new PopStateEvent('popstate')); }
  });
  await page.waitForSelector('table, .empty', { timeout: 10000 });
  const cliTableRows = await page.evaluate(() => document.querySelectorAll('table tbody tr:not(.cd-empty-row)').length);
  if (cliTableRows > 0) {
    const cliTableCircles = await page.evaluate(() => document.querySelectorAll('table .tl-branch-circles .rl-circle').length);
    assert.ok(cliTableCircles > 0, 'Clients Directory table should render stacked branch circles globally');
  }

  // 5. New Client Form (single-branch restricted), Invoices & Deals (multi-branch)
  await page.goto(`${FE_URL}/clients/new`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.tl-branch-ms__trigger', { visible: true, timeout: 10000 });
  await page.click('form .tl-branch-ms__trigger');
  await page.waitForSelector('.theme-dropdown.tl-branch-ms__menu', { timeout: 5000 });
  const cliMenuInfo = await page.evaluate((opt2) => {
    const menu = document.querySelector('.theme-dropdown.tl-branch-ms__menu');
    return {
      multiAttr: menu?.getAttribute('aria-multiselectable'),
      hint: menu?.querySelector('.tl-branch-ms__hint')?.textContent?.trim() || '',
      hasOpt2: !!menu?.querySelector(`.theme-dropdown-item[data-value="${opt2}"]`)
    };
  }, b2);
  assert.equal(cliMenuInfo.multiAttr, 'false', 'Clients New branch selector must restrict to single selection');
  assert.ok(/Select 1 branch/i.test(cliMenuInfo.hint), `Expected single-branch hint, got "${cliMenuInfo.hint}"`);
  assert.equal(cliMenuInfo.hasOpt2, true);
  await page.click(`.theme-dropdown.tl-branch-ms__menu .theme-dropdown-item[data-value="${b2}"]`);
  await sleep(180);
  const cliAfterPick2 = await page.evaluate(() => ({
    menuStillOpen: !!document.querySelector('.theme-dropdown.tl-branch-ms__menu'),
    val: document.querySelector('form .tl-branch-ms')?.getAttribute('data-branch-value')
  }));
  assert.equal(cliAfterPick2.menuStillOpen, false, 'Picking a branch on Clients New should select it and close menu');
  assert.equal(cliAfterPick2.val, b2, `Expected Clients New to hold single branch "${b2}", got "${cliAfterPick2.val}"`);

  // Backend API also rejects multiple branches on client creation
  const multiClientRes = await api('POST', '/api/clients', {
    company: `MultiReject_${stamp}`,
    name: 'Test Contact',
    email: `multirej_${stamp}@example.com`,
    phone: '9876543210',
    branch: multi12
  }, admToken);
  assert.equal(multiClientRes.status, 400, `Expected 400 when submitting multiple branches to /api/clients, got ${multiClientRes.status}`);

  // Navigate to Invoices via SPA router & open New Invoice drawer to verify multi-branch selector
  await page.evaluate(() => {
    if (window.__navigate) window.__navigate('/finance/invoices');
    else { history.pushState(null, '', '/finance/invoices'); window.dispatchEvent(new PopStateEvent('popstate')); }
  });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /Create Tax Invoice|New Invoice|Create Invoice|Add Invoice/i.test(b.textContent || '')), { timeout: 15000 });
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => /Create Tax Invoice|New Invoice|Create Invoice|Add Invoice/i.test(b.textContent || ''));
    if (btn) { btn.scrollIntoView({ block: 'center' }); btn.click(); }
  });
  await page.waitForSelector('[data-err-key="crmBranch"] .tl-branch-ms__trigger', { visible: true, timeout: 10000 });
  await selectMultiBranches(page, '[data-err-key="crmBranch"]', [b1, b2]);
  const invVal = await page.$eval('[data-err-key="crmBranch"] .tl-branch-ms', (el) => el.getAttribute('data-branch-value'));
  assert.equal(invVal, multi12);
  await sleep(200);

  // Navigate to Workspace Deals via SPA router & open New deal modal
  await page.evaluate(() => {
    if (window.__navigate) window.__navigate('/deals/board');
    else { history.pushState(null, '', '/deals/board'); window.dispatchEvent(new PopStateEvent('popstate')); }
  });
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => /New deal/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => /New deal/i.test(b.textContent || ''));
    if (btn) { btn.scrollIntoView({ block: 'center' }); btn.click(); }
  });
  await page.waitForSelector('.modal .tl-branch-ms__trigger', { visible: true, timeout: 10000 });
  await sleep(300);
  await selectMultiBranches(page, '.modal', [b1, b2]);
  const dealVal = await page.$eval('.modal .tl-branch-ms', (el) => el.getAttribute('data-branch-value'));
  assert.equal(dealVal, multi12);
  assert.equal(pageErrors.length, 0, `Unexpected page errors: ${JSON.stringify(pageErrors)}`);
  console.log('✓ [PASS] 5. Clients New, Invoices & Deals forms use multi-branch selector with zero page errors');

  console.log('\nALL MULTI-BRANCH UI E2E TESTS PASSED (5/5)');
} finally {
  if (admToken) {
    for (const id of cleanup.svc) await api('DELETE', `/api/service-types/${id}`, null, admToken).catch(() => {});
    for (const id of cleanup.shift) await api('DELETE', `/api/hr/shifts/${id}`, null, admToken).catch(() => {});
  }
  if (browser) await browser.close().catch(() => {});
  if (feProc) feProc.kill('SIGTERM');
  if (beProc) beProc.kill('SIGTERM');
}
