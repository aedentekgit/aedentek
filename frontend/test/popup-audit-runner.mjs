// Headless runner for popup-audit.js with real phone/tablet emulation (touch, DPR, mobile UA).
//   node test/popup-audit-runner.mjs [baseUrl]      (default http://localhost:1240 — the isolated QA app)
// Writes test-reports/popup-audit/results.json and a few evidence screenshots.
import puppeteer from 'puppeteer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.argv[2] || 'http://localhost:1240';
const OUT = path.resolve(__dirname, '../test-reports/popup-audit');
fs.mkdirSync(OUT, { recursive: true });

import { DEVICES } from './popup-audit-runner-devices.mjs';

const only = process.env.DEVICES ? process.env.DEVICES.split(',').map(Number) : null;
const devices = only ? DEVICES.filter((d) => only.includes(d.w)) : DEVICES;
const routesEnv = process.env.ROUTES ? process.env.ROUTES.split(',') : null;

const resultsFile = path.join(OUT, 'results.json');
const results = fs.existsSync(resultsFile) && !process.env.FRESH ? JSON.parse(fs.readFileSync(resultsFile, 'utf8')) : { base: BASE, started: new Date().toISOString(), devices: {} };
const save = () => fs.writeFileSync(resultsFile, JSON.stringify(results, null, 1));

const browser = await puppeteer.launch({ headless: true, protocolTimeout: 600000, args: ['--no-sandbox'] });
const page = await browser.newPage();
page.setDefaultTimeout(60000);
const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(String(e.message || e).slice(0, 200)));

async function emulate(d) {
  await page.emulate({ viewport: { width: d.w, height: d.h, deviceScaleFactor: d.dpr, isMobile: true, hasTouch: true, isLandscape: d.w > d.h }, userAgent: d.ua });
}

async function login() {
  await page.goto(BASE + '/login', { waitUntil: 'networkidle2' });
  if (!page.url().includes('/login')) return;
  await page.waitForSelector('.glv3-dev-dock__item, .lg-dev__item');
  await page.click('.glv3-dev-dock__item, .lg-dev__item');       // dev quick-fill: first seeded account (Admin)
  await new Promise((r) => setTimeout(r, 500));
  await page.click('.submit-btn, .lg-submit');
  await page.waitForFunction(() => !location.pathname.includes('/login') && sessionStorage.getItem('tessly:jwt'), { timeout: 30000 });
}

await emulate(devices[0]);
await login();
const routes = routesEnv || (await page.evaluate(async () => (await import('/test/responsive-audit.js')).ROUTES));

for (const d of devices) {
  const key = `${d.w}x${d.h}`;
  results.devices[key] ||= { name: d.name, header: null, pages: {} };
  await emulate(d);
  await page.goto(BASE + '/today', { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => document.querySelector('.page'), { timeout: 30000 }).catch(() => {});
  if (!results.devices[key].header) {
    process.stdout.write(`${key} header… `);
    results.devices[key].header = await page.evaluate(async () => { const m = await import('/test/popup-audit.js'); return m.headerPass(window, innerWidth); }).catch((e) => ({ error: String(e).slice(0, 300) }));
    save(); console.log('ok');
  }
  for (const r of routes) {
    if (results.devices[key].pages[r]) continue;
    process.stdout.write(`${key} ${r}… `);
    results.devices[key].pages[r] = await page.evaluate(async (p) => { const m = await import('/test/popup-audit.js'); return m.pagePass(window, p, innerWidth); }, r).catch((e) => ({ error: String(e).slice(0, 300) }));
    save(); console.log(results.devices[key].pages[r].error ? 'ERR' : (results.devices[key].pages[r].probes || []).length + ' probes');
  }
}
results.finished = new Date().toISOString();
results.consoleErrors = [...new Set(consoleErrors)];
save();
await browser.close();
console.log('DONE');
