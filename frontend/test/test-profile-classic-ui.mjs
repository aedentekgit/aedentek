/**
 * Headless Chromium E2E test for the classic Profile UI/UX (/profile),
 * checking layout geometry, password eye toggles, icon-hijack immunity,
 * mobile responsiveness, and MongoDB profile save + restore.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const BE_PORT = 5104;
const FE_PORT = 1246;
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
let origProfile = null;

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

  const meBefore = await api('GET', '/api/auth/me', null, admToken);
  assert.equal(meBefore.status, 200);
  origProfile = meBefore.data.user;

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

  // Navigate to /profile via SPA router
  await page.evaluate(() => {
    if (window.__navigate) window.__navigate('/profile');
    else { history.pushState(null, '', '/profile'); window.dispatchEvent(new PopStateEvent('popstate')); }
  });
  await page.waitForSelector('#profile-form', { timeout: 10000 });
  await sleep(500);

  await page.screenshot({ path: '/Users/aedenteka/.gemini/antigravity/brain/183e06ec-72f1-4d41-ae1c-6586c9778e3e/scratch/profile-classic-verified.png' }).catch(() => {});

  const layout = await page.evaluate(() => {
    const lay = document.querySelector('.pr-layout');
    const rail = document.querySelector('.pr-rail');
    const main = document.querySelector('.pr-main-wrap');
    const grids = Array.from(document.querySelectorAll('#profile-form .pr-form-grid'));
    const hijackedBtns = document.querySelectorAll('.pr-eye-btn.tl-act, .pr-change-pw-btn.tl-act').length;
    const text = document.body.innerText || '';
    const fieldNames = ['name', 'username', 'email', 'phone', 'role', 'password', 'confirm']
      .map((n) => Boolean(document.querySelector(`#profile-form input[name="${n}"]`)));
    const rRect = rail ? rail.getBoundingClientRect() : null;
    const mRect = main ? main.getBoundingClientRect() : null;
    return {
      hasLayout: Boolean(lay),
      layCols: lay ? getComputedStyle(lay).gridTemplateColumns.split(' ').length : 0,
      railLeft: rRect ? rRect.left : 0,
      railRight: rRect ? rRect.right : 0,
      mainLeft: mRect ? mRect.left : 0,
      gridCols: grids.map((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length),
      hijackedBtns,
      allFieldsPresent: fieldNames.every(Boolean),
      hasHeadings: text.includes('Your profile') && text.includes('Full name') && text.includes('Sign-in') && text.includes('Role (view only)'),
      overflowX: document.documentElement.scrollWidth > window.innerWidth
    };
  });

  assert.equal(layout.hasLayout, true);
  assert.equal(layout.layCols, 2, 'Expected 2-column classic layout on desktop');
  assert.ok(layout.railRight <= layout.mainLeft, `Identity rail (${layout.railRight}) sits neatly left of profile sheet (${layout.mainLeft})`);
  assert.deepEqual(layout.gridCols, [2, 2, 2], 'Every sectioned field group uses balanced 2-column grid');
  assert.equal(layout.hijackedBtns, 0, 'Password eye & Change buttons must not be hijacked by .tl-act');
  assert.equal(layout.allFieldsPresent, true);
  assert.equal(layout.hasHeadings, true);
  assert.equal(layout.overflowX, false, 'No horizontal overflow at 1440px');
  console.log('✓ [PASS] 1. Classic Profile desktop 2-column rail + sectioned form geometry verified');

  // Test password visibility toggle accessibility & state
  const pwEye = await page.$('#profile-form .pr-pw-wrap .pr-eye-btn');
  assert.ok(pwEye, 'Password eye button missing');
  assert.equal(await page.$eval('#profile-form input[name="password"]', (el) => el.type), 'password');
  await pwEye.click();
  assert.equal(await page.$eval('#profile-form input[name="password"]', (el) => el.type), 'text');
  assert.equal(await page.$eval('#profile-form .pr-pw-wrap .pr-eye-btn', (el) => el.getAttribute('aria-pressed')), 'true');
  await pwEye.click();
  assert.equal(await page.$eval('#profile-form input[name="password"]', (el) => el.type), 'password');
  console.log('✓ [PASS] 2. Password show/hide toggle & aria-pressed verified');

  // Test Discard + Save flow
  const testPhone = '9876543210';
  await page.$eval('#profile-form input[name="phone"]', (el) => { el.focus(); });
  await page.click('#profile-form input[name="phone"]', { clickCount: 3 });
  await page.type('#profile-form input[name="phone"]', testPhone);
  await sleep(150);
  assert.ok(await page.$('#profile-form .pr-dirty-hint.is-dirty'), 'Expected dirty state indicator after edit');
  await page.click('#profile-form button.btn--ghost');
  await sleep(150);
  const afterDiscard = await page.$eval('#profile-form input[name="phone"]', (el) => el.value);
  assert.equal(afterDiscard, origProfile.phone || '', 'Discard restores original phone');

  // Now actually save and verify persistence in MongoDB
  await page.click('#profile-form input[name="phone"]', { clickCount: 3 });
  await page.type('#profile-form input[name="phone"]', testPhone);
  await page.click('#profile-form button[type="submit"]');
  await page.waitForFunction(() => (document.body.innerText || '').includes('Profile saved'), { timeout: 8000 });
  const meAfter = await api('GET', '/api/auth/me', null, admToken);
  assert.equal(meAfter.data.user.phone, testPhone);
  console.log('✓ [PASS] 3. Profile Discard & Save changes persisted cleanly in MongoDB');

  // Check mobile 390px responsiveness
  await page.setViewport({ width: 390, height: 844 });
  await sleep(250);
  const mobile = await page.evaluate(() => ({
    layCols: document.querySelector('.pr-layout') ? getComputedStyle(document.querySelector('.pr-layout')).gridTemplateColumns.split(' ').length : 0,
    gridCols: document.querySelector('.pr-form-grid') ? getComputedStyle(document.querySelector('.pr-form-grid')).gridTemplateColumns.split(' ').length : 0,
    overflowX: document.documentElement.scrollWidth > window.innerWidth
  }));
  assert.equal(mobile.layCols, 1, 'Expected single-column stack on mobile');
  assert.equal(mobile.gridCols, 1, 'Expected single-column inputs on mobile');
  assert.equal(mobile.overflowX, false, 'No horizontal overflow on 390px mobile');
  assert.equal(pageErrors.length, 0, `Unexpected page errors: ${JSON.stringify(pageErrors)}`);
  console.log('✓ [PASS] 4. Classic Profile responsive stacking & zero page errors verified');

  console.log('\nALL CLASSIC PROFILE UI E2E TESTS PASSED (4/4)');
} finally {
  if (admToken && origProfile) {
    await api('PUT', '/api/auth/profile', {
      name: origProfile.name,
      username: origProfile.username,
      email: origProfile.email,
      phone: origProfile.phone || '',
      branch: origProfile.branch
    }, admToken).catch(() => {});
  }
  if (browser) await browser.close().catch(() => {});
  if (feProc) feProc.kill('SIGTERM');
  if (beProc) beProc.kill('SIGTERM');
}
