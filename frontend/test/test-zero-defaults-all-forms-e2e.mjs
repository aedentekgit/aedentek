import puppeteer from 'puppeteer';
import fs from 'node:fs';
import path from 'node:path';
import { authPage } from './helpers/session.mjs';

const FE_URL = process.env.E2E_BASE || process.env.FE_URL || 'http://localhost:1234';
const OUT = path.resolve('test-reports/zero-defaults-e2e');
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

async function inspectContainer(page, selector) {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel) || document;
    const selects = [...root.querySelectorAll('select:not([disabled])')].map((s) => {
      const label = s.closest('label.field, .field')?.querySelector('span')?.textContent?.trim() || s.name || s.id || 'select';
      return {
        label,
        value: s.value,
        display: s.options[s.selectedIndex]?.textContent?.trim() || ''
      };
    });
    const inputs = [...root.querySelectorAll('input:not([disabled]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="search"]), textarea:not([disabled])')].map((el) => {
      const label = el.closest('label.field, .field')?.querySelector('span')?.textContent?.trim() || el.name || el.id || el.placeholder || 'input';
      return { label, type: el.type || 'textarea', value: el.value };
    });
    return { selects, inputs };
  }, selector);
}

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
const page = await browser.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));

try {
  await authPage(page, { forwardApi: false });
  await page.setViewport({ width: 1440, height: 920 });

  // -------------------------------------------------------------------------
  // 1. Finance: Create Tax Invoice Builder
  // -------------------------------------------------------------------------
  await page.goto(`${FE_URL}/finance/invoices`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /create tax invoice/i.test(b.textContent || ''))?.click());
  await page.waitForSelector('.ivb-card', { timeout: 10000 });
  await sleep(500);
  {
    const st = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.ivb-card')].slice(0, 3);
      const selects = cards.flatMap((c) => [...c.querySelectorAll('select:not([disabled])')].map((s) => ({
        label: s.closest('label.field, .field')?.querySelector('span')?.textContent?.trim() || s.getAttribute('aria-label') || 'select',
        value: s.value,
        display: s.options[s.selectedIndex]?.textContent?.trim() || ''
      })));
      const inputs = cards.flatMap((c) => [...c.querySelectorAll('input:not([disabled]), textarea:not([disabled])')].map((el) => ({
        label: el.closest('label.field, .field')?.querySelector('span')?.textContent?.trim() || el.placeholder || 'input',
        value: el.value
      })));
      return { selects, inputs };
    });
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    await page.screenshot({ path: path.join(OUT, '01-finance-create-invoice.png') });
    record('TC-ZD-FIN-01', 'Create Tax Invoice', 'All dropdowns & inputs start unselected/empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
  }

  // -------------------------------------------------------------------------
  // 2. Finance: Create Propagation Drawer
  // -------------------------------------------------------------------------
  await page.goto(`${FE_URL}/finance/propagations`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /create proposal|create propagation/i.test(b.textContent || ''))?.click());
  await page.waitForSelector('.drawer, .modal', { timeout: 10000 });
  await sleep(400);
  {
    const st = await inspectContainer(page, '.drawer');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record('TC-ZD-FIN-02', 'Create Propagation', 'All dropdowns, date & qty start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
    await page.keyboard.press('Escape');
    await sleep(300);
  }

  // -------------------------------------------------------------------------
  // 3. Clients: New Client Wizard (/clients/new) & Service Types / Project Stages
  // -------------------------------------------------------------------------
  await page.goto(`${FE_URL}/clients/new`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#client-form', { timeout: 10000 });
  await sleep(400);
  {
    const st = await inspectContainer(page, '#client-form');
    const hasDemoBtn = await page.evaluate(() => Boolean(document.querySelector('#wz-demo')));
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    await page.screenshot({ path: path.join(OUT, '02-client-wizard-empty.png') });
    record('TC-ZD-CLI-01', 'Add New Client Wizard', 'Zero default dropdowns/inputs & no demo auto-fill button', !hasDemoBtn && badSel.length === 0 && badInp.length === 0,
      `hasDemoBtn=${hasDemoBtn} nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
  }

  for (const [id, url, btnText, mod] of [
    ['TC-ZD-CLI-02', '/clients/service-types', 'Add Service Type', 'Service Type Master'],
    ['TC-ZD-CLI-03', '/clients/project-stages', 'Add Stage', 'Project Stage Master']
  ]) {
    await page.goto(`${FE_URL}${url}`, { waitUntil: 'networkidle0' });
    await page.evaluate((t) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(t))?.click(), btnText);
    await page.waitForSelector('.modal, .card form', { timeout: 8000 });
    await sleep(300);
    const st = await inspectContainer(page, '.modal, .scrim .card');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record(id, mod, 'Status dropdown & inputs start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
  }

  // -------------------------------------------------------------------------
  // 4. Accounts Drawers & Forms
  // -------------------------------------------------------------------------
  const acctCases = [
    ['TC-ZD-ACC-01', '/accounts/expense-categories', 'Add expense category', '.modal, .drawer', 'Expense Category'],
    ['TC-ZD-ACC-02', '/accounts/asset-categories', 'Add asset category', '.modal, .drawer', 'Asset Category'],
    ['TC-ZD-ACC-03', '/accounts/sales', 'Create inward invoice', '.drawer', 'Inward Invoice'],
    ['TC-ZD-ACC-04', '/accounts/expenses', 'Add expense', '.drawer', 'Expense Drawer'],
    ['TC-ZD-ACC-05', '/accounts/emi', 'New EMI plan', '.drawer', 'EMI Plan Drawer'],
    ['TC-ZD-ACC-06', '/accounts/credit-notes', 'Create credit note', '.drawer', 'Credit Note Drawer'],
    ['TC-ZD-ACC-07', '/accounts/assets', 'Add asset', '.drawer', 'Asset Drawer']
  ];
  for (const [id, url, btnText, rootSel, mod] of acctCases) {
    await page.goto(`${FE_URL}${url}`, { waitUntil: 'networkidle0' });
    await page.evaluate((t) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(t))?.click(), btnText);
    await page.waitForSelector(rootSel, { timeout: 8000 });
    await sleep(450);
    const st = await inspectContainer(page, rootSel);
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    if (id === 'TC-ZD-ACC-04') await page.screenshot({ path: path.join(OUT, '03-accounts-expense-empty.png') });
    record(id, mod, 'All dropdowns ("Select…") & inputs start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
    await page.keyboard.press('Escape');
    await sleep(250);
  }

  await page.goto(`${FE_URL}/accounts/adjustment-entry`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.acct-grid form', { timeout: 8000 });
  await sleep(400);
  {
    const st = await inspectContainer(page, '.acct-grid form');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record('TC-ZD-ACC-08', 'Adjustment Entry', 'All dropdowns & inputs start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
  }

  // -------------------------------------------------------------------------
  // 5. HR Forms (Branches, Leave Types, Shifts, Staff, Attendance, Offer Letters, Roles, Logins)
  // -------------------------------------------------------------------------
  for (const [id, url, mod] of [
    ['TC-ZD-HR-01', '/hr/branches', 'Branches Master'],
    ['TC-ZD-HR-02', '/hr/leave-types', 'Leave Types Master'],
    ['TC-ZD-HR-03', '/hr/shifts', 'Shifts Master']
  ]) {
    await page.goto(`${FE_URL}${url}`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('form', { timeout: 8000 });
    await sleep(450);
    const st = await inspectContainer(page, 'form');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record(id, mod, 'All dropdowns & inputs start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
  }

  await page.goto(`${FE_URL}/hr/staff/new`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#hr-staff-form', { timeout: 8000 });
  await sleep(500);
  {
    const st = await inspectContainer(page, '#hr-staff-form');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    await page.screenshot({ path: path.join(OUT, '04-hr-staff-empty.png') });
    record('TC-ZD-HR-04', 'Add Employee Form', 'Branch, Status, Employment Type, Login Role & inputs start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
  }

  await page.goto(`${FE_URL}/hr/attendance`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Log attendance/i.test(b.textContent || ''))?.click());
  await page.waitForSelector('#hr-attendance-form', { timeout: 8000 });
  await sleep(300);
  {
    const st = await inspectContainer(page, '#hr-attendance-form');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record('TC-ZD-HR-05', 'Log Attendance', 'Employee, Status dropdowns & inputs start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
    await page.keyboard.press('Escape');
    await sleep(250);
  }

  await page.goto(`${FE_URL}/hr/offer-letters`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /New Offer Letter|Generate Offer/i.test(b.textContent || ''))?.click());
  await page.waitForSelector('.drawer', { timeout: 8000 });
  await sleep(400);
  {
    const st = await inspectContainer(page, '.drawer');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record('TC-ZD-HR-06', 'Generate Offer Letter', 'Template, Branch, Status, Department, Dates & CTC start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
    await page.keyboard.press('Escape');
    await sleep(250);
  }

  await page.goto(`${FE_URL}/hr/roles`, { waitUntil: 'networkidle0' });
  await page.click('[data-testid="new-role-btn"]');
  await page.waitForSelector('.rl-modal', { timeout: 8000 });
  await sleep(300);
  {
    const st = await inspectContainer(page, '.rl-modal');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record('TC-ZD-HR-07', 'New Role Modal', 'Status dropdown & text inputs start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
    await page.keyboard.press('Escape');
    await sleep(250);
  }

  await page.goto(`${FE_URL}/hr/logins`, { waitUntil: 'networkidle0' });
  await page.click('[data-testid="new-login-btn"]');
  await page.waitForSelector('.rl-modal', { timeout: 8000 });
  await sleep(300);
  {
    const st = await inspectContainer(page, '.rl-modal');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record('TC-ZD-HR-08', 'New Login Modal', 'Access Role, Branch dropdowns & inputs start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
    await page.keyboard.press('Escape');
    await sleep(250);
  }

  // -------------------------------------------------------------------------
  // 6. Workspace Forms (Deals, Calendar Task, Outreach Sequence/Template, Team Invite, Support)
  // -------------------------------------------------------------------------
  await page.goto(`${FE_URL}/deals`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /New deal/i.test(b.textContent || ''))?.click());
  await page.waitForSelector('.modal', { timeout: 8000 });
  await sleep(300);
  {
    const st = await inspectContainer(page, '.modal');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record('TC-ZD-WS-01', 'New Deal Modal', 'Stage, Product Line, Contact, Branch & Date start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
    await page.keyboard.press('Escape');
    await sleep(250);
  }

  await page.goto(`${FE_URL}/calendar`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /New task/i.test(b.textContent || ''))?.click());
  await page.waitForSelector('.modal', { timeout: 8000 });
  await sleep(300);
  {
    const st = await inspectContainer(page, '.modal');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record('TC-ZD-WS-02', 'New Task Modal', 'Kind, Contact, Branch, Due & Time start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
    await page.keyboard.press('Escape');
    await sleep(250);
  }

  await page.goto(`${FE_URL}/outreach`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /New sequence/i.test(b.textContent || ''))?.click());
  await page.waitForSelector('.modal', { timeout: 8000 });
  await sleep(300);
  {
    const st = await inspectContainer(page, '.modal');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record('TC-ZD-WS-03', 'New Sequence Modal', 'Owner, Branch dropdowns & inputs start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
    await page.keyboard.press('Escape');
    await sleep(250);
  }

  await page.goto(`${FE_URL}/team`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Invite teammate/i.test(b.textContent || ''))?.click());
  await page.waitForSelector('.modal', { timeout: 8000 });
  await sleep(300);
  {
    const st = await inspectContainer(page, '.modal');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record('TC-ZD-WS-04', 'Invite Teammate Modal', 'Role, Branch dropdowns & inputs start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
    await page.keyboard.press('Escape');
    await sleep(250);
  }

  await page.goto(`${FE_URL}/support`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.sp-form', { timeout: 8000 });
  await sleep(300);
  {
    const st = await inspectContainer(page, '.sp-form');
    const badSel = st.selects.filter((s) => s.value !== '');
    const badInp = st.inputs.filter((i) => i.value !== '');
    record('TC-ZD-WS-05', 'Support Ticket Form', 'Topic, Branch dropdowns & inputs start empty', badSel.length === 0 && badInp.length === 0,
      `nonEmptySel=${JSON.stringify(badSel)} nonEmptyInp=${JSON.stringify(badInp)}`);
  }

  record('TC-ZD-JS-01', 'Runtime Console Check', 'Zero uncaught pageerrors across all routes', pageErrors.length === 0, pageErrors.join(' | '));

  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ passed, failed, results }, null, 2));
  console.log(`\n================================================`);
  console.log(`ZERO DEFAULTS & STATIC VALUES E2E: ${passed}/${passed + failed} PASSED (${failed} FAILED)`);
  console.log(`================================================\n`);
  if (failed > 0) process.exit(1);
} finally {
  await browser.close();
}
