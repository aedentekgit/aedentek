import {
  useLiveSync,
  useBranch,
  BranchSelectField,
  D as toast,
  Dt as formatDate,
  F as navigateLink,
  Ft as ReactHooks,
  G as getContactById,
  H as companyInitial,
  J as dateHelper,
  Mt as ripple,
  O as useScopeRef,
  Ot as isReducedMotion,
  Pt as gsap,
  Q as dayNames,
  R as mutateState,
  St as scaleDuration,
  X as getUserById,
  Y as useGlobalState,
  Z as companyAvatarTone,
  _ as SelectField,
  _t as formatRelativeDate,
  a as AnimatedNumber,
  at as formatTime,
  b as animationHelper,
  bt as bounceElement,
  c as EmptyState,
  ct as formatDateFull,
  d as ProgressBar,
  ft as formatCurrency,
  g as SearchInput,
  h as StatusPill,
  i as CheckboxToggle,
  k as transitionHook,
  lt as formatLongDate,
  m as PageHeader,
  mt as formatNumber,
  n as formatPhone,
  nt as TODAY_ISO,
  ot as parseDate,
  pt as formatCompactCurrency,
  r as Card,
  rt as addDays,
  s as ModalDrawer,
  t as UserAvatar,
  u as HighlightText,
  ut as getDaysDiff,
  vt as Icon,
  w as openDrawer,
  wt as gsapFlip,
  xt as generateId,
  y as Tabs,
  yt as jsxRuntime,
  z as getCompanyById
} from "./ui-D4_WaMI9.js";
import {
  a as openNewDealModal,
  c as openEditDealModal,
  d as openAddContactModal,
  f as toggleTaskDone,
  i as deleteItemHelper,
  l as openLegacyInvoiceModal,
  r as navigateRoute,
  s as openQuickAddMenu,
  u as openNewTaskModal
} from "./index-DG0_cRQu.js";
import { usePaged } from "./pager.js";
import { FormWizard, Panel, PreviewCard, useFormMode } from "./wizard.js";
import { SocialApiSettingsPanel } from "./social-api-panel.js";

const { useState, useEffect, useMemo, useRef, useLayoutEffect } = ReactHooks();
const runtime = jsxRuntime();
const jsx = runtime.jsx;
const jsxs = runtime.jsxs;
const Fragment = runtime.Fragment;

// INR Currency Formatter Helper
const fmtINR = (val) => {
  const n = Number(val || 0);
  return '₹ ' + n.toLocaleString('en-IN');
};

// Safe API caller
const API_BASE = '/api/clients';
// Client deletion is Admin-only (the API enforces it too); hide the controls for other roles.
const isAdminUser = () => { try { const r = (sessionStorage.getItem('tessly:role') || localStorage.getItem('tessly:role') || '').trim().toLowerCase(); return r === 'admin' || r === 'super admin' || r === 'superadmin'; } catch (e) { return false; } };
const ALL_CLIENT_SECTION_IDS = ['General', 'Projects', 'Credentials', 'Social', 'Complaints', 'Invoices', 'Payments', 'Expenses', 'Billing', 'Estimations', 'Pnl', 'Documents'];
const canClientSection = (secId, clientObj) => {
  if (clientObj && Array.isArray(clientObj.allowedClientSections) && clientObj.allowedClientSections.length) {
    return clientObj.allowedClientSections.some((s) => String(s || '').trim().toLowerCase() === String(secId || '').trim().toLowerCase());
  }
  if (typeof window !== 'undefined' && typeof window.canClientSection === 'function') {
    return window.canClientSection(secId);
  }
  return true;
};

