// Responsive audit harness.
// Load from a signed-in tab:  const a = await import('/test/responsive-audit.js?' + Date.now()); a.run({...})
// It mounts the app in a same-origin <iframe>, resizes that iframe to each test viewport (so the
// app's media queries respond exactly as on a real device of that width) and measures layout
// problems on every route. Results accumulate on window.__audit so a long run can be polled.

export const VIEWPORTS = [
  [320, 640], [375, 812], [390, 844], [430, 932],
  [768, 1024], [820, 1180], [1024, 768],
  [1280, 800], [1366, 768], [1440, 900],
  [1600, 900], [1920, 1080], [2560, 1440],
];

export const ROUTES = [
  '/today',
  '/clients/new', '/clients/companies', '/projects',
  '/deals/board', '/deals/forecast',
  '/inbox', '/calendar',
  '/outreach/sequences', '/outreach/templates',
  '/finance/invoices', '/finance/propagations', '/finance/commissions', '/finance/settings', '/finance/templates',
  '/accounts/dashboard', '/accounts/sales', '/accounts/expenses', '/accounts/inward-expenses', '/accounts/emi',
  '/accounts/credit-notes', '/accounts/assets', '/accounts/adjustment-entry', '/accounts/reports',
  '/hr/staff', '/hr/offer-letters', '/hr/attendance', '/hr/leave', '/hr/salary', '/hr/advances',
  '/hr/adjustments', '/hr/payroll',
  '/clients/service-types', '/clients/project-stages', '/accounts/expense-categories',
  '/accounts/asset-categories', '/hr/leave-types', '/hr/branches', '/hr/shifts', '/hr/roles',
  '/hr/offer-letter-templates',
  '/profile', '/team', '/library', '/settings', '/support',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function desc(el) {
  const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
  const txt = (el.innerText || el.value || el.getAttribute?.('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 28);
  return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}${txt ? ` "${txt}"` : ''}`;
}

// The part of el actually visible after every clipping ancestor (scroll boxes, overflow:hidden).
function visibleRect(el, win) {
  const r = el.getBoundingClientRect();
  let l = r.left, t = r.top, rt = r.right, b = r.bottom;
  for (let p = el.parentElement; p && p !== win.document.documentElement; p = p.parentElement) {
    const cs = win.getComputedStyle(p);
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
      const pr = p.getBoundingClientRect();
      if (cs.overflowX !== 'visible') { l = Math.max(l, pr.left); rt = Math.min(rt, pr.right); }
      if (cs.overflowY !== 'visible') { t = Math.max(t, pr.top); b = Math.min(b, pr.bottom); }
    }
  }
  return { left: l, top: t, right: rt, bottom: b, width: Math.max(0, rt - l), height: Math.max(0, b - t) };
}

function isShown(el, win) {
  const cs = win.getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

// True when el sits inside an ancestor that intentionally scrolls/clips horizontally
// (data tables, chip rows, carousels): content past the viewport there is reachable, not broken.
function inScroller(el, win) {
  for (let p = el.parentElement; p && p !== win.document.body; p = p.parentElement) {
    const ox = win.getComputedStyle(p).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth + 1) return p;
    if (ox === 'hidden' || ox === 'clip') {
      const pr = p.getBoundingClientRect();
      if (pr.right <= win.innerWidth + 1 && pr.left >= -1) return p; // clipped inside the viewport
    }
  }
  return null;
}

// Overlay chrome that content legitimately scrolls underneath (phone tab bar, sticky top bar).
function inFixedChrome(el) {
  // overlays (open forms/dialogs) legitimately sit above page content too
  return el.closest('.tabbar, header.top, .top') ? 'chrome' : el.closest('.drawer, .modal, [role="dialog"], .theme-dropdown') ? 'overlay' : '';
}

function inHiddenDrawer(el, win) {
  for (let p = el; p && p !== win.document.body; p = p.parentElement) {
    const cs = win.getComputedStyle(p);
    if (cs.position === 'fixed') {
      const r = p.getBoundingClientRect();
      if (r.right <= 1 || r.left >= win.innerWidth - 1) return true; // parked off-canvas
    }
  }
  return false;
}

export function measure(win) {
  try { win.__responsiveSweep?.(); } catch (e) {}
  const doc = win.document;
  const vw = win.innerWidth;
  const out = { overflow: [], pageOverflow: [], clipped: [], overlap: [], tap: [], tinyText: [], brokenWord: [], scrollers: [] };
  const root = doc.querySelector('.app') || doc.body;
  const all = [...root.querySelectorAll('*')].filter((e) => !['SCRIPT', 'STYLE', 'svg', 'path', 'BR'].includes(e.tagName) && !(e instanceof win.SVGElement && e.tagName !== 'svg'));
  const shown = new Set(all.filter((e) => isShown(e, win) && !inHiddenDrawer(e, win) && !(e.matches('.sr, .sr-only, .visually-hidden, .wz-sr, [class*="-sr"]'))));

  // 1) Anything poking past the viewport edge (outermost offender only).
  for (const el of shown) {
    const r = el.getBoundingClientRect();
    if (r.right <= vw + 1 && r.left >= -1) continue;
    if (win.getComputedStyle(el).position === 'fixed' && (r.right <= 1 || r.left >= vw - 1)) continue;
    if (inHiddenDrawer(el, win) || inScroller(el, win)) continue;
    const parent = el.parentElement;
    if (parent && shown.has(parent)) {
      const pr = parent.getBoundingClientRect();
      if (pr.right > vw + 1 || pr.left < -1) continue;
    }
    out.overflow.push(`${desc(el)} [${Math.round(r.left)}→${Math.round(r.right)} of ${vw}]`);
  }

  // 1b) Content sticking out of the page column (eats the gutter / misaligns edges).
  const page = doc.querySelector('.main > .page, .page');
  if (page) {
    const pr = page.getBoundingClientRect();
    for (const el of shown) {
      if (!page.contains(el) || el === page) continue;
      const r = el.getBoundingClientRect();
      if (r.right <= pr.right + 2 && r.left >= pr.left - 2) continue;
      if (inScroller(el, win)) continue;
      const pos = win.getComputedStyle(el).position;
      if (pos === 'fixed') continue;
      const parent = el.parentElement;
      if (parent && parent !== page && shown.has(parent)) {
        const qr = parent.getBoundingClientRect();
        if (qr.right > pr.right + 2 || qr.left < pr.left - 2) continue;
      }
      out.pageOverflow.push(`${desc(el)} [${Math.round(r.left - pr.left)}…${Math.round(r.right - pr.right)}]`);
    }
  }

  // 2) Text cut off with no ellipsis (content lost without a hint).
  for (const el of shown) {
    if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = win.getComputedStyle(el);
    const clipsX = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
    if (clipsX && el.scrollWidth > el.clientWidth + 2 && cs.textOverflow !== 'ellipsis') {
      out.clipped.push(`${desc(el)} [${el.scrollWidth}>${el.clientWidth}]`);
    }
    // A single word/number split across lines ("OUTSTANDI|NG", "₹48,225.5|8").
    const words = el.innerText.trim().split(/\s+/).filter((w) => w.length > 2);
    if (words.length && words.length <= 3 && !el.children.length) {
      const range = doc.createRange(); range.selectNodeContents(el);
      const tops = new Set([...range.getClientRects()].filter((q) => q.width > 1).map((q) => Math.round(q.top)));
      if (tops.size > words.length + (el.innerText.includes(' ') ? 0 : 0) && tops.size > 1) {
        const lines = tops.size;
        if (lines > el.innerText.trim().split(/\s+/).length) out.brokenWord.push(`${desc(el)} (${lines} lines)`);
      }
    }
    const fs = parseFloat(cs.fontSize);
    if (fs < 11 && el.innerText.trim().length > 1) out.tinyText.push(`${desc(el)} ${fs}px`);
  }

  // 3) Interactive controls overlapping each other.
  const ctrls = [...shown].filter((e) => e.matches('button, a[href], input:not([type=hidden]), select, textarea, [role=button], .chip'))
    .filter((e) => { const v = visibleRect(e, win); return v.width > 2 && v.height > 2; });
  for (let i = 0; i < ctrls.length; i++) {
    const a = ctrls[i], ra = visibleRect(a, win);
    for (let j = i + 1; j < ctrls.length; j++) {
      const b = ctrls[j];
      if (a.contains(b) || b.contains(a)) continue;
      if (inFixedChrome(a, win) !== inFixedChrome(b, win)) continue; // content passing under a fixed bar
      if (a.matches('.side__more') || b.matches('.side__more')) continue; // floats over the faded menu edge
      const rb = visibleRect(b, win);
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 4 && h > 4) {
        const pa = win.getComputedStyle(a).position, pb = win.getComputedStyle(b).position;
        out.overlap.push(`${desc(a)} × ${desc(b)}${pa === 'fixed' || pb === 'fixed' ? ' (fixed)' : ''}`);
      }
    }
  }

  // 4) Touch targets on phone widths.
  if (vw <= 430) {
    for (const el of ctrls) {
      if (el.tagName === 'A' && win.getComputedStyle(el).display === 'inline') continue; // inline text links
      if (el.closest('.crumbs')) continue;
      const r = el.getBoundingClientRect();
      if (el.matches('a.link')) continue; // text-style links inside meta lines
      if (r.height < 28 || r.width < 28) out.tap.push(`${desc(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
  }

  // Horizontal scroll areas (expected for wide tables; listed for context).
  for (const el of shown) {
    const ox = win.getComputedStyle(el).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 1) out.scrollers.push(`${desc(el)} ${el.scrollWidth}/${el.clientWidth}`);
  }
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])];
  return out;
}

