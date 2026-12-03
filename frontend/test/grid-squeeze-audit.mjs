// Finds grid/flex layouts squeezed on phones/tablets: columns narrower than 72px that hold a
// form field or text, and fields narrower than 72px. Checks every page, its main create form,
// and every collapsed section (expanded). Run against the QA app: node test/grid-squeeze-audit.mjs
import puppeteer from 'puppeteer';
import fs from 'node:fs';
const BASE = process.argv[2] || 'http://localhost:1240';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WIDTHS = (process.env.WIDTHS || '320,375,390,430,768').split(',').map(Number);
const b = await puppeteer.launch({ headless: true, protocolTimeout: 300000, args: ['--no-sandbox'] });
const p = await b.newPage();
await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)' });
await p.goto(BASE + '/login', { waitUntil: 'networkidle2' });
await p.click('.glv3-dev-dock__item'); await sleep(500); await p.click('.submit-btn');
await p.waitForFunction(() => sessionStorage.getItem('tessly:jwt'));
const routes = process.env.ROUTES ? process.env.ROUTES.split(',') : await p.evaluate(async () => (await import('/test/responsive-audit.js')).ROUTES);
const scan = () => p.evaluate(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden'; };
  const desc = (e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 2).join('.')}`;
  const out = new Set();
  for (const f of document.querySelectorAll('.main input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), .main select, .main textarea, .drawer input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), .drawer select, .drawer textarea, .modal input:not([type=checkbox]):not([type=radio]):not([type=hidden]), .modal select')) {
    if (!vis(f) && f.getBoundingClientRect().width === 0 && f.offsetParent) { /* zero width but laid out */ }
    const r = f.getBoundingClientRect();
    if (!f.offsetParent) continue;
    if (r.width < 72) {
      let g = f.parentElement; while (g && !['grid', 'flex'].includes(getComputedStyle(g).display)) g = g.parentElement;
      const lab = (f.closest('label, .field')?.querySelector('span')?.innerText || f.placeholder || f.name || '').trim().slice(0, 30);
      out.add(`field "${lab}" ${Math.round(r.width)}px wide in ${g ? desc(g) + ' cols=' + getComputedStyle(g).gridTemplateColumns.slice(0, 50) + ' style=' + (g.getAttribute('style') || '').slice(0, 80) : '?'}`);
    }
  }
  return [...out];
});
const OUTF = 'test-reports/popup-audit/grid-squeeze.json';
const res = process.env.APPEND && fs.existsSync(OUTF) ? JSON.parse(fs.readFileSync(OUTF, 'utf8')) : {};
for (const w of WIDTHS) {
  await p.setViewport({ width: w, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  for (const r of routes) {
    try {
      await p.goto(BASE + r, { waitUntil: 'networkidle2' }); await sleep(1500);
      // expand collapsed sections
      await p.evaluate(() => document.querySelectorAll('.main [aria-expanded="false"]').forEach((b) => b.click())); await sleep(400);
      const page = await scan();
      const opened = await p.evaluate(() => { const b = [...document.querySelectorAll('.page .btn--primary')].find((x) => x.offsetParent && x.type !== 'submit' && /^(\+\s*)?(new|create|add|log|invite|record|register)\b/i.test((x.innerText || '').trim())); if (!b) return false; b.click(); return true; });
      let form = [];
      if (opened) { await sleep(1500); await p.evaluate(() => document.querySelectorAll('[aria-expanded="false"]').forEach((b) => b.click())); await sleep(300); form = await scan(); }
      const all = [...new Set([...page, ...form.map((x) => '[form] ' + x)])];
      if (all.length) (res[r] ||= {})[w] = all;
    } catch (e) { (res[r] ||= {})[w] = ['ERROR ' + String(e).slice(0, 100)]; }
  }
  fs.writeFileSync('test-reports/popup-audit/grid-squeeze.json', JSON.stringify(res, null, 1));
  process.stdout.write(`${w} done\n`);
}
fs.writeFileSync('test-reports/popup-audit/grid-squeeze.json', JSON.stringify(res, null, 1));
await b.close();
for (const [r, ws] of Object.entries(res)) { console.log('== ' + r); for (const [w, l] of Object.entries(ws)) console.log('  ' + w + ': ' + l.slice(0, 4).join(' || ')); }