async function apiFetch(url, options = {}) {
  try {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const data = await res.json();
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// Default Seed Clients matching clean non-static specification
const DEFAULT_CLIENTS = [];

// Helper to get initials
function getInitials(name) {
  if (!name) return 'CL';
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

// -------------------------------------------------------------------------
// COMPONENT: Client Directory Master View (Companies / Clients)
// -------------------------------------------------------------------------
function ClientDirectoryMaster({ openId }) {
  const scopeRef = useScopeRef();
  const { activeBranch, defaultBranch } = useBranch();
  const branchFilter = activeBranch && activeBranch !== 'All Branches' ? activeBranch : '';
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [showAddModal, setShowAddModal] = useState(false);
  // Server-side pagination: the API filters, slices (10 / page) and returns the KPI totals
  const paged = usePaged(API_BASE, { category: activeCategory === 'All' ? '' : activeCategory, q: searchQuery.trim(), branch: branchFilter }, { noun: 'clients' });
  const clients = paged.rows;
  const loading = paged.loading;
  const kpiData = paged.kpis || {};
  const pageOffset = paged.pagination ? paged.pagination.from - 1 : 0;

  // New Client Form State (Path A Direct Registration)
  const [formCompany, setFormCompany] = useState('');
  const [formContact, setFormContact] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formBranch, setFormBranch] = useState('');
  const [formGstin, setFormGstin] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formCity, setFormCity] = useState('');
  const [formWebsite, setFormWebsite] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Form branch starts empty without pre-selecting a default branch

  const loadClients = () => paged.reload();

  // Client Portfolio CSV Export Engine
  const handleExportCSV = async () => {
    // the export always covers EVERY matching client, not just the visible page
    const all = await apiFetch(`${API_BASE}?category=${activeCategory === 'All' ? '' : activeCategory}&q=${encodeURIComponent(searchQuery.trim())}${branchFilter ? `&branch=${encodeURIComponent(branchFilter)}` : ''}`);
    const exportList = (all.ok && all.data?.data) || clients;
    const headers = [
      'Client ID',
      'Company Legal Name',
      'Primary Contact',
      'Corporate Email',
      'Phone / Hotline',
      'Category Tier',
      'Branch',
      'Statutory GSTIN',
      'City / Region',
      'Total Billed (INR)',
      'Total Paid (INR)',
      'Balance Due (INR)',
      'Account Status'
    ];

    const rows = exportList.map((c) => {
      const summary = c.financialSummary || {};
      return [
        `"${c.clientId || c._id || ''}"`,
        `"${(c.company || '').replace(/"/g, '""')}"`,
        `"${(c.name || '').replace(/"/g, '""')}"`,
        `"${(c.email || '').replace(/"/g, '""')}"`,
        `"${(c.phone || '').replace(/"/g, '""')}"`,
        `"${c.category || ''}"`,
        `"${(c.branch || '').replace(/"/g, '""')}"`,
        `"${c.gstNumber || 'EXEMPT'}"`,
        `"${(c.city || '').replace(/"/g, '""')}"`,
        summary.totalBilled || 0,
        summary.totalPaid || 0,
        summary.totalOutstanding || 0,
        `"${c.status || 'Active'}"`
      ];
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStr = new Date().toISOString().split('T')[0];
    link.href = url;
    link.setAttribute('download', `Aedentek_Clients_${activeCategory}_${dateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast(`Client portfolio exported (${exportList.length} accounts)`, { icon: 'download' });
  };

  // Handle Create Client (Path A)
  const handleCreateClient = async (e) => {
    e.preventDefault();
    if (!formCompany.trim()) {
      alert('Company Legal Name is required');
      return;
    }
    const brErr = window.TesslyBranch ? window.TesslyBranch.validate(formBranch, { allowAll: false }) : (String(formBranch || '').trim() ? '' : 'Branch is required');
    if (brErr) {
      toast(brErr, { icon: 'warn' });
      return;
    }
    setSaving(true);
    const payload = {
      company: formCompany.trim(),
      name: formContact.trim(),
      email: formEmail.trim(),
      phone: formPhone.trim(),
      category: formCategory,
      branch: formBranch.trim(),
      gstNumber: formGstin.trim(),
      address: formAddress.trim(),
      city: formCity.trim(),
      website: formWebsite.trim(),
      notes: formNotes.trim()
    };

    const res = await apiFetch(API_BASE, {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    if (res.ok && res.data?.data) {
      toast(`Client profile created for ${formCompany}`, { icon: 'check' });
      setShowAddModal(false);
      // Reset form
      setFormCompany('');
      setFormContact('');
      setFormEmail('');
      setFormPhone('');
      setFormGstin('');
      setFormAddress('');
      setFormCity('');
      setFormWebsite('');
      setFormNotes('');
      loadClients();
    } else {
      toast('Failed to save client: ' + (res.error || res.data?.message || 'Server error'), { icon: 'warn' });
    }
    setSaving(false);
  };

  // Filter clients locally if needed
  const filtered = clients;

  // Telemetry comes from the server (whole portfolio), not from the visible page
  const totalCount = kpiData.totalClients || 0;
  const activeCount = kpiData.activeClients || 0;
  const enterpriseCount = kpiData.enterpriseAccounts || 0;
  const smbCount = kpiData.smbAccounts || 0;

  const deleteClientFromList = async (cid, label) => {
    if (!(await window.themedConfirm(`Delete client "${label}"? This removes the client record and all its domains and credentials.`))) return;
    const res = await apiFetch(`${API_BASE}/${cid}`, { method: 'DELETE' });
    if (res.ok) { toast('Client deleted', { icon: 'trash' }); loadClients(); }
    else { toast('Failed to delete client', { icon: 'warn' }); }
  };

  const navigateToClient = (id) => {
    const targetUrl = `/clients/c/${id}`;
    if (window.__navigate) {
      window.__navigate(targetUrl);
    } else {
      history.pushState(null, '', targetUrl);
      window.dispatchEvent(new Event('popstate'));
    }
  };

  return jsxs('div', {
    ref: scopeRef,
    className: 'client-directory-wrap',
    children: [
      // 3.1 Top KPI Metrics & Portfolio Telemetry (Dashboard Bento Style)
      jsxs('div', {
        className: 'kpis',
        style: { marginBottom: 'var(--gap)' },
        children: [
          jsxs('div', {
            className: 'kpi',
            'data-tone': 'cobalt',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'building' }) }),
                  'Total Portfolio'
                ]
              }),
              jsx(AnimatedNumber, { className: 'kpi__value', value: Number(totalCount || 0), fmt: formatNumber }),
              jsxs('span', {
                className: 'kpi__foot',
                children: [
                  jsx('span', { children: `${activeCount} Active Accounts` }),
                  jsx(StatusPill, { kind: 'good', children: 'Institutional' })
                ]
              })
            ]
          }),
          jsxs('div', {
            className: 'kpi',
            'data-tone': 'citron',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'trophy' }) }),
                  'Enterprise Tier'
                ]
              }),
              jsx(AnimatedNumber, { className: 'kpi__value', value: Number(enterpriseCount || 0), fmt: formatNumber }),
              jsxs('span', {
                className: 'kpi__foot',
                children: [
                  jsx('span', { children: 'Strategic Accounts' }),
                  jsx('span', { className: 'badge-tier badge-tier--enterprise', children: 'Tier 1' })
                ]
              })
            ]
          }),
          jsxs('div', {
            className: 'kpi',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'target' }) }),
                  'SMB & Startup Tier'
                ]
              }),
              jsx(AnimatedNumber, { className: 'kpi__value', value: Number(smbCount || 0), fmt: formatNumber }),
              jsxs('span', {
                className: 'kpi__foot',
                children: [
                  jsx('span', { children: 'Growth Ventures' }),
                  jsx('span', { className: 'badge-tier badge-tier--startup', children: 'Growth' })
                ]
              })
            ]
          }),
          jsxs('div', {
            className: 'kpi',
            'data-tile': '',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'finance' }) }),
                  'Portfolio Gross Billed'
                ]
              }),
              canClientSection('Invoices') && kpiData.totalBilled !== null
                ? jsx(AnimatedNumber, { className: 'kpi__value', value: Number(kpiData.totalBilled || 0), fmt: fmtINR })
                : jsx('b', { className: 'kpi__value', style: { fontSize: 'var(--fs-lg)', color: 'var(--muted)' }, children: 'Restricted' }),
              jsxs('span', {
                className: 'kpi__foot',
                children: [
                  jsx('span', { children: canClientSection('Invoices') ? 'Lifetime Ledger Demands' : 'Invoices section restricted' })
                ]
              })
            ]
          })
        ]
      }),

      // 3.2 Filterable Master Client List & Live Search in Single Container (Matching Reference Layout)
      jsx(Card, {
        flush: true,
        children: jsxs('div', {
          children: [
            jsxs('div', {
              className: 'toolbar client-master-toolbar',
              style: { padding: '14px 20px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'nowrap', borderBottom: '1px solid var(--line)', marginBottom: 0 },
              children: [
                jsx(SearchInput, {
                  value: searchQuery,
                  onChange: setSearchQuery,
                  placeholder: 'Search legal company name, contact, email, GSTIN...'
                }),
                jsx('span', { style: { flex: 1 } }),
                jsx('select', {
                  className: 'select client-category-select',
                  value: activeCategory,
                  onChange: (e) => setActiveCategory(e.target.value),
                  style: {
                    height: 38,
                    fontSize: 'var(--fs-xs)',
                    padding: '0 32px 0 12px',
                    borderRadius: 10,
                    background: 'var(--card-2)',
                    border: '1px solid var(--line)',
                    color: 'var(--text)',
                    fontWeight: 600,
                    cursor: 'pointer'
                  },
                  children: [
                    jsx('option', { value: 'All', children: 'All Groups' }),
                    jsx('option', { value: 'Enterprise', children: 'Enterprise' }),
                    jsx('option', { value: 'SMB', children: 'SMB' }),
                    jsx('option', { value: 'Startup', children: 'Startup' })
                  ]
                }),
                jsx('div', {
                  style: { display: 'none' },
                  children: ['All', 'Enterprise', 'SMB', 'Startup'].map((cat) =>
                    jsx('button', {
                      type: 'button',
                      className: `chip${activeCategory === cat ? ' is-on' : ''}`,
                      onClick: () => setActiveCategory(cat),
                      children: cat
                    }, cat)
                  )
                }),
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--ghost',
                  style: { height: 38 },
                  onClick: handleExportCSV,
                  children: jsxs('span', {
                    style: { display: 'flex', alignItems: 'center', gap: 6 },
                    children: [jsx(Icon, { name: 'download' }), 'Export CSV']
                  })
                }),
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--primary',
                  style: { height: 38 },
                  onClick: () => go('/clients/new'),
                  children: jsxs('span', {
                    style: { display: 'flex', alignItems: 'center', gap: 6 },
                    children: [jsx(Icon, { name: 'plus' }), 'Register New Client']
                  })
                })
              ]
            }),
            jsx('div', {
              className: 'table-wrap',
              children: jsxs('table', {
                className: 'table cl-table',
                children: [
                  jsx('thead', {
                    children: jsxs('tr', {
                      children: [
                        jsx('th', { style: { width: 56, minWidth: 56, maxWidth: 56, textAlign: 'center', paddingLeft: 8, paddingRight: 8 }, children: 'S No' }),
                        jsx('th', { style: { width: 70, textAlign: 'center' }, children: 'Logo' }),
                        jsx('th', { style: { width: 110, textAlign: 'center' }, children: 'Customer No' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Customer' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Group of Company' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Branch' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Primary Contact' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Products / Licenses' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Statutory GSTIN' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Total Billed' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Balance Due' }),
                        jsx('th', { style: { textAlign: 'center', width: 90 }, children: 'Status' }),
                        jsx('th', { style: { textAlign: 'center', width: 130 }, children: 'Action' })
                      ]
                    })
                  }),
                  jsx('tbody', {
                    children: filtered.length
                      ? filtered.map((c, idx) => {
                          const id = c.clientId || c._id || c.id;
                          const summary = c.financialSummary || { totalBilled: 0, totalPaid: 0, totalOutstanding: 0 };
                          const hasDebt = summary.totalOutstanding > 0;
                          return jsxs(
                            'tr',
                            {
                              className: 'is-click',
                              onClick: () => navigateToClient(id),
                              children: [
                                jsx('td', {
                                  style: { width: 56, minWidth: 56, maxWidth: 56, textAlign: 'center', paddingLeft: 8, paddingRight: 8, verticalAlign: 'middle' },
                                  children: jsx('span', {
                                    className: `sno-pill ${idx + pageOffset < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`,
                                    children: idx + pageOffset + 1
                                  })
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', verticalAlign: 'middle' },
                                  children: jsx('img', {
                                    src: c.logo || ('data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#e0e7ff"/><path d="M12 31V11a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6h3a1 1 0 0 1 1 1v13h-4v-5h-2v5zm4-17v3h2v-3zm0 6v3h2v-3zm0 6v3h2v-3zm10-3v3h2v-3z" fill="#4f46e5"/></svg>')),
                                    alt: (c.company || 'Client') + ' logo',
                                    style: { width: 38, height: 38, borderRadius: 10, objectFit: 'contain', display: 'block', margin: '0 auto' }
                                  })
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', verticalAlign: 'middle' },
                                  children: jsx('span', {
                                    style: {
                                      fontFamily: 'monospace',
                                      fontWeight: 600,
                                      fontSize: 'var(--fs-xs)',
                                      background: 'var(--card-2)',
                                      padding: '3px 8px',
                                      borderRadius: 6,
                                      border: '1px solid var(--line)',
                                      color: 'var(--primary)',
                                      display: 'inline-block'
                                    },
                                    children: c.clientCode || 'CLI-' + String(idx + pageOffset + 1).padStart(3, '0')
                                  })
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', verticalAlign: 'middle' },
                                  children: jsx('b', {
                                    style: { fontSize: 'var(--fs-sm)', fontWeight: 600, color: 'var(--text)' },
                                    children: c.company
                                  })
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', verticalAlign: 'middle' },
                                  children: c.category ? jsx('span', {
                                    className: `badge-tier badge-tier--${c.category.toLowerCase()}`,
                                    style: { margin: '0 auto', display: 'inline-flex' },
                                    children: c.category
                                  }) : '—'
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', fontSize: 'var(--fs-sm)', verticalAlign: 'middle' },
                                  children: jsx('span', { className: 'branch-pill', children: c.branch || '—' })
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', fontSize: 'var(--fs-sm)', fontWeight: 500, verticalAlign: 'middle' },
                                  children: c.primaryContact?.name || c.contactPerson || c.name || '—'
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', verticalAlign: 'middle' },
                                  children: jsx('span', {
                                    style: {
                                      fontSize: 'var(--fs-xs)',
                                      padding: '3px 8px',
                                      borderRadius: 6,
                                      background: 'var(--card-2)',
                                      border: '1px solid var(--line)',
                                      whiteSpace: 'nowrap',
                                      display: 'inline-block'
                                    },
                                    children: c.industry || '—'
                                  })
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', verticalAlign: 'middle' },
                                  children: jsx('span', {
                                    style: { fontFamily: 'monospace', fontWeight: 600, fontSize: 'var(--fs-xs)', display: 'inline-block' },
                                    children: c.gstNumber || '—'
                                  })
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', fontWeight: 600, fontSize: 'var(--fs-xs)', whiteSpace: 'nowrap', verticalAlign: 'middle', color: (!canClientSection('Invoices', c) || summary.totalBilled === null) ? 'var(--muted)' : undefined },
                                  children: (canClientSection('Invoices', c) && summary.totalBilled !== null) ? fmtINR(summary.totalBilled) : 'Restricted'
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', verticalAlign: 'middle' },
                                  children: jsx('div', {
                                    style: { display: 'flex', justifyContent: 'center' },
                                    children: (canClientSection('Invoices', c) && canClientSection('Payments', c) && summary.totalOutstanding !== null)
                                      ? jsx(StatusPill, {
                                          kind: hasDebt ? 'warn' : 'good',
                                          children: hasDebt ? `Due: ${fmtINR(summary.totalOutstanding)}` : 'Zero Debt'
                                        })
                                      : jsx(StatusPill, { kind: 'neutral', children: 'Restricted' })
                                  })
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', verticalAlign: 'middle' },
                                  children: jsx('div', {
                                    style: { display: 'flex', justifyContent: 'center' },
                                    children: jsx(StatusPill, {
                                      kind: c.status === 'Active' ? 'good' : 'warn',
                                      children: c.status || 'Active'
                                    })
                                  })
                                }),
                                jsx('td', {
                                  style: { textAlign: 'center', verticalAlign: 'middle' },
                                  children: jsxs('div', { style: { display: 'inline-flex', gap: 6 }, children: [
                                  jsx('button', {
                                    type: 'button',
                                    className: 'action-btn action-btn--view',
                                    title: 'Open 360°',
                                    'aria-label': 'Open 360°',
                                    onClick: (e) => {
                                      e.stopPropagation();
                                      navigateToClient(id);
                                    },
                                    children: jsx(Icon, { name: 'eye' })
                                  }),
                                  jsx('button', {
                                    type: 'button',
                                    className: 'action-btn action-btn--edit',
                                    title: 'Edit Client',
                                    'aria-label': 'Edit Client',
                                    onClick: (e) => { e.stopPropagation(); navigateToClient(id + '?edit=1'); },
                                    children: jsx(Icon, { name: 'edit' })
                                  }),
                                  isAdminUser() ? jsx('button', {
                                    type: 'button',
                                    className: 'action-btn action-btn--delete',
                                    title: 'Delete Client',
                                    'aria-label': 'Delete Client',
                                    onClick: (e) => { e.stopPropagation(); deleteClientFromList(id, c.company || c.name); },
                                    children: jsx(Icon, { name: 'trash' })
                                  }) : null
                                  ] })
                                })
                              ]
                            },
                            id
                          );
                        })
                      : [
                          jsx(
                            'tr',
                            {
                              className: 'cd-empty-row',
                              children: jsx('td', {
                                colSpan: 13,
                                className: 'cd-empty-td',
                                children: jsx(EmptyState, {
                                  icon: 'building',
                                  title: 'No clients found',
                                  text: 'Try adjusting your search criteria or register a new client.'
                                })
                              })
                            },
                            'empty'
                          )
                        ]
                  })
                ]
              })
            }),
            paged.pager
          ]
        })
      }),

      // Direct Registration Modal (Path A)
      showAddModal &&
        jsx('div', {
          className: 'scrim',
          style: {
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 1000
          },
          onClick: () => setShowAddModal(false),
          children: jsxs('div', {
            className: 'card',
            style: { width: '100%', maxWidth: 580, padding: 24, margin: 20 },
            onClick: (e) => e.stopPropagation(),
            children: [
              jsxs('header', {
                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
                children: [
                  jsxs('div', {
                    children: [
                      jsx('h2', { style: { fontSize: 'var(--fs-xl)', fontWeight: 700 }, children: 'Register New Client' }),
                      jsx('p', {
                        style: { color: 'var(--muted)', fontSize: 'var(--fs-sm)' },
                        children: 'Add legal corporate coordinates and primary contact person.'
                      })
                    ]
                  }),
                  jsx('button', {
                    type: 'button',
                    className: 'ibtn ibtn--bare',
                    onClick: () => setShowAddModal(false),
                    children: jsx(Icon, { name: 'x' })
                  })
                ]
              }),
              jsxs('form', {
                onSubmit: handleCreateClient,
                children: [
                  jsxs('div', {
                    className: 'form-grid',
                    children: [
                      jsxs('label', {
                        className: 'field span-2',
                        children: [
                          jsx('span', { children: 'Company Legal Name *' }),
                          jsx('input', {
                            className: 'input',
                            required: true,
                            value: formCompany,
                            onChange: (e) => setFormCompany(e.target.value),
                            placeholder: 'e.g. Acme Technologies Private Limited'
                          })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Primary Contact Full Name' }),
                          jsx('input', {
                            className: 'input',
                            value: formContact,
                            onChange: (e) => setFormContact(e.target.value),
                            placeholder: ''
                          })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Official Corporate Email' }),
                          jsx('input', {
                            className: 'input',
                            type: 'email',
                            value: formEmail,
                            onChange: (e) => setFormEmail(e.target.value),
                            placeholder: ''
                          })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Phone / Hotline' }),
                          jsx('input', {
                            className: 'input',
                            value: formPhone,
                            onChange: (e) => setFormPhone(e.target.value),
                            placeholder: ''
                          })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Category Tier' }),
                          jsxs('select', {
                            className: 'select',
                            value: formCategory,
                            onChange: (e) => setFormCategory(e.target.value),
                            children: [
                              jsx('option', { value: '', children: 'Select category…' }),
                              jsx('option', { value: 'Enterprise', children: 'Enterprise' }),
                              jsx('option', { value: 'SMB', children: 'SMB' }),
                              jsx('option', { value: 'Startup', children: 'Startup' })
                            ]
                          })
                        ]
                      }),
                      jsx(BranchSelectField, { value: formBranch, multiple: false, onChange: (e) => setFormBranch(e.target.value) }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Statutory GSTIN (15-char)' }),
                          jsx('input', {
                            className: 'input',
                            value: formGstin,
                            onChange: (e) => setFormGstin(e.target.value.toUpperCase()),
                            placeholder: ''
                          })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'City / Region' }),
                          jsx('input', {
                            className: 'input',
                            value: formCity,
                            onChange: (e) => setFormCity(e.target.value),
                            placeholder: ''
                          })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field span-2',
                        children: [
                          jsx('span', { children: 'Website URL' }),
                          jsx('input', {
                            className: 'input',
                            value: formWebsite,
                            onChange: (e) => setFormWebsite(e.target.value),
                            placeholder: ''
                          })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field span-2',
                        children: [
                          jsx('span', { children: 'Corporate HQ Street Address' }),
                          jsx('textarea', {
                            className: 'input',
                            rows: 2,
                            value: formAddress,
                            onChange: (e) => setFormAddress(e.target.value),
                            placeholder: 'Suite 402, Trade Centre, BKC, Mumbai 400051'
                          })
                        ]
                      })
                    ]
                  }),
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 },
                    children: [
                      jsx('button', {
                        type: 'button',
                        className: 'btn btn--ghost',
                        onClick: () => setShowAddModal(false),
                        children: 'Cancel'
                      }),
                      jsx('button', {
                        type: 'submit',
                        className: 'btn btn--primary',
                        disabled: saving,
                        children: saving ? 'Registering...' : 'Register Client'
                      })
                    ]
                  })
                ]
              })
            ]
          })
        })
    ]
  });
}

// -------------------------------------------------------------------------
// COMPONENT: Client 360° Command Center View (`me`)
// -------------------------------------------------------------------------
function Client360CommandCenter({ id }) {
  const scopeRef = useScopeRef();
  const { activeBranch } = useBranch();
  const [client, setClient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(() => ALL_CLIENT_SECTION_IDS.find((s) => canClientSection(s)) || 'General');
  const allowedClientSections = useMemo(
    () => ALL_CLIENT_SECTION_IDS.filter((sid) => canClientSection(sid, client)),
    [client]
  );
  const canSeeGeneral = allowedClientSections.includes('General');
  const canSeeInvoices = allowedClientSections.includes('Invoices');
  const canSeePayments = allowedClientSections.includes('Payments');
  const canSeeExpenses = allowedClientSections.includes('Expenses');
  const canSeePnl = allowedClientSections.includes('Pnl');
  const canSeeDocuments = allowedClientSections.includes('Documents');
  useEffect(() => {
    if (!allowedClientSections.length) return;
    if (!allowedClientSections.includes(activeTab)) {
      setActiveTab(allowedClientSections[0]);
    }
  }, [allowedClientSections.join('|'), activeTab]);

  // Modals state
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [showAddCredModal, setShowAddCredModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState(null);
  // --- Service types (active only), staff list, projects, contracts, invoice filter ---
  const [serviceTypes, setServiceTypes] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [projModal, setProjModal] = useState(null); // { id?, ...form }
  const [cmpModal, setCmpModal] = useState(null); // { id?, ...form }
  const [cmpImgPreview, setCmpImgPreview] = useState(null); // { name, data }
  const [estModal, setEstModal] = useState(null); // { id?, ...form }
  const [docModal, setDocModal] = useState(null); // { id?, ...form }
  const [invProjFilter, setInvProjFilter] = useState('all');
  const [cmpProjFilter, setCmpProjFilter] = useState('all');
  const [cmpStatusFilter, setCmpStatusFilter] = useState('All');
  const [cmpPriorityFilter, setCmpPriorityFilter] = useState('All');
  const [formErr, setFormErr] = useState('');
  // --- Server-side paginated tables (10 per page) ---
  const [billStatus, setBillStatus] = useState('All');
  const [expQuery, setExpQuery] = useState('');
  const [expCategory, setExpCategory] = useState('All');
  const [secQ, setSecQ] = useState({});
  const qOf = (k) => secQ[k] || '';
  const setQOf = (k) => (v) => setSecQ((prev) => ({ ...prev, [k]: v }));
  const [viewExpense, setViewExpense] = useState(null);
  const lists = {
    social: usePaged(`${API_BASE}/${id}/lists/social`, { q: qOf('social').trim() }, { enabled: activeTab === 'Social' && allowedClientSections.includes('Social'), noun: 'channels' }),
    credentials: usePaged(`${API_BASE}/${id}/lists/credentials`, { q: qOf('credentials').trim() }, { enabled: activeTab === 'Credentials' && allowedClientSections.includes('Credentials'), noun: 'logins' }),
    projects: usePaged(`${API_BASE}/${id}/lists/projects`, { q: qOf('projects').trim() }, { enabled: activeTab === 'Projects' && allowedClientSections.includes('Projects'), noun: 'projects' }),
    complaints: usePaged(`${API_BASE}/${id}/lists/complaints`, { q: qOf('complaints').trim(), projectId: cmpProjFilter === 'all' ? '' : cmpProjFilter, status: cmpStatusFilter === 'All' ? '' : cmpStatusFilter, priority: cmpPriorityFilter === 'All' ? '' : cmpPriorityFilter }, { enabled: activeTab === 'Complaints' && allowedClientSections.includes('Complaints'), noun: 'complaints' }),
    invoices: usePaged(`${API_BASE}/${id}/lists/invoices`, { q: qOf('invoices').trim(), projectId: invProjFilter === 'all' ? '' : invProjFilter }, { enabled: activeTab === 'Invoices' && canSeeInvoices, noun: 'invoices' }),
    payments: usePaged(`${API_BASE}/${id}/lists/payments`, { q: qOf('payments').trim() }, { enabled: activeTab === 'Payments' && canSeePayments, noun: 'transactions' }),
    expenses: usePaged(`${API_BASE}/${id}/lists/expenses`, { q: expQuery.trim(), category: expCategory === 'All' ? '' : expCategory, branch: activeBranch && activeBranch !== 'All Branches' ? activeBranch : '' }, { enabled: activeTab === 'Expenses' && canSeeExpenses, noun: 'expenses' }),
    estimations: usePaged(`${API_BASE}/${id}/lists/estimations`, { q: qOf('estimations').trim() }, { enabled: activeTab === 'Estimations' && allowedClientSections.includes('Estimations'), noun: 'estimations' }),
    pnl: usePaged(`${API_BASE}/${id}/lists/pnl`, { q: qOf('pnl').trim(), branch: activeBranch && activeBranch !== 'All Branches' ? activeBranch : '' }, { enabled: activeTab === 'Pnl' && canSeePnl, noun: 'entries' }),
    documents: usePaged(`${API_BASE}/${id}/lists/documents`, { q: qOf('documents').trim() }, { enabled: canSeeDocuments && (activeTab === 'Documents' || (activeTab === 'General' && canSeeGeneral)), noun: 'documents' })
  };
  const billing = usePaged(`${API_BASE}/${id}/billing`, { q: qOf('billing').trim(), status: billStatus === 'All' ? '' : billStatus }, { enabled: activeTab === 'Billing' && allowedClientSections.includes('Billing'), noun: 'months' });
  const reloadListsRef = useRef(() => {});
  reloadListsRef.current = () => { Object.values(lists).forEach((l) => l.reload()); billing.reload(); };
  const [billForm, setBillForm] = useState({ amount: '', gstMode: '', gstRate: '' });
  const [billModal, setBillModal] = useState(null);
  const [timelineId, setTimelineId] = useState(null);
  const [activeStages, setActiveStages] = useState([]);
  const [showAddSocModal, setShowAddSocModal] = useState(false);
  const [newSocName, setNewSocName] = useState('');
  const [newSocHandle, setNewSocHandle] = useState('');
  const [newSocDesc, setNewSocDesc] = useState('');
  const [newSocHref, setNewSocHref] = useState('');
  const [newSocTone, setNewSocTone] = useState('');
  useEffect(() => {
    const s = billing.body && billing.body.settings;
    if (s) setBillForm({ amount: s.amount || '', gstMode: s.gstMode || '', gstRate: s.gstRate ?? '' });
  }, [billing.body && billing.body.settings && JSON.stringify(billing.body.settings)]);
  useEffect(() => {
    apiFetch('/api/project-stages?status=Active').then((r) => { if (r.ok) setActiveStages(r.data.data || []); });
  }, []);


  // Password eye toggle state: set of credential IDs revealed
  const [revealedPasswords, setRevealedPasswords] = useState({});

  // Form states for modals
  const [editForm, setEditForm] = useState({});
  const [editCredId, setEditCredId] = useState(null);
  const [newCredType, setNewCredType] = useState('');
  const [newCredServiceTypeId, setNewCredServiceTypeId] = useState('');
  const [newCredUrl, setNewCredUrl] = useState('');
  const [newCredUser, setNewCredUser] = useState('');
  const [newCredPass, setNewCredPass] = useState('');
  const [newCredNotes, setNewCredNotes] = useState('');

  // Load client details from backend
  const loadClientDetails = async (opts = {}) => {
    if (!opts.silent) setLoading(true);
    const res = await apiFetch(`${API_BASE}/${id}`);
    if (res.ok && res.data?.data) {
      setClient(res.data.data);
      setEditForm(res.data.data);
      if (/[?&]edit=1/.test(window.location.search)) {
        go('/clients/edit/' + (res.data.data.clientId || id));
        try { window.history.replaceState({}, '', window.location.pathname); } catch (e) {}
      }
    }
    if (!opts.silent) setLoading(false);
    reloadListsRef.current();
  };

  useEffect(() => {
    loadClientDetails();
  }, [id]);

  useLiveSync(() => {
    loadClientDetails({ silent: true });
    apiFetch('/api/project-stages?status=Active').then((r) => { if (r.ok) setActiveStages(r.data.data || []); });
    apiFetch('/api/service-types?status=Active').then((r) => { if (r.ok) setServiceTypes(r.data.data || []); });
    apiFetch('/api/staff?status=Active').then((r) => { if (r.ok) setStaffList(r.data?.data || []); }).catch(() => {});
  }, ['clients', 'invoices', 'propagations', 'projects', 'service-types', 'project-stages', 'accounts', 'branches', 'staff']);

  // Copy to clipboard helper
  const copyToClipboard = (text, label) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    toast(`${label} copied to clipboard!`, { icon: 'check' });
  };

  // Toggle reveal password
  const toggleReveal = (credId) => {
    setRevealedPasswords((prev) => ({
      ...prev,
      [credId]: !prev[credId]
    }));
  };

  // Handle Edit Profile Save
  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    const res = await apiFetch(`${API_BASE}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(editForm)
    });
    if (res.ok) {
      toast('Corporate profile updated successfully', { icon: 'check' });
      setShowEditProfileModal(false);
      loadClientDetails();
    } else {
      toast('Failed to update profile: ' + (res.error || res.data?.message), { icon: 'warn' });
    }
  };

  // Handle Add Social Channel
  const handleAddSocial = async (e) => {
    e.preventDefault();
    if (!newSocName.trim()) return;
    const res = await apiFetch(`${API_BASE}/${id}/social`, {
      method: 'POST',
      body: JSON.stringify({
        name: newSocName.trim(),
        handle: newSocHandle.trim(),
        desc: newSocDesc.trim(),
        href: newSocHref.trim() || '#',
        tone: newSocTone
      })
    });
    if (res.ok) {
      toast(`Social channel '${newSocName.trim()}' added!`, { icon: 'check' });
      setShowAddSocModal(false);
      setNewSocName('');
      setNewSocHandle('');
      setNewSocDesc('');
      setNewSocHref('');
      lists.social.reload();
      loadClientDetails();
    } else {
      toast('Failed to add channel: ' + (res.error || res.data?.message), { icon: 'warn' });
    }
  };

  // Handle Delete Social Channel
  const handleDeleteSocial = async (soc) => {
    if (!(await window.themedConfirm(`Delete social channel "${soc.name}"?`))) return;
    const res = await apiFetch(`${API_BASE}/${id}/social/${soc.id}`, { method: 'DELETE' });
    if (res.ok) {
      toast('Social channel removed', { icon: 'trash' });
      lists.social.reload();
      loadClientDetails();
    } else {
      toast('Failed to remove social channel', { icon: 'warn' });
    }
  };

  // Handle Add Credential
  const handleAddCredential = async (e) => {
    e.preventDefault();
    if (!newCredUser.trim()) return;
    const editingCred = !!editCredId;
    const isHexId = /^[0-9a-fA-F]{24}$/.test(String(newCredServiceTypeId || ''));
    const chosenSt = serviceTypes.find((t) => String(t._id) === String(newCredServiceTypeId || ''));
    const res = await apiFetch(editingCred ? `${API_BASE}/${id}/credentials/${editCredId}` : `${API_BASE}/${id}/credentials`, {
      method: editingCred ? 'PUT' : 'POST',
      body: JSON.stringify({
        serviceTypeId: isHexId ? newCredServiceTypeId : null,
        type: chosenSt ? chosenSt.name : (newCredType || newCredServiceTypeId || 'Cloud Console'),
        loginUrl: newCredUrl.trim(),
        username: newCredUser.trim(),
        password: newCredPass.trim(),
        notes: newCredNotes.trim()
      })
    });
    if (res.ok) {
      toast(editingCred ? 'Credential updated' : 'Login credential saved', { icon: 'lock' });
      setShowAddCredModal(false);
      setEditCredId(null);
      setNewCredUser('');
      setNewCredPass('');
      loadClientDetails();
    } else {
      toast(editCredId ? 'Failed to update credential' : 'Failed to store credential', { icon: 'warn' });
    }
  };

  // Handle Delete Credential
  const handleDeleteCredential = async (credId) => {
    if (!(await window.themedConfirm('Are you sure you want to delete this login credential?'))) return;
    const res = await apiFetch(`${API_BASE}/${id}/credentials/${credId}`, { method: 'DELETE' });
    if (res.ok) {
      toast('Login credential deleted', { icon: 'trash' });
      loadClientDetails();
    }
  };

  // Handle Delete Client
  const handleDeleteClient = async () => {
    const res = await apiFetch(`${API_BASE}/${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast(`Client ${client.company} deleted`, { icon: 'trash' });
      if (window.__navigate) {
        window.__navigate('/clients/companies');
      } else {
        history.pushState(null, '', '/clients/companies');
        window.dispatchEvent(new Event('popstate'));
      }
    } else {
      toast('Failed to delete client', { icon: 'warn' });
    }
  };

  const summary = client?.financialSummary || { totalBilled: 0, totalPaid: 0, totalOutstanding: 0 };
  const hasDebt = summary.totalOutstanding > 0;

  // Active service types & staff feed the Credentials and Project Lead Engineer dropdowns
  useEffect(() => {
    apiFetch('/api/service-types?status=Active').then((r) => { if (r.ok) setServiceTypes(r.data.data || []); });
    apiFetch('/api/staff?status=Active').then((r) => { if (r.ok) setStaffList(r.data?.data || []); }).catch(() => {});
  }, []);

  const projects = client?.projects || [];
  const invoicesOf = (pid) => (client?.invoices || []).filter((i) => i.projectId === pid);
  const projectName = (pid) => (projects.find((p) => p.id === pid) || {}).title;

  const cdSectionToolbar = (searchId, placeholder, qVal, onQChange, rightNode = null, flush = true) =>
    jsxs('div', {
      className: `toolbar client-sec-toolbar${flush ? '' : ' is-inset'}`,
      children: [
        jsx(SearchInput, { id: searchId, placeholder, value: qVal, onChange: onQChange }),
        rightNode
      ]
    });

  // paged rows with a continuing S No across pages
  const __rowsP = (pg, colSpan, icon, title, text, fn) => {
    const off = pg.pagination ? pg.pagination.from - 1 : 0;
    return __rows(pg.rows, colSpan, icon, title, text, (x, i) => fn(x, i + off));
  };
  const withPager = (pg, node) => jsxs(Fragment, { children: [node, pg.pager ? jsx('div', { className: 'pager-slot', children: pg.pager }) : null] });

  // ---- Project stage selection / timeline
  const stageOptionsFor = (modal) => {
    const current = (modal && modal.id ? (projects.find((p) => p.id === modal.id) || {}).stages : []) || [];
    const extra = current.filter((st) => !activeStages.some((a) => a._id === st.stageId)).map((st) => ({ _id: st.stageId, name: st.name + ' (inactive)', sequence: st.order, inactive: true }));
    return [...activeStages, ...extra];
  };
  const toggleStage = (sid) => setProjModal((m) => ({ ...m, stageIds: m.stageIds.includes(sid) ? m.stageIds.filter((x) => x !== sid) : [...m.stageIds, sid] }));
  const timelineProject = projects.find((p) => p.id === timelineId) || null;
  const updateStageEntry = async (projId, entryId, body) => {
    const res = await apiFetch(`${API_BASE}/${id}/projects/${encodeURIComponent(projId)}/stages/${encodeURIComponent(entryId)}`, { method: 'PUT', body: JSON.stringify(body) });
    if (res.ok) { await loadClientDetails(); } else toast(res.data?.message || 'Failed to update stage', { icon: 'warn' });
  };
  const removeStageEntry = async (projId, entryId) => {
    const res = await apiFetch(`${API_BASE}/${id}/projects/${encodeURIComponent(projId)}/stages/${encodeURIComponent(entryId)}`, { method: 'DELETE' });
    if (res.ok) { toast('Stage removed from project', { icon: 'trash' }); await loadClientDetails(); } else toast('Failed to remove stage', { icon: 'warn' });
  };
  const addStageEntry = async (projId, stageId) => {
    if (!stageId) return;
    const res = await apiFetch(`${API_BASE}/${id}/projects/${encodeURIComponent(projId)}/stages`, { method: 'POST', body: JSON.stringify({ stageId }) });
    if (res.ok) { toast('Stage added to project', { icon: 'check' }); await loadClientDetails(); } else toast(res.data?.message || 'Failed to add stage', { icon: 'warn' });
  };

  // ---- Agreement monthly billing
  const monthLabelOf = (m) => {
    const [y, mo] = String(m || '').split('-');
    return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(mo) - 1] + ' ' + y;
  };
  const billPreview = (() => {
    const a = Number(billForm.amount) || 0;
    const gst = billForm.gstMode === 'With GST' ? Math.round(a * (Number(billForm.gstRate) || 0)) / 100 : 0;
    return { base: a, gst, total: Math.round((a + gst) * 100) / 100 };
  })();
  const saveBillingSettings = async (e) => {
    if (e) e.preventDefault();
    setFormErr('');
    const res = await apiFetch(`${API_BASE}/${id}/billing`, { method: 'PUT', body: JSON.stringify({ amount: Number(billForm.amount) || 0, gstMode: billForm.gstMode, gstRate: Number(billForm.gstRate) || 0 }) });
    if (res.ok) { toast('Monthly billing saved — schedule generated', { icon: 'check' }); await loadClientDetails(); }
    else setFormErr(res.data?.message || res.error || 'Failed to save billing');
  };
  const clearBillingSettings = async () => {
    if (!(await window.themedConfirm('Clear the monthly billing setup? Unpaid months will be removed (paid months are kept).'))) return;
    const res = await apiFetch(`${API_BASE}/${id}/billing`, { method: 'DELETE' });
    if (res.ok) { toast('Monthly billing cleared', { icon: 'trash' }); await loadClientDetails(); }
  };
  const setBillRowStatus = async (row, status) => {
    const res = await apiFetch(`${API_BASE}/${id}/billing/rows/${row.id}`, { method: 'PUT', body: JSON.stringify({ status }) });
    if (res.ok) { toast(status === 'Paid' ? `${monthLabelOf(row.month)} marked as paid` : `${monthLabelOf(row.month)} marked as pending`, { icon: 'check' }); await loadClientDetails(); }
    else toast(res.data?.message || 'Failed to update', { icon: 'warn' });
  };
  const saveBillRow = async (e) => {
    e.preventDefault();
    const m = billModal;
    setFormErr('');
    const body = { baseAmount: Number(m.baseAmount), dueDate: m.dueDate, notes: m.notes };
    if (!(Number(m.baseAmount) >= 0) || m.baseAmount === '') { setFormErr('Amount must be 0 or more'); return; }
    let res;
    if (m.id) res = await apiFetch(`${API_BASE}/${id}/billing/rows/${m.id}`, { method: 'PUT', body: JSON.stringify(body) });
    else {
      if (!/^\d{4}-\d{2}$/.test(m.month || '')) { setFormErr('Pick the billing month'); return; }
      res = await apiFetch(`${API_BASE}/${id}/billing/rows`, { method: 'POST', body: JSON.stringify({ ...body, month: m.month }) });
    }
    if (res.ok) { toast(m.id ? 'Billing month updated' : 'Billing month added', { icon: 'check' }); setBillModal(null); await loadClientDetails(); }
    else setFormErr(res.data?.message || res.error || 'Failed to save');
  };
  const deleteBillRow = async (row) => {
    if (!(await window.themedConfirm(`Delete the ${monthLabelOf(row.month)} billing month?`))) return;
    const res = await apiFetch(`${API_BASE}/${id}/billing/rows/${row.id}`, { method: 'DELETE' });
    if (res.ok) { toast('Billing month deleted', { icon: 'trash' }); await loadClientDetails(); }
  };

  const cleanHost = (raw) => String(raw || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const resolveProjectWebsite = (p) => {
    const webs = Array.isArray(client?.websites) ? client.websites : [];
    const exact = webs.find((w) =>
      (p.websiteId && w.id === p.websiteId) ||
      (p.domain && cleanHost(w.domain).toLowerCase() === cleanHost(p.domain).toLowerCase())
    );
    if (exact) return exact;
    if (p.websiteId || p.domain || !webs.length) return null;
    const projs = Array.isArray(lists.projects?.rows) ? lists.projects.rows : (Array.isArray(client?.projects) ? client.projects : []);
    const claimed = new Set(projs.map((x) => x.websiteId).filter(Boolean));
    const full = String(p.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const trimmed = full.replace(/(ltd|limited|inc|pvt|llc)$/, '');
    return webs.find((w) => {
      if (claimed.has(w.id)) return false;
      const wSlug = cleanHost(w.domain).replace(/^www\./i, '').split('/')[0].split('.')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
      return wSlug && (wSlug === full || wSlug === trimmed);
    }) || null;
  };

  const blankProj = { title: '', description: '', totalMilestones: '', milestonesCompleted: '', leadEngineerId: '', leadEngineer: '', startDate: '', targetDate: '', status: '', stageIds: [], domain: '', websiteStatus: 'Live', hostingProvider: '', domainExpiry: '' };
  const openProjModal = (p) => {
    setFormErr('');
    if (!p) { setProjModal({ ...blankProj }); return; }
    const matchedStaff = staffList.find((s) =>
      (p.leadEngineerId && String(s._id) === String(p.leadEngineerId)) ||
      (p.leadEngineer && String(s.name || '').trim().toLowerCase() === String(p.leadEngineer).trim().toLowerCase())
    );
    const linkedWeb = resolveProjectWebsite(p);
    setProjModal({
      id: p.id, title: p.title || '', description: p.description || '',
      totalMilestones: p.totalMilestones || 1, milestonesCompleted: p.milestonesCompleted || 0,
      leadEngineerId: p.leadEngineerId || (matchedStaff ? String(matchedStaff._id) : ''),
      leadEngineer: p.leadEngineer || (matchedStaff ? matchedStaff.name : ''),
      startDate: p.startDate || '', targetDate: p.targetDate || '', status: p.status || 'In Progress',
      stageIds: [...(p.stages || [])].sort((a, b) => a.order - b.order).map((st) => st.stageId),
      domain: (linkedWeb && linkedWeb.domain) || p.domain || '',
      websiteStatus: (linkedWeb && linkedWeb.status) || 'Live',
      hostingProvider: (linkedWeb && linkedWeb.hostingProvider) || '',
      domainExpiry: (linkedWeb && (linkedWeb.domainExpiry || linkedWeb.sslExpiry)) || ''
    });
  };
  const saveProject = async (e) => {
    e.preventDefault();
    const m = projModal;
    if (!m.title.trim()) { setFormErr('Project title is required'); return; }
    if (Number(m.milestonesCompleted) > Number(m.totalMilestones)) { setFormErr('Completed milestones cannot exceed total milestones'); return; }
    if (m.startDate && m.targetDate && m.targetDate < m.startDate) { setFormErr('Target date cannot be before the start date'); return; }
    const matchedStaff = staffList.find((s) => String(s._id) === String(m.leadEngineerId || ''));
    const cleanDomain = String(m.domain || '').trim();
    const res = await apiFetch(m.id ? `${API_BASE}/${id}/projects/${encodeURIComponent(m.id)}` : `${API_BASE}/${id}/projects`, {
      method: m.id ? 'PUT' : 'POST',
      body: JSON.stringify({
        ...m,
        id: undefined,
        leadEngineerId: m.leadEngineerId || null,
        leadEngineer: matchedStaff ? matchedStaff.name : (m.leadEngineer || ''),
        title: m.title.trim(),
        totalMilestones: Number(m.totalMilestones) || 1,
        milestonesCompleted: Number(m.milestonesCompleted) || 0,
        ...(cleanDomain
          ? {
              domain: cleanDomain,
              websiteStatus: m.websiteStatus || 'Live',
              hostingProvider: String(m.hostingProvider || '').trim(),
              domainExpiry: String(m.domainExpiry || '').trim()
            }
          : { domain: '' })
      })
    });
    if (res.ok) { toast(m.id ? 'Project & domain saved' : 'Project created', { icon: 'check' }); setProjModal(null); loadClientDetails(); }
    else setFormErr(res.data?.message || res.error || 'Failed to save project');
  };
  const deleteProject = async (p) => {
    if (!(await window.themedConfirm(`Delete project "${p.title}"? Linked invoices will be unassigned.`))) return;
    const res = await apiFetch(`${API_BASE}/${id}/projects/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
    if (res.ok) { toast('Project deleted', { icon: 'trash' }); loadClientDetails(); }
    else toast('Failed to delete project', { icon: 'warn' });
  };
  const linkInvoice = async (invId, projectId) => {
    const res = await apiFetch(`${API_BASE}/${id}/invoices/${invId}`, { method: 'PUT', body: JSON.stringify({ projectId }) });
    if (res.ok) { toast(projectId ? 'Invoice linked to project' : 'Invoice unlinked', { icon: 'check' }); loadClientDetails(); }
    else toast('Failed to link invoice', { icon: 'warn' });
  };

  // ---- Project Estimation CRUD (one estimate entry per project)
  const takenEstProjIds = useMemo(
    () => new Set(((client && client.projectEstimations) || lists.estimations.rows || []).map((x) => x.projectId)),
    [client && client.projectEstimations, lists.estimations.rows]
  );
  const openEstModal = (row) => {
    setFormErr('');
    if (row) {
      setEstModal({
        id: row.id,
        projectId: row.projectId || '',
        estimatedCost: row.estimatedCost ?? '',
        gstMode: row.gstMode || 'Without GST',
        gstRate: row.gstRate !== undefined && row.gstRate !== null && Number(row.gstRate) > 0 ? String(row.gstRate) : '18',
        notes: row.notes || ''
      });
      return;
    }
    const firstAvailable = projects.find((p) => !takenEstProjIds.has(p.id));
    setEstModal({
      projectId: firstAvailable ? firstAvailable.id : '',
      estimatedCost: '',
      gstMode: 'Without GST',
      gstRate: '18',
      notes: ''
    });
  };
  const saveEstimation = async (e) => {
    e.preventDefault();
    const m = estModal;
    if (!m.projectId) { setFormErr('Please select a project'); return; }
    if (m.estimatedCost === '' || m.estimatedCost === null || Number(m.estimatedCost) < 0 || !Number.isFinite(Number(m.estimatedCost))) {
      setFormErr('Estimated cost must be 0 or more');
      return;
    }
    const gstMode = m.gstMode || 'Without GST';
    const gstRate = gstMode === 'With GST' ? Number(m.gstRate) : 0;
    if (gstMode === 'With GST' && (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100)) {
      setFormErr('GST rate must be between 0 and 100');
      return;
    }
    const res = await apiFetch(m.id ? `${API_BASE}/${id}/estimations/${m.id}` : `${API_BASE}/${id}/estimations`, {
      method: m.id ? 'PUT' : 'POST',
      body: JSON.stringify({
        projectId: m.projectId,
        estimatedCost: Number(m.estimatedCost),
        gstMode,
        gstRate,
        notes: String(m.notes || '').trim()
      })
    });
    if (res.ok) {
      toast(m.id ? 'Project estimation updated' : 'Project estimation added', { icon: 'check' });
      setEstModal(null);
      loadClientDetails();
    } else {
      setFormErr(res.data?.message || res.error || 'Failed to save estimation');
    }
  };
  const deleteEstimation = async (row) => {
    if (!(await window.themedConfirm(`Remove estimation for "${row.projectTitle || 'this project'}"?`))) return;
    const res = await apiFetch(`${API_BASE}/${id}/estimations/${row.id}`, { method: 'DELETE' });
    if (res.ok) { toast('Estimation removed', { icon: 'trash' }); loadClientDetails(); }
    else toast('Failed to remove estimation', { icon: 'warn' });
  };

  // ---- Project-wise Complaints CRUD
  const openCmpModal = (c) => {
    setFormErr('');
    if (!c) {
      setCmpModal({
        projectId: projects.length === 1 ? projects[0].id : '',
        subject: '',
        images: [],
        priority: 'Medium',
        status: 'Open',
        reportedDate: new Date().toISOString().slice(0, 10),
        resolvedDate: '',
        resolutionNotes: ''
      });
      return;
    }
    setCmpModal({
      id: c.id,
      complaintNo: c.complaintNo || '',
      projectId: c.projectId || '',
      subject: c.subject || '',
      images: Array.isArray(c.images) ? c.images.map((im) => ({ ...im })) : [],
      priority: c.priority || 'Medium',
      status: c.status || 'Open',
      reportedDate: c.reportedDate || '',
      resolvedDate: c.resolvedDate || '',
      resolutionNotes: c.resolutionNotes || ''
    });
  };
  const onCmpImages = async (e) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (!fileList.length) return;
    const currentCount = (cmpModal && Array.isArray(cmpModal.images)) ? cmpModal.images.length : 0;
    if (currentCount + fileList.length > 10) {
      setFormErr('Maximum 10 images allowed per complaint');
      return;
    }
    for (const f of fileList) {
      if (!/^image\//i.test(f.type || '') && !/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(f.name || '')) {
        setFormErr(`"${f.name}" is not a valid image file`);
        return;
      }
      if (f.size > 5 * 1024 * 1024) {
        setFormErr(`Image "${f.name}" exceeds the 5 MB limit`);
        return;
      }
    }
    setFormErr('');
    const uploaded = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const data = await readFileAsDataUrl(f);
      const ext = (f.name.split('.').pop() || 'IMG').toUpperCase();
      uploaded.push({
        id: `cimg-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        type: ext,
        size: fmtBytes(f.size),
        data
      });
    }
    setCmpModal((m) => (m ? { ...m, images: [...(m.images || []), ...uploaded] } : m));
  };
  const removeCmpImage = (imgId) => {
    setCmpModal((m) => (m ? { ...m, images: (m.images || []).filter((x) => x.id !== imgId) } : m));
  };
  const saveComplaint = async (e) => {
    e.preventDefault();
    const m = cmpModal;
    if (!m.projectId) { setFormErr('Please select a project'); return; }
    if (!String(m.subject || '').trim()) { setFormErr('Complaint subject is required'); return; }
    const res = await apiFetch(m.id ? `${API_BASE}/${id}/complaints/${m.id}` : `${API_BASE}/${id}/complaints`, {
      method: m.id ? 'PUT' : 'POST',
      body: JSON.stringify({
        projectId: m.projectId,
        subject: String(m.subject || '').trim(),
        images: Array.isArray(m.images) ? m.images : [],
        priority: m.priority || 'Medium',
        status: m.status || 'Open',
        reportedDate: m.reportedDate || '',
        resolvedDate: m.resolvedDate || '',
        resolutionNotes: String(m.resolutionNotes || '').trim()
      })
    });
    if (res.ok) {
      toast(m.id ? 'Complaint updated' : 'Complaint logged', { icon: 'check' });
      setCmpModal(null);
      loadClientDetails();
    } else {
      setFormErr(res.data?.message || res.error || 'Failed to save complaint');
    }
  };
  const deleteComplaint = async (c) => {
    if (!(await window.themedConfirm(`Delete complaint "${c.complaintNo || c.subject}"?`))) return;
    const res = await apiFetch(`${API_BASE}/${id}/complaints/${c.id}`, { method: 'DELETE' });
    if (res.ok) { toast('Complaint deleted', { icon: 'trash' }); loadClientDetails(); }
    else toast('Failed to delete complaint', { icon: 'warn' });
  };

  const blankDoc = { name: '', category: '', startDate: '', endDate: '', notes: '', data: '', fileName: '', size: '', type: '', files: [] };
  const openDocModal = (d) => {
    setFormErr('');
    setDocModal(d ? { id: d.id, name: d.name || '', category: d.category || 'Other', startDate: d.startDate || '', endDate: d.endDate || '', notes: d.notes || '', data: '', fileName: d.data || d.hasFile ? 'Existing file attached' : '', size: d.size || '', type: d.type || 'FILE', hadData: !!(d.data || d.hasFile), files: [] } : { ...blankDoc, files: [] });
  };
  const onDocFiles = async (e) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (!fileList.length) return;
    for (const f of fileList) {
      if (f.size > 15 * 1024 * 1024) { setFormErr(`File "${f.name}" exceeds the 15 MB limit`); return; }
    }
    setFormErr('');
    const newItems = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const data = await readFileAsDataUrl(f);
      const ext = (f.name.split('.').pop() || 'FILE').toUpperCase();
      const baseName = f.name.replace(/\.[^.]+$/, '');
      newItems.push({
        key: `f-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        name: baseName,
        fileName: f.name,
        size: fmtBytes(f.size),
        type: ext,
        data
      });
    }
    setDocModal((m) => {
      const existingFiles = m.files || [];
      const combined = [...existingFiles, ...newItems];
      if (combined.length === 1 && m.name && m.name.trim()) {
        combined[0].name = m.name.trim();
      }
      const primaryName = (m.name && m.name.trim()) || (combined.length === 1 ? combined[0].name : '');
      return {
        ...m,
        name: primaryName,
        files: combined,
        fileName: combined.length === 1 ? combined[0].fileName : `${combined.length} files selected`,
        size: combined.length === 1 ? combined[0].size : `${combined.length} files`,
        type: combined.length === 1 ? combined[0].type : 'MULTI',
        data: combined.length === 1 ? combined[0].data : ''
      };
    });
  };
  const updateDocFileItem = (key, field, val) => {
    setDocModal((m) => ({
      ...m,
      files: (m.files || []).map((f) => (f.key === key ? { ...f, [field]: val } : f))
    }));
  };
  const removeDocFileItem = (key) => {
    setDocModal((m) => {
      const rest = (m.files || []).filter((f) => f.key !== key);
      return {
        ...m,
        files: rest,
        fileName: rest.length ? (rest.length === 1 ? rest[0].fileName : `${rest.length} files selected`) : '',
        name: rest.length === 1 && !m.name ? rest[0].name : m.name
      };
    });
  };
  const saveDoc = async (e) => {
    e.preventDefault();
    const m = docModal;
    if (m.startDate && m.endDate && m.endDate < m.startDate) { setFormErr('End date cannot be before the start date'); return; }

    // Single document edit mode
    if (m.id) {
      if (!m.name.trim()) { setFormErr('Document name is required'); return; }
      const body = { name: m.name.trim(), category: m.category || 'Other', startDate: m.startDate, endDate: m.endDate, notes: m.notes, type: m.type || 'FILE' };
      if (m.data) { body.data = m.data; body.size = m.size; body.fileName = m.fileName; }
      const res = await apiFetch(`${API_BASE}/${id}/documents/${m.id}`, { method: 'PUT', body: JSON.stringify(body) });
      if (res.ok) {
        toast('Document updated', { icon: 'check' });
        setDocModal(null);
        lists.documents.reload();
        loadClientDetails();
      } else {
        setFormErr(res.data?.message || res.error || 'Failed to save document');
      }
      return;
    }

    // New upload mode: multiple files array support
    const files = m.files && m.files.length ? m.files : (m.data ? [{ name: m.name.trim(), fileName: m.fileName, size: m.size, type: m.type, data: m.data }] : []);
    if (!files.length) {
      if (!m.name.trim()) { setFormErr('Document name is required'); return; }
      setFormErr('Please choose at least one document file to upload');
      return;
    }

    // Validate that every document in the array has a name
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const effectiveName = (f.name || (files.length === 1 ? m.name : '') || f.fileName || '').trim();
      if (!effectiveName) {
        setFormErr(`Document #${i + 1} (${f.fileName || 'file'}) requires a name`);
        return;
      }
      f.name = effectiveName;
    }

    // Single document payload
    if (files.length === 1) {
      if (m.name && m.name.trim()) { files[0].name = m.name.trim(); }
      const f = files[0];
      const body = {
        name: f.name,
        fileName: f.fileName,
        size: f.size,
        type: f.type || 'FILE',
        data: f.data,
        category: m.category || 'Other',
        startDate: m.startDate,
        endDate: m.endDate,
        notes: m.notes
      };
      const res = await apiFetch(`${API_BASE}/${id}/documents`, { method: 'POST', body: JSON.stringify(body) });
      if (res.ok) {
        toast('Document uploaded', { icon: 'check' });
        setDocModal(null);
        lists.documents.reload();
        loadClientDetails();
      } else {
        setFormErr(res.data?.message || res.error || 'Failed to save document');
      }
      return;
    }

    // Multiple documents uploaded as array type
    const payload = {
      category: m.category || 'Other',
      startDate: m.startDate,
      endDate: m.endDate,
      notes: m.notes,
      documents: files.map((f) => ({
        name: f.name,
        fileName: f.fileName,
        size: f.size,
        type: f.type || 'FILE',
        data: f.data,
        category: m.category || 'Other',
        startDate: m.startDate,
        endDate: m.endDate,
        notes: m.notes
      }))
    };

    const res = await apiFetch(`${API_BASE}/${id}/documents`, { method: 'POST', body: JSON.stringify(payload) });
    if (res.ok) {
      toast(`${files.length} documents uploaded successfully`, { icon: 'check' });
      setDocModal(null);
      lists.documents.reload();
      loadClientDetails();
    } else {
      setFormErr(res.data?.message || res.error || 'Failed to upload documents');
    }
  };
  const deleteDoc = async (d) => {
    if (!(await window.themedConfirm(`Delete document "${d.name}"?`))) return;
    const res = await apiFetch(`${API_BASE}/${id}/documents/${d.id}`, { method: 'DELETE' });
    if (res.ok) {
      toast('Document deleted', { icon: 'trash' });
      lists.documents.reload();
      loadClientDetails();
    }
    else toast('Failed to delete document', { icon: 'warn' });
  };
  const downloadDoc = async (d) => {
    let full = (client?.documents || []).find((x) => x.id === d.id) || d;
    if (!full.data) {
      const r = await apiFetch(`${API_BASE}/${id}`);
      if (r.ok && r.data?.data?.documents) {
        const found = r.data.data.documents.find((x) => x.id === d.id);
        if (found?.data) full = found;
      }
    }
    if (full.data) {
      const ext = (d.type || 'file').toLowerCase();
      const dotExt = /\.[A-Za-z0-9]+$/.test(d.name) ? '' : '.' + ext;
      downloadDataUrl(full.data, d.name + dotExt);
    } else {
      toast('No file content attached — edit document to upload a file', { icon: 'warn' });
    }
  };


  // 11 Sub-Module Tabs Configuration
  const __rows = (list, colSpan, icon, title, text, fn) =>
    list.length
      ? list.map(fn)
      : [jsx('tr', { className: 'cd-empty-row', children: jsx('td', { colSpan, className: 'cd-empty-td', children: jsx(EmptyState, { icon, title, text }) }) }, 'empty')];

  const TABS = [
    { id: 'General', label: 'General' },
    { id: 'Projects', label: 'Projects' },
    { id: 'Credentials', label: 'Login Credentials' },
    { id: 'Social', label: 'Social Media' },
    { id: 'Complaints', label: 'Complaints' },
    { id: 'Invoices', label: 'Invoices' },
    { id: 'Payments', label: 'Transaction History' },
    { id: 'Expenses', label: 'Expenses' },
    { id: 'Billing', label: 'Monthly Billing' },
    { id: 'Estimations', label: 'Project Estimation' },
    { id: 'Pnl', label: 'Client & Project P/L' },
    { id: 'Documents', label: 'Contracts & Documents' },
  ];
  const VISIBLE_TABS = TABS.filter((t) => allowedClientSections.includes(t.id));

  // Active-tab underline — mirrors the shared Settings section bar behaviour.
  // The shared helper is not exported from the ui bundle, so it is reproduced
  // here against the same GSAP instance (imported as `Pt`).
  const tabsRef = useRef(null);

  useLayoutEffect(() => {
    const nav = tabsRef.current;
    if (!nav) return undefined;
    const bar = nav.querySelector('.tabs__bar');
    if (!bar) return undefined;

    const place = (animate) => {
      const active = nav.querySelector('.tab.is-active');
      if (!active) {
        gsap.set(bar, { opacity: 0 });
        return;
      }
      const props = { x: active.offsetLeft, scaleX: active.offsetWidth, opacity: 1 };
      if (animate) gsap.to(bar, { ...props, duration: 0.5, ease: 'expo.out' });
      else gsap.set(bar, props);
    };

    place(false);
    const ro = new ResizeObserver(() => place(false));
    ro.observe(nav);
    return () => ro.disconnect();
  }, [activeTab]);

  if (!client) {
    return jsxs('div', {
      className: 'page td',
      ref: scopeRef,
      children: [jsx(Card, { children: jsx(EmptyState, { icon: 'building', title: loading ? 'Loading client…' : 'Client not found', text: loading ? 'Fetching record from database.' : 'Choose a client from the directory.' }) })]
    });
  }

  return jsxs('div', {
    className: 'page td',
    ref: scopeRef,
    children: [
      // 1. Single Unified Top Header Container (Matching Dashboard Theme)
      jsx(PageHeader, {
        crumbs: [
          { label: 'Clients', href: '/clients/companies' },
          { label: client.company || 'Client 360°' }
        ],
        title: client.company || 'Client 360°',
        sub: `${client.category ? `[${client.category}] ` : ''}${client.industry || 'Technology & Enterprise Solutions'}${canSeeGeneral ? ` · Primary: ${client.name || 'Primary Contact'} · GSTIN: ${client.gstNumber || 'EXEMPT'}` : ''} · ${client.city || 'HQ'} · ${allowedClientSections.length} / ${TABS.length} sections`
      }),

      // 2. Bento KPI Cards (Scoped to permitted Client sections)
      jsxs('div', {
        className: 'kpis',
        style: { marginBottom: 'var(--gap)' },
        children: [
          jsxs('div', {
            className: 'kpi',
            'data-tone': 'cobalt',
            'data-tile': '',
            'data-kpi-section': 'Invoices',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'trophy' }) }),
                  'Total Invoiced'
                ]
              }),
              canSeeInvoices && summary.totalBilled !== null
                ? jsx(AnimatedNumber, { className: 'kpi__value', value: Number(summary.totalBilled || 0), fmt: fmtINR })
                : jsx('b', { className: 'kpi__value', style: { fontSize: 'var(--fs-lg)', color: 'var(--muted)' }, children: 'Restricted' }),
              jsxs('span', {
                className: 'kpi__foot',
                children: [
                  jsx('span', { children: canSeeInvoices ? 'Gross Billed' : 'Invoices section restricted' })
                ]
              })
            ]
          }),
          jsxs('div', {
            className: 'kpi',
            'data-tone': 'citron',
            'data-tile': '',
            'data-kpi-section': 'Payments',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'target' }) }),
                  'Total Paid'
                ]
              }),
              canSeePayments && summary.totalPaid !== null
                ? jsx(AnimatedNumber, { className: 'kpi__value', value: Number(summary.totalPaid || 0), fmt: fmtINR })
                : jsx('b', { className: 'kpi__value', style: { fontSize: 'var(--fs-lg)', color: 'var(--muted)' }, children: 'Restricted' }),
              jsxs('span', {
                className: 'kpi__foot',
                children: canSeePayments && summary.totalPaid !== null
                  ? [
                      jsx('span', { children: `${Number(summary.settlementCount ?? (client.payments || []).length)} settlements` }),
                      jsx(StatusPill, { kind: 'good', children: 'Reconciled' })
                    ]
                  : [
                      jsx('span', { children: 'Transaction History section restricted' })
                    ]
              })
            ]
          }),
          jsxs('div', {
            className: 'kpi',
            'data-tile': '',
            'data-kpi-section': 'BalanceDue',
            children: [
              jsxs('span', {
                className: 'kpi__label',
                children: [
                  jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: 'finance' }) }),
                  'Balance Due'
                ]
              }),
              canSeeInvoices && canSeePayments && summary.totalOutstanding !== null
                ? jsx(AnimatedNumber, {
                    className: 'kpi__value',
                    style: { color: hasDebt ? 'var(--amber, #f59e0b)' : 'var(--text)' },
                    value: Number(summary.totalOutstanding || 0),
                    fmt: fmtINR
                  })
                : jsx('b', { className: 'kpi__value', style: { fontSize: 'var(--fs-lg)', color: 'var(--muted)' }, children: 'Restricted' }),
              jsxs('span', {
                className: 'kpi__foot',
                children: canSeeInvoices && canSeePayments && summary.totalOutstanding !== null
                  ? [
                      jsx('span', { children: hasDebt ? 'Unsettled Exposure' : 'Fully Settled' }),
                      jsx(StatusPill, {
                        kind: hasDebt ? 'warn' : 'good',
                        children: hasDebt ? 'Debt Warning' : 'Zero Debt'
                      })
                    ]
                  : [
                      jsx('span', { children: 'Requires Invoices & Transaction History access' })
                    ]
              })
            ]
          })
        ]
      }),

      // 3. Sub-Module Navigation Tabs — filtered to Role's allowed Client sections
      jsxs('nav', {
        className: 'tabs',
        ref: tabsRef,
        role: 'tablist',
        'aria-label': 'Client sections',
        children: [
          VISIBLE_TABS.map((t) =>
            jsx(
              'button',
              {
                type: 'button',
                role: 'tab',
                'data-client-tab': t.id,
                key: t.id,
                'aria-selected': activeTab === t.id,
                className: `tab${activeTab === t.id ? ' is-active' : ''}`,
                onClick: () => setActiveTab(t.id),
                children: t.label
              },
              t.id
            )
          ),
          jsx('i', { className: 'tabs__bar', 'aria-hidden': 'true' })
        ]
      }),

      // TAB 1: General & Corporate Coordinates
      activeTab === 'General' && canSeeGeneral &&
        jsxs('div', {
          className: 'cd-split-grid',
          style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 20 },
          children: [
            jsx(Card, {
              title: 'Corporate Coordinates',
              sub: 'Official company registration, tax identifiers, and headquarters.',
              tools: jsxs('div', {
                style: { display: 'flex', gap: 8 },
                children: [
                  jsx('button', {
                    type: 'button',
                    className: 'btn btn--sm',
                    title: 'Edit Profile',
                    onClick: () => go('/clients/edit/' + (client.clientId || id)),
                    children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'edit' }), 'Edit Profile'] })
                  }),
                  isAdminUser() ? jsx('button', {
                    type: 'button',
                    className: 'btn btn--sm btn--ghost',
                    style: { color: 'var(--red, #ef4444)' },
                    title: 'Delete Client Record',
                    onClick: () => setShowDeleteModal(true),
                    children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'trash' }), 'Delete'] })
                  }) : null
                ]
              }),
              children: jsxs('div', {
                className: 'cd-grid',
                children: [
                  jsxs('div', {
                    children: [
                      jsx('small', { className: 'cd-label', children: 'COMPANY LEGAL NAME' }),
                      jsx('div', { className: 'cd-value', children: client.company })
                    ]
                  }),
                  jsxs('div', {
                    children: [
                      jsx('small', { className: 'cd-label', children: 'CATEGORY TIER' }),
                      jsx('div', { className: 'cd-value', children: client.category || '—' })
                    ]
                  }),
                  jsxs('div', {
                    children: [
                      jsx('small', { className: 'cd-label', children: 'STATUTORY GSTIN' }),
                      jsx('div', { className: 'cd-value cd-mono', children: client.gstNumber || '—' })
                    ]
                  }),
                  jsxs('div', {
                    children: [
                      jsx('small', { className: 'cd-label', children: 'INCOME TAX PAN' }),
                      jsx('div', { className: 'cd-value cd-mono', children: client.panNumber || '—' })
                    ]
                  }),
                  jsxs('div', {
                    children: [
                      jsx('small', { className: 'cd-label', children: 'OFFICIAL CORPORATE EMAIL' }),
                      jsx('div', { className: 'cd-value', children: client.email || '—' })
                    ]
                  }),
                  jsxs('div', {
                    children: [
                      jsx('small', { className: 'cd-label', children: 'HOTLINE / PHONE' }),
                      jsx('div', { className: 'cd-value', children: client.phone || '—' })
                    ]
                  }),
                  jsxs('div', {
                    className: 'span-2',
                    children: [
                      jsx('small', { className: 'cd-label', children: 'REGISTERED HQ ADDRESS' }),
                      jsx('div', { className: 'cd-value', children: client.address || '—' })
                    ]
                  }),
                  jsxs('div', {
                    children: [
                      jsx('small', { className: 'cd-label', children: 'CITY / REGION' }),
                      jsx('div', { className: 'cd-value', children: client.city || '—' })
                    ]
                  }),
                  jsxs('div', {
                    children: [
                      jsx('small', { className: 'cd-label', children: 'ACCOUNT MANAGER' }),
                      jsx('div', { className: 'cd-value', children: client.accountManager || '—' })
                    ]
                  })
                ]
              })
            }),
            jsx(Card, {
              title: 'Primary Contact Person',
              sub: 'Authorized signatory and primary executive.',
              children: jsxs('div', {
                style: { padding: '10px 0' },
                children: [
                  jsxs('div', {
                    className: 'cd-person',
                    children: [
                      jsx(UserAvatar, { name: client.name, size: 48 }),
                      jsxs('div', {
                        children: [
                          jsx('b', { style: { fontSize: 'var(--fs-lg)' }, children: client.name }),
                          jsx('div', { style: { color: 'var(--muted)', fontSize: 'var(--fs-sm)' }, children: 'Authorized Signatory & Lead' })
                        ]
                      })
                    ]
                  }),
                  jsxs('div', {
                    className: 'cd-rows',
                    children: [
                      jsxs('div', {
                        className: 'cd-row',
                        children: [
                          jsx('span', { className: 'cd-row__k', children: 'Email' }),
                          jsx('span', { className: 'cd-row__v', children: client.email || '—' })
                        ]
                      }),
                      jsxs('div', {
                        className: 'cd-row',
                        children: [
                          jsx('span', { className: 'cd-row__k', children: 'Phone' }),
                          jsx('span', { className: 'cd-row__v', children: client.phone || '—' })
                        ]
                      }),
                      jsxs('div', {
                        className: 'cd-row',
                        children: [
                          jsx('span', { className: 'cd-row__k', children: 'Onboarded' }),
                          jsx('span', { className: 'cd-row__v', children: client.createdDate ? String(client.createdDate).slice(0, 10) : (client.createdAt ? String(client.createdAt).slice(0, 10) : '—') })
                        ]
                      })
                    ]
                  })
                ]
              })
            }),
            jsx('div', {
              style: { gridColumn: '1 / -1' },
              children: jsx(Card, {
                title: 'Agreement & Validity',
                sub: 'Agreement period with automatic duration, elapsed and remaining-day calculation.',
                tools: jsx('button', { type: 'button', className: 'btn btn--sm', onClick: () => go('/clients/edit/' + (client.clientId || id)), children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'edit' }), 'Edit Agreement'] }) }),
                children: jsxs('div', {
                  id: 'agreement-section',
                  style: { display: 'grid', gap: 16 },
                  children: [
                    jsxs('div', {
                      style: { display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
                      children: [
                        client.logo ? jsx('img', { src: client.logo, alt: (client.company || 'Client') + ' logo', style: { width: 56, height: 56, objectFit: 'contain', borderRadius: 12, border: '1px solid var(--line)' } }) : null,
                        jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'AGREEMENT FROM' }), jsx('div', { className: 'cd-value', id: 'agreement-from-val', children: client.agreementFrom || '—' })] }),
                        jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'AGREEMENT TO' }), jsx('div', { className: 'cd-value', id: 'agreement-to-val', children: client.agreementTo || '—' })] }),
                        jsxs('div', {
                          children: [
                            jsx('small', { className: 'cd-label', children: 'AGREEMENT COPY' }),
                            client.agreementDocument && client.agreementDocument.name
                              ? jsx('div', { className: 'cd-value', children: jsx('button', { type: 'button', id: 'agreement-download', className: 'btn btn--sm', onClick: () => (client.agreementDocument.data ? downloadDataUrl(client.agreementDocument.data, client.agreementDocument.name) : toast('Document data unavailable', { icon: 'warn' })), children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'download' }), client.agreementDocument.name] }) }) })
                              : jsx('div', { className: 'cd-value', children: '—' })
                          ]
                        })
                      ]
                    }),
                    jsx(AgreementCalc, { from: client.agreementFrom, to: client.agreementTo })
                  ]
                })
              })
            }),
            canSeeDocuments ? jsx('div', {
              style: { gridColumn: '1 / -1' },
              children: withPager(lists.documents, jsx(Card, {
                flush: true,
                children: jsxs(Fragment, {
                  children: [
                    cdSectionToolbar(
                      'general-doc-search',
                      'Search documents…',
                      qOf('documents'),
                      setQOf('documents'),
                      jsx('button', {
                        type: 'button',
                        id: 'general-doc-upload-btn',
                        className: 'btn btn--sm btn--primary',
                        onClick: () => openDocModal(null),
                        children: jsxs('span', {
                          style: { display: 'flex', alignItems: 'center', gap: 6 },
                          children: [jsx(Icon, { name: 'upload' }), 'Upload Document']
                        })
                      })
                    ),
                    jsx('div', {
                      className: 'table-wrap',
                      id: 'general-doc-table-wrap',
                  children: jsxs('table', {
                    className: 'table cd-table',
                    id: 'general-doc-table',
                    children: [
                      jsx('thead', {
                        children: jsxs('tr', {
                          children: [
                            jsx('th', { className: 'col-sno', children: 'S NO' }),
                            jsx('th', { children: 'Document Name' }),
                            jsx('th', { children: 'Format / Type' }),
                            jsx('th', { children: 'File Size' }),
                            jsx('th', { children: 'Upload Date' }),
                            jsx('th', { style: { textAlign: 'right' }, children: 'Actions' })
                          ]
                        })
                      }),
                      jsx('tbody', {
                        children: __rowsP(lists.documents, 6, 'note', 'No documents uploaded', 'Click "Upload Document" to attach PDF, image, or any format file to this client.', (doc, idx) =>
                          jsxs('tr', {
                            'data-doc-row': doc.id,
                            children: [
                              jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${idx < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: idx + 1 }) }),
                              jsx('td', {
                                children: jsxs('div', {
                                  style: { display: 'flex', alignItems: 'center', gap: 8 },
                                  children: [
                                    jsx('span', { style: { color: 'var(--primary)' }, children: jsx(Icon, { name: 'note' }) }),
                                    jsxs('div', {
                                      children: [
                                        jsx('b', { className: 'doc-row-name', children: doc.name }),
                                        doc.notes ? jsx('div', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)' }, children: doc.notes }) : null
                                      ]
                                    })
                                  ]
                                })
                              }),
                              jsx('td', {
                                children: jsx('span', {
                                  className: 'badge badge--neutral',
                                  style: { fontWeight: 600, textTransform: 'uppercase', fontSize: '11px' },
                                  children: doc.type || 'FILE'
                                })
                              }),
                              jsx('td', { children: doc.size || '—' }),
                              jsx('td', { children: doc.uploadedAt || '—' }),
                              jsx('td', {
                                style: { textAlign: 'right' },
                                children: jsxs('div', {
                                  style: { display: 'inline-flex', gap: 6, justifyContent: 'flex-end' },
                                  children: [
                                    jsx('button', {
                                      type: 'button',
                                      className: 'ibtn ibtn--sm ibtn--bare doc-row-download',
                                      title: 'Download file',
                                      'aria-label': 'Download file',
                                      onClick: () => downloadDoc(doc),
                                      children: jsx(Icon, { name: 'download' })
                                    }),
                                    jsx('button', {
                                      type: 'button',
                                      className: 'ibtn ibtn--sm ibtn--bare doc-row-edit',
                                      title: 'Edit document',
                                      'aria-label': 'Edit document',
                                      onClick: () => openDocModal(doc),
                                      children: jsx(Icon, { name: 'edit' })
                                    }),
                                    jsx('button', {
                                      type: 'button',
                                      className: 'ibtn ibtn--sm ibtn--bare doc-row-delete',
                                      title: 'Delete document',
                                      'aria-label': 'Delete document',
                                      onClick: () => deleteDoc(doc),
                                      children: jsx(Icon, { name: 'trash' })
                                    })
                                  ]
                                })
                              })
                            ]
                          }, doc.id)
                        )
                      })
                    ]
                  })
                })
                  ]
                })
              }))
            }) : null
          ]
        }),

      // TAB 3: Social Media & Corporate Feeds
      activeTab === 'Social' &&
        jsxs(Fragment, {
          children: [
            withPager(lists.social, jsx(Card, {
              children: jsxs(Fragment, {
                children: [
                  cdSectionToolbar(
                    'client-social-search',
                    'Search social channels…',
                    qOf('social'),
                    setQOf('social'),
                    jsx('button', {
                      type: 'button',
                      onClick: () => {
                        setNewSocName('');
                        setNewSocHandle('');
                        setNewSocDesc('');
                        setNewSocHref('');
                        setNewSocTone('blue');
                        setShowAddSocModal(true);
                      },
                      className: 'btn btn--sm btn--primary',
                      children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'Add Channel'] })
                    }),
                    false
                  ),
                  (() => {
                    const currentSocial = lists.social?.body
                      ? (lists.social.rows || [])
                      : (Array.isArray(client.social) ? client.social : []);
                    if (!currentSocial.length) {
                      return jsx('div', { style: { padding: '24px 0' }, children: jsx(EmptyState, { icon: 'globe', title: 'No social channels configured', text: 'Add official commercial channels and brand handles for this client.' }) });
                    }
                    return jsx('div', {
                      className: 'cd-social',
                      children: currentSocial.map((s) =>
                        jsxs(
                          'div',
                          {
                            className: `cd-soc cd-soc--${s.tone || 'blue'}`,
                            children: [
                              jsxs('div', {
                                className: 'cd-soc__top',
                                children: [
                                  jsx('span', { className: 'cd-soc__ico', children: jsx(Icon, { name: s.icon || 'globe' }) }),
                                  jsxs('div', {
                                    style: { display: 'flex', alignItems: 'center', gap: 8 },
                                    children: [
                                      jsx(StatusPill, { kind: s.kind || 'good', children: s.status || 'Active' }),
                                      jsx('button', {
                                        type: 'button',
                                        className: 'ibtn ibtn--sm action-chip action-chip--delete',
                                        title: `Remove ${s.name}`,
                                        onClick: () => handleDeleteSocial(s),
                                        children: jsx(Icon, { name: 'trash' })
                                      })
                                    ]
                                  })
                                ]
                              }),
                              jsx('b', { className: 'cd-soc__name', children: s.name }),
                              jsx('span', { className: 'cd-soc__handle', children: s.handle || '—' }),
                              jsx('p', { className: 'cd-soc__desc', children: s.desc || 'No description provided' }),
                              jsxs('a', {
                                href: s.href || '#',
                                target: '_blank',
                                rel: 'noreferrer',
                                className: 'cd-soc__cta',
                                children: [s.cta || 'View Channel', jsx(Icon, { name: 'arrow-up-right' })]
                              })
                            ]
                          },
                          s.id || s.key
                        )
                      )
                    });
                  })()
                ]
              })
            })),
            jsx('div', {
              style: { marginTop: 18 },
              children: jsxs(Card, {
                children: [
                  jsxs('div', {
                    style: { marginBottom: 14 },
                    children: [
                      jsx('h3', { style: { fontSize: 'var(--fs-lg)', fontWeight: 700, margin: 0 }, children: 'Social Media APIs & Auto-Publishing' }),
                      jsx('p', { style: { fontSize: 13, color: 'var(--muted)', margin: '4px 0 0' }, children: 'Configure encrypted OAuth tokens, account IDs, Simulator / Live mode & Test Connection for this client.' })
                    ]
                  }),
                  jsx(SocialApiSettingsPanel, {
                    clientId: client.clientId || id,
                    clientName: client.company || client.name || '',
                    allowClientSwitch: false
                  })
                ]
              })
            })
          ]
        }),

      // TAB 4: Credentials & Encrypted Server Vault
      activeTab === 'Credentials' &&
        withPager(lists.credentials, jsx(Card, {
          flush: true,
          children: jsxs(Fragment, {
            children: [
              cdSectionToolbar(
                'client-cred-search',
                'Search logins, URL, username…',
                qOf('credentials'),
                setQOf('credentials'),
                jsx('button', {
                  type: 'button', onClick: () => { setEditCredId(null); const firstSt = serviceTypes[0]; setNewCredServiceTypeId(firstSt ? String(firstSt._id) : ''); setNewCredType(firstSt ? firstSt.name : ''); setNewCredUrl(''); setNewCredUser(''); setNewCredPass(''); setNewCredNotes(''); setShowAddCredModal(true); },
                  className: 'btn btn--sm btn--primary',
                  children: jsxs('span', {
                    style: { display: 'flex', alignItems: 'center', gap: 6 },
                    children: [jsx(Icon, { name: 'plus' }), 'Add Login']
                  })
                })
              ),
              jsx('div', {
                className: 'table-wrap',
                children: jsxs('table', {
                  className: 'table cd-table',
                  children: [
                    jsx('thead', {
                      children: jsxs('tr', {
                        children: [
                          jsx('th', { className: 'col-sno', children: 'S NO' }),
jsx('th', { children: 'Service Type' }),
                          jsx('th', { children: 'Login URL' }),
                          jsx('th', { children: 'Username' }),
                          jsx('th', { children: 'Password' }),
                          jsx('th', { children: 'Notes' }),
                          jsx('th', { style: { textAlign: 'right' }, children: 'Actions' })
                        ]
                      })
                    }),
                    jsx('tbody', {
                      children: __rowsP(lists.credentials, 7, 'lock', 'No login credentials added', 'Add the service logins, usernames and passwords for this client.', (c, __i) => {
                        const isRevealed = revealedPasswords[c.id];
                        return jsxs(
                          'tr',
                          {
                            children: [
jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${__i < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: __i + 1 }) }),
                              jsx('td', {
                                children: jsx('span', {
                                  className: 'badge-tier badge-tier--enterprise',
                                  children: c.type || '—'
                                })
                              }),
                              jsx('td', {
                                children: jsxs('div', {
                                  style: { display: 'flex', alignItems: 'center', gap: 6 },
                                  children: [
                                    jsx('span', { style: { fontFamily: 'monospace', fontSize: 'var(--fs-xs)' }, children: c.loginUrl ? c.loginUrl.slice(0, 24) + '...' : '—' }),
                                    c.loginUrl &&
                                      jsx('button', {
                                        type: 'button',
                                        className: 'ibtn ibtn--sm ibtn--bare',
                                        title: 'Copy URL',
                                        onClick: () => copyToClipboard(c.loginUrl, 'URL'),
                                        children: jsx(Icon, { name: 'copy' })
                                      })
                                  ]
                                })
                              }),
                              jsx('td', {
                                children: jsxs('div', {
                                  style: { display: 'flex', alignItems: 'center', gap: 6 },
                                  children: [
                                    jsx('span', { style: { fontFamily: 'monospace', fontSize: 'var(--fs-xs)', fontWeight: 600 }, children: c.username }),
                                    jsx('button', {
                                      type: 'button',
                                      className: 'ibtn ibtn--sm ibtn--bare',
                                      title: 'Copy Username',
                                      onClick: () => copyToClipboard(c.username, 'Username'),
                                      children: jsx(Icon, { name: 'copy' })
                                    })
                                  ]
                                })
                              }),
                              jsx('td', {
                                children: jsxs('div', {
                                  className: 'vault-input-group',
                                  children: [
                                    jsx('input', {
                                      type: isRevealed ? 'text' : 'password',
                                      readOnly: true,
                                      value: c.password || '••••••••••••'
                                    }),
                                    jsx('button', {
                                      type: 'button',
                                      className: 'ibtn ibtn--sm ibtn--bare',
                                      title: isRevealed ? 'Mask Password' : 'Show Password',
                                      'aria-label': isRevealed ? 'Mask Password' : 'Show Password',
                                      'aria-pressed': !!isRevealed,
                                      onClick: () => toggleReveal(c.id),
                                      children: jsx(Icon, { name: isRevealed ? 'eye-off' : 'eye' })
                                    }),
                                    jsx('button', {
                                      type: 'button',
                                      className: 'ibtn ibtn--sm ibtn--bare',
                                      title: 'Copy Password',
                                      onClick: () => copyToClipboard(c.password, 'Password'),
                                      children: jsx(Icon, { name: 'copy' })
                                    })
                                  ]
                                })
                              }),
                              jsx('td', {
                                children: jsx('span', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)' }, children: c.notes || '—' })
                              }),
                              jsx('td', {
                                style: { textAlign: 'right' },
                                children: jsxs('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 6 }, children: [
                                  jsx('button', {
                                    type: 'button',
                                    className: 'ibtn ibtn--sm ibtn--bare',
                                    title: 'Edit Login',
                                    onClick: () => {
                                      const matchedSt = serviceTypes.find((t) =>
                                        (c.serviceTypeId && String(t._id) === String(c.serviceTypeId)) ||
                                        (c.type && String(t.name || '').toLowerCase() === String(c.type).toLowerCase())
                                      );
                                      setEditCredId(c.id);
                                      setNewCredServiceTypeId(c.serviceTypeId ? String(c.serviceTypeId) : (matchedSt ? String(matchedSt._id) : ''));
                                      setNewCredType(c.type || (matchedSt ? matchedSt.name : ''));
                                      setNewCredUrl(c.loginUrl || '');
                                      setNewCredUser(c.username || '');
                                      setNewCredPass('');
                                      setNewCredNotes(c.notes || '');
                                      setShowAddCredModal(true);
                                    },
                                    children: jsx(Icon, { name: 'edit' })
                                  }),
                                  jsx('button', {
                                    type: 'button',
                                    className: 'ibtn ibtn--sm ibtn--bare',
                                    title: 'Delete Login',
                                    onClick: () => handleDeleteCredential(c.id),
                                    children: jsx(Icon, { name: 'trash' })
                                  })
                                ] })
                              })
                            ]
                          },
                          c.id
                        );
                      })
                    })
                  ]
                })
              })
            ]
          })
        })),

      // TAB 5: Projects & Engineering Deliverables
      activeTab === 'Projects' &&
        withPager(lists.projects, jsx(Card, {
          flush: true,
          children: jsxs(Fragment, {
            children: [
              cdSectionToolbar(
                'client-proj-search',
                'Search projects, ID, domain, engineer…',
                qOf('projects'),
                setQOf('projects'),
                jsx('button', {
                  type: 'button', id: 'proj-add', className: 'btn btn--sm btn--primary', onClick: () => openProjModal(null),
                  children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'Add Project'] })
                })
              ),
              jsx('div', {
                className: 'table-wrap',
            children: jsxs('table', {
              className: 'table cd-table',
              id: 'proj-table',
              children: [
                jsx('thead', {
                  children: jsxs('tr', {
                    children: [
                      jsx('th', { className: 'col-sno', children: 'S NO' }),
                      jsx('th', { children: 'Project ID' }),
                      jsx('th', { children: 'Project Title' }),
                      jsx('th', { children: 'URL' }),
                      jsx('th', { children: 'Milestone Progress' }),
                      jsx('th', { children: 'Lead Engineer' }),
                      jsx('th', { children: 'Start' }),
                      jsx('th', { children: 'Target Date' }),
                      jsx('th', { children: 'Status' }),
                      jsx('th', { style: { textAlign: 'right' }, children: 'Actions' })
                    ]
                  })
                }),
                jsx('tbody', {
                  children: __rowsP(lists.projects, 10, 'projects', 'No active projects', 'Add a project to track contracted deliverables and milestones.', (p, __i) => {
                    const status = p.status || ((p.progress || 0) === 100 ? 'Completed' : 'In Progress');
                    const linkedWeb = resolveProjectWebsite(p);
                    const webDomain = cleanHost((linkedWeb && linkedWeb.domain) || p.domain || '');
                    const webHref = webDomain ? (/^https?:\/\//i.test(webDomain) ? webDomain : `https://${webDomain}`) : '';
                    const webMeta = [
                      linkedWeb && linkedWeb.status,
                      linkedWeb && linkedWeb.hostingProvider,
                      linkedWeb && (linkedWeb.domainExpiry || linkedWeb.sslExpiry) ? `Exp ${linkedWeb.domainExpiry || linkedWeb.sslExpiry}` : ''
                    ].filter(Boolean).join(' · ');
                    return jsxs('tr', {
                      'data-project': p.id,
                      children: [
                        jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${__i < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: __i + 1 }) }),
                        jsx('td', { children: jsx('span', { style: { fontFamily: 'monospace', fontSize: 'var(--fs-xs)', whiteSpace: 'nowrap', fontWeight: 600 }, children: p.id }) }),
                        jsx('td', {
                          children: jsxs('div', {
                            children: [
                              jsx('b', { children: p.title }),
                              p.description ? jsx('div', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)' }, children: p.description }) : null
                            ]
                          })
                        }),
                        jsx('td', {
                          children: webDomain
                            ? jsxs('div', {
                                style: { fontSize: 'var(--fs-xs)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 },
                                children: [
                                  jsxs('a', {
                                    href: webHref,
                                    target: '_blank',
                                    rel: 'noopener noreferrer',
                                    title: `Open ${webHref}`,
                                    style: { color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'underline', fontWeight: 500 },
                                    children: [jsx(Icon, { name: 'globe' }), webDomain]
                                  }),
                                  webMeta ? jsx('span', { style: { color: 'var(--muted)' }, children: webMeta }) : null
                                ]
                              })
                            : '—'
                        }),
                        jsx('td', {
                          style: { minWidth: 160 },
                          children: jsxs('div', {
                            children: [
                              jsxs('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-xs)', marginBottom: 4 }, children: [jsx('span', { children: (p.stages || []).length ? `${(p.stages || []).filter((x) => x.status === 'Completed').length} / ${(p.stages || []).length} Stages` : `${p.milestonesCompleted || 0} / ${p.totalMilestones || 0} Milestones` }), jsx('span', { style: { fontWeight: 600 }, children: `${p.progress || 0}%` })] }),
                              jsx(ProgressBar, { value: p.progress || 0, tone: (p.progress || 0) === 100 ? 'good' : 'cobalt' })
                            ]
                          })
                        }),
                        jsx('td', { children: p.leadEngineer || '—' }),
                        jsx('td', { children: p.startDate || '—' }),
                        jsx('td', { children: p.targetDate || '—' }),
                        jsx('td', { children: jsx(StatusPill, { kind: status === 'Completed' ? 'good' : status === 'On Hold' ? 'amber' : status === 'Planning' ? 'warn' : 'info', children: status }) }),
                        jsx('td', { style: { textAlign: 'right' }, children: jsxs('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 6 }, children: [jsx('button', { type: 'button', className: 'ibtn ibtn--sm ibtn--bare proj-timeline', title: 'Completion timeline', 'aria-label': 'Completion timeline', onClick: () => setTimelineId(p.id), children: jsx(Icon, { name: 'clock' }) }), rowActions(() => openProjModal(p), () => deleteProject(p), 'project')] }) })
                      ]
                    }, p.id);
                  })
                })
              ]
            })
          })
            ]
          })
        })),

      // TAB: Project-wise Complaints
      activeTab === 'Complaints' &&
        (() => {
          const cmpKpis = lists.complaints.kpis || { total: 0, open: 0, inProgress: 0, resolved: 0, urgentHigh: 0 };
          return jsxs('div', {
            style: { display: 'grid', gap: 20 },
            children: [
              jsx(Card, {
                title: 'Project Complaints Overview',
                sub: 'Project-scoped client issues, priority tracking, image attachments and resolution logs.',
                children: jsxs('div', {
                  className: 'cd-grid',
                  style: { gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' },
                  children: [
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'TOTAL COMPLAINTS' }), jsx('div', { className: 'cd-value', children: cmpKpis.total || 0 })] }),
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'OPEN' }), jsx('div', { className: 'cd-value', style: { color: 'var(--amber, #f59e0b)' }, children: cmpKpis.open || 0 })] }),
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'IN PROGRESS' }), jsx('div', { className: 'cd-value', style: { color: 'var(--cobalt, #3b82f6)' }, children: cmpKpis.inProgress || 0 })] }),
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'RESOLVED / CLOSED' }), jsx('div', { className: 'cd-value', style: { color: 'var(--green, #10b981)' }, children: cmpKpis.resolved || 0 })] })
                  ]
                })
              }),
              withPager(lists.complaints, jsx(Card, {
                flush: true,
                children: jsxs(Fragment, {
                  children: [
                    cdSectionToolbar(
                      'client-cmp-search',
                      'Search complaints, ID, project…',
                      qOf('complaints'),
                      setQOf('complaints'),
                      jsxs(Fragment, {
                        children: [
                          jsxs('select', {
                            className: 'select',
                            id: 'cmp-project-filter',
                            value: cmpProjFilter,
                            onChange: (e) => setCmpProjFilter(e.target.value),
                            style: { height: 34, width: 185 },
                            children: [
                              jsx('option', { value: 'all', children: 'All projects' }),
                              ...projects.map((p) => jsx('option', { value: p.id, children: p.title }, p.id))
                            ]
                          }),
                          jsxs('select', {
                            className: 'select',
                            id: 'cmp-status-filter',
                            value: cmpStatusFilter,
                            onChange: (e) => setCmpStatusFilter(e.target.value),
                            style: { height: 34, width: 140 },
                            children: ['All', 'Open', 'In Progress', 'Resolved', 'Closed'].map((s) => jsx('option', { value: s, children: s === 'All' ? 'All statuses' : s }, s))
                          }),
                          jsxs('select', {
                            className: 'select',
                            id: 'cmp-priority-filter',
                            value: cmpPriorityFilter,
                            onChange: (e) => setCmpPriorityFilter(e.target.value),
                            style: { height: 34, width: 140 },
                            children: ['All', 'Urgent', 'High', 'Medium', 'Low'].map((p) => jsx('option', { value: p, children: p === 'All' ? 'All priorities' : p }, p))
                          }),
                          jsx('button', {
                            type: 'button',
                            id: 'cmp-add',
                            className: 'btn btn--sm btn--primary',
                            onClick: () => openCmpModal(null),
                            children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'Log Complaint'] })
                          })
                        ]
                      })
                    ),
                    jsx('div', {
                      className: 'table-wrap',
                  children: jsxs('table', {
                    className: 'table cd-table',
                    id: 'cmp-table',
                    children: [
                      jsx('thead', {
                        children: jsxs('tr', {
                          children: [
                            jsx('th', { className: 'col-sno', children: 'S NO' }),
                            jsx('th', { children: 'Complaint ID' }),
                            jsx('th', { children: 'Project' }),
                            jsx('th', { children: 'Subject' }),
                            jsx('th', { children: 'Images' }),
                            jsx('th', { children: 'Assigned To' }),
                            jsx('th', { children: 'Priority' }),
                            jsx('th', { children: 'Reported' }),
                            jsx('th', { children: 'Status' }),
                            jsx('th', { style: { textAlign: 'right' }, children: 'Actions' })
                          ]
                        })
                      }),
                      jsx('tbody', {
                        children: __rowsP(
                          lists.complaints,
                          10,
                          'alert',
                          'No complaints logged',
                          projects.length ? 'Click "+ Log Complaint" to track a project issue for this client.' : 'Add a project first before logging project-wise complaints.',
                          (cmp, __i) => {
                            const priKind = cmp.priority === 'Urgent' ? 'bad' : cmp.priority === 'High' ? 'warn' : cmp.priority === 'Low' ? 'slate' : 'info';
                            const stKind = (cmp.status === 'Resolved' || cmp.status === 'Closed') ? 'good' : cmp.status === 'In Progress' ? 'cobalt' : 'amber';
                            const imgs = Array.isArray(cmp.images) ? cmp.images : [];
                            return jsxs('tr', {
                              'data-complaint': cmp.id,
                              'data-project': cmp.projectId || '',
                              children: [
                                jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${__i < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: __i + 1 }) }),
                                jsx('td', { children: jsx('b', { style: { fontFamily: 'monospace', fontSize: 'var(--fs-xs)' }, children: cmp.complaintNo || 'CMP' }) }),
                                jsx('td', { children: jsx('b', { children: cmp.projectTitle || 'Unassigned Project' }) }),
                                jsx('td', {
                                  children: jsxs('div', {
                                    children: [
                                      jsx('b', { children: cmp.subject }),
                                      cmp.resolutionNotes ? jsx('div', { style: { fontSize: 'var(--fs-xs)', color: 'var(--green, #10b981)', marginTop: 2 }, children: `Resolution: ${cmp.resolutionNotes}` }) : null
                                    ]
                                  })
                                }),
                                jsx('td', {
                                  children: imgs.length
                                    ? jsxs('div', {
                                        className: 'cmp-img-strip',
                                        style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, flexWrap: 'nowrap', minWidth: 76 },
                                        children: [
                                          ...imgs.slice(0, 3).map((im) =>
                                            jsx('button', {
                                              type: 'button',
                                              title: im.name || 'View image',
                                              onClick: () => setCmpImgPreview({ name: im.name || cmp.complaintNo, data: im.data }),
                                              style: { padding: 0, border: '1px solid var(--line)', borderRadius: 6, overflow: 'hidden', width: 32, height: 32, cursor: 'pointer', background: 'var(--well)' },
                                              children: jsx('img', { src: im.data, alt: im.name || 'complaint image', style: { width: '100%', height: '100%', objectFit: 'cover', display: 'block' } })
                                            }, im.id || im.name)
                                          ),
                                          imgs.length > 3
                                            ? jsx('span', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)', fontWeight: 600 }, children: `+${imgs.length - 3}` })
                                            : null
                                        ]
                                      })
                                    : jsx('span', { className: 'muted', children: '—' })
                                }),
                                jsx('td', { children: jsx('span', { id: 'cmp-row-assignee', children: cmp.assignedTo || '—' }) }),
                                jsx('td', { children: jsx(StatusPill, { kind: priKind, children: cmp.priority || 'Medium' }) }),
                                jsx('td', {
                                  children: jsxs('div', {
                                    children: [
                                      jsx('div', { children: cmp.reportedDate || '—' }),
                                      cmp.resolvedDate ? jsx('div', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)' }, children: `Resolved: ${cmp.resolvedDate}` }) : null
                                    ]
                                  })
                                }),
                                jsx('td', { children: jsx(StatusPill, { kind: stKind, children: cmp.status || 'Open' }) }),
                                jsx('td', { style: { textAlign: 'right' }, children: rowActions(() => openCmpModal(cmp), () => deleteComplaint(cmp), 'complaint') })
                              ]
                            }, cmp.id);
                          }
                        )
                      })
                    ]
                  })
                })
                  ]
                })
              }))
            ]
          });
        })(),

      // TAB 6: Invoices & Statutory Demands
      activeTab === 'Invoices' &&
        withPager(lists.invoices, (() => {
          return jsx(Card, {
            flush: true,
            children: jsxs(Fragment, {
              children: [
                cdSectionToolbar(
                  'client-inv-search',
                  'Search invoices, number, project…',
                  qOf('invoices'),
                  setQOf('invoices'),
                  jsxs(Fragment, {
                    children: [
                      jsxs('select', {
                        className: 'select', id: 'inv-project-filter', value: invProjFilter, onChange: (e) => setInvProjFilter(e.target.value), style: { height: 34, width: 210 },
                        children: [
                          jsx('option', { value: 'all', children: 'All projects' }),
                          ...projects.map((p) => jsx('option', { value: p.id, children: p.title }, p.id)),
                          jsx('option', { value: 'none', children: 'Unassigned' })
                        ]
                      }),
                      jsx('a', {
                        href: '/finance/invoices', className: 'btn btn--sm btn--primary',
                        children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'Create Invoice'] })
                      })
                    ]
                  })
                ),
                jsx('div', {
                  className: 'table-wrap',
              children: jsxs('table', {
                className: 'table cd-table',
                id: 'inv-table',
                children: [
                  jsx('thead', {
                    children: jsxs('tr', {
                      children: [
                        jsx('th', { className: 'col-sno', children: 'S NO' }),
                        jsx('th', { children: 'Invoice Number' }),
                        jsx('th', { children: 'Project' }),
                        jsx('th', { children: 'Issue Date' }),
                        jsx('th', { children: 'Due Date' }),
                        jsx('th', { children: 'Tax Regime' }),
                        jsx('th', { children: 'Total Demand' }),
                        jsx('th', { children: 'Status' }),
                        jsx('th', { style: { textAlign: 'right' }, children: 'Print / View' })
                      ]
                    })
                  }),
                  jsx('tbody', {
                    children: __rowsP(lists.invoices, 9, 'finance', 'No invoices for this selection', 'Invoices issued against this project appear here.', (inv, __i) =>
                      jsxs('tr', {
                        'data-invoice': inv.invoiceNumber,
                        children: [
                          jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${__i < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: __i + 1 }) }),
                          jsx('td', { children: jsx('b', { style: { fontFamily: 'monospace' }, children: inv.invoiceNumber }) }),
                          jsx('td', {
                            children: jsxs('select', {
                              className: 'select inv-project-select', value: inv.projectId || '', title: 'Assign invoice to a project', style: { height: 32, width: 200 },
                              onChange: (e) => linkInvoice(inv.id, e.target.value),
                              children: [jsx('option', { value: '', children: '— Unassigned —' }), ...projects.map((p) => jsx('option', { value: p.id, children: p.title }, p.id))]
                            })
                          }),
                          jsx('td', { children: inv.issueDate }),
                          jsx('td', { children: inv.dueDate }),
                          jsx('td', { children: jsx('span', { className: 'badge-tier badge-tier--enterprise', children: inv.taxMode || 'B2B Registered' }) }),
                          jsx('td', { children: jsx('b', { children: fmtINR(inv.totalAmount ?? inv.amount ?? inv.total ?? 0) }) }),
                          jsx('td', { children: jsx(StatusPill, { kind: inv.status === 'Paid' ? 'good' : inv.status === 'Partially Paid' ? 'amber' : 'warn', children: inv.status }) }),
                          jsx('td', {
                            style: { textAlign: 'right' },
                            children: jsx('button', { type: 'button', className: 'action-btn action-btn--print', title: 'Print Preview', 'aria-label': 'Print Preview', onClick: () => setPreviewInvoice(inv), children: jsx(Icon, { name: 'printer' }) })
                          })
                        ]
                      }, inv.id)
                    )
                  })
                ]
              })
            })
            ]
          })
          });
        })()),

      // TAB 7: Transaction History
      activeTab === 'Payments' &&
        withPager(lists.payments, jsx(Card, {
          flush: true,
          children: jsxs(Fragment, {
            children: [
              cdSectionToolbar(
                'client-txn-search',
                'Search receipt ID, channel, UTR…',
                qOf('payments'),
                setQOf('payments')
              ),
              jsx('div', {
                className: 'table-wrap',
                children: jsxs('table', {
                  className: 'table cd-table',
                  id: 'txn-table',
                  children: [
                    jsx('thead', {
                      children: jsxs('tr', {
                        children: [
                          jsx('th', { className: 'col-sno', children: 'S NO' }),
jsx('th', { children: 'Receipt / Ref ID' }),
                          jsx('th', { children: 'Transaction Date' }),
                          jsx('th', { children: 'Payment Channel' }),
                          jsx('th', { children: 'Source / UTR Reference' }),
                          jsx('th', { children: 'Amount Credited' }),
                          jsx('th', { style: { textAlign: 'right' }, children: 'Status' })
                        ]
                      })
                    }),
                    jsx('tbody', {
                      children: __rowsP(lists.payments, 7, 'finance', 'No transactions recorded', 'Settled invoice payments, monthly billing payments, and bank reconciliations will display here.', (pm, __i) =>
                        jsxs(
                          'tr',
                          {
                            children: [
jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${__i < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: __i + 1 }) }),
                              jsx('td', { children: jsx('b', { style: { fontFamily: 'monospace' }, children: pm.receiptId }) }),
                              jsx('td', { children: pm.paymentDate }),
                              jsx('td', { children: pm.paymentChannel || 'Bank Transfer' }),
                              jsx('td', { children: jsx('span', { style: { fontFamily: 'monospace', fontSize: 'var(--fs-xs)' }, children: pm.bankReference || '—' }) }),
                              jsx('td', { children: jsx('b', { style: { color: 'var(--green, #10b981)' }, children: fmtINR(pm.amount) }) }),
                              jsx('td', {
                                style: { textAlign: 'right' },
                                children: jsx(StatusPill, { kind: 'good', children: 'Settled' })
                              })
                            ]
                          },
                          pm.id
                        )
                      )
                    })
                  ]
                })
              })
            ]
          })
        })),

      // TAB 8: Client Expenses Ledger
      activeTab === 'Expenses' &&
        withPager(lists.expenses, (() => {
          const expKpis = lists.expenses.kpis || { totalAmount: 0, count: 0, filteredAmount: 0, filteredCount: 0, categories: [] };
          const expCats = Array.isArray(expKpis.categories) ? expKpis.categories : [];
          return jsx(Card, {
            flush: true,
            children: jsxs(Fragment, {
              children: [
                cdSectionToolbar(
                  'client-exp-search',
                  'Search expense, category, notes…',
                  expQuery,
                  setExpQuery,
                  jsxs(Fragment, {
                    children: [
                      jsxs('select', {
                        className: 'select',
                        id: 'client-exp-category',
                        value: expCategory,
                        onChange: (e) => setExpCategory(e.target.value),
                        style: { height: 34, width: 170 },
                        children: ['All', ...expCats].map((opt) => jsx('option', { value: opt, children: opt === 'All' ? 'All categories' : opt }, opt))
                      }),
                      jsx('a', {
                        href: '/accounts/expenses',
                        className: 'btn btn--sm btn--primary',
                        children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'Record Expense'] })
                      })
                    ]
                  })
                ),
                jsx('div', {
                  className: 'table-wrap',
                  children: jsxs('table', {
                    className: 'table cd-table',
                    id: 'client-exp-table',
                    children: [
                      jsx('thead', {
                        children: jsxs('tr', {
                          children: [
                            jsx('th', { className: 'col-sno', children: 'S NO' }),
                            jsx('th', { children: 'Date' }),
                            jsx('th', { children: 'Description' }),
                            jsx('th', { children: 'Category' }),
                            jsx('th', { children: 'Payment Mode' }),
                            jsx('th', { children: 'Branch' }),
                            jsx('th', { children: 'Amount' }),
                            jsx('th', { children: 'Notes' }),
                            jsx('th', { style: { textAlign: 'right' }, children: 'View' })
                          ]
                        })
                      }),
                      jsx('tbody', {
                        children: __rowsP(lists.expenses, 9, 'card', 'No client expenses recorded', 'Expenses recorded against this client in Accounts → Expenses will appear here.', (ex, __i) =>
                          jsxs('tr', {
                            'data-expense': ex.name,
                            children: [
                              jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${__i < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: __i + 1 }) }),
                              jsx('td', { children: ex.date || '—' }),
                              jsx('td', { children: jsx('b', { children: ex.purpose || ex.name || '—' }) }),
                              jsx('td', { children: jsx(StatusPill, { kind: 'cobalt', children: ex.category || '—' }) }),
                              jsx('td', { children: ex.paymentMode || '—' }),
                              jsx('td', { children: ex.branch || '—' }),
                              jsx('td', { children: jsx('b', { style: { color: 'var(--red, #ef4444)' }, children: fmtINR(ex.amount || 0) }) }),
                              jsx('td', { children: ex.notes || '—' }),
                              jsx('td', {
                                style: { textAlign: 'right' },
                                children: jsx('button', {
                                  type: 'button',
                                  className: 'action-btn action-btn--view',
                                  title: 'View expense',
                                  'aria-label': 'View expense',
                                  onClick: () => setViewExpense(ex),
                                  children: jsx(Icon, { name: 'eye' })
                                })
                              })
                            ]
                          }, ex._id || `${ex.name}-${__i}`)
                        )
                      })
                    ]
                  })
                })
              ]
            })
          });
        })()),

      // TAB: Agreement monthly billing
      activeTab === 'Billing' &&
        jsxs('div', {
          style: { display: 'grid', gap: 20 },
          children: [
            jsx(Card, {
              title: 'Agreement Monthly Billing',
              sub: client.agreementFrom && client.agreementTo
                ? `Agreement ${client.agreementFrom} → ${client.agreementTo}. One bill is raised for every month of the agreement.`
                : 'Set the agreement From and To dates (Edit Profile) before configuring monthly billing.',
              children: jsxs('form', {
                id: 'billing-form', onSubmit: saveBillingSettings, noValidate: true, style: { display: 'grid', gap: 14 },
                children: [
                  jsxs('div', {
                    className: 'form-grid',
                    children: [
                      field('Monthly Amount (₹)', jsx('input', { className: 'input', id: 'bill-amount', type: 'number', min: 0, value: billForm.amount, onChange: (e) => setBillForm({ ...billForm, amount: e.target.value }), placeholder: 'e.g. 25000' })),
                      field('GST', jsxs('select', { className: 'select', id: 'bill-gst-mode', value: billForm.gstMode, onChange: (e) => setBillForm({ ...billForm, gstMode: e.target.value }), children: [jsx('option', { value: 'Without GST', children: 'Without GST' }), jsx('option', { value: 'With GST', children: 'With GST (added on top)' })] })),
                      billForm.gstMode === 'With GST' ? field('GST Rate (%)', jsx('input', { className: 'input', id: 'bill-gst-rate', type: 'number', min: 0, max: 100, value: billForm.gstRate, onChange: (e) => setBillForm({ ...billForm, gstRate: e.target.value }) })) : null
                    ]
                  }),
                  jsxs('div', {
                    id: 'bill-preview', className: 'cd-grid', style: { gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' },
                    children: [
                      jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'AMOUNT / MONTH' }), jsx('div', { className: 'cd-value', children: fmtINR(billPreview.base) })] }),
                      jsxs('div', { children: [jsx('small', { className: 'cd-label', children: billForm.gstMode === 'With GST' ? `GST @ ${billForm.gstRate || 0}%` : 'GST' }), jsx('div', { className: 'cd-value', children: billForm.gstMode === 'With GST' ? fmtINR(billPreview.gst) : 'Not applied' })] }),
                      jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'BILL / MONTH' }), jsx('div', { className: 'cd-value', children: jsx('b', { children: fmtINR(billPreview.total) }) })] }),
                      jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'AGREEMENT TOTAL' }), jsx('div', { className: 'cd-value', children: fmtINR((billing.kpis && billing.kpis.totalValue) || 0) })] })
                    ]
                  }),
                  formErr && activeTab === 'Billing' && !billModal ? jsx('div', { id: 'form-error', style: { color: 'var(--red, #ef4444)', fontSize: 'var(--fs-sm)' }, children: formErr }) : null,
                  jsxs('div', {
                    style: { display: 'flex', gap: 10, justifyContent: 'flex-end' },
                    children: [
                      jsx('button', { type: 'button', id: 'bill-clear', className: 'btn btn--ghost', onClick: clearBillingSettings, children: 'Clear Setup' }),
                      jsx('button', { type: 'submit', id: 'bill-save', className: 'btn btn--primary', children: 'Save & Generate Schedule' })
                    ]
                  })
                ]
              })
            }),
            jsx(Card, {
              flush: true,
              children: jsxs(Fragment, {
                children: [
                  cdSectionToolbar(
                    'client-bill-search',
                    'Search month, due date, status…',
                    qOf('billing'),
                    setQOf('billing'),
                    jsxs(Fragment, {
                      children: [
                        jsxs('select', { className: 'select', id: 'bill-filter', value: billStatus, onChange: (e) => setBillStatus(e.target.value), style: { height: 34, width: 140 }, children: ['All', 'Pending', 'Paid'].map((s) => jsx('option', { value: s, children: s === 'All' ? 'All statuses' : s }, s)) }),
                        jsx('button', { type: 'button', id: 'bill-add', className: 'btn btn--sm btn--primary', onClick: () => { setFormErr(''); setBillModal({ month: '', baseAmount: billForm.amount || 0, dueDate: '', notes: '' }); }, children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'Add Month'] }) })
                      ]
                    })
                  ),
                  jsx('div', {
                    className: 'table-wrap',
                children: jsxs('table', {
                  className: 'table cd-table', id: 'bill-table',
                  children: [
                    jsx('thead', { children: jsxs('tr', { children: [jsx('th', { className: 'col-sno', children: 'S NO' }), jsx('th', { children: 'Month' }), jsx('th', { children: 'Due Date' }), jsx('th', { children: 'Amount' }), jsx('th', { children: 'GST' }), jsx('th', { children: 'Total' }), jsx('th', { children: 'Status' }), jsx('th', { children: 'Paid On' }), jsx('th', { style: { textAlign: 'right' }, children: 'Actions' })] }) }),
                    jsx('tbody', {
                      children: __rowsP(billing, 9, 'finance', 'No monthly billing yet', 'Save the monthly amount above to generate the schedule from the agreement dates.', (r, __i) =>
                        jsxs('tr', {
                          'data-month': r.month,
                          children: [
                            jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${__i < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: __i + 1 }) }),
                            jsx('td', { children: jsxs('b', { children: [monthLabelOf(r.month), r.manual ? jsx('small', { style: { color: 'var(--muted)', marginLeft: 6 }, children: '(extra)' }) : null] }) }),
                            jsx('td', { children: r.dueDate || '—' }),
                            jsx('td', { children: fmtINR(r.baseAmount) }),
                            jsx('td', { children: r.gstAmount ? fmtINR(r.gstAmount) : jsx('span', { className: 'muted', children: '—' }) }),
                            jsx('td', { children: jsx('b', { children: fmtINR(r.totalAmount) }) }),
                            jsx('td', { children: jsx(StatusPill, { kind: r.status === 'Paid' ? 'good' : 'amber', children: r.status }) }),
                            jsx('td', { children: r.paidDate || '—' }),
                            jsx('td', {
                              style: { textAlign: 'right' },
                              children: jsxs('div', {
                                style: { display: 'flex', justifyContent: 'flex-end', gap: 6 },
                                children: [
                                  jsx('button', { type: 'button', className: 'ibtn ibtn--sm ibtn--bare bill-toggle', title: r.status === 'Paid' ? 'Mark pending' : 'Mark paid', 'aria-label': r.status === 'Paid' ? 'Mark pending' : 'Mark paid', onClick: () => setBillRowStatus(r, r.status === 'Paid' ? 'Pending' : 'Paid'), children: jsx(Icon, { name: r.status === 'Paid' ? 'clock' : 'check' }) }),
                                  jsx('button', { type: 'button', className: 'ibtn ibtn--sm ibtn--bare', title: 'Edit billing month', 'aria-label': 'Edit billing month', onClick: () => { setFormErr(''); setBillModal({ id: r.id, month: r.month, baseAmount: r.baseAmount, dueDate: r.dueDate || '', notes: r.notes || '' }); }, children: jsx(Icon, { name: 'edit' }) }),
                                  jsx('button', { type: 'button', className: 'ibtn ibtn--sm ibtn--bare', title: 'Delete billing month', 'aria-label': 'Delete billing month', onClick: () => deleteBillRow(r), children: jsx(Icon, { name: 'trash' }) })
                                ]
                              })
                            })
                          ]
                        }, r.id)
                      )
                    })
                  ]
                })
              })
              ]
            })
            }),
            billing.pager ? jsx('div', { className: 'pager-slot', children: billing.pager }) : null
          ]
        }),

      // TAB: Project Estimation (Per-Project Cost Entry)
      activeTab === 'Estimations' &&
        (() => {
          const estKpis = lists.estimations.kpis || { count: 0, totalEstimatedCost: 0, totalGst: 0, totalEstimation: 0, totalInvoiced: 0, totalRemaining: 0 };
          const hasUnestimatedProjects = projects.some((p) => !takenEstProjIds.has(p.id));
          return jsxs('div', {
            style: { display: 'grid', gap: 20 },
            children: [
              jsx(Card, {
                title: 'Project Estimation Overview',
                sub: 'Quoted project costs across non-monthly deliverables, compared against raised invoices.',
                children: jsxs('div', {
                  className: 'cd-grid',
                  style: { gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' },
                  children: [
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'ESTIMATED COST (BASE)' }), jsx('div', { className: 'cd-value', children: fmtINR(estKpis.totalEstimatedCost || 0) })] }),
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'TOTAL GST' }), jsx('div', { className: 'cd-value', children: fmtINR(estKpis.totalGst || 0) })] }),
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'TOTAL ESTIMATION' }), jsx('div', { className: 'cd-value', children: jsx('b', { children: fmtINR(estKpis.totalEstimation || 0) }) })] }),
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'INVOICED / REMAINING' }), jsxs('div', { className: 'cd-value', children: [jsx('span', { children: fmtINR(estKpis.totalInvoiced || 0) }), jsx('span', { style: { color: 'var(--muted)', fontWeight: 500 }, children: ` / ${fmtINR(estKpis.totalRemaining || 0)}` })] })] })
                  ]
                })
              }),
              withPager(lists.estimations, jsx(Card, {
                flush: true,
                children: jsxs(Fragment, {
                  children: [
                    cdSectionToolbar(
                      'client-est-search',
                      'Search project estimation, notes…',
                      qOf('estimations'),
                      setQOf('estimations'),
                      jsx('button', {
                        type: 'button',
                        id: 'est-add',
                        className: 'btn btn--sm btn--primary',
                        onClick: () => openEstModal(null),
                        children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'Add Estimation'] })
                      })
                    ),
                    jsx('div', {
                      className: 'table-wrap',
                  children: jsxs('table', {
                    className: 'table cd-table',
                    id: 'est-table',
                    children: [
                      jsx('thead', {
                        children: jsxs('tr', {
                          children: [
                            jsx('th', { className: 'col-sno', children: 'S NO' }),
                            jsx('th', { children: 'Project' }),
                            jsx('th', { children: 'Estimated Cost (₹)' }),
                            jsx('th', { children: 'GST' }),
                            jsx('th', { children: 'Total Estimation' }),
                            jsx('th', { children: 'Invoiced' }),
                            jsx('th', { children: 'Remaining' }),
                            jsx('th', { children: 'Notes' }),
                            jsx('th', { style: { textAlign: 'right' }, children: 'Actions' })
                          ]
                        })
                      }),
                      jsx('tbody', {
                        children: __rowsP(
                          lists.estimations,
                          9,
                          'finance',
                          'No project estimations yet',
                          projects.length
                            ? (hasUnestimatedProjects ? 'Click "+ Add Estimation" to enter a quoted cost for a project.' : 'All client projects already have estimation entries.')
                            : 'Add a project under the Projects tab first before creating a project estimation.',
                          (est, __i) => {
                            const rem = Number(est.remainingAmount ?? ((est.totalEstimation || 0) - (est.invoicedAmount || 0)));
                            const overBilled = rem < 0;
                            const settled = rem === 0 && (est.totalEstimation || 0) > 0;
                            return jsxs('tr', {
                              'data-estimation': est.id,
                              'data-project': est.projectId,
                              children: [
                                jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${__i < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: __i + 1 }) }),
                                jsx('td', {
                                  children: jsxs('div', {
                                    children: [
                                      jsx('b', { children: est.projectTitle || 'Untitled Project' }),
                                      est.projectStatus ? jsx('div', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)' }, children: est.projectStatus }) : null
                                    ]
                                  })
                                }),
                                jsx('td', { children: fmtINR(est.estimatedCost || 0) }),
                                jsx('td', {
                                  children: est.gstMode === 'With GST'
                                    ? jsxs('div', { children: [jsx('span', { children: fmtINR(est.gstAmount || 0) }), jsx('div', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)' }, children: `With GST (${est.gstRate || 0}%)` })] })
                                    : jsx('span', { className: 'muted', children: 'Without GST' })
                                }),
                                jsx('td', { children: jsx('b', { className: 'est-total', children: fmtINR(est.totalEstimation || 0) }) }),
                                jsx('td', {
                                  children: jsxs('div', {
                                    children: [
                                      jsx('span', { className: 'est-invoiced', children: fmtINR(est.invoicedAmount || 0) }),
                                      jsx('div', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)' }, children: `${est.invoiceCount || 0} invoice${(est.invoiceCount || 0) === 1 ? '' : 's'}` })
                                    ]
                                  })
                                }),
                                jsx('td', {
                                  children: jsxs('div', {
                                    children: [
                                      jsx('b', {
                                        className: 'est-remaining',
                                        style: { color: overBilled ? 'var(--red, #ef4444)' : settled ? 'var(--green, #10b981)' : 'var(--amber, #f59e0b)' },
                                        children: fmtINR(rem)
                                      }),
                                      overBilled ? jsx('div', { style: { fontSize: 'var(--fs-xs)', color: 'var(--red, #ef4444)' }, children: 'Over estimate' }) : null
                                    ]
                                  })
                                }),
                                jsx('td', { children: jsx('span', { style: { fontSize: 'var(--fs-sm)', color: est.notes ? 'var(--text)' : 'var(--muted)' }, children: est.notes || '—' }) }),
                                jsx('td', { style: { textAlign: 'right' }, children: rowActions(() => openEstModal(est), () => deleteEstimation(est), 'estimation') })
                              ]
                            }, est.id);
                          }
                        )
                      })
                    ]
                  })
                })
                  ]
                })
              }))
            ]
          });
        })(),

      // TAB: Client & Project P/L (Inward vs Expenses vs Project Estimation)
      activeTab === 'Pnl' &&
        (() => {
          const pnlKpis = lists.pnl.kpis || {
            totalEstimation: 0, totalInvoiced: 0, totalInward: 0, totalPending: 0,
            totalExpenses: 0, netProfit: 0, billedNetProfit: 0, marginPct: 0, projectCount: 0, expensesCount: 0
          };
          const netPos = Number(pnlKpis.netProfit || 0) >= 0;
          return jsxs('div', {
            style: { display: 'grid', gap: 20 },
            children: [
              jsx(Card, {
                title: 'Client & Project P/L Summary',
                sub: `Compares inward cash collected (${fmtINR(pnlKpis.totalInward || 0)}), client expenses (${pnlKpis.expensesCount || 0} entries), and quoted project estimations.`,
                children: jsxs('div', {
                  className: 'cd-grid',
                  style: { gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' },
                  children: [
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'PROJECT ESTIMATION' }), jsx('div', { className: 'cd-value', children: fmtINR(pnlKpis.totalEstimation || 0) })] }),
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'TOTAL INVOICED' }), jsx('div', { className: 'cd-value', children: fmtINR(pnlKpis.totalInvoiced || 0) })] }),
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'INWARD RECEIVED' }), jsx('div', { className: 'cd-value', style: { color: 'var(--green, #10b981)', fontWeight: 700 }, children: fmtINR(pnlKpis.totalInward || 0) })] }),
                    jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'CLIENT EXPENSES' }), jsx('div', { className: 'cd-value', style: { color: 'var(--red, #ef4444)', fontWeight: 700 }, children: fmtINR(pnlKpis.totalExpenses || 0) })] }),
                    jsxs('div', {
                      children: [
                        jsx('small', { className: 'cd-label', children: 'NET P/L (INWARD − EXP)' }),
                        jsxs('div', {
                          className: 'cd-value',
                          style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
                          children: [
                            jsx('b', { style: { color: netPos ? 'var(--green, #10b981)' : 'var(--red, #ef4444)' }, children: fmtINR(pnlKpis.netProfit || 0) }),
                            jsx(StatusPill, { kind: netPos ? 'good' : 'warn', children: `${Number(pnlKpis.marginPct || 0)}% margin` })
                          ]
                        }),
                        jsx('div', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)', marginTop: 2 }, children: `Billed P/L: ${fmtINR(pnlKpis.billedNetProfit || 0)}` })
                      ]
                    })
                  ]
                })
              }),
              withPager(lists.pnl, jsx(Card, {
                flush: true,
                children: jsxs(Fragment, {
                  children: [
                    cdSectionToolbar(
                      'client-pnl-search',
                      'Search project or P/L row…',
                      qOf('pnl'),
                      setQOf('pnl')
                    ),
                    jsx('div', {
                      className: 'table-wrap',
                  children: jsxs('table', {
                    className: 'table cd-table',
                    id: 'client-pnl-table',
                    children: [
                      jsx('thead', {
                        children: jsxs('tr', {
                          children: [
                            jsx('th', { className: 'col-sno', children: 'S NO' }),
                            jsx('th', { children: 'Project / Bucket' }),
                            jsx('th', { children: 'Estimation' }),
                            jsx('th', { children: 'Invoiced' }),
                            jsx('th', { children: 'Inward Received' }),
                            jsx('th', { children: 'Balance Due' }),
                            jsx('th', { children: 'Expenses' }),
                            jsx('th', { children: 'Net P/L' }),
                            jsx('th', { style: { textAlign: 'right' }, children: 'Margin' })
                          ]
                        })
                      }),
                      jsx('tbody', {
                        children: __rowsP(lists.pnl, 9, 'finance', 'No project P/L entries yet', 'Add projects, estimations, invoices or client expenses to see live P/L comparison.', (row, __i) => {
                          const rowPos = Number(row.netPnl || 0) >= 0;
                          return jsxs('tr', {
                            'data-pnl-row': row.id,
                            children: [
                              jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${__i < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: __i + 1 }) }),
                              jsx('td', {
                                children: jsxs('div', {
                                  children: [
                                    jsx('b', { children: row.title || 'Untitled' }),
                                    row.sub ? jsx('div', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)' }, children: row.sub }) : null
                                  ]
                                })
                              }),
                              jsx('td', { children: row.estimated > 0 ? fmtINR(row.estimated) : jsx('span', { className: 'muted', children: '—' }) }),
                              jsx('td', { children: fmtINR(row.invoiced || 0) }),
                              jsx('td', { children: jsx('b', { style: { color: 'var(--green, #10b981)' }, children: fmtINR(row.received || 0) }) }),
                              jsx('td', { children: row.pending > 0 ? jsx('span', { style: { color: 'var(--amber, #f59e0b)', fontWeight: 600 }, children: fmtINR(row.pending) }) : jsx('span', { className: 'muted', children: '—' }) }),
                              jsx('td', { children: row.expenses > 0 ? jsx('b', { style: { color: 'var(--red, #ef4444)' }, children: fmtINR(row.expenses) }) : jsx('span', { className: 'muted', children: '—' }) }),
                              jsx('td', { children: jsx('b', { className: 'pnl-net', style: { color: rowPos ? 'var(--green, #10b981)' : 'var(--red, #ef4444)' }, children: fmtINR(row.netPnl || 0) }) }),
                              jsx('td', {
                                style: { textAlign: 'right' },
                                children: jsx(StatusPill, { kind: rowPos ? 'good' : 'warn', children: `${Number(row.marginPct || 0)}%` })
                              })
                            ]
                          }, row.id);
                        })
                      })
                    ]
                  })
                })
                  ]
                })
              }))
            ]
          });
        })(),

      // TAB 9: Contracts & Document Repository
      activeTab === 'Documents' &&
        withPager(lists.documents, jsx(Card, {
          children: jsxs(Fragment, {
            children: [
              cdSectionToolbar(
                'client-doc-search',
                'Search documents, contract, type…',
                qOf('documents'),
                setQOf('documents'),
                jsx('button', {
                  type: 'button', id: 'doc-add', className: 'btn btn--sm btn--primary', onClick: () => openDocModal(null),
                  children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'upload' }), 'Upload Documents / Add Contract'] })
                }),
                false
              ),
              lists.documents.rows.length
            ? jsx('div', {
                className: 'cd-social',
                id: 'doc-grid',
                children: lists.documents.rows.map((doc) => {
                  const v = doc.startDate && doc.endDate ? agreementStats(doc.startDate, doc.endDate) : { valid: false };
                  return jsxs('div', {
                    className: 'cd-soc cd-doc',
                    'data-doc': doc.name,
                    children: [
                      jsxs('div', { className: 'cd-soc__top', children: [jsx('span', { className: 'cd-soc__ico', children: jsx(Icon, { name: 'note' }) }), jsx('span', { className: 'cd-doc__type', children: `${doc.category || 'Other'} · ${doc.type || 'PDF'}` })] }),
                      jsx('b', { className: 'cd-soc__name', children: doc.name }),
                      jsxs('div', { className: 'cd-doc__meta', children: [jsx('span', { children: `Uploaded ${doc.uploadedAt || '—'}` }), jsx('span', { className: 'cd-doc__dot' }), jsx('span', { children: doc.size || '—' })] }),
                      doc.startDate || doc.endDate
                        ? jsxs('div', { className: 'cd-doc__meta', style: { flexWrap: 'wrap' }, children: [jsx('span', { children: `${doc.startDate || '—'} → ${doc.endDate || '—'}` }), v.valid ? jsx(StatusPill, { kind: agreementTone(v.state), children: v.state === 'Expired' ? 'Expired' : v.state === 'Upcoming' ? `Starts in ${v.daysToStart}d` : `${v.remaining}d left` }) : null] })
                        : null,
                      doc.notes ? jsx('div', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)' }, children: doc.notes }) : null,
                      jsxs('div', {
                        style: { display: 'flex', gap: 6, marginTop: 4 },
                        children: [
                          jsxs('button', { type: 'button', className: 'cd-soc__cta doc-download', style: { flex: 1 }, onClick: () => downloadDoc(doc), children: [jsx(Icon, { name: 'download' }), 'Download'] }),
                          jsx('button', { type: 'button', className: 'ibtn ibtn--sm ibtn--bare doc-edit', title: 'Edit Contract', 'aria-label': 'Edit Contract', onClick: () => openDocModal(doc), children: jsx(Icon, { name: 'edit' }) }),
                          jsx('button', { type: 'button', className: 'ibtn ibtn--sm ibtn--bare doc-delete', title: 'Delete Contract', 'aria-label': 'Delete Contract', onClick: () => deleteDoc(doc), children: jsx(Icon, { name: 'trash' }) })
                        ]
                      })
                    ]
                  }, doc.id);
                })
              })
            : jsx(EmptyState, { icon: 'note', title: 'No legal documents uploaded', text: 'Upload signed MSAs, Statements of Work, and Letter of Undertakings.' })
            ]
          })
        })),

      // MODAL: Edit Profile
      showEditProfileModal &&
        jsx('div', {
          className: 'scrim',
          style: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000 },
          onClick: () => setShowEditProfileModal(false),
          children: jsxs('div', {
            className: 'card',
            style: { width: '100%', maxWidth: 580, padding: 24, margin: 20 },
            onClick: (e) => e.stopPropagation(),
            children: [
              jsxs('header', {
                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
                children: [
                  jsx('h2', { style: { fontSize: 'var(--fs-xl)', fontWeight: 700 }, children: 'Edit Corporate Profile' }),
                  jsx('button', { type: 'button', className: 'ibtn ibtn--bare', onClick: () => setShowEditProfileModal(false), children: jsx(Icon, { name: 'x' }) })
                ]
              }),
              jsxs('form', {
                onSubmit: handleUpdateProfile,
                children: [
                  jsxs('div', {
                    className: 'form-grid',
                    children: [
                      jsxs('label', {
                        className: 'field span-2',
                        children: [
                          jsx('span', { children: 'Company Legal Name' }),
                          jsx('input', { className: 'input', value: editForm.company || '', onChange: (e) => setEditForm({ ...editForm, company: e.target.value }) })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Primary Contact' }),
                          jsx('input', { className: 'input', value: editForm.name || '', onChange: (e) => setEditForm({ ...editForm, name: e.target.value }) })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Official Email' }),
                          jsx('input', { className: 'input', value: editForm.email || '', onChange: (e) => setEditForm({ ...editForm, email: e.target.value }) })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Hotline / Phone' }),
                          jsx('input', { className: 'input', value: editForm.phone || '', onChange: (e) => setEditForm({ ...editForm, phone: e.target.value }) })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Statutory GSTIN' }),
                          jsx('input', { className: 'input', value: editForm.gstNumber || '', onChange: (e) => setEditForm({ ...editForm, gstNumber: e.target.value.toUpperCase() }) })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field span-2',
                        children: [
                          jsx('span', { children: 'HQ Street Address' }),
                          jsx('textarea', { className: 'input', rows: 2, value: editForm.address || '', onChange: (e) => setEditForm({ ...editForm, address: e.target.value }) })
                        ]
                      })
                    ]
                  }),
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 },
                    children: [
                      jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setShowEditProfileModal(false), children: 'Cancel' }),
                      jsx('button', { type: 'submit', className: 'btn btn--primary', children: 'Save Changes' })
                    ]
                  })
                ]
              })
            ]
          })
        }),

      // MODAL: Add Social Channel
      showAddSocModal &&
        jsx('div', {
          className: 'scrim',
          style: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000 },
          onClick: () => setShowAddSocModal(false),
          children: jsxs('div', {
            className: 'card',
            style: { width: '100%', maxWidth: 480, padding: 24, margin: 20 },
            onClick: (e) => e.stopPropagation(),
            children: [
              jsx('h2', { style: { fontSize: 'var(--fs-xl)', fontWeight: 700, marginBottom: 14 }, children: 'Add Social Channel' }),
              jsxs('form', {
                onSubmit: handleAddSocial,
                children: [
                  jsxs('div', {
                    className: 'form-grid',
                    children: [
                      jsxs('label', {
                        className: 'field span-2',
                        children: [
                          jsx('span', { children: 'Platform / Channel Name *' }),
                          jsx('input', { className: 'input', required: true, value: newSocName, onChange: (e) => setNewSocName(e.target.value), placeholder: 'e.g. LinkedIn Corporate or YouTube' })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Handle / Display' }),
                          jsx('input', { className: 'input', value: newSocHandle, onChange: (e) => setNewSocHandle(e.target.value), placeholder: '@handle or domain' })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Accent Theme' }),
                          jsxs('select', {
                            className: 'select',
                            value: newSocTone,
                            onChange: (e) => setNewSocTone(e.target.value),
                            children: [
                              jsx('option', { value: 'blue', children: 'Blue (Corporate)' }),
                              jsx('option', { value: 'ink', children: 'Ink (Dark / X)' }),
                              jsx('option', { value: 'violet', children: 'Violet (Developer)' }),
                              jsx('option', { value: 'amber', children: 'Amber (Media / Video)' })
                            ]
                          })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field span-2',
                        children: [
                          jsx('span', { children: 'Destination URL' }),
                          jsx('input', { className: 'input', value: newSocHref, onChange: (e) => setNewSocHref(e.target.value), placeholder: 'https://...' })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field span-2',
                        children: [
                          jsx('span', { children: 'Description' }),
                          jsx('input', { className: 'input', value: newSocDesc, onChange: (e) => setNewSocDesc(e.target.value), placeholder: 'Channel purpose or feed details' })
                        ]
                      })
                    ]
                  }),
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 },
                    children: [
                      jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setShowAddSocModal(false), children: 'Cancel' }),
                      jsx('button', { type: 'submit', className: 'btn btn--primary', children: 'Add Channel' })
                    ]
                  })
                ]
              })
            ]
          })
        }),

      // MODAL: Add Credential
      showAddCredModal &&
        jsx('div', {
          className: 'scrim',
          style: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000 },
          onClick: () => setShowAddCredModal(false),
          children: jsxs('div', {
            className: 'card',
            style: { width: '100%', maxWidth: 520, padding: 24, margin: 20 },
            onClick: (e) => e.stopPropagation(),
            children: [
              jsx('h2', { style: { fontSize: 'var(--fs-xl)', fontWeight: 700, marginBottom: 14 }, children: editCredId ? 'Edit Login Credential' : 'Add Login Credential' }),
              jsxs('form', {
                onSubmit: handleAddCredential,
                children: [
                  jsxs('div', {
                    className: 'form-grid',
                    children: [
                      jsxs('label', {
                        className: 'field span-2',
                        children: [
                          jsx('span', { children: 'Service Type' }),
                          jsxs('select', {
                            className: 'select',
                            'data-service-type-id': newCredServiceTypeId || '',
                            value: newCredServiceTypeId || (newCredType ? '__legacy:' + newCredType : ''),
                            onChange: (e) => {
                              const v = e.target.value;
                              if (v.startsWith('__legacy:')) {
                                setNewCredServiceTypeId('');
                                setNewCredType(v.slice(9));
                              } else {
                                const picked = serviceTypes.find((t) => String(t._id) === String(v));
                                setNewCredServiceTypeId(v);
                                setNewCredType(picked ? picked.name : '');
                              }
                            },
                            children: [
                              jsx('option', { value: '', children: 'Select service type...' }, '__empty'),
                              ...(newCredType && !newCredServiceTypeId && !serviceTypes.some((t) => String(t.name || '').toLowerCase() === String(newCredType).toLowerCase())
                                ? [jsx('option', { value: '__legacy:' + newCredType, children: newCredType + ' (inactive)' }, '__cur')]
                                : []),
                              ...serviceTypes.map((t) => jsx('option', { value: String(t._id), children: t.name }, t._id))
                            ]
                          })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field span-2',
                        children: [
                          jsx('span', { children: 'Host / Login URL' }),
                          jsx('input', { className: 'input', value: newCredUrl, onChange: (e) => setNewCredUrl(e.target.value), placeholder: 'https://console.aws.amazon.com' })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: 'Username / Key ID *' }),
                          jsx('input', { className: 'input', required: true, value: newCredUser, onChange: (e) => setNewCredUser(e.target.value), placeholder: 'admin' })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { children: editCredId ? 'Password (leave blank to keep)' : 'Password *' }),
                          jsx('input', { className: 'input', type: 'password', required: !editCredId, value: newCredPass, onChange: (e) => setNewCredPass(e.target.value), placeholder: 'SecretKey123!' })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field span-2',
                        children: [
                          jsx('span', { children: 'Security Notes' }),
                          jsx('input', { className: 'input', value: newCredNotes, onChange: (e) => setNewCredNotes(e.target.value), placeholder: 'Restricted VPC subnet access only' })
                        ]
                      })
                    ]
                  }),
                  jsxs('div', {
                    style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 },
                    children: [
                      jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setShowAddCredModal(false), children: 'Cancel' }),
                      jsx('button', { type: 'submit', className: 'btn btn--primary', children: editCredId ? 'Save Changes' : 'Save Login' })
                    ]
                  })
                ]
              })
            ]
          })
        }),

      // MODAL: Project (add / edit)
      projModal &&
        jsx(ModalShell, {
          title: projModal.id ? 'Edit Project' : 'Add Project',
          sub: 'Milestones, schedule and optional website details. Progress is calculated from milestones.',
          onClose: () => setProjModal(null),
          width: 580,
          children: jsxs('form', {
            onSubmit: saveProject, id: 'proj-form', noValidate: true,
            children: [
              jsxs('div', {
                className: 'form-grid',
                children: [
                  field('Project Title *', jsx('input', { className: 'input', id: 'proj-title', value: projModal.title, onChange: (e) => setProjModal({ ...projModal, title: e.target.value }) }), true),
                  field('Description', jsx('input', { className: 'input', id: 'proj-desc', value: projModal.description, onChange: (e) => setProjModal({ ...projModal, description: e.target.value }) }), true),
                  field('Lead Engineer', staffList.length
                    ? jsxs('select', {
                        className: 'select',
                        id: 'proj-lead',
                        'data-lead-engineer-id': projModal.leadEngineerId || '',
                        value: projModal.leadEngineerId || (projModal.leadEngineer ? '__legacy:' + projModal.leadEngineer : ''),
                        onChange: (e) => {
                          const v = e.target.value;
                          if (v.startsWith('__legacy:')) {
                            setProjModal({ ...projModal, leadEngineerId: '', leadEngineer: v.slice(9) });
                          } else {
                            const picked = staffList.find((s) => String(s._id) === String(v));
                            setProjModal({ ...projModal, leadEngineerId: v, leadEngineer: picked ? picked.name : '' });
                          }
                        },
                        children: [
                          jsx('option', { value: '', children: 'Select lead engineer...' }, '__empty'),
                          ...(projModal.leadEngineer && !projModal.leadEngineerId && !staffList.some((s) => String(s.name || '').toLowerCase() === String(projModal.leadEngineer).toLowerCase())
                            ? [jsx('option', { value: '__legacy:' + projModal.leadEngineer, children: projModal.leadEngineer }, '__cur_le')]
                            : []),
                          ...staffList.map((s) => jsx('option', { value: String(s._id), children: s.role ? `${s.name} (${s.role})` : s.name }, s._id))
                        ]
                      })
                    : jsx('input', { className: 'input', id: 'proj-lead', value: projModal.leadEngineer, onChange: (e) => setProjModal({ ...projModal, leadEngineer: e.target.value }) })),
                  field('Status', jsxs('select', { className: 'select', id: 'proj-status', value: projModal.status, onChange: (e) => setProjModal({ ...projModal, status: e.target.value }), children: ['Planning', 'In Progress', 'On Hold', 'Completed'].map((s) => jsx('option', { value: s, children: s }, s)) })),
                  field('Total Milestones', jsx('input', { className: 'input', id: 'proj-total', type: 'number', min: 1, value: projModal.totalMilestones, onChange: (e) => setProjModal({ ...projModal, totalMilestones: e.target.value }) })),
                  field('Completed Milestones', jsx('input', { className: 'input', id: 'proj-done', type: 'number', min: 0, value: projModal.milestonesCompleted, onChange: (e) => setProjModal({ ...projModal, milestonesCompleted: e.target.value }) })),
                  field('Start Date', jsx('input', { className: 'input', id: 'proj-start', type: 'date', value: projModal.startDate, onChange: (e) => setProjModal({ ...projModal, startDate: e.target.value }) })),
                  field('Target Date', jsx('input', { className: 'input', id: 'proj-target', type: 'date', min: projModal.startDate || undefined, value: projModal.targetDate, onChange: (e) => setProjModal({ ...projModal, targetDate: e.target.value }) })),
                  field('Completion Timeline Stages', jsx('div', {
                    id: 'proj-stages', className: 'stage-picker',
                    children: stageOptionsFor(projModal).length
                      ? stageOptionsFor(projModal).map((a) => jsxs('label', { className: 'stage-picker__opt' + (projModal.stageIds.includes(a._id) ? ' is-on' : ''), children: [jsx('input', { type: 'checkbox', 'data-stage-id': a._id, checked: projModal.stageIds.includes(a._id), onChange: () => toggleStage(a._id) }), jsx('span', { children: a.name })] }, a._id))
                      : jsx('span', { style: { color: 'var(--muted)', fontSize: 'var(--fs-sm)' }, children: 'No active stages — add some under Clients → Project Stages.' })
                  }), true),
                  jsx('div', {
                    style: { gridColumn: '1 / -1', borderTop: '1px solid var(--line)', paddingTop: 12, marginTop: 4 },
                    children: jsxs('div', {
                      children: [
                        jsx('b', { style: { fontSize: 'var(--fs-sm)', display: 'block' }, children: 'Website / Domain Details (Optional)' }),
                        jsx('small', { style: { color: 'var(--muted)' }, children: 'Attach domain, website status, hosting provider and expire date to this project.' })
                      ]
                    })
                  }),
                  field('Domain / FQDN', jsx('input', { className: 'input', id: 'proj-web-domain', placeholder: 'e.g. api.domain.com', value: projModal.domain || '', onChange: (e) => setProjModal({ ...projModal, domain: e.target.value }) })),
                  field('Website Status', jsxs('select', { className: 'select', id: 'proj-web-status', value: projModal.websiteStatus || 'Live', onChange: (e) => setProjModal({ ...projModal, websiteStatus: e.target.value }), children: ['Live', 'Staging', 'Development', 'Maintenance'].map((s) => jsx('option', { value: s, children: s }, s)) })),
                  field('Hosting Provider', jsx('input', { className: 'input', id: 'proj-web-hosting', placeholder: 'e.g. AWS Mumbai', value: projModal.hostingProvider || '', onChange: (e) => setProjModal({ ...projModal, hostingProvider: e.target.value }) })),
                  field('Domain Expire Date', jsx('input', { className: 'input', id: 'proj-web-expiry', type: 'date', value: projModal.domainExpiry || '', onChange: (e) => setProjModal({ ...projModal, domainExpiry: e.target.value }) }))
                ]
              }),
              formErr ? jsx('div', { id: 'form-error', style: { color: 'var(--red, #ef4444)', fontSize: 'var(--fs-sm)', marginTop: 10 }, children: formErr }) : null,
              jsxs('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }, children: [jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setProjModal(null), children: 'Cancel' }), jsx('button', { type: 'submit', id: 'proj-save', className: 'btn btn--primary', children: projModal.id ? 'Save Changes' : 'Create Project' })] })
            ]
          })
        }),

      // MODAL: Project Complaint (add / edit)
      cmpModal &&
        jsx(ModalShell, {
          title: cmpModal.id ? `Edit Complaint ${cmpModal.complaintNo || ''}` : 'Log Project Complaint',
          sub: 'Track client issues against a specific project with priority, status and image attachments.',
          onClose: () => setCmpModal(null),
          width: 580,
          children: jsxs('form', {
            onSubmit: saveComplaint,
            id: 'cmp-form',
            noValidate: true,
            children: [
              jsxs('div', {
                className: 'form-grid',
                children: [
                  jsxs('div', {
                    className: 'field span-2',
                    children: [
                      jsx('span', { children: 'Project *' }),
                      jsxs('select', {
                        className: 'select',
                        id: 'cmp-project',
                        value: cmpModal.projectId,
                        onChange: (e) => { setFormErr(''); setCmpModal({ ...cmpModal, projectId: e.target.value }); },
                        children: [
                          jsx('option', { value: '', children: projects.length ? 'Select project...' : 'No projects available — add one under Projects first' }, '__empty'),
                          ...projects.map((p) => jsx('option', { value: p.id, children: p.title }, p.id))
                        ]
                      }),
                      cmpModal.projectId
                        ? (() => {
                            const selP = projects.find((p) => p.id === cmpModal.projectId);
                            const eng = selP && selP.leadEngineer;
                            return jsx('small', {
                              id: 'cmp-auto-assignee',
                              style: { color: eng ? 'var(--primary)' : 'var(--muted)', marginTop: 4, display: 'block', fontWeight: eng ? 600 : 400 },
                              children: eng ? `Assigned To (from Project Lead Engineer): ${eng}` : 'Assigned To: No Lead Engineer set on this project'
                            });
                          })()
                        : null
                    ]
                  }),
                  field('Complaint Subject *', jsx('input', {
                    className: 'input',
                    id: 'cmp-subject',
                    placeholder: 'e.g. Login page SSL timeout on staging',
                    value: cmpModal.subject,
                    onChange: (e) => { setFormErr(''); setCmpModal({ ...cmpModal, subject: e.target.value }); }
                  }), true),
                  field('Priority', jsxs('select', {
                    className: 'select',
                    id: 'cmp-priority',
                    value: cmpModal.priority,
                    onChange: (e) => setCmpModal({ ...cmpModal, priority: e.target.value }),
                    children: ['Low', 'Medium', 'High', 'Urgent'].map((p) => jsx('option', { value: p, children: p }, p))
                  })),
                  field('Status', jsxs('select', {
                    className: 'select',
                    id: 'cmp-status',
                    value: cmpModal.status,
                    onChange: (e) => setCmpModal({ ...cmpModal, status: e.target.value }),
                    children: ['Open', 'In Progress', 'Resolved', 'Closed'].map((s) => jsx('option', { value: s, children: s }, s))
                  })),
                  field('Reported Date', jsx('input', {
                    className: 'input',
                    id: 'cmp-reported',
                    type: 'date',
                    value: cmpModal.reportedDate,
                    onChange: (e) => setCmpModal({ ...cmpModal, reportedDate: e.target.value })
                  })),
                  field('Resolved Date', jsx('input', {
                    className: 'input',
                    id: 'cmp-resolved',
                    type: 'date',
                    min: cmpModal.reportedDate || undefined,
                    value: cmpModal.resolvedDate,
                    onChange: (e) => setCmpModal({ ...cmpModal, resolvedDate: e.target.value })
                  })),
                  jsxs('div', {
                    className: 'field span-2',
                    children: [
                      jsx('span', { children: 'Images (Multiple Upload)' }),
                      jsxs('div', {
                        style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
                        children: [
                          jsxs('label', {
                            className: 'btn btn--sm btn--primary',
                            style: { cursor: 'pointer' },
                            children: [
                              jsxs('span', {
                                style: { display: 'flex', alignItems: 'center', gap: 6 },
                                children: [
                                  jsx(Icon, { name: 'upload' }),
                                  (cmpModal.images || []).length ? '+ Add More Images' : 'Choose Images (Multiple)'
                                ]
                              }),
                              jsx('input', {
                                id: 'cmp-images',
                                type: 'file',
                                accept: 'image/*',
                                multiple: true,
                                style: { display: 'none' },
                                onChange: onCmpImages
                              })
                            ]
                          }),
                          jsx('small', {
                            style: { color: 'var(--muted)' },
                            children: `${(cmpModal.images || []).length} / 10 selected · Max 5 MB each`
                          })
                        ]
                      }),
                      (cmpModal.images || []).length > 0
                        ? jsx('div', {
                            id: 'cmp-images-preview',
                            style: { display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 },
                            children: (cmpModal.images || []).map((im) =>
                              jsxs('div', {
                                className: 'cmp-img-thumb',
                                style: { position: 'relative', width: 64, height: 64, borderRadius: 8, border: '1px solid var(--line)', overflow: 'hidden', background: 'var(--well)' },
                                title: im.name || 'Uploaded image',
                                children: [
                                  jsx('img', { src: im.data, alt: im.name || 'complaint preview', style: { width: '100%', height: '100%', objectFit: 'cover', display: 'block', cursor: 'pointer' }, onClick: () => setCmpImgPreview({ name: im.name, data: im.data }) }),
                                  jsx('button', {
                                    type: 'button',
                                    'aria-label': `Remove ${im.name || 'image'}`,
                                    title: 'Remove image',
                                    onClick: () => removeCmpImage(im.id),
                                    style: { position: 'absolute', top: 2, right: 2, zIndex: 2, width: 18, height: 18, borderRadius: '50%', border: 'none', background: 'rgba(17,24,39,0.82)', color: '#fff', fontSize: 12, lineHeight: '1', display: 'grid', placeItems: 'center', cursor: 'pointer', padding: 0 },
                                    children: '×'
                                  })
                                ]
                              }, im.id || im.name)
                            )
                          })
                        : null
                    ]
                  }),
                  field('Resolution Notes', jsx('textarea', {
                    className: 'input',
                    id: 'cmp-res-notes',
                    rows: 2,
                    placeholder: 'Fix applied or root cause notes…',
                    value: cmpModal.resolutionNotes,
                    onChange: (e) => setCmpModal({ ...cmpModal, resolutionNotes: e.target.value })
                  }), true)
                ]
              }),
              formErr ? jsx('div', { id: 'form-error', style: { color: 'var(--red, #ef4444)', fontSize: 'var(--fs-sm)', marginTop: 10 }, children: formErr }) : null,
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
                children: [
                  jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setCmpModal(null), children: 'Cancel' }),
                  jsx('button', { type: 'submit', id: 'cmp-save', className: 'btn btn--primary', children: cmpModal.id ? 'Save Changes' : 'Log Complaint' })
                ]
              })
            ]
          })
        }),

      cmpImgPreview &&
        jsx(ModalShell, {
          title: cmpImgPreview.name || 'Complaint Image',
          onClose: () => setCmpImgPreview(null),
          width: 680,
          children: jsxs('div', {
            style: { textAlign: 'center' },
            children: [
              jsx('img', { src: cmpImgPreview.data, alt: cmpImgPreview.name || 'Complaint attachment', style: { maxWidth: '100%', maxHeight: '70vh', borderRadius: 10, border: '1px solid var(--line)' } }),
              jsx('div', {
                style: { display: 'flex', justifyContent: 'flex-end', marginTop: 14 },
                children: jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setCmpImgPreview(null), children: 'Close' })
              })
            ]
          })
        }),

      // MODAL: Project Estimation (add / edit)
      estModal &&
        (() => {
          const estBase = Math.round((Number(estModal.estimatedCost) || 0) * 100) / 100;
          const estGst = estModal.gstMode === 'With GST' ? Math.round((estBase * (Number(estModal.gstRate) || 0)) / 100 * 100) / 100 : 0;
          const estTot = Math.round((estBase + estGst) * 100) / 100;
          return jsx(ModalShell, {
            title: estModal.id ? 'Edit Project Estimation' : 'Add Project Estimation',
            sub: 'One cost estimation entry per project with optional GST.',
            onClose: () => setEstModal(null),
            width: 540,
            children: jsxs('form', {
              onSubmit: saveEstimation,
              id: 'est-form',
              noValidate: true,
              children: [
                jsxs('div', {
                  className: 'form-grid',
                  children: [
                    field('Project *', jsxs('select', {
                      className: 'select',
                      id: 'est-project',
                      value: estModal.projectId,
                      onChange: (e) => setEstModal({ ...estModal, projectId: e.target.value }),
                      children: [
                        jsx('option', { value: '', children: projects.length ? 'Select project...' : 'No projects available — add one under Projects first' }, '__empty'),
                        ...projects.map((p) => {
                          const takenOther = takenEstProjIds.has(p.id) && p.id !== estModal.projectId;
                          return jsx('option', { value: p.id, disabled: takenOther, children: takenOther ? `${p.title} (Already estimated)` : p.title }, p.id);
                        })
                      ]
                    }), true),
                    field('Estimated Cost (₹) *', jsx('input', {
                      className: 'input',
                      id: 'est-cost',
                      type: 'number',
                      min: 0,
                      placeholder: 'e.g. 50000',
                      value: estModal.estimatedCost,
                      onChange: (e) => setEstModal({ ...estModal, estimatedCost: e.target.value })
                    })),
                    field('GST', jsxs('select', {
                      className: 'select',
                      id: 'est-gst-mode',
                      value: estModal.gstMode,
                      onChange: (e) => setEstModal({ ...estModal, gstMode: e.target.value }),
                      children: [
                        jsx('option', { value: 'Without GST', children: 'Without GST' }),
                        jsx('option', { value: 'With GST', children: 'With GST (added on top)' })
                      ]
                    })),
                    estModal.gstMode === 'With GST'
                      ? field('GST Rate (%)', jsx('input', {
                          className: 'input',
                          id: 'est-gst-rate',
                          type: 'number',
                          min: 0,
                          max: 100,
                          value: estModal.gstRate,
                          onChange: (e) => setEstModal({ ...estModal, gstRate: e.target.value })
                        }))
                      : null,
                    field('Notes', jsx('textarea', {
                      className: 'input',
                      id: 'est-notes',
                      rows: 2,
                      placeholder: 'Scope summary, payment terms or quotation note…',
                      value: estModal.notes,
                      onChange: (e) => setEstModal({ ...estModal, notes: e.target.value })
                    }), true),
                    jsxs('div', {
                      id: 'est-preview',
                      className: 'cd-grid',
                      style: { gridColumn: '1 / -1', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' },
                      children: [
                        jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'ESTIMATED COST' }), jsx('div', { className: 'cd-value', children: fmtINR(estBase) })] }),
                        jsxs('div', { children: [jsx('small', { className: 'cd-label', children: estModal.gstMode === 'With GST' ? `GST @ ${estModal.gstRate || 0}%` : 'GST' }), jsx('div', { className: 'cd-value', children: estModal.gstMode === 'With GST' ? fmtINR(estGst) : 'Not applied' })] }),
                        jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'TOTAL ESTIMATION' }), jsx('div', { className: 'cd-value', children: jsx('b', { children: fmtINR(estTot) }) })] })
                      ]
                    })
                  ]
                }),
                formErr ? jsx('div', { id: 'form-error', style: { color: 'var(--red, #ef4444)', fontSize: 'var(--fs-sm)', marginTop: 10 }, children: formErr }) : null,
                jsxs('div', {
                  style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
                  children: [
                    jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setEstModal(null), children: 'Cancel' }),
                    jsx('button', { type: 'submit', id: 'est-save', className: 'btn btn--primary', children: estModal.id ? 'Save Changes' : 'Save Estimation' })
                  ]
                })
              ]
            })
          });
        })(),

      // MODAL: Document (add / edit)
      docModal &&
        jsx(ModalShell, {
          title: docModal.id ? 'Edit Document' : ((docModal.files && docModal.files.length > 1) ? `Upload ${docModal.files.length} Documents` : 'Upload Document'),
          sub: 'Attach client agreements, identity proofs, and verification files (PDF, image, or any format).',
          onClose: () => setDocModal(null),
          width: (docModal.files && docModal.files.length > 1) ? 660 : 560,
          children: jsxs('form', {
            onSubmit: saveDoc, id: 'doc-form', noValidate: true,
            children: [
              jsxs('div', {
                className: 'form-grid',
                children: [
                  (docModal.files && docModal.files.length > 1)
                    ? null
                    : field('Document Name *', jsx('input', {
                        className: 'input',
                        id: 'doc-name',
                        placeholder: 'e.g. GST Certificate / Incorporation / ID Proof',
                        value: (docModal.files && docModal.files.length === 1) ? (docModal.files[0].name || '') : (docModal.name || ''),
                        onChange: (e) => {
                          const v = e.target.value;
                          setDocModal((m) => {
                            const updatedFiles = (m.files && m.files.length === 1) ? [{ ...m.files[0], name: v }] : (m.files || []);
                            return { ...m, name: v, files: updatedFiles };
                          });
                        }
                      }), true),
                  field('Category', jsxs('select', {
                    className: 'select',
                    id: 'doc-category',
                    value: docModal.category,
                    onChange: (e) => setDocModal({ ...docModal, category: e.target.value }),
                    children: ['Other', 'MSA', 'SOW', 'NDA', 'LOU'].map((s) => jsx('option', { value: s, children: s }, s))
                  })),
                  field(
                    docModal.id ? 'Upload Document' : 'Upload Document(s) (Multiple Files Supported)',
                    jsxs('div', {
                      style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
                      children: [
                        jsxs('label', {
                          className: 'btn btn--sm btn--primary',
                          style: { cursor: 'pointer' },
                          children: [
                            jsxs('span', {
                              style: { display: 'flex', alignItems: 'center', gap: 6 },
                              children: [
                                jsx(Icon, { name: 'upload' }),
                                docModal.id
                                  ? (docModal.fileName || docModal.hadData ? 'Replace File' : 'Choose File')
                                  : (docModal.files && docModal.files.length > 0 ? '+ Add More Files' : 'Choose Files (Multiple)')
                              ]
                            }),
                            jsx('input', {
                              type: 'file',
                              id: 'doc-file',
                              multiple: !docModal.id,
                              accept: '*/*',
                              onChange: onDocFiles,
                              style: { display: 'none' }
                            })
                          ]
                        }),
                        jsx('span', {
                          id: 'doc-file-name',
                          style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)', wordBreak: 'break-all' },
                          children: docModal.files && docModal.files.length > 1
                            ? `${docModal.files.length} document files selected`
                            : (docModal.files && docModal.files.length === 1
                                ? docModal.files[0].fileName
                                : (docModal.fileName || (docModal.hadData ? 'Existing file attached' : 'No file chosen')))
                        })
                      ]
                    })
                  ),
                  field('Start Date', jsx('input', { className: 'input', id: 'doc-start', type: 'date', value: docModal.startDate, onChange: (e) => setDocModal({ ...docModal, startDate: e.target.value }) })),
                  field('End Date', jsx('input', { className: 'input', id: 'doc-end', type: 'date', min: docModal.startDate || undefined, value: docModal.endDate, onChange: (e) => setDocModal({ ...docModal, endDate: e.target.value }) })),
                  field('Notes', jsx('input', { className: 'input', id: 'doc-notes', placeholder: 'Optional remarks or document reference', value: docModal.notes, onChange: (e) => setDocModal({ ...docModal, notes: e.target.value }) }), true),

                  (docModal.files && docModal.files.length > 1)
                    ? jsxs('div', {
                        className: 'form-full doc-files-array-container',
                        style: {
                          gridColumn: '1 / -1',
                          marginTop: 10,
                          padding: '12px 14px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          borderRadius: 8,
                          border: '1px solid var(--border)'
                        },
                        children: [
                          jsxs('div', {
                            style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
                            children: [
                              jsx('b', { style: { fontSize: 'var(--fs-sm)', display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'note' }), `Documents Array (${docModal.files.length} Files)`] }),
                              jsx('span', { style: { fontSize: 'var(--fs-xs)', color: 'var(--muted)' }, children: 'Specify Name for each document' })
                            ]
                          }),
                          jsx('input', { type: 'hidden', id: 'doc-name', value: docModal.files[0]?.name || docModal.name || '' }),
                          jsxs('div', {
                            style: { display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 240, overflowY: 'auto' },
                            children: docModal.files.map((f, idx) =>
                              jsxs('div', {
                                key: f.key,
                                className: 'doc-file-item',
                                style: {
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 10,
                                  padding: '8px 10px',
                                  background: 'var(--surface, rgba(255, 255, 255, 0.04))',
                                  borderRadius: 6,
                                  border: '1px solid var(--border)'
                                },
                                children: [
                                  jsx('span', { className: 'badge badge--neutral', style: { minWidth: 26, textAlign: 'center', fontWeight: 600 }, children: `#${idx + 1}` }),
                                  jsxs('div', {
                                    style: { flex: 1, minWidth: 0 },
                                    children: [
                                      jsx('input', {
                                        className: 'input input--sm doc-array-name-input',
                                        id: `doc-name-${idx}`,
                                        placeholder: `Document #${idx + 1} Name *`,
                                        value: f.name,
                                        onChange: (e) => updateDocFileItem(f.key, 'name', e.target.value),
                                        style: { width: '100%', marginBottom: 3, fontWeight: 500 }
                                      }),
                                      jsxs('div', {
                                        style: { fontSize: '11px', color: 'var(--muted)', display: 'flex', gap: 8, alignItems: 'center' },
                                        children: [
                                          jsx('span', { style: { color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, children: f.fileName }),
                                          jsx('span', { children: `• ${f.size}` }),
                                          jsx('span', { className: 'badge badge--neutral', style: { fontSize: 10, padding: '1px 5px' }, children: f.type || 'FILE' })
                                        ]
                                      })
                                    ]
                                  }),
                                  jsx('button', {
                                    type: 'button',
                                    className: 'ibtn ibtn--sm ibtn--bare',
                                    title: 'Remove document from array',
                                    onClick: () => removeDocFileItem(f.key),
                                    children: jsx(Icon, { name: 'trash' })
                                  })
                                ]
                              }, f.key)
                            )
                          })
                        ]
                      })
                    : null
                ]
              }),
              formErr ? jsx('div', { id: 'form-error', style: { color: 'var(--red, #ef4444)', fontSize: 'var(--fs-sm)', marginTop: 10 }, children: formErr }) : null,
              jsxs('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }, children: [
                jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setDocModal(null), children: 'Cancel' }),
                jsx('button', { type: 'submit', id: 'doc-save', className: 'btn btn--primary', children: docModal.id ? 'Save Changes' : ((docModal.files && docModal.files.length > 1) ? `Upload ${docModal.files.length} Documents` : 'Upload Document') })
              ] })
            ]
          })
        }),

      // MODAL: Billing month (add / edit)
      billModal &&
        jsx(ModalShell, {
          title: billModal.id ? 'Edit Billing Month' : 'Add Billing Month',
          sub: 'GST is calculated from the saved billing setup.',
          onClose: () => setBillModal(null),
          width: 460,
          children: jsxs('form', {
            onSubmit: saveBillRow, id: 'bill-row-form', noValidate: true,
            children: [
              jsxs('div', {
                className: 'form-grid',
                children: [
                  field('Month', jsx('input', { className: 'input', id: 'bill-row-month', type: 'month', value: billModal.month, disabled: !!billModal.id, onChange: (e) => setBillModal({ ...billModal, month: e.target.value }) })),
                  field('Amount (₹)', jsx('input', { className: 'input', id: 'bill-row-amount', type: 'number', min: 0, value: billModal.baseAmount, onChange: (e) => setBillModal({ ...billModal, baseAmount: e.target.value }) })),
                  field('Due Date', jsx('input', { className: 'input', id: 'bill-row-due', type: 'date', value: billModal.dueDate, onChange: (e) => setBillModal({ ...billModal, dueDate: e.target.value }) })),
                  field('Notes', jsx('input', { className: 'input', id: 'bill-row-notes', value: billModal.notes, onChange: (e) => setBillModal({ ...billModal, notes: e.target.value }) }))
                ]
              }),
              formErr ? jsx('div', { id: 'form-error', style: { color: 'var(--red, #ef4444)', fontSize: 'var(--fs-sm)', marginTop: 10 }, children: formErr }) : null,
              jsxs('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }, children: [jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setBillModal(null), children: 'Cancel' }), jsx('button', { type: 'submit', id: 'bill-row-save', className: 'btn btn--primary', children: billModal.id ? 'Save Changes' : 'Add Month' })] })
            ]
          })
        }),

      // MODAL: Project completion timeline (stage setup)
      timelineProject &&
        jsx(ModalShell, {
          title: `${timelineProject.title} — Completion Timeline`,
          sub: 'Pick the stages for this project and track each one to completion.',
          onClose: () => setTimelineId(null),
          width: 720,
          children: jsxs('div', {
            id: 'timeline-modal',
            style: { display: 'grid', gap: 14 },
            children: [
              jsxs('div', { children: [jsxs('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-sm)', marginBottom: 6 }, children: [jsx('span', { children: `${(timelineProject.stages || []).filter((s) => s.status === 'Completed').length} of ${(timelineProject.stages || []).length} stages completed` }), jsx('b', { id: 'timeline-progress', children: `${timelineProject.progress || 0}%` })] }), jsx(ProgressBar, { value: timelineProject.progress || 0, tone: (timelineProject.progress || 0) === 100 ? 'good' : 'cobalt' })] }),
              (timelineProject.stages || []).length
                ? jsx('ol', {
                    className: 'tl-stages',
                    children: [...(timelineProject.stages || [])].sort((a, b) => a.order - b.order).map((st, i) =>
                      jsxs('li', {
                        className: `tl-stage tl-stage--${String(st.status).replace(/\s+/g, '').toLowerCase()}`,
                        'data-stage-entry': st.name,
                        children: [
                          jsx('span', { className: 'tl-stage__dot', children: st.status === 'Completed' ? jsx(Icon, { name: 'check' }) : i + 1 }),
                          jsxs('div', {
                            className: 'tl-stage__body',
                            children: [
                              jsxs('div', { className: 'tl-stage__head', children: [jsx('b', { children: st.name }), jsx(StatusPill, { kind: st.status === 'Completed' ? 'good' : st.status === 'In Progress' ? 'info' : 'amber', children: st.status })] }),
                              jsxs('div', {
                                className: 'tl-stage__fields',
                                children: [
                                  jsxs('select', { className: 'select tl-status', value: st.status, onChange: (e) => updateStageEntry(timelineProject.id, st.id, { status: e.target.value }), children: ['Pending', 'In Progress', 'Completed'].map((s) => jsx('option', { value: s, children: s }, s)) }),
                                  jsx('input', { className: 'input tl-start', type: 'date', title: 'Start date', value: st.startDate || '', onChange: (e) => updateStageEntry(timelineProject.id, st.id, { startDate: e.target.value }) }),
                                  jsx('input', { className: 'input tl-due', type: 'date', title: 'Due date', value: st.dueDate || '', onChange: (e) => updateStageEntry(timelineProject.id, st.id, { dueDate: e.target.value }) }),
                                  jsx('button', { type: 'button', className: 'ibtn ibtn--sm ibtn--bare tl-remove', title: 'Remove stage', 'aria-label': 'Remove stage', onClick: () => removeStageEntry(timelineProject.id, st.id), children: jsx(Icon, { name: 'trash' }) })
                                ]
                              }),
                              st.completedDate ? jsx('small', { style: { color: 'var(--muted)' }, children: `Completed on ${st.completedDate}` }) : null
                            ]
                          })
                        ]
                      }, st.id)
                    )
                  })
                : jsx(EmptyState, { icon: 'projects', title: 'No stages selected', text: 'Add stages below to set up this project\'s completion timeline.' }),
              jsxs('div', {
                style: { display: 'flex', gap: 8, alignItems: 'center' },
                children: [
                  jsxs('select', {
                    className: 'select', id: 'tl-add-select', defaultValue: '',
                    onChange: (e) => { const v = e.target.value; e.target.value = ''; addStageEntry(timelineProject.id, v); },
                    children: [jsx('option', { value: '', children: '+ Add a stage…' }), ...activeStages.filter((a) => !(timelineProject.stages || []).some((st) => st.stageId === a._id)).map((a) => jsx('option', { value: a._id, children: a.name }, a._id))]
                  }),
                  jsx('a', { href: '/clients/project-stages', className: 'btn btn--sm btn--ghost', children: 'Manage stages' })
                ]
              })
            ]
          })
        }),

      // MODAL: Delete Confirmation
      showDeleteModal &&
        jsx('div', {
          className: 'scrim',
          style: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000 },
          onClick: () => setShowDeleteModal(false),
          children: jsxs('div', {
            className: 'card',
            style: { width: '100%', maxWidth: 440, padding: 24, margin: 20 },
            onClick: (e) => e.stopPropagation(),
            children: [
              jsx('h2', { style: { fontSize: 'var(--fs-xl)', fontWeight: 700, color: 'var(--red, #ef4444)', marginBottom: 10 }, children: 'Delete Client Record' }),
              jsxs('p', {
                style: { color: 'var(--muted)', fontSize: 'var(--fs-sm)', lineHeight: 1.5, marginBottom: 20 },
                children: [
                  'Are you sure you want to permanently delete ',
                  jsx('b', { style: { color: 'var(--text)' }, children: client.company }),
                  '? All associated domain records, vault credentials, and timeline entries will be removed.'
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'flex-end', gap: 10 },
                children: [
                  jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setShowDeleteModal(false), children: 'Cancel' }),
                  jsx('button', {
                    type: 'button',
                    className: 'btn btn--primary',
                    style: { background: 'var(--red, #ef4444)', borderColor: 'var(--red, #ef4444)' },
                    onClick: handleDeleteClient,
                    children: 'Yes, Delete Client'
                  })
                ]
              })
            ]
          })
        }),

      // MODAL: View Client Expense Details
      viewExpense &&
        jsx(ModalShell, {
          title: viewExpense.purpose || viewExpense.name || 'Expense Details',
          onClose: () => setViewExpense(null),
          width: 480,
          children: jsxs('div', {
            style: { display: 'grid', gap: 12 },
            children: [
              jsxs('div', {
                className: 'cd-rows',
                children: [
                  ['Type', viewExpense.expenseType || 'Client'],
                  ['Client', viewExpense.clientName || client.company || client.name || '—'],
                  ['Description', viewExpense.purpose || viewExpense.name || '—'],
                  ['Category', viewExpense.category || '—'],
                  ['Amount', fmtINR(viewExpense.amount || 0)],
                  ['Date', viewExpense.date || '—'],
                  ['Branch', viewExpense.branch || '—'],
                  ['Payment Mode', viewExpense.paymentMode || '—'],
                  ['Notes', viewExpense.notes || '—']
                ].map(([k, v]) =>
                  jsxs('div', { className: 'cd-row', key: k, children: [jsx('span', { className: 'cd-row__k', children: k }), jsx('span', { className: 'cd-row__v', children: v })] })
                )
              }),
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 },
                children: [
                  jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setViewExpense(null), children: 'Close' }),
                  jsx('a', { href: '/accounts/expenses', className: 'btn btn--primary', children: 'Manage in Accounts' })
                ]
              })
            ]
          })
        }),

      // MODAL: Printable Invoice Preview
      previewInvoice &&
        jsx('div', {
          className: 'scrim',
          style: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000 },
          onClick: () => setPreviewInvoice(null),
          children: jsxs('div', {
            className: 'card',
            style: { width: '100%', maxWidth: 640, padding: 28, margin: 20, background: '#fff', color: '#111827' },
            onClick: (e) => e.stopPropagation(),
            children: [
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #e5e7eb', paddingBottom: 16, marginBottom: 20 },
                children: [
                  jsxs('div', {
                    children: [
                      jsx('h2', { style: { fontSize: 24, fontWeight: 700, color: '#111827' }, children: 'TAX INVOICE' }),
                      jsx('div', { style: { fontSize: 13, color: '#6b7280', fontFamily: 'monospace' }, children: previewInvoice.invoiceNumber })
                    ]
                  }),
                  jsxs('div', {
                    style: { textAlign: 'right' },
                    children: [
                      jsx('div', { style: { fontWeight: 700, fontSize: 16 }, children: previewInvoice.companyName || client.company || '' }),
                      previewInvoice.companyGst ? jsx('div', { style: { fontSize: 12, color: '#6b7280' }, children: `GSTIN: ${previewInvoice.companyGst}` }) : null
                    ]
                  })
                ]
              }),
              jsxs('div', {
                style: { display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16, fontSize: 13, marginBottom: 20 },
                children: [
                  jsxs('div', {
                    children: [
                      jsx('b', { style: { color: '#374151' }, children: 'BILLED TO:' }),
                      jsx('div', { style: { fontWeight: 600, fontSize: 14 }, children: client.company }),
                      jsx('div', { children: client.address }),
                      jsxs('div', { children: ['GSTIN: ', client.gstNumber || 'EXEMPT'] })
                    ]
                  }),
                  jsxs('div', {
                    style: { textAlign: 'right' },
                    children: [
                      jsxs('div', { children: ['Issue Date: ', jsx('b', { children: previewInvoice.issueDate })] }),
                      jsxs('div', { children: ['Due Date: ', jsx('b', { children: previewInvoice.dueDate })] }),
                      jsxs('div', { children: ['Tax Regime: ', jsx('b', { children: previewInvoice.taxMode })] })
                    ]
                  })
                ]
              }),
              jsxs('div', {
                style: { borderTop: '2px solid #e5e7eb', paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
                children: [
                  jsx('span', { style: { fontSize: 18, fontWeight: 700 }, children: 'Total Demand:' }),
                  jsx('span', { style: { fontSize: 24, fontWeight: 800, color: '#1d4ed8' }, children: fmtINR(previewInvoice.totalAmount) })
                ]
              }),
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 },
                children: [
                  jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setPreviewInvoice(null), children: 'Close' }),
                  jsx('button', {
                    type: 'button',
                    className: 'btn btn--primary',
                    onClick: () => {
                      window.print();
                    },
                    children: 'Print Invoice'
                  })
                ]
              })
            ]
          })
        })
    ]
  });
}

