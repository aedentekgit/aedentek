// Popup / dropdown responsive audit (dev tool, not loaded by the app).
// Mounts the signed-in app in a same-origin iframe sized to each phone/tablet viewport and, on every
// page, opens: header popovers (notifications, account menu, branch picker, date range, phone "More"
// sheet), the page's create form, every themed dropdown + date calendar inside that form, toolbar
// filter dropdowns, the first row's View drawer and Delete confirmation (always cancelled).
// Each opened overlay is checked for: off-screen edges, sideways overflow, content cut off without a
// scroll, clipped text, and whether it closes again.
//   const p = await import('/test/popup-audit.js?' + Date.now()); p.run({ label: 'pop1' }); p.summary()
// Run it only against an isolated database (QA servers :1240 → :5003): nothing is saved, but delete
// confirmations are opened (and cancelled).

import { ROUTES, measure } from './responsive-audit.js';

export const DEVICES = [
  ['Small phone (iPhone SE 1st gen)', 320, 568],
  ['iPhone SE', 375, 667],
  ['iPhone 14 / 15', 390, 844],
  ['iPhone 15 Pro Max', 430, 932],
  ['iPad mini (portrait)', 768, 1024],
  ['iPad Air (portrait)', 820, 1180],
  ['iPad Pro 12.9" (portrait)', 1024, 1366],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OVERLAY_SEL = '.theme-dropdown, .theme-calendar, .drawer, .modal, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], .msheet, .drp, [class*="popover"], [class*="dropdown-menu"], [class*="notif-panel"], .notif, .menu-pop, .me-menu, [class*="__menu"], [class*="-menu"]:not(nav):not(.menu-toggle)';

function shown(el, win) {
  if (!el || !el.isConnected) return false;
  const cs = win.getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false;
  const r = el.getBoundingClientRect();
  return r.width > 4 && r.height > 4;
}
const desc = (el) => {
  const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
  const t = (el.getAttribute?.('aria-label') || el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 30);
  return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}${t ? ` "${t}"` : ''}`;
};

function overlays(win) {
  const doc = win.document;
  return [...doc.querySelectorAll(OVERLAY_SEL)].filter((e) => {
    if (!shown(e, win)) return false;
    const pos = win.getComputedStyle(e).position;
    // only floating layers; ignore inline lists that merely carry a menu-ish class
    if (pos !== 'fixed' && pos !== 'absolute' && !e.matches('.drawer, .modal, [role="dialog"], [role="alertdialog"]')) return false;
    // outermost overlay only
    let p = e.parentElement;
    while (p && p !== doc.body) { if (p.matches?.(OVERLAY_SEL) && shown(p, win)) return false; p = p.parentElement; }
    return true;
  });
}

// Check one opened overlay.
export function checkOverlay(el, win) {
  const vw = win.innerWidth, vh = win.innerHeight;
  const r = el.getBoundingClientRect();
  const issues = [];
  const tol = 1.5;
  if (r.left < -tol || r.right > vw + tol) issues.push(`off-screen horizontally [${Math.round(r.left)}→${Math.round(r.right)} of ${vw}]`);
  if (r.top < -tol || r.bottom > vh + tol) issues.push(`off-screen vertically [${Math.round(r.top)}→${Math.round(r.bottom)} of ${vh}]`);
  // visible on top? sample points inside it and make sure the overlay itself is what the user sees there
  const pts = [[0.5, 0.5], [0.5, 0.2], [0.5, 0.8], [0.2, 0.5], [0.8, 0.5]];
  const covered = new Set();
  for (const [fx, fy] of pts) {
    const x = Math.max(r.left, 0) + (Math.min(r.right, vw) - Math.max(r.left, 0)) * fx;
    const y = Math.max(r.top, 0) + (Math.min(r.bottom, vh) - Math.max(r.top, 0)) * fy;
    if (x < 0 || y < 0 || x > vw || y > vh) continue;
    const hit = win.document.elementFromPoint(x, y);
    if (hit && hit !== el && !el.contains(hit)) covered.add(desc(hit));
  }
  if (covered.size >= 2) issues.push(`hidden behind another layer: ${[...covered].slice(0, 2).join(', ')}`);
  // sideways overflow inside the overlay
  const scrollerX = (n) => { for (let p = n.parentElement; p && p !== el.parentElement; p = p.parentElement) { const ox = win.getComputedStyle(p).overflowX; if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  const kids = [...el.querySelectorAll('*')].filter((n) => !(n instanceof win.SVGElement) && shown(n, win));
  const pokes = kids.filter((n) => { const q = n.getBoundingClientRect(); return (q.right > Math.min(r.right, vw) + 2 || q.left < Math.max(r.left, 0) - 2) && !scrollerX(n); });
  const outer = pokes.filter((n) => !pokes.includes(n.parentElement));
  if (outer.length) issues.push(`content sticks out sideways: ${outer.slice(0, 2).map(desc).join(', ')}`);
  // content taller than the visible box must be scrollable somewhere inside
  const visibleH = Math.min(r.bottom, vh) - Math.max(r.top, 0);
  const contentH = el.scrollHeight;
  if (contentH > visibleH + 4) {
    const canScroll = [el, ...kids].some((n) => { const oy = win.getComputedStyle(n).overflowY; return (oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1; });
    if (!canScroll) issues.push(`content cut off (${contentH}px in ${Math.round(visibleH)}px) with no scroll`);
  }
  // clipped text (no ellipsis)
  for (const n of kids) {
    if (![...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
    const cs = win.getComputedStyle(n);
    if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && n.scrollWidth > n.clientWidth + 2 && cs.textOverflow !== 'ellipsis') { issues.push(`text clipped: ${desc(n)}`); break; }
  }
  // tiny tap targets on phones (informational)
  const small = vw <= 430 ? kids.filter((n) => n.matches('button, a[href], [role="option"], .theme-dropdown-item, input, select')).filter((n) => { const q = n.getBoundingClientRect(); return q.height < 32 && q.width > 0 && !n.matches('.theme-calendar *'); }) : [];
  return { box: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`, issues, smallTargets: small.length };
}