// Wait until an open drawer/modal stops moving (its open animation has finished).
async function settleOverlay(win, timeout = 15000) {
  const t0 = Date.now();
  let last = '';
  let same = 0;
  while (Date.now() - t0 < timeout) {
    await sleep(250);
    const o = win.document.querySelector('.drawer, .modal, [role="dialog"]');
    if (!o) { if (Date.now() - t0 > 1500) return; continue; }
    const r = o.getBoundingClientRect();
    const key = [r.left, r.top, r.width, r.height].map(Math.round).join(',');
    same = key === last ? same + 1 : 0;
    last = key;
    if (same >= 2) return;
  }
}

// Wait until no overlay is left on screen (closing animations finished).
async function settleClosed(win, timeout = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (!win.document.querySelector('.drawer, .modal, [role="dialog"]')) return;
    await sleep(250);
  }
}

async function waitForPage(win, path, timeout = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const page = win.document.querySelector('.page');
    if (win.location.pathname === path && page && page.children.length && !win.document.querySelector('.page-loader, .skeleton-page')) {
      await sleep(900);
      return true;
    }
    await sleep(150);
  }
  return false;
}

export async function run({ routes = ROUTES, viewports = VIEWPORTS, label = 'run', forms = true } = {}) {
  const KEY = 'responsive-audit:' + label;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  const state = (window.__audit = saved || { label, done: false, progress: '', results: {}, errors: [] });
  state.done = false;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };
  document.getElementById('__auditFrame')?.remove();
  const f = document.createElement('iframe');
  f.id = '__auditFrame';
  f.style.cssText = 'position:fixed;left:0;top:0;border:0;z-index:2147483647;background:#fff;transform-origin:0 0;transform:scale(.25);pointer-events:none';
  f.src = routes[0];
  document.body.appendChild(f);
  await new Promise((r) => (f.onload = r));
  const win = f.contentWindow;
  // Freeze entrance animations so measurements are of the settled layout.
  const st = win.document.createElement('style');
  st.textContent = '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important}';
  win.document.head.appendChild(st);
  try { win.gsap?.globalTimeline?.timeScale(100); } catch (e) {}

  for (const path of routes) {
    const doneW = (k) => viewports.every(([w]) => state.results[k]?.[w]);
    if (doneW(path) && (!forms || state.results[path]?.__noform || doneW(path + ' [form]'))) continue; // resume
    try {
      if (win.location.pathname !== path) {
        win.history.pushState(null, '', path);
        win.dispatchEvent(new win.PopStateEvent('popstate'));
      }
      const ok = await waitForPage(win, path);
      if (!ok) { state.errors.push(`${path}: page did not render (now ${win.location.pathname})`); continue; }
      state.results[path] ||= {};
      for (const [w, h] of viewports) {
        if (state.results[path][w]) continue; // measured before a reload
        state.progress = `${path} @ ${w}`;
        f.style.width = w + 'px';
        f.style.height = h + 'px';
        await sleep(350);
        win.scrollTo(0, 0);
        state.results[path][w] = measure(win);
        persist();
      }
      // Open the page's main create form / builder (never submitted) and measure it too.
      if (forms) {
        const key = path + ' [form]';
        const btn = [...win.document.querySelectorAll('.page .btn--primary')].find((b) => {
          const t = (b.textContent || '').trim().replace(/^\+\s*/, '');
          return b.offsetParent && /^(new|create|add|register|log|invite|record)\b/i.test(t);
        });
        if (!btn) state.results[path].__noform = true;
        if (btn && !doneW(key)) {
          state.results[key] ||= {};
          f.style.width = viewports[0][0] + 'px';
          f.style.height = viewports[0][1] + 'px';
          await sleep(300);
          btn.click();
          await settleOverlay(win);
          for (const [w, h] of viewports) {
            if (state.results[key][w]) continue;
            state.progress = `${key} @ ${w}`;
            f.style.width = w + 'px';
            f.style.height = h + 'px';
            await sleep(350);
            state.results[key][w] = measure(win);
            persist();
          }
          win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await sleep(400);
          const cancel = [...win.document.querySelectorAll('.drawer button, .modal button')].find((b) => /^(cancel|close)$/i.test((b.textContent || b.getAttribute('aria-label') || '').trim()));
          cancel?.click();
          await settleClosed(win);
          win.history.pushState(null, '', '/today');
          win.dispatchEvent(new win.PopStateEvent('popstate'));
          await sleep(600);
        }
      }
      persist();
    } catch (e) {
      state.errors.push(`${path}: ${e.message}`);
    }
  }
  state.done = true;
  persist();
  return state;
}