// -------------------------------------------------------------------------
// SHARED HELPERS: navigation, file reading, agreement date maths, modal shell
// -------------------------------------------------------------------------
const go = (p) => {
  if (window.__navigate) window.__navigate(p);
  else { history.pushState(null, '', p); window.dispatchEvent(new Event('popstate')); }
};

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

const fmtBytes = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

function dataUrlToBlobUrl(dataUrl) {
  const [head, b64] = String(dataUrl).split(',');
  const mime = (head.match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
  const bin = atob(b64 || '');
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([arr], { type: mime }));
}
if (typeof window !== 'undefined') window.dataUrlToBlobUrl = dataUrlToBlobUrl;

function downloadDataUrl(dataUrl, name) {
  const a = document.createElement('a');
  a.href = dataUrlToBlobUrl(dataUrl);
  a.download = name || 'document';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    try { URL.revokeObjectURL(a.href); } catch (_) {}
    a.remove();
  }, 1000);
}
if (typeof window !== 'undefined') window.downloadDataUrl = downloadDataUrl;

const utcDay = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
};

// Agreement / contract validity maths — inclusive of both the From and To day.
function agreementStats(from, to, todayMs) {
  const a = utcDay(from);
  const b = utcDay(to);
  if (isNaN(a) || isNaN(b) || b < a) return { valid: false };
  const t0 = new Date();
  const today = todayMs ?? Date.UTC(t0.getFullYear(), t0.getMonth(), t0.getDate());
  const DAY = 86400000;
  const totalDays = Math.round((b - a) / DAY) + 1;
  // calendar duration (end exclusive = To + 1 day)
  const s = new Date(a);
  const e = new Date(b + DAY);
  let months = (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + (e.getUTCMonth() - s.getUTCMonth());
  if (e.getUTCDate() < s.getUTCDate()) months -= 1;
  const anchor = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + months, s.getUTCDate()));
  const days = Math.round((e.getTime() - anchor.getTime()) / DAY);
  const years = Math.floor(months / 12);
  const mo = months % 12;
  const parts = [];
  if (years) parts.push(years + (years === 1 ? ' year' : ' years'));
  if (mo) parts.push(mo + (mo === 1 ? ' month' : ' months'));
  if (days) parts.push(days + (days === 1 ? ' day' : ' days'));
  const durationLabel = parts.join(' ') || '1 day';
  let state;
  let elapsed;
  let remaining;
  let daysToStart = 0;
  let daysOverdue = 0;
  if (today < a) { state = 'Upcoming'; elapsed = 0; remaining = totalDays; daysToStart = Math.round((a - today) / DAY); }
  else if (today > b) { state = 'Expired'; elapsed = totalDays; remaining = 0; daysOverdue = Math.round((today - b) / DAY); }
  else {
    elapsed = Math.round((today - a) / DAY) + 1;
    remaining = totalDays - elapsed;
    state = remaining <= 30 ? 'Expiring Soon' : 'Active';
  }
  return { valid: true, totalDays, durationLabel, elapsed, remaining, daysToStart, daysOverdue, pct: Math.round((elapsed / totalDays) * 100), state };
}

