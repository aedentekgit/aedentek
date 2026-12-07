import puppeteer from 'puppeteer';
import fs from 'node:fs';
import path from 'node:path';
import { authPage, apiLogin } from './helpers/session.mjs';

const FE_URL = process.env.E2E_BASE || process.env.FE_URL || 'http://localhost:1234';
const BE_URL = process.env.E2E_API || process.env.BE_URL || 'http://localhost:5001';
const OUT = path.resolve('../test-reports/invoice-project-link');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const pass = (id, name, note = '') => {
  results.push({ id, name, status: 'PASS', note });
  console.log(`✓ [PASS] ${id}: ${name}${note ? ' — ' + note : ''}`);
};
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text());
});

let tempClientMongoId = null;
let tempInvId = null;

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
  // TC-INV-PROJ-01: Client 360 Invoices tab shows live totalAmount & KPIs
  // ------------------------------------------------------------------
  await page.goto(`${FE_URL}/clients/c/client-1796570168131`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Invoices'), { timeout: 10000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Invoices').click());
  await page.waitForSelector('tr[data-invoice="INV-2026-0001"]', { timeout: 10000 });
  await sleep(400);

  const tabInfo = await page.evaluate(() => {
    const row = document.querySelector('tr[data-invoice="INV-2026-0001"]');
    const body = document.body.innerText;
    return {
      rowText: row ? row.innerText.replace(/\s+/g, ' ').trim() : '',
      body
    };
  });
  assert(tabInfo.rowText.includes('78,000'), `Expected row TOTAL DEMAND 78,000, got: ${tabInfo.rowText}`);
  assert(/without gst/i.test(tabInfo.rowText), `Expected row Tax Regime 'Without GST', got: ${tabInfo.rowText}`);
  assert(/Showing 1 invoice\s*·\s*₹\s*78,000/.test(tabInfo.body), 'Expected subtitle Showing 1 invoice · ₹ 78,000');
  assert(/TOTAL INVOICED[\s\S]*₹\s*78,000/.test(tabInfo.body), 'Expected TOTAL INVOICED KPI = ₹ 78,000');
  await page.screenshot({ path: path.join(OUT, '01-client-invoices-total-amount.png') });
  pass('TC-INV-PROJ-01', 'Client 360° Invoices tab displays live invoice Total Demand (₹ 78,000), Tax Regime, and Total Invoiced KPI');

  // ------------------------------------------------------------------
  // TC-INV-PROJ-02: Invoice Builder Associated Client Project loads per client
  // ------------------------------------------------------------------
  const crClient = await api('POST', '/api/clients', {
    name: 'Beta Lead',
    company: 'Beta QA Client',
    email: 'betaqa@example.com',
    phone: '+91 98200 55443',
    branch: 'Bandra'
  });
  assert(crClient.status === 201 && crClient.data?.data?._id, 'Failed to create Beta QA Client');
  tempClientMongoId = crClient.data.data._id;
  const betaClientId = crClient.data.data.clientId || tempClientMongoId;

  const crProj = await api('POST', `/api/clients/${betaClientId}/projects`, {
    title: 'Beta Rollout Project',
    contractValue: 50000,
    totalMilestones: 3
  });
  assert(crProj.status === 200 || crProj.status === 201, 'Failed creating Beta Rollout Project');

  await page.goto(`${FE_URL}/finance/invoices`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /create tax invoice/i.test(b.textContent || '')), { timeout: 10000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /create tax invoice/i.test(b.textContent || '')).click());
  await page.waitForSelector('.ivb-stack', { timeout: 8000 });

  // Select sas -> expect 'CRM' in Associated client project
  await page.evaluate(() => {
    const selects = [...document.querySelectorAll('.ivb-card select.select')];
    const clientSel = selects[0];
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(clientSel, 'client-1796570168131');
    clientSel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => {
    const selects = [...document.querySelectorAll('.ivb-card select.select')];
    const projSel = selects[1];
    return projSel && [...projSel.options].some((o) => o.value === 'CRM');
  }, { timeout: 6000 });

  const sasProjOpts = await page.evaluate(() => [...document.querySelectorAll('.ivb-card select.select')[1].options].map((o) => o.textContent.trim()));
  assert(sasProjOpts.includes('CRM') && !sasProjOpts.includes('Beta Rollout Project'), `Expected only sas projects, got: ${JSON.stringify(sasProjOpts)}`);

  // Switch to Beta QA Client -> expect 'Beta Rollout Project' and NOT 'CRM'
  await page.evaluate((bid) => {
    const clientSel = document.querySelectorAll('.ivb-card select.select')[0];
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(clientSel, bid);
    clientSel.dispatchEvent(new Event('change', { bubbles: true }));
  }, betaClientId);
  await page.waitForFunction(() => {
    const projSel = document.querySelectorAll('.ivb-card select.select')[1];
    return projSel && [...projSel.options].some((o) => o.value === 'Beta Rollout Project');
  }, { timeout: 6000 });
  const betaProjOpts = await page.evaluate(() => [...document.querySelectorAll('.ivb-card select.select')[1].options].map((o) => o.textContent.trim()));
  assert(betaProjOpts.includes('Beta Rollout Project') && !betaProjOpts.includes('CRM'), `Expected only Beta QA projects, got: ${JSON.stringify(betaProjOpts)}`);

  // Switch back to sas and pick CRM project for screenshot & TC-INV-PROJ-03
  await page.evaluate(() => {
    const clientSel = document.querySelectorAll('.ivb-card select.select')[0];
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(clientSel, 'client-1796570168131');
    clientSel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => {
    const projSel = document.querySelectorAll('.ivb-card select.select')[1];
    return projSel && [...projSel.options].some((o) => o.value === 'CRM');
  }, { timeout: 6000 });
  await page.evaluate(() => {
    const projSel = document.querySelectorAll('.ivb-card select.select')[1];
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(projSel, 'CRM');
    projSel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(250);
  await page.screenshot({ path: path.join(OUT, '02-invoice-builder-client-projects.png') });
  pass('TC-INV-PROJ-02', 'Invoice Builder Associated Client Project dropdown updates dynamically per selected client', `sas=[CRM], Beta=[Beta Rollout Project]`);

  // ------------------------------------------------------------------
  // TC-INV-PROJ-03: Creating an Invoice linked to project 'CRM' syncs to Client 360°
  // ------------------------------------------------------------------
  await page.evaluate(() => {
    const detailsCard = [...document.querySelectorAll('.ivb-card')].find((c) => /Invoice details/i.test(c.querySelector('.ivb-card__txt b')?.textContent || ''));
    const dates = [...detailsCard.querySelectorAll('input[type="date"]')];
    const dSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    if (dates[0]) { dSetter.call(dates[0], '2026-12-06'); dates[0].dispatchEvent(new Event('change', { bubbles: true })); }
    if (dates[1]) { dSetter.call(dates[1], '2027-01-05'); dates[1].dispatchEvent(new Event('change', { bubbles: true })); }
    const gstSel = [...detailsCard.querySelectorAll('label.field')].find((el) => /GST invoicing option/i.test(el.textContent || ''))?.querySelector('select.select');
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(gstSel, 'NOGST');
    gstSel.dispatchEvent(new Event('change', { bubbles: true }));
    const brSel = [...detailsCard.querySelectorAll('label.field')].find((el) => /^\s*Branch/i.test(el.textContent || ''))?.querySelector('select.select');
    if (brSel && !brSel.value) {
      const firstBr = [...brSel.options].find((o) => o.value);
      if (firstBr) { setter.call(brSel, firstBr.value); brSel.dispatchEvent(new Event('change', { bubbles: true })); }
    }
  });
  await page.evaluate(() => {
    const row = document.querySelector('.ivb-table tbody tr');
    const desc = row.querySelector('textarea.ivb-desc');
    const nums = row.querySelectorAll('input.ivb-num');
    const price = nums[0];
    const qty = nums[1];
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(desc, 'CRM Phase 2 Retainer');
    desc.dispatchEvent(new Event('input', { bubbles: true }));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(price, '12000');
    price.dispatchEvent(new Event('input', { bubbles: true }));
    if (qty) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(qty, '1');
      qty.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });

  const postPromise = new Promise((resolve, reject) => {
    const tm = setTimeout(() => reject(new Error('POST /api/invoices timeout')), 10000);
    page.on('response', async (r) => {
      if (r.url().includes('/api/invoices') && r.request().method() === 'POST') {
        clearTimeout(tm);
        resolve({ status: r.status(), body: await r.json().catch(() => ({})) });
      }
    });
  });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().toLowerCase() === 'create invoice').click());
  const postRes = await postPromise;
  assert(postRes.status === 201 && postRes.body?.data?._id, `Expected 201 create invoice, got ${JSON.stringify(postRes)}`);
  tempInvId = postRes.body.data._id;
  assert(postRes.body.data.projectName === 'CRM' && postRes.body.data.totalAmount === 12000, 'Expected projectName=CRM & totalAmount=12000');

  await page.goto(`${FE_URL}/clients/c/client-1796570168131`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Invoices'), { timeout: 10000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Invoices').click());
  await page.waitForSelector('tr[data-invoice]', { timeout: 10000 });
  await sleep(400);

  const synced = await page.evaluate((invNo) => {
    const row = document.querySelector(`tr[data-invoice="${invNo}"]`);
    const selVal = row ? row.querySelector('select.inv-project-select')?.value : '';
    return {
      rowText: row ? row.innerText.replace(/\s+/g, ' ').trim() : '',
      selVal,
      body: document.body.innerText
    };
  }, postRes.body.data.invoiceNumber);

  assert(synced.rowText.includes('12,000'), `Expected new invoice total 12,000 in Client 360, got ${synced.rowText}`);
  assert(synced.selVal === 'proj-1796570796616-418', `Expected project select bound to CRM project id, got ${synced.selVal}`);
  assert(/TOTAL INVOICED[\s\S]*₹\s*90,000/.test(synced.body), 'Expected TOTAL INVOICED updated to ₹ 90,000');
  pass('TC-INV-PROJ-03', 'New invoice linked to CRM project persists and totals ₹ 90,000 across Client 360°');

  // ------------------------------------------------------------------
  // TC-INV-PROJ-04: Linking existing Finance invoice to Project & Print Preview
  // ------------------------------------------------------------------
  await page.evaluate(() => {
    const row = document.querySelector('tr[data-invoice="INV-2026-0001"]');
    const sel = row.querySelector('select.inv-project-select');
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(sel, 'proj-1796570796616-418');
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(600);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Invoices'), { timeout: 10000 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Invoices').click());
  await page.waitForSelector('tr[data-invoice="INV-2026-0001"]', { timeout: 10000 });
  await sleep(400);

  const persistedLink = await page.$eval('tr[data-invoice="INV-2026-0001"] select.inv-project-select', (el) => el.value);
  assert(persistedLink === 'proj-1796570796616-418', `Expected INV-2026-0001 linked to CRM after reload, got ${persistedLink}`);

  // Restore INV-2026-0001 unassigned cleanly
  await page.evaluate(() => {
    const sel = document.querySelector('tr[data-invoice="INV-2026-0001"] select.inv-project-select');
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(sel, '');
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(500);

  // Open Print Preview on INV-2026-0001
  await page.click('tr[data-invoice="INV-2026-0001"] button[title="Print Preview"]');
  await sleep(300);
  const modalText = await page.evaluate(() => document.querySelector('.scrim .card, .modal')?.innerText || '');
  assert(modalText.includes('INV-2026-0001') && modalText.includes('78,000') && /without gst/i.test(modalText), `Print preview mismatch: ${modalText}`);
  pass('TC-INV-PROJ-04', 'Linking/unlinking Finance invoice to client project persists across reload & Print Preview renders ₹ 78,000');

  assert(errors.length === 0, `Unexpected JS/console errors: ${errors.join('; ')}`);
  console.log(`\nINVOICE TOTAL AMOUNT & CLIENT PROJECTS E2E: ${results.length}/${results.length} PASSED (0 FAILED)`);
} finally {
  // Cleanup temporary test data
  try {
    const { token } = await apiLogin('Admin');
    if (tempInvId) await fetch(`${BE_URL}/api/invoices/${tempInvId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    if (tempClientMongoId) await fetch(`${BE_URL}/api/clients/${tempClientMongoId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  } catch {}
  await browser.close();
}
