/**
 * E2E Verification: Roles & Access (/hr/roles)
 *   1. Overlapping Circular Badge Stack UI/UX (matching Image 1: blue ALL circle, overlapping purple circles)
 *   2. Full Branch Integration across Role Directory, Create/Edit Modal, Global Header Filter, Auth Session, and Employee Form
 *
 * Run: node test/test-roles-branch-ui.mjs  (requires FE :1234 + BE :5001)
 */
import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '../../test-reports/roles-branch-ui');
fs.mkdirSync(OUT, { recursive: true });

const FE = process.env.FE_URL || 'http://localhost:1234';
const BE = process.env.BE_URL || 'http://localhost:5001';
const TAG = Date.now().toString().slice(-5);

const ROLE_MULTI_BRANCH = `Branch Ops ${TAG}`;
const ROLE_BANDRA_ONLY = `Bandra Lead ${TAG}`;
const EMP_USER = `bandra.lead.${TAG}`;
const EMP_PASS = 'BranchPass123!';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
let adminKey = '';
const createdRoleIds = [];
let createdStaffId = null;

async function test(id, category, name, fn) {
  const start = Date.now();
  try {
    const detail = (await fn()) || 'OK';
    const ms = Date.now() - start;
    results.push({ id, category, name, status: 'PASS', ms, detail });
    console.log(`✓ [PASS] ${id}: ${name} — ${detail}`);
  } catch (err) {
    const ms = Date.now() - start;
    results.push({ id, category, name, status: 'FAIL', ms, detail: err.message });
    console.error(`✗ [FAIL] ${id}: ${name} -> ${err.message}`);
  }
}

const api = async (method, urlPath, { body, key } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (key) {
    headers['Authorization'] = `Bearer ${key}`;
    headers['X-Auth-Key'] = key;
  }
  const r = await fetch(BE + urlPath, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await r.json(); } catch {}
  return { status: r.status, ok: r.ok, data };
};