const agreementTone = (state) => (state === 'Active' ? 'good' : state === 'Expiring Soon' ? 'amber' : state === 'Upcoming' ? 'info' : 'warn');

function AgreementCalc({ from, to }) {
  const st = agreementStats(from, to);
  if (!from && !to) return jsx('div', { className: 'ag-calc ag-calc--empty', style: { color: 'var(--muted)', fontSize: 'var(--fs-sm)' }, children: 'Pick the agreement From and To dates to see the duration calculation.' });
  if (!st.valid) return jsx('div', { className: 'ag-calc ag-calc--empty', style: { color: 'var(--red, #ef4444)', fontSize: 'var(--fs-sm)' }, children: 'Enter a valid From date and a To date that is on or after it.' });
  const cell = (k, v, extra) =>
    jsxs('div', {
      className: 'ag-calc__cell',
      children: [
        jsx('small', { className: 'cd-label', children: k }),
        jsx('div', { className: 'cd-value', style: extra || {}, children: v })
      ]
    }, k);
  return jsxs('div', {
    className: 'ag-calc',
    children: [
      jsxs('div', {
        className: 'cd-grid ag-calc__grid',
        children: [
          cell('TOTAL DURATION', st.durationLabel),
          cell('TOTAL DAYS', String(st.totalDays)),
          cell('DAYS ELAPSED', String(st.elapsed)),
          cell(st.state === 'Expired' ? 'DAYS OVERDUE' : st.state === 'Upcoming' ? 'STARTS IN (DAYS)' : 'DAYS REMAINING', String(st.state === 'Expired' ? st.daysOverdue : st.state === 'Upcoming' ? st.daysToStart : st.remaining)),
          jsxs('div', { children: [jsx('small', { className: 'cd-label', children: 'AGREEMENT STATUS' }), jsx('div', { className: 'cd-value', children: jsx(StatusPill, { kind: agreementTone(st.state), children: st.state }) })] }, 'status')
        ]
      }),
      jsxs('div', { className: 'ag-calc__bar', children: [jsxs('div', { className: 'ag-calc__bar-cap', children: [jsx('span', { children: 'Agreement progress' }), jsx('b', { children: `${st.pct}% elapsed` })] }), jsx(ProgressBar, { value: st.pct, tone: st.state === 'Expired' ? 'warn' : st.state === 'Expiring Soon' ? 'amber' : 'cobalt' })] })
    ]
  });
}

