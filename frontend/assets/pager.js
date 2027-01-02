/**
 * Shared server-side pagination for every table.
 *
 *   const { rows, kpis, pager, loading, error, reload } = usePaged('/api/accounts/emi', { q, status });
 *   …render the table from `rows`, then place `pager` underneath it.
 *
 * The hook asks the API for ONE page at a time (`?page=N&limit=10`); the backend filters,
 * slices and returns `{ data, pagination, kpis }`. Changing any filter returns to page 1.
 * Theme tokens only — see the `.pager` block in signin-styles.css.
 */
import { Ft as ReactHooks, vt as Icon, yt as jsxRuntime, useLiveSync } from './ui-D4_WaMI9.js';

const { useState, useEffect, useRef } = ReactHooks();
const runtime = jsxRuntime();
const jsx = runtime.jsx;
const jsxs = runtime.jsxs;

export const PAGE_SIZE = 10;
export const PAGE_SIZE_OPTIONS = [
  { value: 10, label: '10' },
  { value: 25, label: '25' },
  { value: 50, label: '50' },
  { value: 100, label: '100' },
  { value: 'all', label: 'Full (All)' }
];

const normalizePageSize = (val, fallback = PAGE_SIZE) => {
  const raw = String(val ?? '').trim().toLowerCase();
  if (raw === 'all' || raw === 'full') return 'all';
  const n = parseInt(raw, 10);
  if (n === 10 || n === 25 || n === 50 || n === 100) return n;
  return fallback;
};

const readStoredPageSize = (base, fallback = PAGE_SIZE) => {
  try {
    localStorage.removeItem(`tessly:pageSize:${base}`);
    const raw = sessionStorage.getItem(`tessly:pageSize:${base}`);
    if (raw) return normalizePageSize(raw, fallback);
  } catch {}
  return fallback;
};

const saveStoredPageSize = (base, val) => {
  try {
    sessionStorage.setItem(`tessly:pageSize:${base}`, String(val));
  } catch {}
};

const pageWindow = (page, total) => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out = [1];
  const lo = Math.max(2, page - 1);
  const hi = Math.min(total - 1, page + 1);
  if (lo > 2) out.push('…l');
  for (let i = lo; i <= hi; i += 1) out.push(i);
  if (hi < total - 1) out.push('…r');
  out.push(total);
  return out;
};

const ChevIcon = ({ up }) =>
  jsx('svg', {
    width: 12,
    height: 12,
    viewBox: '0 0 16 16',
    fill: 'none',
    'aria-hidden': 'true',
    style: { transform: up ? 'rotate(180deg)' : 'none', transition: 'transform 140ms ease' },
    children: jsx('path', {
      d: 'M4 6l4 4 4-4',
      stroke: 'currentColor',
      strokeWidth: 1.75,
      strokeLinecap: 'round',
      strokeLinejoin: 'round'
    })
  });

const CheckIcon = () =>
  jsx('svg', {
    width: 13,
    height: 13,
    viewBox: '0 0 16 16',
    fill: 'none',
    'aria-hidden': 'true',
    children: jsx('path', {
      d: 'M3.5 8.5l3 3 6-6.5',
      stroke: 'currentColor',
      strokeWidth: 1.9,
      strokeLinecap: 'round',
      strokeLinejoin: 'round'
    })
  });

function PerPageMenu({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, minWidth: 128 });
  const wrapRef = useRef(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);
  const current = normalizePageSize(value, PAGE_SIZE);
  const activeOpt = PAGE_SIZE_OPTIONS.find((o) => o.value === current) || PAGE_SIZE_OPTIONS[0];

  const computePos = () => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuH = 204;
    const menuW = Math.max(128, Math.round(rect.width));
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const openUp = spaceBelow < menuH && rect.top > menuH;
    const top = openUp ? Math.max(8, rect.top - menuH - 6) : Math.min(window.innerHeight - menuH - 8, rect.bottom + 6);
    const left = Math.max(8, Math.min(rect.right - menuW, window.innerWidth - menuW - 8));
    setPos({ top, left, minWidth: menuW });
  };

  useEffect(() => {
    if (!open) return undefined;
    computePos();
    const onDocDown = (e) => {
      if (wrapRef.current && wrapRef.current.contains(e.target)) return;
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        if (btnRef.current) btnRef.current.focus();
      }
    };
    const onReposition = () => computePos();
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open]);

  return jsxs('div', {
    ref: wrapRef,
    className: 'pager__perpage',
    children: [
      jsx('span', { className: 'pager__perpage-lbl', children: 'Per page:' }),
      jsxs('button', {
        ref: btnRef,
        type: 'button',
        className: 'pager__size-btn' + (open ? ' is-open' : ''),
        'aria-haspopup': 'listbox',
        'aria-expanded': open,
        'aria-label': `Rows per page: ${activeOpt.label}`,
        'data-perpage-btn': '',
        onClick: () => {
          if (!open) computePos();
          setOpen((v) => !v);
        },
        children: [
          jsx('span', { className: 'pager__size-val', children: activeOpt.label }),
          jsx(ChevIcon, { up: open })
        ]
      }),
      open
        ? jsx('div', {
            ref: menuRef,
            className: 'pager__size-menu',
            role: 'listbox',
            'aria-label': 'Rows per page options',
            style: { position: 'fixed', top: `${pos.top}px`, left: `${pos.left}px`, minWidth: `${pos.minWidth}px` },
            children: PAGE_SIZE_OPTIONS.map((opt) => {
              const selected = opt.value === current;
              return jsxs('button', {
                type: 'button',
                role: 'option',
                'aria-selected': selected,
                'data-perpage-opt': String(opt.value),
                className: 'pager__size-opt' + (selected ? ' is-selected' : ''),
                onClick: () => {
                  setOpen(false);
                  if (opt.value !== current && typeof onChange === 'function') onChange(opt.value);
                },
                children: [
                  jsx('span', { children: opt.label }),
                  selected ? jsx(CheckIcon, {}) : null
                ]
              }, String(opt.value));
            })
          })
        : null
    ]
  });
}

