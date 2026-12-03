// UI CRUD harness (dev tool, not loaded by the app).
// Drives the real forms in a signed-in tab: open "New", fill every field, save,
// find the row, edit it, delete it — recording every API call and its status.
// Run ONLY against an isolated database (e.g. the QA servers on :1240 → :5003).
//   const h = await import('/test/ui-crud-harness.js'); await h.crud({ route, create: /Add expense/i })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);

// ---- network log -----------------------------------------------------------
export const net = (window.__crudNet = window.__crudNet || []);
if (!window.__crudFetchWrapped) {
  window.__crudFetchWrapped = true;
  const of = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const method = (init.method || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();
    try {
      const res = await of(input, init);
      if (url.includes('/api/')) net.push({ t: Date.now(), method, url: url.replace(location.origin, ''), status: res.status });
      return res;
    } catch (e) {
      net.push({ t: Date.now(), method, url, status: 0, error: String(e) });
      throw e;
    }
  };
}
const mutations = (since) => net.filter((n) => n.t >= since && n.method !== 'GET');

// ---- DOM helpers -------------------------------------------------------------
const shown = (el) => { if (!el) return false; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
export function setVal(el, v) {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur', { bubbles: true }));
}
const labelOf = (el) => (el.closest('label, .field, .form-row, .fld')?.querySelector('span, label, .field__label')?.innerText || el.getAttribute('aria-label') || el.placeholder || el.name || '').trim();
export function openForm({ inline = true } = {}) {
  const sel = '.drawer, .modal, [role="dialog"], .tl-dialog, .wz';
  const pop = [...document.querySelectorAll(sel)].filter(shown).filter((e) => e.querySelector('input, select, textarea')).pop();
  if (pop || !inline) return pop || null;
  // masters pages keep their form inline on the page
  return [...document.querySelectorAll('.main form')].filter(shown).find((f) => [...f.querySelectorAll('input, select, textarea')].some(shown)) || null;
}
export async function closeAll() {
  for (let i = 0; i < 4; i++) {
    const f = [...document.querySelectorAll('.drawer, .modal, [role="dialog"], .tl-dialog')].filter(shown).pop();
    if (!f) return;
    const c = [...f.querySelectorAll('button')].filter(shown).find((b) => /^(cancel|close|discard|×|✕)$/i.test((b.innerText || b.getAttribute('aria-label') || b.title || '').trim()) || /close/i.test(b.className));
    if (c) c.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(500);
    const d = [...document.querySelectorAll('.tl-dialog, [role="alertdialog"]')].filter(shown).pop();
    const disc = d && [...d.querySelectorAll('button')].find((b) => /discard|leave|yes/i.test(b.innerText));
    if (disc) { disc.click(); await sleep(400); }
  }
}
const btnByText = (root, re) => [...root.querySelectorAll('button, a.btn')].filter(shown).find((b) => re.test((b.innerText || b.title || b.getAttribute('aria-label') || '').trim()));

export function fill(form, tag, { onlyEmpty = false } = {}) {
  const filled = [];
  const usedBySig = {};
  let nameSet = false;
  for (const el of form.querySelectorAll('input, select, textarea')) {
    if (!shown(el) || el.disabled || el.readOnly) continue;
    const type = (el.type || '').toLowerCase();
    if (['hidden', 'file', 'checkbox', 'radio', 'submit', 'button', 'range', 'color', 'search'].includes(type)) continue;
    const lab = labelOf(el);
    const l = lab.toLowerCase();
    if (onlyEmpty && el.value) continue;
    const isReq = el.required || /\*/.test(lab);
    if (!onlyEmpty && !isReq && nameSet && el.tagName !== 'SELECT') continue; // optional fields stay as the form defaults
    let v = null;
    if (el.tagName === 'SELECT') {
      if (!el.value || el.value === '' || /select|choose/i.test(el.options[el.selectedIndex]?.text || '')) {
        const sig = [...el.options].map((o) => o.value).join('|');
        const used = (usedBySig[sig] = usedBySig[sig] || new Set());
        const opts = [...el.options].filter((o) => o.value && !o.disabled && !/select|choose/i.test(o.text));
        const o = opts.find((x) => !used.has(x.value)) || opts[0];
        if (o) used.add(o.value);
        if (o) v = o.value;
      }
    } else if (type === 'email' || /e-?mail/.test(l)) v = `qa.${tag.toLowerCase().replace(/[^a-z0-9]/g, '')}@example.com`;
    else if (type === 'tel' || /phone|mobile|contact no|whatsapp/.test(l)) v = '9876543210';
    else if (type === 'number') { if (!el.value || +el.value === 0) v = /percent|%|rate|gst|tax|interest/.test(l) ? '5' : /count|qty|quantity|days|months|tenure|emi/.test(l) ? '2' : '1000'; }
    else if (type === 'date') { if (!el.value) v = today(); }
    else if (type === 'month') { if (!el.value) v = today().slice(0, 7); }
    else if (type === 'time') { if (!el.value) v = '10:00'; }
    else if (type === 'url' || /website|url|link/.test(l)) v = 'https://example.com';
    else if (/gstin/.test(l)) v = '27ABCDE1234F1Z5';
    else if (/pan\b/.test(l)) v = 'ABCDE1234F';
    else if (/ifsc/.test(l)) v = 'HDFC0001234';
    else if (/account (no|number)/.test(l)) v = '123456789012';
    else if (/pin|postal|zip/.test(l)) v = '400001';
    else if (/code$/.test(l) && !el.value) v = `QA${Date.now() % 100000}`;
    else if (el.tagName === 'TEXTAREA') { if (!el.value) v = `${tag} notes`; }
    else if (!nameSet) { v = tag; nameSet = true; }
    else if (!el.value) v = `${tag} ${lab.replace(/[*:]/g, '').trim() || 'value'}`.slice(0, 60);
    if (v != null) { setVal(el, v); filled.push(`${lab || el.tagName}=${String(v).slice(0, 30)}`); }
  }
  return filled;
}

export async function submit(form) {
  if (form.tagName === 'FORM' && !form.closest('.drawer, .modal, [role="dialog"]')) {
    const sb = [...form.querySelectorAll('button')].filter(shown).find((b) => b.type === 'submit' || /save|update|create|add/i.test(b.innerText));
    if (sb) { sb.click(); return { ok: true, label: sb.innerText.trim() }; }
  }
  const foot = form.querySelector('.drawer__foot, .modal__foot, .tl-dialog-foot, footer, .form-actions') || form;
  const btn = [...foot.querySelectorAll('button')].filter(shown).filter((b) => !/cancel|close|back|discard|choose files|preview/i.test(b.innerText)).pop()
    || btnByText(form, /save|add|create|submit|register|update|log|send|invite|generate|issue/i);
  if (!btn) return { ok: false, why: 'no submit button' };
  btn.click();
  return { ok: true, label: btn.innerText.trim() };
}

const findRow = (tag) => {
  const trs = [...document.querySelectorAll('.main tbody tr, .main [role="row"]')].filter((r) => shown(r) && r.innerText.includes(tag));
  if (trs.length) return trs[0];
  const all = [...document.querySelectorAll('.main article, .main li, .main .card, .main [class*="card"], .main [class*="item"], .main [class*="row"]')].filter((r) => shown(r) && r.innerText.includes(tag));
  all.sort((a, b) => a.innerText.length - b.innerText.length);
  return all.find((r) => r.querySelector('button, a')) || all[0] || null;
};
const actionIn = (row, kind) => row && [...row.querySelectorAll('button, a')].find((b) => {
  const t = `${b.className} ${b.title || ''} ${b.getAttribute('aria-label') || ''} ${b.innerText || ''}`.toLowerCase();
  return kind === 'edit' ? /edit|pencil/.test(t) : /delete|remove|trash/.test(t);
});

async function search(tag) {
  const s = document.querySelector('.main .toolbar__search input, .main input[type="search"], .phead input[type="search"]');
  if (s && shown(s)) { setVal(s, tag); await sleep(700); }
}

// ---- one full CRUD cycle --------------------------------------------------------
export async function crud({ route, create, label = route, wait = 2200, editOnly = false }) {
  const tag = `QA${Date.now().toString().slice(-6)}`;
  const res = { route, label, tag, create: null, read: null, update: null, delete: null, calls: [], notes: [] };
  const step = async (name, fn) => { const t0 = Date.now(); try { res[name] = await fn(t0); } catch (e) { res[name] = { pass: false, why: String(e).slice(0, 160) }; } res.calls.push(...mutations(t0).map((m) => `${name}: ${m.method} ${m.url.split('?')[0]} → ${m.status}`)); };

  await closeAll();
  history.pushState({}, '', route); dispatchEvent(new PopStateEvent('popstate')); await sleep(wait);
  await closeAll();

  await step('create', async (t0) => {
    const b = btnByText(document.querySelector('.main') || document, create);
    if (!b) return { pass: false, why: 'create button not found' };
    const inlineForm = b.type === 'submit' && !b.closest('.phead') ? b.closest('form') : null;
    let form, s;
    if (inlineForm) {               // masters: the create button submits the inline form
      form = inlineForm;
    } else {
      b.click(); await sleep(1200);
      form = openForm();
    }
    if (!form) return { pass: false, why: 'form did not open' };
    const filled = fill(form, tag);
    await sleep(300);
    if (inlineForm) { b.click(); s = { label: b.innerText.trim() }; } else s = await submit(form);
    await sleep(1800);
    let m = mutations(t0);
    if (!m.length) { // maybe a validation message; fill remaining empties and retry once
      fill(form, tag, { onlyEmpty: true }); if (inlineForm) b.click(); else await submit(form); await sleep(1800); m = mutations(t0);
    }
    const err = [...(openForm()?.querySelectorAll('.field__error, .err, [class*="error"], [role="alert"]') || [])].filter(shown).map((e) => e.innerText.trim()).filter(Boolean).slice(0, 3);
    const ok = m.some((x) => x.status >= 200 && x.status < 300);
    await closeAll();
    return { pass: ok, submit: s.label, filled: filled.length, why: ok ? '' : (err.join(' | ') || `no 2xx (${m.map((x) => x.status).join(',') || 'no request'})`) };
  });

  await step('read', async () => {
    await sleep(600); await search(tag);
    const row = findRow(tag);
    return { pass: !!row, why: row ? '' : 'new record not visible in the list' };
  });

  await step('update', async (t0) => {
    const row = findRow(tag);
    let eb = actionIn(row, 'edit');
    if (!eb && row) { row.click(); await sleep(1000); const f = openForm(); eb = f && btnByText(f, /^edit/i); }
    if (!eb) return { pass: false, why: 'edit action not found' };
    eb.click(); await sleep(1400);
    let form = openForm();
    if (!form) return { pass: false, why: 'edit form did not open' };
    const hasTag = (f) => [...f.querySelectorAll('input, textarea')].some((e) => shown(e) && String(e.value).includes(tag));
    if (!hasTag(form)) { const e2 = btnByText(form, /^edit/i); if (e2) { e2.click(); await sleep(1200); form = openForm() || form; } }
    const nameEl =[...form.querySelectorAll('input, textarea')].find((e) => shown(e) && String(e.value).includes(tag));
    if (!nameEl) return { pass: false, why: 'edit form not pre-filled with the record' };
    setVal(nameEl, `${nameEl.value} EDIT`); await sleep(200);
    await submit(form); await sleep(1800);
    const m = mutations(t0); const ok = m.some((x) => /PUT|PATCH|POST/.test(x.method) && x.status >= 200 && x.status < 300);
    await closeAll();
    await sleep(500); await search(tag);
    const visible = !!findRow(`${tag} EDIT`) || document.querySelector('.main')?.innerText.includes(`${tag} EDIT`);
    return { pass: ok && visible, why: ok ? (visible ? '' : 'saved but edited value not shown') : `no 2xx (${m.map((x) => x.method + ' ' + x.status).join(',') || 'no request'})` };
  });

  if (!editOnly) await step('delete', async (t0) => {
    await search(tag);
    const row = findRow(tag);
    let db = actionIn(row, 'delete');
    if (!db && row) { row.click(); await sleep(1000); const f = openForm(); db = f && btnByText(f, /delete|remove/i); }
    if (!db) return { pass: false, why: 'delete action not found' };
    db.click(); await sleep(900);
    const dlg = [...document.querySelectorAll('.tl-dialog, [role="alertdialog"], [role="dialog"], .modal, .confirm')].filter(shown).pop();
    const yes = dlg && btnByText(dlg, /^(delete|confirm|yes|remove|ok)/i);
    if (yes) yes.click();
    await sleep(1800);
    const m = mutations(t0); const ok = m.some((x) => (x.method === 'DELETE' || /delete|remove/i.test(x.url)) && x.status >= 200 && x.status < 300);
    await search(tag);
    const gone = !findRow(tag);
    return { pass: ok && gone, why: ok ? (gone ? '' : 'deleted on server but row still shown') : `no 2xx DELETE (${m.map((x) => x.method + ' ' + x.status).join(',') || 'no request'})` };
  });

  const s = document.querySelector('.main .toolbar__search input, .main input[type="search"]'); if (s && s.value) setVal(s, '');
  (window.__crudResults = window.__crudResults || []).push(res);
  return res;
}