function ModalShell({ title, sub, onClose, width = 520, children }) {
  return jsx('div', {
    className: 'scrim',
    style: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'grid', placeItems: 'center', zIndex: 1000, overflowY: 'auto' },
    onClick: onClose,
    children: jsxs('div', {
      className: 'card',
      style: { width: '100%', maxWidth: width, padding: 24, margin: 20, maxHeight: 'calc(100vh - 40px)', overflowY: 'auto' },
      onClick: (e) => e.stopPropagation(),
      children: [
        jsxs('header', {
          style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
          children: [
            jsxs('div', { children: [jsx('h2', { style: { fontSize: 'var(--fs-xl)', fontWeight: 700 }, children: title }), sub ? jsx('p', { style: { color: 'var(--muted)', fontSize: 'var(--fs-sm)' }, children: sub }) : null] }),
            jsx('button', { type: 'button', className: 'ibtn ibtn--bare', 'aria-label': 'Close', onClick: onClose, children: jsx(Icon, { name: 'x' }) })
          ]
        }),
        children
      ]
    })
  });
}

const field = (label, control, span2) => jsxs('label', { className: 'field' + (span2 ? ' span-2' : ''), children: [jsx('span', { children: label }), control] });
const rowActions = (onEdit, onDelete, what) =>
  jsxs('div', {
    style: { display: 'flex', justifyContent: 'flex-end', gap: 6 },
    children: [
      jsx('button', { type: 'button', className: 'ibtn ibtn--sm ibtn--bare', title: 'Edit ' + what, 'aria-label': 'Edit ' + what, onClick: onEdit, children: jsx(Icon, { name: 'edit' }) }),
      jsx('button', { type: 'button', className: 'ibtn ibtn--sm ibtn--bare', title: 'Delete ' + what, 'aria-label': 'Delete ' + what, onClick: onDelete, children: jsx(Icon, { name: 'trash' }) })
    ]
  });