export function Pager({ pagination, onPage, pageSize, onPageSize, noun = 'records' }) {
  if (!pagination || !pagination.total) return null;
  const { page, totalPages, total, from, to } = pagination;
  const effectiveSize = pageSize !== undefined ? pageSize : (pagination.pageSize || pagination.limit || PAGE_SIZE);
  const btn = (label, target, opts) =>
    jsx('button', {
      type: 'button',
      className: `pager__btn${opts && opts.current ? ' is-current' : ''}${opts && opts.wide ? ' pager__btn--wide' : ''}`,
      disabled: opts && opts.disabled,
      'aria-label': opts && opts.aria ? opts.aria : `Page ${target}`,
      'aria-current': opts && opts.current ? 'page' : undefined,
      'data-page': target,
      onClick: () => onPage(target),
      children: label
    }, `${label}-${target}-${opts && opts.k ? opts.k : ''}`);
  return jsxs('nav', {
    className: 'pager',
    'aria-label': 'Pagination',
    'data-pager': '',
    children: [
      jsxs('span', { className: 'pager__info', children: ['Showing ', jsx('b', { children: `${from}–${to}` }), ' of ', jsx('b', { children: total }), ` ${noun}`] }),
      jsxs('div', {
        className: 'pager__right',
        children: [
          totalPages > 1
            ? jsxs('span', {
                className: 'pager__nav',
                children: [
                  jsxs('button', { type: 'button', className: 'pager__btn pager__btn--wide pager__prev', disabled: !pagination.hasPrev, onClick: () => onPage(page - 1), 'aria-label': 'Previous page', children: [jsx(Icon, { name: 'chev-l' }), 'Previous'] }, 'prev'),
                  ...pageWindow(page, totalPages).map((p) =>
                    typeof p === 'number'
                      ? btn(p, p, { current: p === page })
                      : jsx('span', { className: 'pager__gap', children: '…' }, p)
                  ),
                  jsxs('button', { type: 'button', className: 'pager__btn pager__btn--wide pager__next', disabled: !pagination.hasNext, onClick: () => onPage(page + 1), 'aria-label': 'Next page', children: ['Next', jsx(Icon, { name: 'chev-r' })] }, 'next')
                ]
              })
            : null,
          typeof onPageSize === 'function'
            ? jsx('span', {
                className: 'pager__size-wrap' + (totalPages > 1 ? ' has-sep' : ''),
                children: jsx(PerPageMenu, { value: effectiveSize, onChange: onPageSize })
              })
            : null
        ]
      })
    ]
  });
}

const toQuery = (params) =>
  Object.entries(params)
    .filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== false)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

const scopesForBase = (base = '') => {
  const b = String(base || '');
  if (b.includes('/clients')) return ['clients', 'invoices', 'propagations', 'projects', 'service-types', 'project-stages', 'accounts', 'branches', 'staff', 'settings'];
  if (b.includes('/invoices')) return ['invoices', 'propagations', 'clients', 'accounts', 'settings-profiles', 'gst-rates', 'branches', 'settings'];
  if (b.includes('/propagations')) return ['propagations', 'invoices', 'clients', 'settings-profiles', 'gst-rates', 'branches', 'settings'];
  if (b.includes('/staff')) return ['staff', 'branches', 'roles', 'logins', 'shifts', 'hr', 'auth'];
  if (b.includes('/accounts')) return ['accounts', 'accounts-masters', 'invoices', 'propagations', 'clients', 'staff', 'hr', 'branches'];
  if (b.includes('/hr/')) return ['hr', 'staff', 'branches', 'roles', 'logins', 'shifts', 'leave-types', 'offer-letters', 'offer-letter-templates'];
  if (b.includes('/service-types')) return ['service-types', 'clients'];
  if (b.includes('/project-stages')) return ['project-stages', 'clients', 'projects'];
  return ['*'];
};

