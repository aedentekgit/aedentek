// Real-touch check of every dropdown (form selects, filter selects, date fields) on phones/tablets.
// Uses Chrome's touchscreen (genuine tap input), opens each control, checks the panel fits the
// screen (via popup-audit.checkOverlay), closes it by tapping the form title, and records the result.
//   node test/dropdown-tap-runner.mjs [baseUrl]   → test-reports/popup-audit/dropdowns.json
import puppeteer from 'puppeteer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEVICES } from './popup-audit-runner-devices.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] || 'http://localhost:1240';
const OUT = path.resolve(__dirname, '../test-reports/popup-audit/dropdowns.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const res = fs.existsSync(OUT) && !process.env.FRESH ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const save = () => fs.writeFileSync(OUT, JSON.stringify(res, null, 1));

const b = await puppeteer.launch({ headless: true, protocolTimeout: 600000, args: ['--no-sandbox'] });
const p = await b.newPage();
const emulate = (d) => p.emulate({ viewport: { width: d.w, height: d.h, deviceScaleFactor: d.dpr, isMobile: true, hasTouch: true, isLandscape: d.w > d.h }, userAgent: d.ua });
await emulate(DEVICES[0]);
await p.goto(BASE + '/login', { waitUntil: 'networkidle2' });
await p.click('.glv3-dev-dock__item'); await sleep(500); await p.click('.submit-btn');
await p.waitForFunction(() => sessionStorage.getItem('tessly:jwt'));
const routes = await p.evaluate(async () => (await import('/test/responsive-audit.js')).ROUTES);

async function tapControl(scopeSel, i) {
  const present = await p.evaluate((sc, i) => { const c = [...document.querySelectorAll(sc)].filter((s) => s.offsetParent && !s.disabled && !s.readOnly)[i]; if (!c) return false; c.scrollIntoView({ block: 'center', behavior: 'instant' }); return true; }, scopeSel, i);
  if (!present) return null;
  await sleep(350);
  const box = await p.evaluate((sc, i) => { const c = [...document.querySelectorAll(sc)].filter((s) => s.offsetParent && !s.disabled && !s.readOnly)[i]; const r = c.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2, label: (c.closest('label, .field')?.querySelector('span')?.innerText || c.getAttribute('aria-label') || c.type || 'select').replace(/\s+/g, ' ').slice(0, 30), type: c.tagName === 'SELECT' ? 'dropdown' : 'date' }; }, scopeSel, i);
  await p.touchscreen.tap(box.x, box.y);
  await sleep(650);
  const check = await p.evaluate(async () => {
    const m = await import('/test/popup-audit.js');
    const el = document.querySelector('.theme-dropdown, .theme-calendar');
    if (!el) return null;
    return { box: m.checkOverlay(el, window), items: el.querySelectorAll('.theme-dropdown-item, button').length };
  });
  // close the way a user does: tap the form/page title
  const spot = await p.evaluate(() => { const h = [...document.querySelectorAll('.drawer__title, .modal__title, .drawer h2, .modal h2, .top__title, .top h1, .phead h1, .phead')].find((x) => x.offsetParent); const r = h.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 }; });
  await p.touchscreen.tap(spot.x, spot.y);
  await sleep(450);
  const closed = await p.evaluate(() => !document.querySelector('.theme-dropdown, .theme-calendar'));
  return { label: box.label, type: box.type, opened: !!check, issues: check?.box.issues || [], panel: check?.box.box || '', closed };
}

for (const d of DEVICES) {
  const key = `${d.w}x${d.h}`;
  res[key] ||= {};
  await emulate(d);
  for (const route of routes) {
    if (res[key][route]) continue;
    const rec = [];
    try {
      await p.goto(BASE + route, { waitUntil: 'networkidle2' }); await sleep(1600);
      // filters on the page
      const FSEL = '.main .toolbar select, .main .phead select, .main .card__head select, .main .card__tools select';
      const nf = await p.evaluate((s) => [...document.querySelectorAll(s)].filter((x) => x.offsetParent).length, FSEL);
      for (let i = 0; i < Math.min(nf, 3); i++) { const r = await tapControl(FSEL, i); if (r) rec.push({ where: 'filter', ...r }); }
      // create form (popup forms only — full-page builders/wizards are covered by the page sweep)
      const opened = await p.evaluate(() => { const b = [...document.querySelectorAll('.page .btn--primary, .page .dl-col__add')].find((x) => x.offsetParent && x.type !== 'submit' && /^(\+\s*)?(new|create|add|log|invite|record)\b/i.test((x.innerText || '').trim())); if (!b) return false; b.click(); return true; });
      if (opened) {
        await sleep(1500);
        const FORM = '.drawer select, .modal select, .drawer input[type="date"], .modal input[type="date"]';
        const n = await p.evaluate((s) => [...document.querySelectorAll(s)].filter((x) => x.offsetParent && !x.disabled && !x.readOnly).length, FORM);
        const openForm = () => p.evaluate(() => { const b = [...document.querySelectorAll('.page .btn--primary, .page .dl-col__add')].find((x) => x.offsetParent && x.type !== 'submit' && /^(\+\s*)?(new|create|add|log|invite|record)\b/i.test((x.innerText || '').trim())); b?.click(); });
        for (let i = 0; i < Math.min(n, 10); i++) {
          const formOpen = await p.evaluate(() => !![...document.querySelectorAll('.drawer, .modal')].find((d) => d.offsetParent || getComputedStyle(d).position === 'fixed'));
          if (!formOpen) { rec.push({ where: 'form', note: 'form closed after previous control — reopened' }); await openForm(); await sleep(1500); }
          const r = await tapControl(FORM, i);
          if (r) rec.push({ where: 'form', ...r });
        }
      }
    } catch (e) { rec.push({ error: String(e).slice(0, 160) }); }
    res[key][route] = rec; save();
    process.stdout.write(`${key} ${route} ${rec.length}\n`);
  }
}
await b.close();
console.log('DONE');