const moving = (win) => overlays(win).some((e) => { const t = win.getComputedStyle(e).transform; if (!t || t === 'none') return false; const m = t.match(/matrix\(([^)]+)\)/); if (!m) return true; const v = m[1].split(',').map(Number); return Math.abs(v[4]) > 1 || Math.abs(v[5]) > 1; });
async function settle(win, ms = 450) { await sleep(ms); for (let i = 0; i < 40 && moving(win); i++) await sleep(100); for (let i = 0; i < 10; i++) { const a = overlays(win).map((e) => { const r = e.getBoundingClientRect(); return `${r.left|0},${r.top|0},${r.width|0},${r.height|0}`; }).join('|'); await sleep(120); const b = overlays(win).map((e) => { const r = e.getBoundingClientRect(); return `${r.left|0},${r.top|0},${r.width|0},${r.height|0}`; }).join('|'); if (a === b) return; } }

function press(win, el) {
  const r = el.getBoundingClientRect();
  const o = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 };
  el.dispatchEvent(new win.PointerEvent('pointerdown', o));
  el.dispatchEvent(new win.MouseEvent('mousedown', o));
  el.dispatchEvent(new win.PointerEvent('pointerup', { ...o, buttons: 0 }));
  el.dispatchEvent(new win.MouseEvent('mouseup', { ...o, buttons: 0 }));
}

async function closeTop(win) {
  const doc = win.document;
  const pop = doc.querySelector('.theme-dropdown, .theme-calendar');
  if (pop) {
    // close a dropdown/calendar the way a user does: tap a neutral spot INSIDE the open form (a title),
    // never the page behind it (that would also dismiss the form)
    const host = [...doc.querySelectorAll('.drawer, .modal, [role="dialog"]')].filter((e) => shown(e, win)).pop();
    const spot = host?.querySelector('h1, h2, h3, .drawer__title, .modal__title, .drawer__head, .modal__head') || doc.querySelector('.top__title, .top h1, .phead') || doc.body;
    press(win, spot); await sleep(250);
    return;
  }
  const target = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : (doc.querySelector('.drawer, .modal') || doc.body);
  target.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await sleep(250);
}
async function closeAll(win) {
  for (let i = 0; i < 5 && overlays(win).length; i++) {
    const top = overlays(win).pop();
    const c = [...top.querySelectorAll('button')].find((b) => shown(b, win) && /^(cancel|close|×|✕)$/i.test((b.innerText || b.getAttribute('aria-label') || b.title || '').trim()));
    if (c) c.click(); else await closeTop(win);
    await sleep(450);
  }
}

// Open something, measure the overlay that appeared, close it again.
async function probe(win, rec, name, open, { keepOpen = false } = {}) {
  const before = new Set(overlays(win));
  try { await open(); } catch (e) { rec.push({ name, error: String(e).slice(0, 120) }); return null; }
  await settle(win);
  const added = overlays(win).filter((e) => !before.has(e));
  if (!added.length) { rec.push({ name, error: 'nothing opened' }); return null; }
  const el = added[added.length - 1];
  const res = { name, what: desc(el), ...checkOverlay(el, win) };
  if (!keepOpen) {
    await closeTop(win); await sleep(200);
    if (el.isConnected && shown(el, win) && !el.matches('.drawer, .modal')) { await closeAll(win); }
    res.closes = !(el.isConnected && shown(el, win));
  }
  rec.push(res);
  return el;
}