/**
 * @param {string} base   endpoint, may already contain a query string
 * @param {object} params filters sent to the server (empty values are dropped)
 * @param {{limit?:number|string, enabled?:boolean, noun?:string}} opts
 */
export function usePaged(base, params = {}, opts = {}) {
  const defaultLimit = normalizePageSize(opts.limit, PAGE_SIZE);
  const [pageSize, setPageSizeState] = useState(() => readStoredPageSize(base, defaultLimit));
  const limit = pageSize === 'all' ? 'all' : pageSize;
  const key = base + '|' + String(limit) + '|' + JSON.stringify(params || {});
  const [pg, setPg] = useState({ key, page: 1 });
  const [tick, setTick] = useState(0);
  const [state, setState] = useState({ body: null, loading: true, error: '' });
  const page = pg.key === key ? pg.page : 1;
  const enabled = opts.enabled !== false;

  useLiveSync((d) => {
    if (!enabled) return;
    if (d && d.path) {
      const basePath = String(base || '').split('?')[0].replace(/\/+$/, '');
      const evtPath = String(d.path || '').split('?')[0].replace(/\/+$/, '');
      if (basePath && evtPath && evtPath.startsWith(basePath)) {
        const m = String(d.method || '').toUpperCase();
        const doc = d.data;
        const suffixId = evtPath.length > basePath.length ? evtPath.slice(basePath.length).replace(/^\//, '').split('/')[0] : '';
        if ((m === 'PUT' || m === 'PATCH') && doc && typeof doc === 'object' && !Array.isArray(doc)) {
          const docId = String(doc._id || doc.id || suffixId || '');
          if (docId) {
            setState((prev) => {
              const rows = prev?.body?.data;
              if (!Array.isArray(rows)) return prev;
              let touched = false;
              const nextRows = rows.map((r) => {
                if (String(r?._id || r?.id || '') === docId) {
                  touched = true;
                  return { ...r, ...doc };
                }
                return r;
              });
              return touched ? { ...prev, body: { ...prev.body, data: nextRows } } : prev;
            });
          }
        } else if (m === 'DELETE' && suffixId) {
          setState((prev) => {
            const rows = prev?.body?.data;
            if (!Array.isArray(rows)) return prev;
            const nextRows = rows.filter((r) => String(r?._id || r?.id || '') !== suffixId);
            if (nextRows.length === rows.length) return prev;
            return { ...prev, body: { ...prev.body, data: nextRows } };
          });
        } else if (m === 'POST' && doc && typeof doc === 'object' && !Array.isArray(doc) && !params?.q && page === 1) {
          const docId = String(doc._id || doc.id || '');
          if (docId) {
            setState((prev) => {
              const rows = prev?.body?.data;
              if (!Array.isArray(rows)) return prev;
              if (rows.some((r) => String(r?._id || r?.id || '') === docId)) return prev;
              return { ...prev, body: { ...prev.body, data: [doc, ...rows] } };
            });
          }
        }
      }
    }
    setTick((n) => n + 1);
  }, scopesForBase(base));

  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    const qs = toQuery({ ...params, page: limit === 'all' ? 1 : page, limit });
    const url = `${base}${base.includes('?') ? '&' : '?'}${qs}`;
    fetch(url, { headers: { 'Content-Type': 'application/json' } })
      .then((r) => r.json().then((body) => ({ ok: r.ok, body })))
      .then(({ ok, body }) => {
        if (!alive) return;
        if (ok && body && body.success !== false) {
          setState({ body, loading: false, error: '' });
          if (body.pagination && body.pagination.page !== page) setPg({ key, page: body.pagination.page });
        } else setState({ body: null, loading: false, error: (body && body.message) || 'The service is not reachable right now.' });
      })
      .catch((e) => alive && setState({ body: null, loading: false, error: e.message || 'Network error' }));
    return () => { alive = false; };
  }, [key, page, tick, enabled]);

  const body = state.body || {};
  const setPage = (n) => setPg({ key, page: Math.max(1, n) });
  const setPageSize = (nextSize) => {
    const norm = normalizePageSize(nextSize, defaultLimit);
    saveStoredPageSize(base, norm);
    setPageSizeState(norm);
    setPg({ key: base + '|' + String(norm) + '|' + JSON.stringify(params || {}), page: 1 });
  };
  const pagination = body.pagination || null;
  return {
    rows: Array.isArray(body.data) ? body.data : [],
    data: body.data === undefined ? null : body.data,
    body,
    kpis: body.kpis || null,
    pagination,
    page,
    setPage,
    pageSize,
    setPageSize,
    loading: state.loading,
    error: state.error,
    reload: () => setTick((n) => n + 1),
    pager: pagination ? jsx(Pager, { pagination, onPage: setPage, pageSize, onPageSize: setPageSize, noun: opts.noun }) : null
  };
}