// -------------------------------------------------------------------------
// PAGE: Register / Edit Client (full page — replaces the old popup)
// -------------------------------------------------------------------------
const CLIENT_CATEGORY_OPTIONS = ['Enterprise', 'SMB', 'Startup'];
const normalizeClientCategory = (raw) => {
  const s = String(raw || '').trim();
  if (!s) return '';
  const hit = CLIENT_CATEGORY_OPTIONS.find((opt) => opt.toLowerCase() === s.toLowerCase());
  return hit || s;
};

const EMPTY_CLIENT_FORM = {
  company: '', name: '', email: '', phone: '', category: '', branch: '', gstNumber: '', panNumber: '',
  city: '', website: '', address: '', notes: '', logo: '', agreementFrom: '', agreementTo: '', agreementDocument: null,
  billAmount: '', billGstMode: '', billGstRate: '',
  docs: []
};

let __docKey = 0;
const newDocRow = (over) => ({ key: 'dr' + (++__docKey), id: '', name: '', fileName: '', url: '', size: '', type: '', data: '', hasFile: false, ...(over || {}) });

// number of monthly bills an agreement period produces (one per month, anchored on the From day)
function countAgreementMonths(from, to) {
  const a = utcDay(from);
  const b = utcDay(to);
  if (isNaN(a) || isNaN(b) || b < a) return 0;
  const s0 = new Date(a);
  let n = 0;
  for (let i = 0; i < 600; i += 1) {
    const y = s0.getUTCFullYear() + Math.floor((s0.getUTCMonth() + i) / 12);
    const m = (s0.getUTCMonth() + i) % 12;
    const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const due = Date.UTC(y, m, Math.min(s0.getUTCDate(), dim));
    if (due > b) break;
    n += 1;
  }
  return n;
}

