// Evidence screenshots of key popups on phone + tablet (headless, touch emulation).
//   node test/popup-audit-shots.mjs [baseUrl]
import puppeteer from 'puppeteer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] || 'http://localhost:1240';
const OUT = path.resolve(__dirname, '../test-reports/popup-audit/shots');
fs.mkdirSync(OUT, { recursive: true });
const UA = { phone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', tab: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' };
const DEV = [
  { id: 'iphone14', w: 390, h: 844, dpr: 2, ua: UA.phone },
  { id: 'ipad-air', w: 820, h: 1180, dpr: 1, ua: UA.tab },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
const p = await b.newPage();
await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: UA.phone });
await p.goto(BASE + '/login', { waitUntil: 'networkidle2' });
await p.click('.glv3-dev-dock__item'); await sleep(500); await p.click('.submit-btn');
await p.waitForFunction(() => sessionStorage.getItem('tessly:jwt'));

const go = async (route) => { await p.goto(BASE + route, { waitUntil: 'networkidle2' }); await sleep(1800); };
const shot = async (d, name) => { await sleep(900); await p.screenshot({ path: path.join(OUT, `${d.id}-${name}.png`), captureBeyondViewport: false }); };
const press = (sel) => p.evaluate((s) => { const el = typeof s === 'string' ? document.querySelector(s) : null; if (!el) return false; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = el.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 }; el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })); return true; }, sel);
const clickText = (sel, re) => p.evaluate((s, src) => { const r = new RegExp(src, 'i'); const el = [...document.querySelectorAll(s)].find((e) => e.offsetParent && r.test((e.innerText || e.getAttribute('aria-label') || '').trim())); el?.click(); return !!el; }, sel, re.source);

for (const d of DEV) {
  await p.emulate({ viewport: { width: d.w, height: d.h, deviceScaleFactor: d.dpr, isMobile: true, hasTouch: true }, userAgent: d.ua });
  await go('/accounts/expenses');
  await clickText('.page .btn--primary', /add expense/); await shot(d, '01-add-expense-form');
  const tapIn = async (sel, idx = 0) => {
    await p.evaluate((s, i) => { const e = [...document.querySelectorAll(s)].filter((x) => x.offsetParent)[i]; e?.scrollIntoView({ block: 'center', behavior: 'instant' }); }, sel, idx);
    await sleep(400);
    const bx = await p.evaluate((s, i) => { const e = [...document.querySelectorAll(s)].filter((x) => x.offsetParent)[i]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; }, sel, idx);
    if (bx) await p.touchscreen.tap(bx.x, bx.y);
  };
  await tapIn('.drawer select', 2); await shot(d, '02-form-dropdown-open');
  await p.touchscreen.tap(30, d.h - 30 > 0 ? 140 : 140); await sleep(400);
  await go('/accounts/expenses'); await clickText('.page .btn--primary', /add expense/); await sleep(1200);
  await tapIn('.drawer input[type="date"]', 0); await shot(d, '03-form-date-calendar');
  await go('/accounts/expenses');
  await p.evaluate(() => document.querySelector('.main tbody tr .action-btn--delete, .main tbody tr [title^="Delete"]')?.click()); await shot(d, '04-delete-confirmation');
  await go('/today');
  await p.evaluate(() => document.querySelector('.top__bell')?.click()); await shot(d, '05-notifications');
  await go('/today');
  await p.evaluate(() => document.querySelector('.me-btn')?.click()); await shot(d, '06-account-menu');
  await go('/today');
  await clickText('.tabbar .tabbar__item', /more/); await shot(d, '07-more-sheet');
  await go('/deals/board');
  await p.evaluate(() => { const c = document.querySelector('.dl-card'); c?.focus(); c?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }); await shot(d, '08-deal-drawer');
  await go('/hr/leave');
  await shot(d, '09-leave-page');
}
await b.close();
console.log('saved to', OUT);
