import puppeteer from 'puppeteer';
import fs from 'node:fs';
import path from 'node:path';
import { authPage, apiLogin } from './helpers/session.mjs';

const FE_URL = process.env.E2E_BASE || process.env.FE_URL || 'http://localhost:1234';
const BE_URL = process.env.E2E_API || process.env.BE_URL || 'http://localhost:5001';
const OUT = path.resolve('../test-reports/invoice-gst-and-roles');
fs.mkdirSync(OUT, { recursive: true });

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const pass = (id, name, note = '') => {
  results.push({ id, name, status: 'PASS', note });
  console.log(`✓ [PASS] ${id}: ${name}${note ? ' — ' + note : ''}`);
};

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text());
});

let customRoleId = null;

try {
  const { token } = await apiLogin('Admin');
  const api = async (method, url, body) => {
    const res = await fetch(`${BE_URL}${url}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  await authPage(page, { forwardApi: false });
  await page.setViewport({ width: 1440, height: 920 });

  // ------------------------------------------------------------------
  // TC-01: GST invoicing option dropdown in Invoice details + conditional Tax regime / type
  // ------------------------------------------------------------------
  await page.goto(`${FE_URL}/finance/invoices`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /create tax invoice/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /create tax invoice/i.test(b.textContent || '')).click());
  await page.waitForSelector('.ivb-card', { timeout: 10000 });
  await sleep(400);

  const initState = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.ivb-card')];
    const cardTitles = cards.map((c) => c.querySelector('.ivb-card__txt b')?.textContent?.trim() || '');
    const detailsCard = cards.find((c) => /Invoice details/i.test(c.querySelector('.ivb-card__txt b')?.textContent || ''));
    const labels = [...detailsCard.querySelectorAll('label.field > span')].map((s) => s.textContent.trim());
    const gstField = [...detailsCard.querySelectorAll('label.field')].find((f) => /GST invoicing option/i.test(f.textContent || ''));
    const gstSel = gstField?.querySelector('select.select');
    const gstOpts = gstSel ? [...gstSel.options].map((o) => ({ value: o.value, text: o.textContent.trim() })) : [];
    const regimeField = [...detailsCard.querySelectorAll('label.field')].find((f) => /Tax regime \/ type/i.test(f.textContent || ''));
    return {
      cardTitles,
      hasSeparateGstCard: cardTitles.some((t) => /GST invoicing option/i.test(t)),
      labels,
      gstVal: gstSel?.value,
      gstOpts,
      hasRegimeInDetails: Boolean(regimeField && regimeField.querySelector('select.select'))
    };
  });

  assert(!initState.hasSeparateGstCard, `Expected separate GST invoicing option card removed, got cards: ${JSON.stringify(initState.cardTitles)}`);
  assert(initState.gstOpts.length >= 3, `Expected GST dropdown options, got ${JSON.stringify(initState.gstOpts)}`);
  assert(initState.gstVal === '', `Expected initial GST option unselected (''), got ${initState.gstVal}`);
  assert(!initState.hasRegimeInDetails, `Expected Tax regime / type * hidden when GST option is unselected`);

  // Select B2B -> Tax regime / type * dropdown becomes visible inside Invoice details
  await page.evaluate(() => {
    const detailsCard = [...document.querySelectorAll('.ivb-card')].find((c) => /Invoice details/i.test(c.querySelector('.ivb-card__txt b')?.textContent || ''));
    const gstSel = [...detailsCard.querySelectorAll('label.field')].find((f) => /GST invoicing option/i.test(f.textContent || '')).querySelector('select.select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(gstSel, 'B2B');
    gstSel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(200);
  const b2bState = await page.evaluate(() => {
    const detailsCard = [...document.querySelectorAll('.ivb-card')].find((c) => /Invoice details/i.test(c.querySelector('.ivb-card__txt b')?.textContent || ''));
    const labels = [...detailsCard.querySelectorAll('label.field > span')].map((s) => s.textContent.trim());
    const regimeField = [...detailsCard.querySelectorAll('label.field')].find((f) => /Tax regime \/ type/i.test(f.textContent || ''));
    return { labels, hasRegimeInDetails: Boolean(regimeField && regimeField.querySelector('select.select')), regimeVal: regimeField?.querySelector('select.select')?.value };
  });
  assert(b2bState.hasRegimeInDetails, `Expected Tax regime / type * dropdown visible inside Invoice details for B2B, labels=${JSON.stringify(b2bState.labels)}`);
  assert(b2bState.regimeVal === '', `Expected Tax regime / type * initially unselected (''), got ${b2bState.regimeVal}`);
  await page.screenshot({ path: path.join(OUT, '01-invoice-details-b2b.png') });
  pass('TC-INV-GST-01', 'GST invoicing option starts unselected ("Select…") in Invoice details and shows Tax regime / type * when B2B is selected', `labels=${b2bState.labels.join(', ')}`);

  // Switch to B2C -> Tax regime / type * remains visible
  await page.evaluate(() => {
    const detailsCard = [...document.querySelectorAll('.ivb-card')].find((c) => /Invoice details/i.test(c.querySelector('.ivb-card__txt b')?.textContent || ''));
    const gstSel = [...detailsCard.querySelectorAll('label.field')].find((f) => /GST invoicing option/i.test(f.textContent || '')).querySelector('select.select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(gstSel, 'B2C');
    gstSel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(200);
  const b2cState = await page.evaluate(() => {
    const detailsCard = [...document.querySelectorAll('.ivb-card')].find((c) => /Invoice details/i.test(c.querySelector('.ivb-card__txt b')?.textContent || ''));
    const regimeField = [...detailsCard.querySelectorAll('label.field')].find((f) => /Tax regime \/ type/i.test(f.textContent || ''));
    return Boolean(regimeField && regimeField.querySelector('select.select'));
  });
  assert(b2cState, 'Expected Tax regime / type * dropdown visible for B2C');
  pass('TC-INV-GST-02', 'Selecting B2C keeps Tax regime / type * dropdown visible inside Invoice details');

  // Switch to NOGST (Without GST) -> Tax regime / type * hides completely
  await page.evaluate(() => {
    const detailsCard = [...document.querySelectorAll('.ivb-card')].find((c) => /Invoice details/i.test(c.querySelector('.ivb-card__txt b')?.textContent || ''));
    const gstSel = [...detailsCard.querySelectorAll('label.field')].find((f) => /GST invoicing option/i.test(f.textContent || '')).querySelector('select.select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(gstSel, 'NOGST');
    gstSel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(200);
  const noGstState = await page.evaluate(() => {
    const detailsCard = [...document.querySelectorAll('.ivb-card')].find((c) => /Invoice details/i.test(c.querySelector('.ivb-card__txt b')?.textContent || ''));
    const regimeAny = [...document.querySelectorAll('label.field')].find((f) => /Tax regime \/ type/i.test(f.textContent || ''));
    const badge = detailsCard.querySelector('.ivb-badge')?.textContent?.trim() || '';
    const labels = [...detailsCard.querySelectorAll('label.field > span')].map((s) => s.textContent.trim());
    return { hasRegimeAnywhere: Boolean(regimeAny), badge, labels };
  });
  assert(!noGstState.hasRegimeAnywhere, 'Expected Tax regime / type * dropdown hidden when Without GST is selected');
  assert(/Bill of supply/i.test(noGstState.badge), `Expected 0% bill of supply badge, got ${noGstState.badge}`);
  await page.screenshot({ path: path.join(OUT, '02-invoice-details-nogst.png') });
  pass('TC-INV-GST-03', 'Selecting Without GST hides Tax regime / type * dropdown completely', `badge="${noGstState.badge}"`);

  // ------------------------------------------------------------------
  // TC-02: Roles & Access removes Description completely and separates System / Type column
  // ------------------------------------------------------------------
  // Also create a temporary custom role to verify both 'System' and 'Custom' render in the separate column
  const customRes = await api('POST', '/api/roles', {
    name: 'QA Reviewer',
    status: 'Active',
    color: 'cobalt',
    accessScope: 'global',
    branches: ['All Branches'],
    allowedPages: ['/today', '/clients']
  });
  assert(customRes.status === 201 && customRes.data?.data?._id, `Failed creating temp role: ${JSON.stringify(customRes)}`);
  customRoleId = customRes.data.data._id;

  const rolesApi = await api('GET', '/api/roles');
  assert(rolesApi.status === 200 && Array.isArray(rolesApi.data?.data), 'GET /api/roles failed');
  const anyRoleHasDesc = rolesApi.data.data.some((r) => Object.prototype.hasOwnProperty.call(r, 'description') && r.description !== undefined);
  assert(!anyRoleHasDesc, `Expected role objects without description property, got keys=${JSON.stringify(Object.keys(rolesApi.data.data[0] || {}))}`);

  await page.goto(`${FE_URL}/hr/roles`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('table.rl-table tbody tr', { timeout: 10000 });
  await sleep(400);

  const rolesDom = await page.evaluate(() => {
    const headers = [...document.querySelectorAll('table.rl-table thead th')].map((th) => th.textContent.trim());
    const searchPh = document.querySelector('input[type="search"], input[placeholder*="Search"]')?.getAttribute('placeholder') || '';
    const rows = [...document.querySelectorAll('table.rl-table tbody tr')].map((tr) => {
      const cells = [...tr.querySelectorAll('td')];
      return {
        name: tr.getAttribute('data-role-name') || '',
        col2Text: cells[1]?.textContent?.trim() || '',
        col2HasScope: Boolean(cells[1]?.querySelector('.rl-scope-pill')),
        col2HasKind: Boolean(cells[1]?.querySelector('.rl-kind')),
        col3Text: cells[2]?.textContent?.trim() || '',
        hasTypePill: Boolean(cells[2]?.querySelector('.rl-type-pill')),
        col4Text: cells[3]?.textContent?.trim() || '',
        col4ScopePills: [...(cells[3]?.querySelectorAll('.rl-scope-pill') || [])].map((el) => el.textContent.trim()),
        hasDescEl: Boolean(tr.querySelector('.rl-desc'))
      };
    });
    return { headers, searchPh, rows };
  });

  assert(!rolesDom.headers.some((h) => /description/i.test(h)), `Description column must be removed, headers=${JSON.stringify(rolesDom.headers)}`);
  assert(rolesDom.headers[1] === 'Role' && rolesDom.headers[2] === 'Type' && rolesDom.headers[3] === 'Scope', `Expected Role | Type | Scope headers, got ${JSON.stringify(rolesDom.headers)}`);
  assert(!/description/i.test(rolesDom.searchPh), `Search placeholder must not mention description, got "${rolesDom.searchPh}"`);
  const adminRow = rolesDom.rows.find((r) => r.name === 'Admin');
  const branchAdminRow = rolesDom.rows.find((r) => r.name === 'Branch Admin');
  const customRow = rolesDom.rows.find((r) => r.name === 'QA Reviewer');
  assert(adminRow && adminRow.col2Text === 'Admin' && !adminRow.col2HasScope && !adminRow.col2HasKind, `Role cell must contain only Role badge, got ${JSON.stringify(adminRow)}`);
  assert(adminRow.col3Text === 'System' && adminRow.hasTypePill && !adminRow.hasDescEl, `Admin row Type col expected System pill, got ${JSON.stringify(adminRow)}`);
  assert(adminRow.col4ScopePills.includes('Global') && adminRow.col4ScopePills.includes('Full'), `Admin Scope col expected Global + Full, got ${JSON.stringify(adminRow)}`);
  assert(branchAdminRow && branchAdminRow.col2Text === 'Branch Admin' && branchAdminRow.col4ScopePills.includes('Branch') && branchAdminRow.col4ScopePills.includes('Full'), `Branch Admin Scope col expected Branch + Full, got ${JSON.stringify(branchAdminRow)}`);
  assert(customRow && customRow.col2Text === 'QA Reviewer' && customRow.col3Text === 'Custom' && customRow.hasTypePill && customRow.col4ScopePills.includes('Global'), `Custom row expected Role|Custom|Global, got ${JSON.stringify(customRow)}`);

  await page.screenshot({ path: path.join(OUT, '03-roles-separate-type-column.png') });
  pass('TC-ROLE-COL-01', 'Description removed completely from Roles UI/API and Role, Type & Scope separated into dedicated columns', `headers=${rolesDom.headers.join(' | ')}`);

  assert(errors.length === 0, `Unexpected browser errors: ${errors.join(' | ')}`);
  console.log(`\nSUMMARY: ${results.length}/${results.length} PASSED, 0 FAILED, 0 JS ERRORS`);
} finally {
  if (customRoleId) {
    try {
      const { token } = await apiLogin('Admin');
      await fetch(`${BE_URL}/api/roles/${customRoleId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    } catch {}
  }
  await browser.close();
}