async function go(win, path) {
  await closeAll(win);
  if (win.location.pathname !== path) { win.history.pushState(null, '', path); win.dispatchEvent(new win.PopStateEvent('popstate')); }
  for (let i = 0; i < 40; i++) { await sleep(150); if (win.location.pathname === path && win.document.querySelector('.page') && (win.document.querySelector('.main')?.innerText || '').length > 120) break; }
  await sleep(500);
  win.scrollTo(0, 0);
}

const visibleBtn = (root, re, win) => [...root.querySelectorAll('button, a.btn')].find((b) => shown(b, win) && re.test((b.innerText || b.getAttribute('aria-label') || b.title || '').trim()));

export async function pagePass(win, path, w) {
  const rec = [];
  const doc = win.document;
  await go(win, path);
  const page = measure(win);
  // toolbar / header filter dropdowns (first 3)
  const filters = [...doc.querySelectorAll('.main .toolbar select, .main .phead select, .main .card__head select, .main .card__tools select')].filter((s) => shown(s, win)).slice(0, 3);
  for (const [i, s] of filters.entries()) await probe(win, rec, `filter dropdown ${i + 1} (${s.getAttribute('aria-label') || s.options[s.selectedIndex]?.text || 'select'})`, async () => press(win, s));
  // create form + its dropdowns and date pickers
  const createBtn = [...doc.querySelectorAll('.page .btn--primary, .page .dl-col__add')].find((b) => shown(b, win) && /^(\+\s*)?(new|create|add|register|log|invite|record|send|submit)\b/i.test((b.innerText || '').trim()) && b.type !== 'submit');
  if (createBtn) {
    const form = await probe(win, rec, `create form "${createBtn.innerText.trim().slice(0, 30)}"`, async () => createBtn.click(), { keepOpen: true });
    if (form) {
      const sels = [...form.querySelectorAll('select')].filter((s) => shown(s, win) && !s.disabled);
      for (const [i, s] of sels.slice(0, 8).entries()) {
        s.scrollIntoView({ block: 'center', behavior: 'instant' }); await sleep(350);
        const lab = (s.closest('label, .field')?.querySelector('span')?.innerText || s.getAttribute('aria-label') || `select ${i + 1}`).replace(/\s+/g, ' ').slice(0, 28);
        await probe(win, rec, `  form dropdown "${lab}" (${s.options.length} options)`, async () => press(win, s));
      }
      const date = [...form.querySelectorAll('input[type="date"], input[type="month"]')].find((d) => shown(d, win) && !d.disabled && !d.readOnly);
      if (date) { date.scrollIntoView({ block: 'center', behavior: 'instant' }); await sleep(350); await probe(win, rec, '  form date calendar', async () => press(win, date)); }
      await closeAll(win);
    }
  }
  // first row: View drawer, Delete confirmation (cancelled)
  const row = [...doc.querySelectorAll('.main tbody tr')].find((r) => shown(r, win) && r.querySelector('button'));
  if (row) {
    const view = [...row.querySelectorAll('button, a')].find((b) => /view/i.test(`${b.className} ${b.title} ${b.getAttribute('aria-label') || ''}`));
    if (view) { await probe(win, rec, 'row View drawer', async () => view.click(), { keepOpen: true }); await closeAll(win); }
    const del = [...row.querySelectorAll('button')].find((b) => /delete/i.test(`${b.className} ${b.title} ${b.getAttribute('aria-label') || ''}`));
    if (del) {
      const dlg = await probe(win, rec, 'row Delete confirmation', async () => del.click(), { keepOpen: true });
      if (dlg) { const c = visibleBtn(dlg, /^cancel$/i, win); if (c) c.click(); else await closeTop(win); await sleep(500); }
      await closeAll(win);
    }
  }
  return { page: { overflow: page.overflow.length, pageOverflow: page.pageOverflow.length, clipped: page.clipped.length, overlap: page.overlap.length, details: [...page.overflow, ...page.pageOverflow, ...page.clipped].slice(0, 4) }, probes: rec };
}