function ClientFormPage({ editId }) {
  const scopeRef = useScopeRef();
  const { activeBranch, defaultBranch } = useBranch();
  const initBranch = activeBranch && activeBranch !== 'All Branches' ? activeBranch : (defaultBranch || '');
  const [f, setF] = useState(() => ({ ...EMPTY_CLIENT_FORM }));
  const [errs, setErrs] = useState({});
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(!editId);
  const isEdit = !!editId;
  const [mode, setMode] = useFormMode();
  const [step, setStep] = useState(0);
  const [summary, setSummary] = useState([]);
  const [refCode] = useState(() => 'REF-' + Math.floor(1000 + Math.random() * 9000));

  useEffect(() => {
    if (!editId) return;
    apiFetch(`${API_BASE}/${editId}`).then((res) => {
      const c = res.data?.data;
      if (res.ok && c) {
        const contacts = Array.isArray(c.contacts) ? c.contacts : [];
        const primaryContact = contacts.find((ct) => ct && ct.isPrimary) || contacts[0] || {};
        const websites = Array.isArray(c.websites) ? c.websites : [];
        const primaryWebsite = websites.find((w) => w && String(w.domain || '').trim()) || {};
        const mb = c.monthlyBilling || {};
        setF({
          company: c.company || '',
          name: c.name || primaryContact.name || '',
          email: c.email || primaryContact.email || '',
          phone: c.phone || primaryContact.phone || '',
          category: normalizeClientCategory(c.category),
          branch: c.branch || '',
          gstNumber: c.gstNumber || '',
          panNumber: c.panNumber || '',
          city: c.city || '',
          website: c.website || primaryWebsite.domain || '',
          address: c.address || '',
          notes: c.notes || '',
          logo: c.logo || '',
          agreementFrom: c.agreementFrom ? String(c.agreementFrom).slice(0, 10) : '',
          agreementTo: c.agreementTo ? String(c.agreementTo).slice(0, 10) : '',
          agreementDocument: c.agreementDocument && c.agreementDocument.name ? c.agreementDocument : null,
          billAmount: mb.amount !== undefined && mb.amount !== null && Number(mb.amount) > 0 ? String(mb.amount) : '',
          billGstMode: mb.gstMode || 'Without GST',
          billGstRate: mb.gstRate !== undefined && mb.gstRate !== null && mb.gstRate !== '' ? String(mb.gstRate) : 18,
          docs: (c.documents || []).map((d) => newDocRow({
            id: d.id || '',
            name: d.name || '',
            url: d.url || '',
            fileName: d.fileName || (d.data || d.url || d.hasFile ? `${d.name || 'File'}${d.type || d.size ? ` (${[d.type || 'file', d.size].filter(Boolean).join(', ')})` : ''}` : ''),
            size: d.size || '',
            type: d.type || '',
            hasFile: Boolean(d.data || d.url || d.fileName || d.hasFile)
          }))
        });
      } else toast('Client not found', { icon: 'warn' });
      setLoaded(true);
    });
  }, [editId]);

  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  const onLogo = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast('Logo must be an image file', { icon: 'warn' }); return; }
    if (file.size > 1024 * 1024) { toast('Logo must be smaller than 1 MB', { icon: 'warn' }); return; }
    const data = await readFileAsDataUrl(file);
    setF((p) => ({ ...p, logo: data }));
  };

  const addDocRow = () => setF((p) => ({ ...p, docs: [...p.docs, newDocRow()] }));
  const setDocName = (key, name) => setF((p) => ({ ...p, docs: p.docs.map((d) => (d.key === key ? { ...d, name } : d)) }));
  const removeDocRow = (key) => setF((p) => ({ ...p, docs: p.docs.filter((d) => d.key !== key) }));
  const onDocFile = async (key, e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast('Each document must be smaller than 5 MB', { icon: 'warn' }); return; }
    const data = await readFileAsDataUrl(file);
    setF((p) => ({
      ...p,
      docs: p.docs.map((d) => (d.key === key ? { ...d, name: d.name || file.name.replace(/\.[^.]+$/, ''), fileName: `${file.name} (${fmtBytes(file.size)})`, size: fmtBytes(file.size), type: (file.name.split('.').pop() || 'FILE').toUpperCase(), data, hasFile: true } : d))
    }));
  };

  const STEP_KEYS = [['company', 'branch', 'name', 'email', 'phone'], ['agreementFrom', 'agreementTo', 'billAmount', 'billGstRate'], ['docs']];
  const validateAll = () => {
    const er = {};
    if (!f.company.trim()) er.company = 'Company legal name is required';
    const brErr = window.TesslyBranch ? window.TesslyBranch.validate(f.branch, { allowAll: false, allowMultiple: false }) : (String(f.branch || '').trim() ? '' : 'Branch is required');
    if (brErr) er.branch = brErr;
    if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) er.email = 'Please enter a valid corporate email';
    if (f.agreementFrom && f.agreementTo && f.agreementTo < f.agreementFrom) er.agreementTo = 'To date cannot be before the From date';
    if ((f.agreementFrom && !f.agreementTo) || (!f.agreementFrom && f.agreementTo)) er.agreementTo = 'Provide both From and To dates';
    if (f.billAmount !== '' && !(Number(f.billAmount) >= 0)) er.billAmount = 'Monthly amount must be 0 or more';
    if (Number(f.billAmount) > 0 && (!f.agreementFrom || !f.agreementTo)) er.billAmount = 'Set the agreement From and To dates to bill monthly';
    if (f.billGstMode === 'With GST' && !(Number(f.billGstRate) >= 0 && Number(f.billGstRate) <= 100)) er.billGstRate = 'GST rate must be 0–100';
    const badDoc = f.docs.find((d) => (d.name.trim() && !d.hasFile) || (!d.name.trim() && d.hasFile));
    if (badDoc) er.docs = 'Each document needs both a name and an uploaded file';
    return er;
  };
  const ERR_LABELS = { company: 'Company legal name', branch: 'Branch', name: 'Primary contact', email: 'Corporate email', phone: 'Phone / hotline', agreementFrom: 'Agreement from', agreementTo: 'Agreement to', billAmount: 'Monthly amount', billGstRate: 'GST rate', docs: 'Documents' };
  const toSummary = (er) => Object.keys(er).map((k) => ({ key: k, label: ERR_LABELS[k] || k, message: er[k], step: Math.max(0, STEP_KEYS.findIndex((ks) => ks.includes(k))) }));
  const jumpToError = (er) => {
    if (mode === 'wizard') setStep(er.step);
    setTimeout(() => {
      const el = document.querySelector(`[data-field="${er.key}"], #bill-amount-input, #agreement-from, #doc-rows`);
      const target = document.querySelector(`[data-field="${er.key}"]`) || (er.key === 'billAmount' ? document.getElementById('bill-amount-input') : er.key.startsWith('agreement') ? document.getElementById(er.key === 'agreementFrom' ? 'agreement-from' : 'agreement-to') : el);
      if (target && target.focus) { target.scrollIntoView({ block: 'center', behavior: 'smooth' }); target.focus({ preventScroll: true }); }
    }, 120);
  };
  // Next / step-chip click: validate the step(s) being left, then move
  const goNext = (target) => {
    const er = validateAll();
    const bad = {};
    for (let i = step; i < target; i += 1) STEP_KEYS[i].forEach((k) => { if (er[k]) bad[k] = er[k]; });
    setErrs(bad);
    setSummary(toSummary(bad));
    if (Object.keys(bad).length) { toast('Please fix the highlighted fields', { icon: 'warn' }); return; }
    setStep(target);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (mode === 'wizard' && step < STEP_KEYS.length - 1) { goNext(step + 1); return; }
    const er = validateAll();
    setErrs(er);
    setSummary(toSummary(er));
    if (Object.keys(er).length) {
      const first = STEP_KEYS.findIndex((ks) => ks.some((k) => er[k]));
      if (mode === 'wizard' && first >= 0) setStep(first);
      toast('Please fix the highlighted fields', { icon: 'warn' });
      return;
    }
    setSaving(true);
    const payload = {
      company: f.company.trim(), name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), category: f.category, branch: f.branch.trim(),
      gstNumber: f.gstNumber.trim(), panNumber: f.panNumber.trim(), city: f.city.trim(), website: f.website.trim(),
      address: f.address.trim(), notes: f.notes.trim(), logo: f.logo, agreementFrom: f.agreementFrom, agreementTo: f.agreementTo,
      documents: f.docs.filter((d) => d.name.trim() && d.hasFile).map((d) => ({
        ...(d.id ? { id: d.id } : {}),
        name: d.name.trim(),
        ...(d.data ? { data: d.data, size: d.size, type: d.type } : {}),
        ...(d.url ? { url: d.url } : {}),
        ...(d.fileName ? { fileName: d.fileName } : {})
      })),
      ...(Number(f.billAmount) > 0 || isEdit ? { monthlyBilling: { amount: Number(f.billAmount) || 0, gstMode: f.billGstMode, gstRate: Number(f.billGstRate) || 0 } } : {})
    };
    const res = await apiFetch(isEdit ? `${API_BASE}/${editId}` : API_BASE, { method: isEdit ? 'PUT' : 'POST', body: JSON.stringify(payload) });
    setSaving(false);
    if (res.ok && res.data?.data) {
      toast(isEdit ? `${payload.company} updated` : `Client profile created for ${payload.company}`, { icon: 'check' });
      go('/clients/c/' + (res.data.data.clientId || editId));
    } else toast('Failed to save client: ' + (res.error || res.data?.message || 'Server error'), { icon: 'warn' });
  };

  const inp = (k, props) => jsx('input', { className: 'input' + (errs[k] ? ' is-bad' : ''), value: f[k], onChange: set(k), 'data-field': k, ...(props || {}) });
  // span: '' | 'span-2' | 'span-3'
  const lbl = (t) => (String(t).endsWith(' *') ? [String(t).slice(0, -2), jsx('b', { className: 'req', children: ' *' }, 'r')] : t);
  const fld = (label, k, props, span) =>
    jsxs('label', { className: 'field' + (span ? ' ' + span : '') + (errs[k] ? ' is-bad' : ''), children: [jsx('span', { children: lbl(label) }), inp(k, props), errs[k] ? jsx('small', { style: { color: 'var(--red, #ef4444)' }, children: errs[k] }) : null] });
  const fieldS = (label, control, span) => jsxs('label', { className: 'field' + (span ? ' ' + span : ''), children: [jsx('span', { children: label }), control] });

  const initials = (f.company || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'NC';
  const calc = agreementStats(f.agreementFrom, f.agreementTo);
  const billBase = Number(f.billAmount) || 0;
  const billGst = f.billGstMode === 'With GST' ? Math.round(billBase * (Number(f.billGstRate) || 0)) / 100 : 0;
  const nMonths = countAgreementMonths(f.agreementFrom, f.agreementTo);

  const stepIdentity = jsxs(Fragment, {
    children: [
      jsxs('div', {
        className: 'cf-id-top',
        children: [
          jsxs('div', {
            className: 'cf-id-left',
            children: [
              jsx(Panel, {
                label: 'Legal identity', icon: 'note',
                children: jsxs('div', {
                  className: 'form-grid form-grid--3', id: 'cf-corporate',
                  children: [
                    fld('Company Legal Name *', 'company', { placeholder: 'e.g. Acme Technologies Private Limited' }, ''),
                    fieldS('Category Tier', jsxs('select', {
                      className: 'select',
                      value: f.category,
                      onChange: set('category'),
                      children: [
                        jsx('option', { value: '', children: 'Select category…' }, '__none'),
                        ...(f.category && !CLIENT_CATEGORY_OPTIONS.includes(f.category) ? [...CLIENT_CATEGORY_OPTIONS, f.category] : CLIENT_CATEGORY_OPTIONS).map((c) => jsx('option', { value: c, children: c }, c))
                      ]
                    })),
                    jsx(BranchSelectField, { value: f.branch, autoDefault: !isEdit, multiple: false, onChange: set('branch'), err: errs.branch })
                  ]
                })
              }),
              jsx(Panel, {
                label: 'Primary contact person', icon: 'user',
                children: jsxs('div', {
                  className: 'form-grid form-grid--3',
                  children: [fld('Primary Contact Full Name', 'name'), fld('Official Corporate Email', 'email', { type: 'email' }), fld('Phone / Hotline', 'phone')]
                })
              })
            ]
          }),
          jsxs('div', {
            className: 'wz-panel cf-logo-panel',
            children: [
              jsxs('div', { className: 'wz-panel__label', children: [jsx(Icon, { name: 'building' }), 'Brand logo'] }),
              jsxs('div', {
                className: 'cf-logo-drop',
                children: [
                  f.logo
                    ? jsx('img', { id: 'logo-preview', src: f.logo, alt: 'Logo preview', className: 'cf-logo-drop__img' })
                    : jsx('div', { id: 'logo-preview-empty', className: 'cf-logo-drop__empty', children: jsx(Icon, { name: 'building' }) }),
                  jsxs('div', {
                    className: 'cf-logo-drop__actions',
                    children: [
                      jsxs('label', {
                        className: 'btn btn--sm btn--primary cf-logo-drop__btn',
                        title: 'Shown in the Client Directory. PNG, JPG, SVG or WebP up to 1 MB.',
                        children: [
                          jsxs('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 5 }, children: [jsx(Icon, { name: 'upload' }), f.logo ? 'Change Logo' : 'Upload Logo'] }),
                          jsx('input', { type: 'file', id: 'logo-input', accept: 'image/*', onChange: onLogo, className: 'sr' })
                        ]
                      }),
                      f.logo ? jsx('button', { type: 'button', className: 'btn btn--sm btn--ghost cf-logo-drop__rm', id: 'logo-remove', onClick: () => setF((p) => ({ ...p, logo: '' })), children: 'Remove' }) : null
                    ]
                  }),
                  jsx('small', { className: 'cf-logo-drop__hint', children: 'PNG, JPG, SVG or WebP · 1 MB' })
                ]
              })
            ]
          })
        ]
      }),
      jsx(Panel, {
        label: 'Statutory identifiers & location', icon: 'building',
        children: jsxs('div', {
          className: 'form-grid form-grid--3',
          children: [
            fld('Statutory GSTIN (15-char)', 'gstNumber'), fld('PAN', 'panNumber'), fld('City / Region', 'city'),
            fld('Website URL', 'website'),
            fieldS('Corporate HQ Street Address', jsx('input', { className: 'input', value: f.address, onChange: set('address'), placeholder: 'Suite 402, Trade Centre, BKC, Mumbai 400051' }), 'span-2'),
            fieldS('Notes', jsx('input', { className: 'input', value: f.notes, onChange: set('notes') }), 'span-3')
          ]
        })
      })
    ]
  });

  const stepAgreement = jsxs(Fragment, {
    children: [
      jsx(Panel, {
        label: 'Agreement period', icon: 'calendar',
        children: jsxs('div', {
          style: { display: 'grid', gap: 14 },
          children: [
            jsxs('div', { className: 'form-grid form-grid--3', children: [fld('Agreement From', 'agreementFrom', { type: 'date', id: 'agreement-from' }), fld('Agreement To', 'agreementTo', { type: 'date', id: 'agreement-to', min: f.agreementFrom || undefined })] }),
            jsx(AgreementCalc, { from: f.agreementFrom, to: f.agreementTo })
          ]
        })
      }),
      jsx(Panel, {
        label: 'Monthly payment (optional) — billed every month of the agreement', icon: 'finance', id: 'billing-section',
        children: jsxs('div', {
          style: { display: 'grid', gap: 12 },
          children: [
            jsxs('div', {
              className: 'form-grid form-grid--3',
              children: [
                jsxs('label', { className: 'field' + (errs.billAmount ? ' is-bad' : ''), children: [jsx('span', { children: 'Amount per month (₹)' }), jsx('input', { className: 'input', id: 'bill-amount-input', type: 'number', min: 0, value: f.billAmount, onChange: set('billAmount'), placeholder: 'e.g. 25000' }), errs.billAmount ? jsx('small', { style: { color: 'var(--red, #ef4444)' }, children: errs.billAmount }) : null] }),
                fieldS('GST', jsxs('select', { className: 'select', id: 'bill-gst-select', value: f.billGstMode, onChange: set('billGstMode'), children: [jsx('option', { value: '', children: 'Select…' }), jsx('option', { value: 'Without GST', children: 'Without GST' }), jsx('option', { value: 'With GST', children: 'With GST (added on top)' })] })),
                f.billGstMode === 'With GST' ? jsxs('label', { className: 'field' + (errs.billGstRate ? ' is-bad' : ''), children: [jsx('span', { children: 'GST rate (%)' }), jsx('input', { className: 'input', id: 'bill-rate-input', type: 'number', min: 0, max: 100, value: f.billGstRate, onChange: set('billGstRate') }), errs.billGstRate ? jsx('small', { style: { color: 'var(--red, #ef4444)' }, children: errs.billGstRate }) : null] }) : jsx('span', {})
              ]
            }),
            billBase > 0 && nMonths > 0
              ? jsx('div', { id: 'bill-summary', style: { fontSize: 'var(--fs-sm)', color: 'var(--muted)' }, children: `${nMonths} monthly bills × ${fmtINR(billBase + billGst)}${billGst ? ` (incl. GST ${fmtINR(billGst)})` : ''} = ${fmtINR(Math.round((billBase + billGst) * nMonths * 100) / 100)} over the agreement` })
              : null
          ]
        })
      })
    ]
  });

  const stepDocs = jsx(Panel, {
    label: 'Client documents (PDF, image, or any format, up to 15 MB each)',
    icon: 'note',
    tools: jsx('button', {
      type: 'button',
      id: 'doc-row-add',
      className: 'btn btn--sm btn--primary',
      onClick: addDocRow,
      children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'Add Document'] })
    }),
    children: jsxs('div', {
      children: [
        jsx('div', {
          className: 'table-wrap cf-docs-wrap',
          tabIndex: 0,
          role: 'region',
          'aria-label': 'Client documents table',
          children: jsxs('table', {
            className: 'table cf-docs',
            id: 'doc-rows',
            children: [
              jsxs('colgroup', {
                children: [
                  jsx('col', { style: { width: '64px' } }),
                  jsx('col', { style: { width: '42%' } }),
                  jsx('col', {}),
                  jsx('col', { style: { width: '76px' } })
                ]
              }),
              jsx('thead', {
                children: jsxs('tr', {
                  children: [
                    jsx('th', { scope: 'col', className: 'col-sno', children: 'S NO' }),
                    jsx('th', { scope: 'col', children: 'Name' }),
                    jsx('th', { scope: 'col', children: 'Upload' }),
                    jsx('th', { scope: 'col', className: 'col-act', children: 'Action' })
                  ]
                })
              }),
              jsx('tbody', {
                children: f.docs.length
                  ? f.docs.map((d, i) =>
                      jsxs('tr', {
                        'data-doc-row': '',
                        children: [
                          jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${i < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: i + 1 }) }),
                          jsx('td', { children: jsx('input', { className: 'input doc-name-input', value: d.name, placeholder: 'e.g. Master Services Agreement', 'aria-label': `Document ${i + 1} name`, onChange: (e) => setDocName(d.key, e.target.value) }) }),
                          jsx('td', {
                            children: jsxs('div', {
                              className: 'cf-docs__upload',
                              children: [
                                jsxs('label', { className: 'btn btn--sm', style: { cursor: 'pointer' }, children: [jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'upload' }), d.hasFile ? 'Replace' : 'Upload'] }), jsx('input', { type: 'file', className: 'doc-file-input', accept: '*/*', onChange: (e) => onDocFile(d.key, e), style: { display: 'none' } })] }),
                                d.hasFile ? jsx('span', { className: 'doc-file-label ellipsis', title: d.fileName || 'File attached', children: d.fileName || 'File attached' }) : jsx('span', { className: 'cf-docs__nofile', children: 'No file chosen' })
                              ]
                            })
                          }),
                          jsx('td', { className: 'col-act', children: jsx('button', { type: 'button', className: 'ibtn ibtn--sm ibtn--bare doc-remove', title: 'Remove document', 'aria-label': 'Remove document', onClick: () => removeDocRow(d.key), children: jsx(Icon, { name: 'trash' }) }) })
                        ]
                      }, d.key)
                    )
                  : [jsx('tr', { className: 'cd-empty-row', children: jsx('td', { colSpan: 4, className: 'cd-empty-td', children: jsx(EmptyState, { icon: 'note', title: 'No documents added', text: 'Click "Add Document" to attach a signed agreement or any client paper.' }) }) }, 'empty')]
              })
            ]
          })
        }),
        errs.docs ? jsx('div', { id: 'docs-error', style: { color: 'var(--red, #ef4444)', fontSize: 'var(--fs-sm)', paddingTop: 10 }, children: errs.docs }) : null
      ]
    })
  });

  const steps = [
    { id: 'identity', label: 'Company Identity', title: 'Company Identity', icon: 'building', desc: 'Brand logo, legal identity, primary contact and statutory identifiers.', accent: 'primary', badge: `Ref: ${isEdit ? editId : refCode}`, content: stepIdentity },
    { id: 'agreement', label: 'Agreement & Billing', title: 'Agreement & Billing', icon: 'calendar', desc: 'Agreement validity and the monthly payment billed across it.', accent: 'emerald', badge: calc.valid ? calc.durationLabel : 'Agreement', content: stepAgreement },
    { id: 'docs', label: 'Documents', title: 'Documents', icon: 'note', desc: 'Signed agreements and other client papers (listed under Contracts).', accent: 'rose', badge: f.docs.some((d) => d.hasFile) ? '✓ Verified' : 'Pending verification', content: stepDocs }
  ];

  const preview = jsx(PreviewCard, {
    avatar: f.logo, initials,
    title: f.company.trim() || 'New Client',
    subtitle: `${f.category}${f.city ? ' · ' + f.city : ''}`,
    tabs: [
      { label: 'Corporate', rows: [['Contact', f.name], ['Email', f.email], ['Phone', f.phone], ['GSTIN', f.gstNumber], ['PAN', f.panNumber]] },
      { label: 'Agreement', rows: [['From', f.agreementFrom], ['To', f.agreementTo], ['Duration', calc.valid ? calc.durationLabel : ''], ['Status', calc.valid ? calc.state : ''], ['Monthly bill', billBase > 0 ? fmtINR(billBase + billGst) + (billGst ? ' (incl. GST)' : '') : '']] },
      { label: 'Documents', rows: [['Verification', f.docs.some((d) => d.hasFile) ? 'Verified' : 'Pending'], ...(f.docs.length ? f.docs.map((d, i) => [`${i + 1}. ${d.name || 'Untitled'}`, d.hasFile ? 'Attached' : 'No file']) : [])] }
    ]
  });

  return jsxs('div', {
    className: 'page',
    ref: scopeRef,
    children: [
      !loaded
        ? jsx('div', { style: { padding: 24, color: 'var(--muted)' }, children: 'Loading client…' })
        : jsx('form', {
            onSubmit: submit,
            id: 'client-form',
            noValidate: true,
            children: jsx(FormWizard, {
              icon: 'building',
              title: isEdit ? 'Edit Client Profile' : 'Add New Client',
              titleBadge: 'Client & Agreement Setup',
              subtitle: 'Register the company, configure the agreement and monthly billing, and attach client documents.',
              headerExtra: null,
              steps, step, setStep, mode, setMode, preview,
              backLabel: 'Back',
              onBack: () => go(isEdit ? '/clients/c/' + editId : '/clients/companies'),
              onCancel: () => go(isEdit ? '/clients/c/' + editId : '/clients/companies'),
              onNext: goNext,
              submitLabel: isEdit ? 'Save Changes' : 'Register Client',
              saving
            })
          })
    ]
  });
}