// Compact summary: per route, which widths have which problem counts.
export function load(label) { return (window.__audit = JSON.parse(localStorage.getItem('responsive-audit:' + label) || 'null')); }

export function summary(state = window.__audit) {
  const rows = [];
  for (const [path, byW] of Object.entries(state.results)) {
    const bad = [];
    for (const [w, m] of Object.entries(byW)) {
      if (w.startsWith('__')) continue;
      const parts = [];
      if (m.overflow.length) parts.push(`ovf${m.overflow.length}`);
      if (m.pageOverflow?.length) parts.push(`pg${m.pageOverflow.length}`);
      if (m.overlap.length) parts.push(`olp${m.overlap.length}`);
      if (m.clipped.length) parts.push(`clip${m.clipped.length}`);
      if (m.tap.length) parts.push(`tap${m.tap.length}`);
      if (m.tinyText.length) parts.push(`tiny${m.tinyText.length}`);
      if (m.brokenWord?.length) parts.push(`brk${m.brokenWord.length}`);
      if (parts.length) bad.push(`${w}:${parts.join(',')}`);
    }
    rows.push(`${path}  ${bad.join('  ') || 'OK'}`);
  }
  return rows;
}

// Same audit without an iframe (for servers that send X-Frame-Options / frame-ancestors).
// Resize the real tab to one test width first, then call this; it walks every route (and each
// page's create form) at the current viewport and merges into the same stored results.
export async function runInline({ routes = ROUTES, label = 'inline', forms = true } = {}) {
  const KEY = 'responsive-audit:' + label;
  let state = null;
  try { state = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  state = window.__audit = state || { label, done: false, progress: '', results: {}, errors: [] };
  const w = window.innerWidth;
  state.done = false;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };
  if (!document.getElementById('__auditFreeze')) {
    const st = document.createElement('style');
    st.id = '__auditFreeze';
    st.textContent = '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important}';
    document.head.appendChild(st);
  }
  for (const path of routes) {
    if (state.results[path]?.[w] && (!forms || state.results[path + ' [form]']?.[w] || state.results[path].__noform)) continue;
    try {
      if (location.pathname !== path) { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate')); }
      const ok = await waitForPage(window, path);
      if (!ok) { state.errors.push(`${path}@${w}: page did not render`); continue; }
      await sleep(700); // GSAP entrance settles
      scrollTo(0, 0);
      state.progress = `${path} @ ${w}`;
      (state.results[path] ||= {})[w] = measure(window);
      if (forms) {
        const btn = [...document.querySelectorAll('.page .btn--primary')].find((b) => {
          const t = (b.textContent || '').trim().replace(/^\+\s*/, '');
          return b.offsetParent && /^(new|create|add|register|log|invite|record)\b/i.test(t);
        });
        if (btn) {
          btn.click();
          await sleep(1400);
          (state.results[path + ' [form]'] ||= {})[w] = measure(window);
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await sleep(300);
          [...document.querySelectorAll('.drawer button, .modal button')].find((b) => /^(cancel|close)$/i.test((b.textContent || b.getAttribute('aria-label') || '').trim()))?.click();
          await sleep(300);
          history.pushState(null, '', '/today'); dispatchEvent(new PopStateEvent('popstate'));
          await sleep(500);
        } else state.results[path].__noform = true;
      }
      persist();
    } catch (e) { state.errors.push(`${path}@${w}: ${e.message}`); }
  }
  state.done = true;
  persist();
  return state;
}

// Drop measurement artifacts caused by entrance animations still running in a throttled
// background frame: sidebar items caught mid slide-in (negative left edge, right edge inside
// the 300px sidebar zone) on non-phone widths.
export function clean(state = window.__audit) {
  const out = JSON.parse(JSON.stringify(state));
  for (const byW of Object.values(out.results)) {
    for (const [w, m] of Object.entries(byW)) {
      if (w.startsWith('__') || +w <= 760) continue;
      m.overflow = m.overflow.filter((s) => {
        const mm = s.match(/\[(-?\d+)→(-?\d+) of \d+\]$/);
        return !(mm && +mm[1] < 0 && +mm[2] <= 300);
      });
    }
  }
  return out;
}