export async function headerPass(win, w) {
  const rec = [];
  const doc = win.document;
  await go(win, '/today');
  const top = doc.querySelector('.top');
  const bell = top?.querySelector('.top__bell, [aria-label*="otification" i]');
  if (bell && shown(bell, win)) await probe(win, rec, 'notifications panel', async () => bell.click());
  const me = top?.querySelector('.me-btn');
  if (me && shown(me, win)) await probe(win, rec, 'account menu', async () => me.click());
  const br = top?.querySelector('select.top__branch-select, .top__branch select');
  const brWrap = top?.querySelector('.top__branch');
  if (br && brWrap && shown(brWrap, win)) await probe(win, rec, 'branch dropdown', async () => press(win, br));
  const range = top?.querySelector('.top__range-main');
  if (range && shown(range, win)) await probe(win, rec, 'date range picker', async () => range.click());
  const more = [...doc.querySelectorAll('.tabbar .tabbar__item')].find((b) => shown(b, win) && /more/i.test(b.innerText));
  if (more) await probe(win, rec, 'footer "More" sheet', async () => more.click());
  // deal card drawer, calendar task drawer, outreach template edit
  await go(win, '/deals/board');
  const card = doc.querySelector('.dl-card');
  if (card) { await probe(win, rec, 'deal drawer', async () => { card.focus(); card.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, { keepOpen: true });
    const foot = [...doc.querySelectorAll('.drawer__foot')].find((f) => /Mark/.test(f.innerText));
    const edit = foot && [...foot.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Edit');
    if (edit) await probe(win, rec, '  edit deal form', async () => edit.click(), { keepOpen: true });
    await closeAll(win); }
  await go(win, '/outreach/templates');
  const ed = doc.querySelector('.ou-prev [aria-label="Edit"]');
  if (ed) { await probe(win, rec, 'edit template form', async () => ed.click(), { keepOpen: true }); await closeAll(win); }
  const tdel = doc.querySelector('.ou-prev [aria-label="Delete"]');
  if (tdel) { const d = await probe(win, rec, 'delete template confirmation', async () => tdel.click(), { keepOpen: true }); if (d) { const c = visibleBtn(d, /^cancel$/i, win); c?.click(); await sleep(400); } await closeAll(win); }
  return { probes: rec };
}

export async function run({ routes = ROUTES, devices = DEVICES, label = 'pop' } = {}) {
  const KEY = 'popup-audit:' + label;
  let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  const state = (window.__pop = saved || { label, results: {}, errors: [], progress: '' });
  state.done = false;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };
  document.getElementById('__popFrame')?.remove();
  const f = document.createElement('iframe');
  f.id = '__popFrame';
  f.style.cssText = 'position:fixed;left:0;top:0;border:0;z-index:2147483647;background:#fff;transform-origin:0 0;transform:scale(.25);pointer-events:none';
  f.src = '/today';
  document.body.appendChild(f);
  await new Promise((r) => (f.onload = r));
  const win = f.contentWindow;
  const st = win.document.createElement('style');
  st.textContent = '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important}';
  win.document.head.appendChild(st);
  try { win.gsap?.globalTimeline?.timeScale(100); } catch (e) {}
  for (const [name, w, h] of devices) {
    const dk = `${w}x${h}`;
    state.results[dk] ||= { device: name, header: null, pages: {} };
    f.style.width = w + 'px'; f.style.height = h + 'px';
    await sleep(500);
    if (!state.results[dk].header) { state.progress = `${dk} header`; try { state.results[dk].header = await headerPass(win, w); } catch (e) { state.errors.push(`${dk} header: ${e.message}`); } persist(); }
    for (const path of routes) {
      if (state.results[dk].pages[path]) continue;
      state.progress = `${dk} ${path}`;
      try { state.results[dk].pages[path] = await pagePass(win, path, w); } catch (e) { state.errors.push(`${dk} ${path}: ${e.message}`); state.results[dk].pages[path] = { error: e.message }; }
      persist();
    }
  }
  state.done = true; persist();
  return state;
}

export function load(label) { return (window.__pop = JSON.parse(localStorage.getItem('popup-audit:' + label) || 'null')); }

// Flat list of every probe with issues.
export function failures(state = window.__pop) {
  const out = [];
  for (const [dk, d] of Object.entries(state.results)) {
    for (const p of d.header?.probes || []) if (p.error || p.issues?.length || p.closes === false) out.push({ dk, where: 'header', ...p });
    for (const [path, r] of Object.entries(d.pages)) {
      if (r.error) { out.push({ dk, where: path, name: 'page', error: r.error }); continue; }
      if (r.page && (r.page.overflow || r.page.pageOverflow || r.page.clipped)) out.push({ dk, where: path, name: 'page layout', issues: r.page.details });
      for (const p of r.probes || []) if ((p.error && p.error !== 'nothing opened') || p.issues?.length || p.closes === false) out.push({ dk, where: path, ...p });
    }
  }
  return out;
}
export function summary(state = window.__pop) {
  let probes = 0, ok = 0;
  for (const d of Object.values(state.results)) {
    for (const p of d.header?.probes || []) { probes++; if (!p.error && !p.issues?.length && p.closes !== false) ok++; }
    for (const r of Object.values(d.pages)) for (const p of r.probes || []) { probes++; if (!p.error && !p.issues?.length && p.closes !== false) ok++; }
  }
  return { done: state.done, progress: state.progress, probes, ok, failures: failures(state).length, errors: state.errors.length };
}