// -------------------------------------------------------------------------
// PAGE: Service Type master — full CRUD. Only ACTIVE types feed the
// Login Credentials "Service Type" dropdown.
// -------------------------------------------------------------------------
const SVC_API = '/api/service-types';

function ServiceTypesPage() {
  const scopeRef = useScopeRef();
  const { activeBranch, locked, branches, defaultBranch } = useBranch();
  const branchParam = activeBranch && activeBranch !== 'All Branches' ? activeBranch : '';
  const defaultNewBranch = locked && branches[0] ? branches[0] : (defaultBranch || branches[0] || '');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [modal, setModal] = useState(null); // null | { id?, name, branch, status }
  const [err, setErr] = useState('');
  const paged = usePaged(SVC_API, { q: q.trim(), status: statusFilter === 'All' ? '' : statusFilter, branch: branchParam }, { noun: 'service types' });
  const loading = paged.loading;
  const shown = paged.rows;
  const offset = paged.pagination ? paged.pagination.from - 1 : 0;
  const load = () => paged.reload();
  const kp = paged.kpis || { total: 0, active: 0 };

  const open = (r) => { setErr(''); setModal(r ? { id: r._id, name: r.name, branch: r.branch || 'All Branches', status: r.status } : { name: '', branch: defaultNewBranch, status: 'Active' }); };

  const save = async (e) => {
    e.preventDefault();
    if (!modal.name.trim()) { setErr('Service type name is required'); return; }
    const res = await apiFetch(modal.id ? `${SVC_API}/${modal.id}` : SVC_API, {
      method: modal.id ? 'PUT' : 'POST',
      body: JSON.stringify({ name: modal.name.trim(), branch: modal.branch || defaultNewBranch, status: modal.status })
    });
    if (res.ok) { toast(modal.id ? 'Service type updated' : 'Service type created', { icon: 'check' }); setModal(null); load(); }
    else setErr(res.data?.message || res.error || 'Failed to save');
  };

  const toggle = async (r) => {
    const next = r.status === 'Active' ? 'Inactive' : 'Active';
    const res = await apiFetch(`${SVC_API}/${r._id}`, { method: 'PUT', body: JSON.stringify({ status: next }) });
    if (res.ok) { toast(`${r.name} is now ${next}`, { icon: 'check' }); load(); }
  };

  const del = async (r) => {
    if (!(await window.themedConfirm(`Delete service type "${r.name}"?`))) return;
    const res = await apiFetch(`${SVC_API}/${r._id}`, { method: 'DELETE' });
    if (res.ok) { toast('Service type deleted', { icon: 'trash' }); load(); }
    else toast('Failed to delete service type', { icon: 'warn' });
  };

  return jsxs('div', {
    className: 'page',
    ref: scopeRef,
    children: [
      jsx(PageHeader, {
        crumbs: [{ label: 'Clients', href: '/clients/companies' }, { label: 'Service Types' }],
        title: 'Service Type Master',
        sub: `${kp.total} service types · ${kp.active} active. Only active types are offered when storing client login credentials.`
      }),
      jsx(Card, {
        tools: jsxs('div', {
          style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
          children: [
            jsx(SearchInput, { id: 'svc-search', placeholder: 'Search service types…', value: q, onChange: setQ }),
            jsxs('select', { className: 'select', id: 'svc-filter', value: statusFilter, onChange: (e) => setStatusFilter(e.target.value), style: { height: 34, width: 150 }, children: ['All', 'Active', 'Inactive'].map((s) => jsx('option', { value: s, children: s === 'All' ? 'All statuses' : s }, s)) }),
            jsx('button', { type: 'button', id: 'svc-add', className: 'btn btn--sm btn--primary', onClick: () => open(null), children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'Add Service Type'] }) })
          ]
        }),
        flush: true,
        children: jsx('div', {
          className: 'table-wrap',
          children: jsxs('table', {
            className: 'table cd-table',
            id: 'svc-table',
            children: [
              jsx('thead', { children: jsxs('tr', { children: [jsx('th', { className: 'col-sno', children: 'S NO' }), jsx('th', { children: 'Service Type' }), jsx('th', { children: 'Branch' }), jsx('th', { children: 'Status' }), jsx('th', { style: { textAlign: 'right' }, children: 'Actions' })] }) }),
              jsx('tbody', {
                children: loading
                  ? [jsx('tr', { children: jsx('td', { colSpan: 5, style: { padding: 24, color: 'var(--muted)' }, children: 'Loading…' }) }, 'l')]
                  : shown.length
                    ? shown.map((r, i) =>
                        jsxs('tr', {
                          'data-svc': r.name,
                          children: [
                            jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${i + offset < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: i + offset + 1 }) }),
                            jsx('td', { children: jsx('b', { children: r.name }) }),
                            jsx('td', { children: jsx(StatusPill, { kind: r.branch && r.branch !== 'All Branches' ? 'cobalt' : 'slate', children: r.branch || 'All Branches' }) }),
                            jsx('td', { children: jsx('button', { type: 'button', className: 'svc-status', title: 'Click to toggle status', onClick: () => toggle(r), style: { background: 'none', border: 0, cursor: 'pointer', padding: 0 }, children: jsx(StatusPill, { kind: r.status === 'Active' ? 'good' : 'warn', children: r.status }) }) }),
                            jsx('td', { style: { textAlign: 'right' }, children: rowActions(() => open(r), () => del(r), 'service type') })
                          ]
                        }, r._id)
                      )
                    : [jsx('tr', { className: 'cd-empty-row', children: jsx('td', { colSpan: 5, className: 'cd-empty-td', children: jsx(EmptyState, { icon: 'settings', title: 'No service types found', text: 'Add a service type or adjust the filters.' }) }) }, 'e')]
              })
            ]
          })
        })
      }),
      paged.pager ? jsx('div', { className: 'pager-slot', children: paged.pager }) : null,
      modal &&
        jsx(ModalShell, {
          title: modal.id ? 'Edit Service Type' : 'Add Service Type',
          onClose: () => setModal(null),
          width: 460,
          children: jsxs('form', {
            onSubmit: save,
            id: 'svc-form',
            noValidate: true,
            children: [
              jsxs('div', {
                className: 'form-grid',
                children: [
                  field('Service Type Name *', jsx('input', { className: 'input', id: 'svc-name', value: modal.name, onChange: (e) => setModal({ ...modal, name: e.target.value }), placeholder: 'e.g. Azure Cloud' }), true),
                  jsx(BranchSelectField, { id: 'svc-branch', allowAll: true, value: modal.branch, onChange: (e) => setModal({ ...modal, branch: e.target.value }) }),
                  field('Status', jsxs('select', { className: 'select', id: 'svc-status-select', value: modal.status, onChange: (e) => setModal({ ...modal, status: e.target.value }), children: [jsx('option', { value: '', children: 'Select status…' }), jsx('option', { value: 'Active', children: 'Active' }), jsx('option', { value: 'Inactive', children: 'Inactive' })] }))
                ]
              }),
              err ? jsx('div', { id: 'svc-error', style: { color: 'var(--red, #ef4444)', fontSize: 'var(--fs-sm)', marginTop: 10 }, children: err }) : null,
              jsxs('div', {
                style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
                children: [
                  jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setModal(null), children: 'Cancel' }),
                  jsx('button', { type: 'submit', id: 'svc-save', className: 'btn btn--primary', children: modal.id ? 'Save Changes' : 'Create Service Type' })
                ]
              })
            ]
          })
        })
    ]
  });
}

// -------------------------------------------------------------------------
// PAGE: Project Stage master — full CRUD. Only ACTIVE stages can be picked
// when setting up a project's completion timeline.
// -------------------------------------------------------------------------
const STG_API = '/api/project-stages';

function ProjectStagesPage() {
  const scopeRef = useScopeRef();
  const { activeBranch, locked, branches, defaultBranch } = useBranch();
  const branchParam = activeBranch && activeBranch !== 'All Branches' ? activeBranch : '';
  const defaultNewBranch = locked && branches[0] ? branches[0] : (defaultBranch || branches[0] || '');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [modal, setModal] = useState(null);
  const [err, setErr] = useState('');
  const paged = usePaged(STG_API, { q: q.trim(), status: statusFilter === 'All' ? '' : statusFilter, branch: branchParam }, { noun: 'stages' });
  const rows = paged.rows;
  const offset = paged.pagination ? paged.pagination.from - 1 : 0;

  const open = (r) => { setErr(''); setModal(r ? { id: r._id, name: r.name, description: r.description || '', branch: r.branch || 'All Branches', sequence: r.sequence ?? 0, status: r.status } : { name: '', description: '', branch: defaultNewBranch, sequence: '', status: 'Active' }); };
  const save = async (e) => {
    e.preventDefault();
    if (!modal.name.trim()) { setErr('Stage name is required'); return; }
    const res = await apiFetch(modal.id ? `${STG_API}/${modal.id}` : STG_API, {
      method: modal.id ? 'PUT' : 'POST',
      body: JSON.stringify({ name: modal.name.trim(), description: modal.description.trim(), branch: modal.branch || defaultNewBranch, sequence: modal.sequence === '' ? undefined : Number(modal.sequence), status: modal.status })
    });
    if (res.ok) { toast(modal.id ? 'Stage updated' : 'Stage created', { icon: 'check' }); setModal(null); paged.reload(); }
    else setErr(res.data?.message || res.error || 'Failed to save');
  };
  const toggle = async (r) => {
    const next = r.status === 'Active' ? 'Inactive' : 'Active';
    const res = await apiFetch(`${STG_API}/${r._id}`, { method: 'PUT', body: JSON.stringify({ status: next }) });
    if (res.ok) { toast(`${r.name} is now ${next}`, { icon: 'check' }); paged.reload(); }
  };
  const del = async (r) => {
    if (!(await window.themedConfirm(`Delete project stage "${r.name}"?`))) return;
    const res = await apiFetch(`${STG_API}/${r._id}`, { method: 'DELETE' });
    if (res.ok) { toast('Project stage deleted', { icon: 'trash' }); paged.reload(); }
    else toast('Failed to delete stage', { icon: 'warn' });
  };

  return jsxs('div', {
    className: 'page',
    ref: scopeRef,
    children: [
      jsx(PageHeader, {
        crumbs: [{ label: 'Clients', href: '/clients/companies' }, { label: 'Project Stages' }],
        title: 'Project Stage Master',
        sub: `${paged.pagination ? paged.pagination.total : 0} stages. Only active stages can be selected when setting up a project's completion timeline.`
      }),
      jsx(Card, {
        tools: jsxs('div', {
          style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
          children: [
            jsx(SearchInput, { id: 'stg-search', placeholder: 'Search stages…', value: q, onChange: setQ }),
            jsxs('select', { className: 'select', id: 'stg-filter', value: statusFilter, onChange: (e) => setStatusFilter(e.target.value), style: { height: 34, width: 150 }, children: ['All', 'Active', 'Inactive'].map((s) => jsx('option', { value: s, children: s === 'All' ? 'All statuses' : s }, s)) }),
            jsx('button', { type: 'button', id: 'stg-add', className: 'btn btn--sm btn--primary', onClick: () => open(null), children: jsxs('span', { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [jsx(Icon, { name: 'plus' }), 'Add Stage'] }) })
          ]
        }),
        flush: true,
        children: jsx('div', {
          className: 'table-wrap',
          children: jsxs('table', {
            className: 'table cd-table',
            id: 'stg-table',
            children: [
              jsx('thead', { children: jsxs('tr', { children: [jsx('th', { className: 'col-sno', children: 'S NO' }), jsx('th', { children: 'Sequence' }), jsx('th', { children: 'Stage' }), jsx('th', { children: 'Description' }), jsx('th', { children: 'Branch' }), jsx('th', { children: 'Status' }), jsx('th', { style: { textAlign: 'right' }, children: 'Actions' })] }) }),
              jsx('tbody', {
                children: paged.loading
                  ? [jsx('tr', { children: jsx('td', { colSpan: 7, style: { padding: 24, color: 'var(--muted)' }, children: 'Loading…' }) }, 'l')]
                  : rows.length
                    ? rows.map((r, i) =>
                        jsxs('tr', {
                          'data-stage': r.name,
                          children: [
                            jsx('td', { className: 'col-sno', children: jsx('span', { className: `sno-pill ${i + offset < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: i + offset + 1 }) }),
                            jsx('td', { children: jsx('span', { style: { fontFamily: 'monospace' }, children: r.sequence }) }),
                            jsx('td', { children: jsx('b', { children: r.name }) }),
                            jsx('td', { children: jsx('span', { style: { fontSize: 'var(--fs-sm)', color: 'var(--muted)' }, children: r.description || '—' }) }),
                            jsx('td', { children: jsx(StatusPill, { kind: r.branch && r.branch !== 'All Branches' ? 'cobalt' : 'slate', children: r.branch || 'All Branches' }) }),
                            jsx('td', { children: jsx('button', { type: 'button', className: 'stg-status', title: 'Click to toggle status', onClick: () => toggle(r), style: { background: 'none', border: 0, cursor: 'pointer', padding: 0 }, children: jsx(StatusPill, { kind: r.status === 'Active' ? 'good' : 'warn', children: r.status }) }) }),
                            jsx('td', { style: { textAlign: 'right' }, children: rowActions(() => open(r), () => del(r), 'stage') })
                          ]
                        }, r._id)
                      )
                    : [jsx('tr', { className: 'cd-empty-row', children: jsx('td', { colSpan: 7, className: 'cd-empty-td', children: jsx(EmptyState, { icon: 'projects', title: 'No project stages found', text: 'Add a stage or adjust the filters.' }) }) }, 'e')]
              })
            ]
          })
        })
      }),
      paged.pager ? jsx('div', { className: 'pager-slot', children: paged.pager }) : null,
      modal &&
        jsx(ModalShell, {
          title: modal.id ? 'Edit Project Stage' : 'Add Project Stage',
          onClose: () => setModal(null),
          width: 460,
          children: jsxs('form', {
            onSubmit: save, id: 'stg-form', noValidate: true,
            children: [
              jsxs('div', {
                className: 'form-grid',
                children: [
                  field('Stage Name *', jsx('input', { className: 'input', id: 'stg-name', value: modal.name, onChange: (e) => setModal({ ...modal, name: e.target.value }), placeholder: 'e.g. Quality Review' })),
                  field('Sequence', jsx('input', { className: 'input', id: 'stg-seq', type: 'number', min: 0, value: modal.sequence, onChange: (e) => setModal({ ...modal, sequence: e.target.value }), placeholder: 'auto' })),
                  jsx(BranchSelectField, { id: 'stg-branch', allowAll: true, value: modal.branch, onChange: (e) => setModal({ ...modal, branch: e.target.value }) }),
                  field('Status', jsxs('select', { className: 'select', id: 'stg-status-select', value: modal.status, onChange: (e) => setModal({ ...modal, status: e.target.value }), children: [jsx('option', { value: '', children: 'Select status…' }), jsx('option', { value: 'Active', children: 'Active' }), jsx('option', { value: 'Inactive', children: 'Inactive' })] })),
                  field('Description', jsx('input', { className: 'input', id: 'stg-desc', value: modal.description, onChange: (e) => setModal({ ...modal, description: e.target.value }) }), true)
                ]
              }),
              err ? jsx('div', { id: 'stg-error', style: { color: 'var(--red, #ef4444)', fontSize: 'var(--fs-sm)', marginTop: 10 }, children: err }) : null,
              jsxs('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }, children: [jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setModal(null), children: 'Cancel' }), jsx('button', { type: 'submit', id: 'stg-save', className: 'btn btn--primary', children: modal.id ? 'Save Changes' : 'Create Stage' })] })
            ]
          })
        })
    ]
  });
}

export default function ClientsPage({ route }) {
  const globalState = useGlobalState();

  // (hook must run before any early return) the People directory was unified: /clients/people and /clients/companies both render Client Directory cleanly without reload
  useEffect(() => {
    if (route.sub === 'people') {
      try { history.replaceState(null, '', '/clients/companies'); } catch (e) {}
    }
    if (route.sub === 'projects') {
      window.__navigate ? window.__navigate('/projects') : (location.pathname = '/projects');
    }
  }, [route.sub]);

  if (route.sub === 'projects') return null;

  // If sub is 'c' -> render Client 360° Command Center (`me`)
  if (route.sub === 'c') {
    return jsx(Client360CommandCenter, { id: route.param }, route.param);
  }

  if (route.sub === 'new') return jsx(ClientFormPage, {}, 'new');
  if (route.sub === 'edit') return jsx(ClientFormPage, { editId: route.param }, 'edit-' + route.param);
  if (route.sub === 'service-types') return jsx(ServiceTypesPage, {}, 'svc');
  if (route.sub === 'project-stages') return jsx(ProjectStagesPage, {}, 'stg');

  return jsxs('div', {
    className: 'page',
    children: [
      jsx(PageHeader, {
        crumbs: [{ label: 'Clients' }, { label: 'Client Directory' }],
        title: 'Client Directory Master',
        sub: 'Institutional client portfolio, corporate coordinates, financial ledger telemetries, and 360° management.'
      }),
      jsx(ClientDirectoryMaster, { openId: route.param }, 'c')
    ]
  });
}