const loginInBrowser = async (page, ident, pass) => {
  await page.evaluate(() => {
    try { localStorage.removeItem('tessly:rememberedIdent'); } catch {}
  }).catch(() => {});
  await page.goto(`${FE}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[name="email"]', { timeout: 15000 });
  await page.evaluate(() => {
    for (const sel of ['input[name="email"]', 'input[name="password"]']) {
      const el = document.querySelector(sel);
      if (el && el.value) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(el, '');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  });
  await page.type('input[name="email"]', ident);
  await page.type('input[name="password"]', pass);
  await page.click('button.submit-btn, button.lg-submit');
  await page.waitForSelector('.side', { timeout: 15000 });
  await sleep(700);
};

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });

try {
  const loginRes = await api('POST', '/api/auth/login', { body: { identifier: 'admin@tessly.local', password: 'password123' } });
  assert.equal(loginRes.status, 200, 'Admin API login failed');
  adminKey = loginRes.data.authKey || loginRes.data.token;

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));

  await loginInBrowser(page, 'ines@caldermoss.co', 'marble88');

  await test('TC-RB-01', 'UI/UX', 'Roles table displays Branches and Allowed Pages columns with centered circular badges (blue ALL & overlapping purple)', async () => {
    await page.goto(`${FE}/hr/roles`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.rl-table', { timeout: 15000 });
    await sleep(700);

    const inspect = await page.evaluate(() => {
      const headers = [...document.querySelectorAll('.rl-table thead th')].map((th) => th.textContent.trim().toUpperCase());
      const rows = [...document.querySelectorAll('.rl-table tbody tr[data-row]')].map((tr) => {
        const name = tr.getAttribute('data-role-name');
        const brCell = tr.querySelector('[data-circle-kind="branches"]');
        const pgCell = tr.querySelector('[data-circle-kind="pages"]');
        const brCircles = brCell ? [...brCell.querySelectorAll('.rl-circle')].map((c) => ({
          text: c.textContent.trim(),
          cls: c.className,
          ml: getComputedStyle(c).marginLeft,
          radius: getComputedStyle(c).borderRadius,
          bg: getComputedStyle(c).backgroundImage || getComputedStyle(c).backgroundColor
        })) : [];
        const pgCircles = pgCell ? [...pgCell.querySelectorAll('.rl-circle')].map((c) => ({
          text: c.textContent.trim(),
          cls: c.className,
          ml: getComputedStyle(c).marginLeft,
          radius: getComputedStyle(c).borderRadius
        })) : [];
        return { name, brCircles, pgCircles };
      });
      return { headers, rows };
    });

    assert.ok(inspect.headers.includes('BRANCHES'), `Missing BRANCHES column: ${inspect.headers.join(', ')}`);
    assert.ok(inspect.headers.includes('ALLOWED PAGES'), `Missing ALLOWED PAGES column: ${inspect.headers.join(', ')}`);

    const adminRow = inspect.rows.find((r) => r.name === 'Admin');
    assert.ok(adminRow, 'Admin row missing');
    assert.equal(adminRow.brCircles.length, 1);
    assert.equal(adminRow.brCircles[0].text, 'ALL');
    assert.ok(adminRow.brCircles[0].cls.includes('rl-circle--all'), 'Admin branches should use blue ALL circle');
    assert.equal(adminRow.pgCircles.length, 1);
    assert.equal(adminRow.pgCircles[0].text, 'ALL');
    assert.ok(adminRow.pgCircles[0].cls.includes('rl-circle--all'), 'Admin pages should use blue ALL circle');

    const mgrRow = inspect.rows.find((r) => r.name === 'Manager');
    assert.ok(mgrRow && mgrRow.pgCircles.length >= 2, 'Manager should show overlapping purple page circles');
    assert.ok(mgrRow.pgCircles.every((c) => c.cls.includes('rl-circle--item')), 'Manager pages should use purple item circles');
    assert.equal(mgrRow.pgCircles[1].ml, '-9px', `Second circle should overlap (-9px), got ${mgrRow.pgCircles[1].ml}`);

    return `Headers: ${inspect.headers.join(' | ')}; Admin=${adminRow.brCircles[0].text}/${adminRow.pgCircles[0].text}; Manager pages=${mgrRow.pgCircles.map((c) => c.text).join(',')}`;
  });

  await test('TC-RB-02', 'Modal & CRUD', 'Create custom role with multi-branch selection (Bandra + Andheri) and verify overlapping branch & page circles in table', async () => {
    await page.click('[data-testid="new-role-btn"]');
    await page.waitForSelector('.rl-modal', { timeout: 8000 });
    await page.type('input[name="roleName"]', ROLE_MULTI_BRANCH);

    // Open themed Branch dropdown and select Bandra & Andheri
    await page.click('[data-testid="branch-dropdown-trigger"]');
    await page.waitForSelector('[data-branch-opt="Bandra"]', { timeout: 4000 });
    await page.click('[data-branch-opt="Bandra"]');
    await sleep(150);
    await page.click('[data-branch-opt="Andheri"]');
    await sleep(150);

    // Verify All Branches pill is deselected and Bandra+Andheri are active
    const branchPillsState = await page.evaluate(() => ({
      allOn: document.querySelector('[data-branch-opt="All Branches"]')?.classList.contains('is-on'),
      bandraOn: document.querySelector('[data-branch-opt="Bandra"]')?.classList.contains('is-on'),
      andheriOn: document.querySelector('[data-branch-opt="Andheri"]')?.classList.contains('is-on')
    }));
    assert.equal(branchPillsState.allOn, false, 'All Branches should be off when specific branches are picked');
    assert.equal(branchPillsState.bandraOn, true, 'Bandra should be selected');
    assert.equal(branchPillsState.andheriOn, true, 'Andheri should be selected');

    await page.evaluate(() => {
      const minBtn = [...document.querySelectorAll('.rl-presets-bar button')].find((b) => /Minimal/i.test(b.textContent));
      if (minBtn) minBtn.click();
    });
    await sleep(150);
    await page.click('input[data-page-path="/accounts"]');
    await page.click('input[data-page-path="/deals"]');
    await page.evaluate(() => { const b = document.querySelector('.rl-modal__body'); if (b) b.scrollTop = 0; });
    await sleep(250);
    await page.screenshot({ path: path.join(OUT, '02_create_role_branch_modal.png') });

    await page.click('[data-testid="save-role-btn"]');
    await sleep(900);

    const rowData = await page.evaluate((roleName) => {
      const tr = document.querySelector(`.rl-table tr[data-role-name="${roleName}"]`);
      if (!tr) return null;
      return {
        branches: [...tr.querySelectorAll('[data-circle-kind="branches"] .rl-circle')].map((c) => c.textContent.trim()),
        pages: [...tr.querySelectorAll('[data-circle-kind="pages"] .rl-circle')].map((c) => c.textContent.trim())
      };
    }, ROLE_MULTI_BRANCH);

    assert.ok(rowData, 'Multi-branch role should render in table');
    assert.deepEqual(rowData.branches, ['BA', 'AN'], `Expected overlapping BA/AN circles, got ${JSON.stringify(rowData.branches)}`);
    assert.equal(rowData.pages.length, 3, `Expected 3 overlapping circles (2 codes + +2), got ${JSON.stringify(rowData.pages)}`);

    const listRes = await api('GET', '/api/roles', { key: adminKey });
    const saved = (listRes.data.data || []).find((r) => r.name === ROLE_MULTI_BRANCH);
    assert.ok(saved, 'Role must be saved in MongoDB');
    assert.deepEqual(saved.branches, ['Bandra', 'Andheri']);
    createdRoleIds.push(saved._id);
    return `Branches=[${rowData.branches.join(', ')}], Pages=[${rowData.pages.join(', ')}]`;
  });

  await test('TC-RB-03', 'Modal & CRUD', 'Create single-branch role (Bandra only) and capture full Roles & Access directory screenshot', async () => {
    await page.click('[data-testid="new-role-btn"]');
    await page.waitForSelector('.rl-modal', { timeout: 8000 });
    await page.type('input[name="roleName"]', ROLE_BANDRA_ONLY);
    await page.click('[data-testid="branch-dropdown-trigger"]');
    await page.waitForSelector('[data-branch-opt="Bandra"]', { timeout: 4000 });
    await page.click('[data-branch-opt="Bandra"]');
    await page.click('[data-testid="branch-dropdown-trigger"]');
    await sleep(150);
    await page.evaluate(() => {
      const minBtn = [...document.querySelectorAll('.rl-presets-bar button')].find((b) => /Minimal/i.test(b.textContent));
      if (minBtn) minBtn.click();
    });
    await sleep(150);
    await page.click('input[data-page-path="/clients"]');
    await page.click('input[data-page-path="/deals"]');
    await page.click('[data-testid="save-role-btn"]');
    await sleep(900);

    const listRes = await api('GET', '/api/roles', { key: adminKey });
    const saved = (listRes.data.data || []).find((r) => r.name === ROLE_BANDRA_ONLY);
    assert.ok(saved && saved.branches.length === 1 && saved.branches[0] === 'Bandra');
    createdRoleIds.push(saved._id);

    await page.screenshot({ path: path.join(OUT, '01_roles_directory_circle_ui.png') });
    return `Created "${ROLE_BANDRA_ONLY}" scoped to [Bandra]`;
  });

  await test('TC-RB-04', 'Branch Filtering', 'Toolbar Branch filter & Global Header Branch selector filter roles accurately', async () => {
    // Filter by Andheri via toolbar dropdown -> hides Bandra Lead, keeps Branch Ops & All Branches roles
    await page.select('[data-testid="role-branch-filter"]', 'Andheri');
    await sleep(700);
    const andheriRows = await page.$$eval('.rl-table tbody tr[data-row]', (trs) => trs.map((t) => t.getAttribute('data-role-name')));
    assert.ok(andheriRows.includes('Admin'), 'Admin (All Branches) remains visible under Andheri filter');
    assert.ok(andheriRows.includes(ROLE_MULTI_BRANCH), 'Multi-branch role (Bandra+Andheri) visible under Andheri filter');
    assert.ok(!andheriRows.includes(ROLE_BANDRA_ONLY), 'Bandra-only role hidden under Andheri filter');
    await page.screenshot({ path: path.join(OUT, '03_roles_filtered_andheri.png') });

    // Switch back to All Branches via toolbar, then test Global Header branch dropdown -> Bandra
    await page.select('[data-testid="role-branch-filter"]', 'All');
    await sleep(600);
    await page.select('select.top__branch-select', 'Bandra');
    await sleep(800);
    const bandraRows = await page.$$eval('.rl-table tbody tr[data-row]', (trs) => trs.map((t) => t.getAttribute('data-role-name')));
    assert.ok(bandraRows.includes(ROLE_BANDRA_ONLY), 'Bandra-only role visible when header branch is Bandra');
    assert.ok(bandraRows.includes(ROLE_MULTI_BRANCH), 'Multi-branch role visible when header branch is Bandra');

    // Reset global branch to All Branches
    await page.select('select.top__branch-select', 'All Branches');
    await sleep(600);
    return `Andheri rows=${andheriRows.length}, Bandra rows=${bandraRows.length}`;
  });

  await test('TC-RB-05', 'Admin Lock & Validation', 'Admin modal locks branch scope to All Branches; clearing all branches triggers validation error', async () => {
    await page.evaluate(() => {
      const btn = document.querySelector('.rl-table tr[data-role-name="Admin"] button[title^="Edit"]');
      if (btn) btn.click();
    });
    await page.waitForSelector('.rl-modal', { timeout: 6000 });
    await sleep(200);
    const adminLocked = await page.evaluate(() => {
      const ddTrigger = document.querySelector('[data-testid="branch-dropdown-trigger"]');
      const chipsText = ddTrigger?.textContent || '';
      return {
        allSelected: chipsText.includes('All Branches'),
        allDisabled: ddTrigger?.disabled === true,
        bandraDisabled: ddTrigger?.disabled === true
      };
    });
    assert.equal(adminLocked.allSelected, true);
    assert.equal(adminLocked.allDisabled, true);
    assert.equal(adminLocked.bandraDisabled, true);
    await page.click('.rl-modal__head button[aria-label="Close modal"]');
    await sleep(300);

    // Validation when unchecking all branches on a custom role
    await page.evaluate((roleName) => {
      const btn = document.querySelector(`.rl-table tr[data-role-name="${roleName}"] button[title^="Edit"]`);
      if (btn) btn.click();
    }, ROLE_BANDRA_ONLY);
    await page.waitForSelector('.rl-modal', { timeout: 6000 });
    await page.click('[data-testid="branch-dropdown-trigger"]');
    await page.waitForSelector('[data-branch-opt="Bandra"]', { timeout: 4000 });
    await page.click('[data-branch-opt="Bandra"]'); // unselects the only branch
    await page.click('[data-testid="branch-dropdown-trigger"]');
    await sleep(150);
    await page.click('[data-testid="save-role-btn"]');
    await sleep(300);
    const modalStillOpen = await page.$('.rl-modal');
    assert.ok(modalStillOpen, 'Modal must stay open when zero branches are selected');
    await page.click('.rl-modal__head button[aria-label="Close modal"]');
    await sleep(300);
    return 'Admin branch lock & empty-branch validation confirmed';
  });

  await test('TC-RB-06', 'Auth & Header Scope', 'Employee assigned to Bandra-only role gets allowedBranches=[Bandra] in auth & restricted header branch selector', async () => {
    const empRes = await api('POST', '/api/staff', {
      key: adminKey,
      body: {
        firstName: 'Bandra', lastName: 'Lead', branch: 'Bandra',
        department: 'Sales', role: 'Lead', joiningDate: '2026-12-01', status: 'Active',
        createLogin: true, accessLevel: ROLE_BANDRA_ONLY, username: EMP_USER, password: EMP_PASS
      }
    });
    assert.equal(empRes.status, 201, JSON.stringify(empRes.data));
    createdStaffId = empRes.data.data._id;

    // Verify API auth payload includes allowedBranches
    const uLogin = await api('POST', '/api/auth/login', { body: { username: EMP_USER, password: EMP_PASS } });
    assert.equal(uLogin.status, 200);
    assert.deepEqual(uLogin.data.user.allowedBranches, ['Bandra']);

    // Log in as this user in browser and check top header branch dropdown options
    await page.evaluate(() => window.__performLogout && window.__performLogout());
    await sleep(600);
    await loginInBrowser(page, EMP_USER, EMP_PASS);

    const headerBranchInfo = await page.evaluate(() => {
      const sel = document.querySelector('select.top__branch-select');
      return {
        value: sel?.value,
        options: sel ? [...sel.options].map((o) => o.value) : []
      };
    });
    assert.deepEqual(headerBranchInfo.options, ['Bandra'], `Restricted user header branch options should be ['Bandra'], got ${JSON.stringify(headerBranchInfo.options)}`);
    assert.equal(headerBranchInfo.value, 'Bandra');
    await page.screenshot({ path: path.join(OUT, '04_restricted_user_branch_scope.png') });
    return `Header branch dropdown locked to [${headerBranchInfo.options.join(', ')}]`;
  });

  await test('TC-RB-07', 'Dark Theme UI', 'Circular badges & Branch Access modal render cleanly in dark mode with zero page errors', async () => {
    await page.evaluate(() => window.__performLogout && window.__performLogout());
    await sleep(600);
    await loginInBrowser(page, 'ines@caldermoss.co', 'marble88');
    await page.goto(`${FE}/hr/roles`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.rl-table', { timeout: 15000 });
    await sleep(600);
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    await sleep(300);
    await page.screenshot({ path: path.join(OUT, '05_roles_dark_mode.png') });
    assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);
    return 'Dark theme verified with 0 JS page errors';
  });
} finally {
  await browser.close();
  if (createdStaffId) await api('DELETE', `/api/staff/${createdStaffId}`, { key: adminKey }).catch(() => {});
  for (const rid of createdRoleIds) {
    await api('DELETE', `/api/roles/${rid}`, { key: adminKey }).catch(() => {});
  }
}

fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({
  ranAt: new Date().toISOString(),
  total: results.length,
  passed: results.filter((r) => r.status === 'PASS').length,
  failed: results.filter((r) => r.status === 'FAIL').length,
  results
}, null, 2));

const passed = results.filter((r) => r.status === 'PASS').length;
const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`\n======================================================`);
console.log(`ROLES & BRANCH UI/UX E2E: ${passed}/${results.length} PASSED (${failed} FAILED)`);
console.log(`======================================================`);
process.exit(failed ? 1 : 0);
