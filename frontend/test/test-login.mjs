// Login screen (Glassy Login V3) UI/UX + real sign-in workflow.
// Runs against the real SPA + API (E2E_BASE, default http://localhost:5002).
import puppeteer from 'puppeteer';
import { E2E_BASE, SEED_USERS, requireBackend } from './helpers/session.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runLoginTests() {
  await requireBackend();
  const BASE_URL = `${E2E_BASE}/login`;
  console.log('[TEST-RUNNER] Launching Chromium to test Glassy Login V3 screen...');
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox', '--no-proxy-server'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|status of 401|Failed to load resource/.test(msg.text())) {
      errors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => errors.push(err.toString()));

  let passed = 0;
  let failed = 0;
  const assert = (name, condition, details = '') => {
    if (condition) { passed++; console.log(`  ✓ [PASS] ${name}`); }
    else { failed++; console.error(`  ✗ [FAIL] ${name} - ${details}`); }
  };

  const enter = async (selector, text) => {
    await page.focus(selector);
    await page.evaluate((s) => document.querySelector(s).select(), selector);
    await page.keyboard.press('Backspace');
    if (text) await page.keyboard.sendCharacter(text);
  };
  const clickSubmit = () => page.evaluate(() => document.querySelector('.submit-btn').click());
  const errText = () => page.evaluate(() => document.querySelector('.glv3-error-msg[role="alert"]')?.innerText || '');

  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await sleep(950);

    console.log('\n--- 1. GLASSY LOGIN V3 LAYOUT, SILK BACKDROP & BEVELED STAGE ---');
    const layout = await page.evaluate(() => {
      const card = document.querySelector('.glass-blur-panel');
      const stage = document.querySelector('.tilt-zone');
      const bgWrap = document.querySelector('.glv3-bg-wrap');
      const bgGrid = document.querySelector('.glv3-bg-grid');
      const canvas = document.querySelector('.glv3-bg-canvas');
      const btn = document.querySelector('.submit-btn');
      const cr = stage?.getBoundingClientRect();
      const probe = (v, p = 'backgroundColor') => {
        const d = document.createElement('span');
        d.style[p] = v;
        document.body.appendChild(d);
        const c = getComputedStyle(d)[p];
        d.remove();
        return c;
      };
      return {
        hasGlv3: document.documentElement.classList.contains('glv3-active') && !!document.querySelector('main.glv3-page'),
        hasCard: !!card,
        hasStructuredBg: !!bgWrap && !!bgGrid && getComputedStyle(bgGrid).backgroundImage.includes('linear-gradient'),
        hasCanvas: !!canvas && canvas.width > 0 && canvas.height > 0,
        usesThemeColor: !!btn && getComputedStyle(btn).backgroundColor === probe('var(--primary)'),
        hasChips: !!document.querySelector('.chip-tl') && !!document.querySelector('.chip-br'),
        hasClips: !!document.querySelector('#glv3-card-clip') && !!document.querySelector('#glv3-chip-clip'),
        cardW: cr ? Math.round(cr.width) : 0,
        cardH: cr ? Math.round(cr.height) : 0,
        noScroll: document.documentElement.scrollWidth <= window.innerWidth,
      };
    });
    assert('Glassy Login V3 stage, frosted glass panel, beveled chips, and SVG clipPaths rendered', layout.hasGlv3 && layout.hasCard && layout.hasChips && layout.hasClips);
    assert('Structured theme-colored background grid, silk canvas, and --primary accent active', layout.hasStructuredBg && layout.hasCanvas && layout.usesThemeColor);
    assert('Desktop card stage is 580x530 with zero horizontal overflow', layout.cardW === 580 && layout.cardH === 530 && layout.noScroll, `${layout.cardW}x${layout.cardH}`);

    console.log('\n--- 2. CONTENT & ALIGNMENT ---');
    const content = await page.evaluate(() => ({
      title: document.querySelector('.login-title')?.innerText.replace(/\s+/g, ' ').trim(),
      desc: document.querySelector('.subtitle')?.innerText,
      idPh: document.querySelector('#glv3_ident')?.placeholder,
      pwPh: document.querySelector('#glv3_pass')?.placeholder,
      forgot: document.querySelector('.forgot-link')?.innerText,
      submit: document.querySelector('.submit-btn')?.innerText.trim(),
      hasRemember: !!document.querySelector('.checkbox-label'),
      hasSocial: document.querySelectorAll('.social-btn').length === 2,
    }));
    assert('Heading "Welcome Back" with subtitle shown', content.title === 'Welcome Back' && /credentials/i.test(content.desc || ''), JSON.stringify(content));
    assert('Remember me, Forgot password?, Sign In button, and Google/Apple buttons present', content.hasRemember && /Forgot password/i.test(content.forgot || '') && /Sign In/i.test(content.submit || '') && content.hasSocial, JSON.stringify(content));

    console.log('\n--- 3. VALIDATION ---');
    await clickSubmit();
    await sleep(400);
    let msg = await errText();
    assert('Empty username shows inline alert and stays on login', /valid username or email/i.test(msg) && page.url().includes('/login'), msg);
    await enter('#glv3_ident', SEED_USERS.Admin.email);
    await clickSubmit();
    await sleep(400);
    msg = await errText();
    assert('Missing/short password shows inline alert and stays on login', msg.length > 0 && page.url().includes('/login'), msg || '(no message)');
    await enter('#glv3_pass', 'definitely-wrong-password');
    await clickSubmit();
    await sleep(1200);
    msg = await errText();
    assert('Wrong password is rejected by server with alert and stays on login', msg.length > 0 && page.url().includes('/login'), msg || '(no message)');

    console.log('\n--- 4. PASSWORD VISIBILITY TOGGLE ---');
    const typeOf = () => page.evaluate(() => document.querySelector('#glv3_pass').type);
    const before = await typeOf();
    await page.evaluate(() => document.querySelector('.password-toggle-btn').click());
    await sleep(180);
    const after = await typeOf();
    assert('Eye button toggles password between hidden and visible', before === 'password' && after === 'text', `${before} -> ${after}`);
    await page.evaluate(() => document.querySelector('.password-toggle-btn').click());
    await sleep(180);
    assert('Eye button hides the password again', (await typeOf()) === 'password');

    console.log('\n--- 5. AUTHENTICATION & LOGIN WORKFLOW ---');
    await enter('#glv3_pass', SEED_USERS.Admin.password);
    await clickSubmit();
    await page.waitForFunction(() => !location.pathname.startsWith('/login') && !!document.querySelector('.app'), { timeout: 15000 }).catch(() => {});
    await sleep(600);
    const mainAppMounted = await page.evaluate(() => !!document.querySelector('.app'));
    const themeCleaned = await page.evaluate(() => !document.documentElement.classList.contains('glv3-active'));
    assert('Valid credentials sign in to CRM workspace and remove glv3-active class', !page.url().includes('#') && !page.url().includes('/login') && mainAppMounted && themeCleaned, `URL: ${page.url()}`);
    const session = await page.evaluate(() => ({ token: !!sessionStorage.getItem('tessly:jwt'), role: sessionStorage.getItem('tessly:role') }));
    assert('JWT and role are kept in the session', session.token && session.role === 'Admin', JSON.stringify(session));

    console.log('\n--- 6. SIGN-OUT & PROTECTED REDIRECT ---');
    await page.evaluate(() => { sessionStorage.clear(); });
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await sleep(600);
    assert('Without a session, /login shows the Glassy Login V3 card', await page.evaluate(() => !!document.querySelector('.glv3-page')) && !page.url().includes('#'));
    await page.goto(`${E2E_BASE}/clients/companies`, { waitUntil: 'networkidle2' });
    await sleep(600);
    assert('Without a session a protected deep link redirects to login', page.url().includes('/login') || page.url().includes('/signin'), page.url());

    console.log('\n--- 7. RESPONSIVE (MOBILE) ---');
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    await page.setViewport({ width: 390, height: 844 });
    await sleep(500);
    const mobile = await page.evaluate(() => {
      const r = document.querySelector('.tilt-zone').getBoundingClientRect();
      return { fits: r.left >= 0 && r.right <= window.innerWidth, noScroll: document.documentElement.scrollWidth <= window.innerWidth };
    });
    assert('Card fits a 390px phone viewport with no horizontal scroll', mobile.fits && mobile.noScroll, JSON.stringify(mobile));
    await page.setViewport({ width: 1440, height: 900 });

    console.log('\n--- 8. DEV-ONLY QUICK-LOGIN GATE AUDIT ---');
    const isViteDev = /localhost:1234/.test(E2E_BASE);
    if (!isViteDev) {
      const hasDevDock = await page.evaluate(() => !!document.querySelector('.glv3-dev-dock, [data-dev-only]'));
      assert('No quick-login list rendered outside Vite dev server', hasDevDock === false);
    } else {
      assert('Dev quick-login dock present on Vite dev server', (await page.evaluate(() => document.querySelectorAll('.glv3-dev-dock__item').length)) >= 3);
    }

    console.log('\n--- 9. ERROR & CONSOLE AUDIT ---');
    assert('Zero uncaught errors during the login walkthrough', errors.length === 0, JSON.stringify(errors));
  } catch (err) {
    console.error('Test execution error:', err);
    failed++;
  } finally {
    await browser.close();
  }

  console.log('\n===========================================');
  console.log(`LOGIN UI/UX TEST RESULT: ${passed} passed, ${failed} failed`);
  console.log('===========================================\n');
  if (failed > 0) process.exit(1);
}

runLoginTests();
