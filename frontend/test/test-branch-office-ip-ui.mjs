/**
 * Branch Office Public IP & Remote Access Exemption — Browser UI E2E Test
 * Tests:
 *   1. /hr/branches: empty initial ipRestrictionMode select, "Use Current Public IP" detection button,
 *      IP chip add/remove, saving a Strict company branch with Office IP, table badge display, edit & cleanup.
 *   2. /hr/logins: "Allow remote access" switch toggle create/edit flow and "Remote OK" row badge.
 *   3. Real Sign-in screen enforcement when strict branch user attempts login from unauthorized IP.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.join(__dirname, '../../backend/.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

process.env.NODE_ENV = 'test';
process.env.TRUST_PROXY = '1';
process.env.PORT = '5096';

const { default: app } = await import('../../backend/src/server.js');
const { connectDB, disconnectDB } = await import('../../backend/src/config/db.js');
const { seedRoles } = await import('../../backend/src/controllers/roleController.js');
const { seedUserData } = await import('../../backend/src/utils/seedUsers.js');
const { default: Branch } = await import('../../backend/src/models/Branch.js');
const { default: User } = await import('../../backend/src/models/User.js');
const { default: Staff } = await import('../../backend/src/models/Staff.js');

const API_PORT = 5096;
const UI_PORT = 8096;
const FE_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

let apiServer;
let uiServer;
let browser;

let passed = 0;
let failed = 0;
const record = (cond, label, detail = '') => {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${label}${detail ? ` (${detail})` : ''}`);
  }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ts = Date.now();
const UI_BRANCH_NAME = `Aedentek Malaysia UI ${ts}`;
const UI_USER_NAME = `uiip${ts}`;
const CLEANUP_BRANCH_NAMES = [UI_BRANCH_NAME];
const CLEANUP_USERNAMES = [UI_USER_NAME];

function startUiServer() {
  return new Promise((resolve) => {
    uiServer = http.createServer((req, res) => {
      if (req.url.startsWith('/api/')) {
        const headers = { ...req.headers };
        if (!headers['x-forwarded-for']) {
          headers['x-forwarded-for'] = '49.205.88.77';
        }
        const upstream = http.request(
          { host: '127.0.0.1', port: API_PORT, path: req.url, method: req.method, headers },
          (upRes) => {
            res.writeHead(upRes.statusCode, upRes.headers);
            upRes.pipe(res);
          }
        );
        upstream.on('error', () => {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, message: 'API proxy unreachable' }));
        });
        req.pipe(upstream);
        return;
      }

      const cleanUrl = req.url.split('?')[0];
      let filePath = path.join(FE_ROOT, cleanUrl === '/' ? 'index.html' : cleanUrl);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(FE_ROOT, 'index.html');
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    uiServer.listen(UI_PORT, () => resolve());
  });
}

async function run() {
  console.log('--- STARTING BRANCH OFFICE IP UI E2E TESTS ---');
  await connectDB();
  await seedRoles();
  await seedUserData();
  app.set('trust proxy', 1);
  apiServer = app.listen(API_PORT);
  await startUiServer();

  try {
    const loginRes = await fetch(`http://127.0.0.1:${UI_PORT}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '49.205.88.77' },
      body: JSON.stringify({ email: 'admin@tessly.local', password: 'password123' })
    });
    const loginJson = await loginRes.json();
    record(loginRes.ok && Boolean(loginJson.token), 'Test admin authenticated');

    browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 900 });

    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.evaluateOnNewDocument((token, user) => {
      const exp = Date.now() + 24 * 60 * 60 * 1000;
      sessionStorage.setItem('tessly:jwt', token);
      sessionStorage.setItem('tessly:token', token);
      sessionStorage.setItem('tessly:authKey', token);
      sessionStorage.setItem('tessly:tokenExp', String(exp));
      sessionStorage.setItem('tessly:role', user.role || 'Admin');
      if (Array.isArray(user.allowedPages)) sessionStorage.setItem('tessly:allowedPages', JSON.stringify(user.allowedPages));
      if (user.id) sessionStorage.setItem('tessly:me', String(user.id));
    }, loginJson.token, loginJson.user);

    // 1. Branches UI & IP detection
    await page.goto(`http://127.0.0.1:${UI_PORT}/hr/branches`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('select[name="ipRestrictionMode"]', { timeout: 15000 });
    await page.waitForSelector('[data-testid="detect-office-ip-btn"]', { timeout: 10000 });

    const initialMode = await page.$eval('select[name="ipRestrictionMode"]', (el) => el.value);
    const initialIps = await page.$eval('[data-testid="branch-allowed-ips-input"]', (el) => el.value);
    record(initialMode === '' && initialIps === '', 'Branch form IP restriction select & input start empty');

    await page.type('input[placeholder="Bandra"]', UI_BRANCH_NAME);
    await page.type('input[placeholder="Mumbai"]', 'Kuala Lumpur');
    await page.select('select[name="ipRestrictionMode"]', 'strict');
    await page.click('[data-testid="detect-office-ip-btn"]');
    await sleep(600);

    const detectedVal = await page.$eval('[data-testid="branch-allowed-ips-input"]', (el) => el.value);
    const chipCount = await page.$$eval('.ip-chip', (els) => els.length);
    record(detectedVal.includes('49.205.88.77') && chipCount === 1, 'Use Current Public IP button populates detected IP & renders IP chip', `val=${detectedVal}, chips=${chipCount}`);

    await page.click('form button[type="submit"]');
    await page.waitForSelector('.hr-toolbar input[placeholder="Search…"]', { timeout: 8000 });
    await sleep(600);
    await page.type('.hr-toolbar input[placeholder="Search…"]', UI_BRANCH_NAME);
    await page.waitForFunction(
      (bName) => Array.from(document.querySelectorAll('table tbody tr')).some((tr) => tr.textContent.includes(bName)),
      { timeout: 8000 },
      UI_BRANCH_NAME
    ).catch(() => {});

    const tableInfo = await page.evaluate((branchName) => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      const hit = rows.find((tr) => tr.textContent.includes(branchName));
      return {
        found: Boolean(hit),
        hasStrictBadge: Boolean(hit && hit.querySelector('.branch-ip-badge--strict')),
        text: hit ? hit.textContent : ''
      };
    }, UI_BRANCH_NAME);
    record(tableInfo.found && tableInfo.hasStrictBadge && tableInfo.text.includes('49.205.88.77'), 'Saved branch renders Strict badge & IP in Office IP column', `found=${tableInfo.found}, text=${tableInfo.text}`);

    // Create a Staff member in MongoDB assigned to the newly UI-created strict branch so Logins modal can link to them
    const savedBranchDoc = await Branch.findOne({ name: UI_BRANCH_NAME }).lean();
    if (savedBranchDoc) {
      await Staff.create({
        staffCode: `STF-UI-${ts}`,
        employeeCode: `EMP-UI-${ts}`,
        firstName: 'UIIP',
        lastName: 'Staff',
        email: `${UI_USER_NAME}@example.test`,
        branch: savedBranchDoc.name,
        branchIds: [savedBranchDoc._id],
        role: 'Staff',
        accessLevel: 'Staff',
        joiningDate: '2026-12-01',
        status: 'Active'
      });
    }

    // 2. Logins UI: Allow Remote Access toggle
    await page.goto(`http://127.0.0.1:${UI_PORT}/hr/logins`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="new-login-btn"]', { timeout: 15000 });
    await page.click('[data-testid="new-login-btn"]');
    await page.waitForSelector('[data-testid="allow-remote-access-toggle"]', { timeout: 8000 });
    await page.waitForSelector('[data-testid="login-staff-select"]', { timeout: 8000 });

    const toggleDefault = await page.$eval('[data-testid="allow-remote-access-toggle"]', (el) => el.checked);
    record(toggleDefault === false, 'New Login modal starts with Allow Remote Access disabled');

    await sleep(400);
    const pickedStaff = await page.evaluate((branchName) => {
      const sel = document.querySelector('[data-testid="login-staff-select"]');
      if (!sel) return false;
      const opt = Array.from(sel.options).find((o) => o.textContent.includes('UIIP') || o.textContent.includes(branchName));
      if (!opt) return false;
      sel.value = opt.value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, UI_BRANCH_NAME);
    record(pickedStaff, 'New Login modal selected Staff assigned to strict branch');

    await page.$eval('input[name="loginUsername"]', (el) => { el.value = ''; });
    await page.type('input[name="loginUsername"]', UI_USER_NAME);
    await page.type('input[name="loginPassword"]', 'secret123');
    await page.click('[data-testid="allow-remote-access-toggle"]');
    await page.click('[data-testid="save-login-btn"]');
    await page.waitForFunction(
      (uname) => Boolean(document.querySelector(`tr[data-login-username="${uname}"]`)),
      { timeout: 8000 },
      UI_USER_NAME
    ).catch(() => {});

    const loginRowState = await page.evaluate((uname) => {
      const row = document.querySelector(`tr[data-login-username="${uname}"]`);
      return {
        found: Boolean(row),
        hasRemoteBadge: Boolean(row && row.querySelector('.rl-tag-mini--remote'))
      };
    }, UI_USER_NAME);
    record(loginRowState.found && loginRowState.hasRemoteBadge, 'Saved login shows Remote OK badge in logins table');

    // Toggle Remote Access OFF via Edit modal so next step verifies Sign-in block
    if (loginRowState.found) {
      await page.evaluate((uname) => {
        const row = document.querySelector(`tr[data-login-username="${uname}"]`);
        const editBtn = row?.querySelector('button[aria-label^="Edit"]');
        editBtn?.click();
      }, UI_USER_NAME);
      await page.waitForSelector('[data-testid="allow-remote-access-toggle"]', { timeout: 6000 });
      const editChecked = await page.$eval('[data-testid="allow-remote-access-toggle"]', (el) => el.checked);
      record(editChecked === true, 'Edit Login modal loads saved Allow Remote Access = true');
      await page.click('[data-testid="allow-remote-access-toggle"]');
      await page.click('[data-testid="save-login-btn"]');
      await page.waitForFunction(
        (uname) => {
          const row = document.querySelector(`tr[data-login-username="${uname}"]`);
          return row && !row.querySelector('.rl-tag-mini--remote');
        },
        { timeout: 8000 },
        UI_USER_NAME
      ).catch(() => {});
    } else {
      record(false, 'Edit Login modal loads saved Allow Remote Access = true', 'Skipped because created login row was missing');
    }

    // 3. Sign-in screen blocked when X-Forwarded-For is outside strict branch IP
    const guestPage = await browser.newPage();
    await guestPage.setViewport({ width: 1280, height: 800 });
    await guestPage.setExtraHTTPHeaders({ 'X-Forwarded-For': '198.51.100.77' });
    await guestPage.goto(`http://127.0.0.1:${UI_PORT}/`, { waitUntil: 'domcontentloaded' });
    await guestPage.waitForSelector('input[type="password"]', { timeout: 15000 });

    const userInput = await guestPage.$('input[name="email"], input[name="username"], input[type="text"], input[type="email"]');
    await userInput.type(UI_USER_NAME);
    await guestPage.type('input[type="password"]', 'secret123');
    await guestPage.click('button[type="submit"]');
    await sleep(900);

    const blockedUi = await guestPage.evaluate(() => {
      const bodyText = document.body.innerText || '';
      const hasToken = Boolean(sessionStorage.getItem('tessly:token'));
      return {
        hasToken,
        mentionsRestriction: /restricted|office wi-fi|198\.51\.100\.77/i.test(bodyText)
      };
    });
    record(!blockedUi.hasToken && blockedUi.mentionsRestriction, 'Sign-in screen shows office Wi-Fi IP restriction message and blocks remote login');
    record(pageErrors.length === 0, 'Zero uncaught pageerrors during UI flow', pageErrors.join('; '));
    await guestPage.close();
  } catch (err) {
    failed += 1;
    console.error('\n[UI-TEST-ERROR]', err);
  } finally {
    if (browser) await browser.close();
    await User.deleteMany({ username: { $in: CLEANUP_USERNAMES } });
    await Staff.deleteMany({ branch: { $in: CLEANUP_BRANCH_NAMES } });
    await Branch.deleteMany({ name: { $in: CLEANUP_BRANCH_NAMES } });
    if (uiServer) uiServer.close();
    if (apiServer) apiServer.close();
    console.log(`\nBRANCH OFFICE IP UI RESULT: ${passed} passed, ${failed} failed`);
    await disconnectDB();
    process.exit(failed > 0 ? 1 : 0);
  }
}

run();
