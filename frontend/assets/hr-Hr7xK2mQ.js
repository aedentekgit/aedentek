/**
 * Tessly CRM — Human Resources & Payroll module.
 *
 * One ES module that renders the HR page that matches `route.sub`.
 * Every page shares the same shell: the shared `PageHeader` immediately
 * followed by the shared `Tabs` section bar, so the global
 * `.phead + .tabs` / `.phead:has(+ .tabs)` rules merge the header and the
 * section navigation into a single card (same DOM order as the Settings
 * page in `assets/settings-BaNs64Bm.js`).
 *
 * House style follows `assets/settings-BaNs64Bm.js` and
 * `assets/clients-BBlHr9Zo.js`:
 *   `.kpis` / `.kpi` stat cards, `.table-wrap` + `.table table--stack`
 *   tables, `.form-grid` + `.field` + `.input` / `.select` forms,
 *   `.st-actions` button rows, `toast(...)` notifications and a local
 *   `apiFetch` helper that degrades to an empty state when the HR API is
 *   offline.
 *
 * All money and computed payroll values come from the server. The client
 * only ever *previews* a value (monthly advance recovery, net take-home),
 * exactly as allowed by the API contract.
 */

import {
  useLiveSync,
  useDateFilter,
  BranchSelectField,
  a as AnimatedNumber,
  D as toast,
  Ft as ReactHooks,
  S as confirmModal,
  b as closeDrawer,
  c as EmptyState,
  ct as formatDateFull,
  g as SearchInput,
  h as StatusPill,
  i as CheckboxToggle,
  lt as formatLongDate,
  m as PageHeader,
  mt as formatNumber,
  r as Card,
  s as ModalDrawer,
  vt as Icon,
  w as openDrawer,
  y as Tabs,
  yt as jsxRuntime
} from './ui-D4_WaMI9.js';
import { usePaged } from './pager.js';
import { FormWizard, Panel, PreviewCard, useFormMode } from './wizard.js';
import { StaffOverviewDrawer, SalaryIncrementHistoryTable } from './hr-staff-overview.js';

const { useState, useEffect, useMemo, useRef, useLayoutEffect } = ReactHooks();

// The shared bundle exposes React's *automatic* runtime, where the third
// argument of jsx()/jsxs() is a KEY. This module is authored in the classic
// convention, where the third argument is the children. Every call site in
// this file passes children that way (verified: no call site uses the third
// argument as a key), so the two helpers below move children into
// props.children before delegating to the automatic runtime.
const __hrRuntime = jsxRuntime();
const Fragment = __hrRuntime.Fragment;
const __hrChildren = (props, children) => (
  children.length ? { ...props, children: children.length === 1 ? children[0] : children } : props
);
const jsx = (type, props, ...children) => __hrRuntime.jsx(type, __hrChildren(props, children));
const jsxs = (type, props, ...children) => __hrRuntime.jsxs(type, __hrChildren(props, children));

/* ------------------------------------------------------------------ *
 * Module registry
 * ------------------------------------------------------------------ */

const HR_MODULES = [
  { id: 'staff', label: 'Employees', href: '/hr/staff', icon: 'team' },
  { id: 'offer-letters', label: 'Offer Letters', href: '/hr/offer-letters', icon: 'receipt' },
  { id: 'branches', label: 'Branches', href: '/hr/branches', icon: 'building' },
  { id: 'attendance', label: 'Attendance', href: '/hr/attendance', icon: 'clock' },
  { id: 'daily-reports', label: 'Daily Reports', href: '/hr/daily-reports', icon: 'note' },
  { id: 'leave', label: 'Leave', href: '/hr/leave', icon: 'calendar' },
  { id: 'leave-types', label: 'Leave Types', href: '/hr/leave-types', icon: 'tag' },
  { id: 'shifts', label: 'Shifts', href: '/hr/shifts', icon: 'sun' },
  { id: 'salary', label: 'Salary', href: '/hr/salary', icon: 'card' },
  { id: 'advances', label: 'Advances', href: '/hr/advances', icon: 'receipt' },
  { id: 'adjustments', label: 'Adjustments', href: '/hr/adjustments', icon: 'layers' },
  { id: 'payroll', label: 'Payroll', href: '/hr/payroll', icon: 'finance' },
  { id: 'roles', label: 'Roles & Access', href: '/hr/roles', icon: 'lock' },
  { id: 'offer-letter-templates', label: 'Offer Letter Templates', href: '/hr/offer-letter-templates', icon: 'library' }
];

const HR_PAGES = {
  staff: {
    title: 'Employees',
    sub: 'Directory, payroll profile and portal access for everyone on the roster.'
  },
  'offer-letters': {
    title: 'Offer Letters',
    sub: 'Generate, preview and issue formal employment offer letters with automated compensation schedules.'
  },
  branches: {
    title: 'Branches',
    sub: 'Every branch of the business — the single source for all branch dropdowns.'
  },
  attendance: {
    title: 'Biometric Attendance',
    sub: 'Daily punch ledger with late marks, working hours and absences.'
  },
  'daily-reports': {
    title: 'Employee Daily Reports',
    sub: 'Daily check-in/out attendance, assigned task progress & work report submissions.'
  },
  leave: {
    title: 'Leave Requests',
    sub: 'Apply, approve and track leave together with its pay impact.'
  },
  'leave-types': {
    title: 'Leave Types',
    sub: 'Quota, paid status and branch scope for every leave type.'
  },
  shifts: {
    title: 'Shifts',
    sub: 'Roster templates with late marks, fines and shift allowance.'
  },
  salary: {
    title: 'Salary Structures',
    sub: 'Earnings and deductions per employee — gross and net are computed by the server.'
  },
  advances: {
    title: 'Salary Advances',
    sub: 'Issued advances with instalment recovery and outstanding balance.'
  },
  adjustments: {
    title: 'Payroll Adjustments',
    sub: 'One-off credits and deductions applied to a payroll period.'
  },
  payroll: {
    title: 'Payroll & Payslips',
    sub: 'Run, finalise and pay the monthly payroll.'
  },
  roles: {
    title: 'Roles & Access',
    sub: 'Create custom roles, configure page-level permissions, and control workspace access across your team.'
  },
  logins: {
    title: 'Login Accounts',
    sub: 'Manage portal login accounts, assigned roles, branch access, active status, and password resets.'
  },
  'offer-letter-templates': {
    title: 'Offer Letter Templates',
    sub: 'Customize employment offer templates, compensation breakdowns and contractual terms.'
  }
};

const DEFAULT_SUB = 'staff';

/* ------------------------------------------------------------------ *
 * API + formatting helpers
 * ------------------------------------------------------------------ */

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

const fmtINR = (val) => '₹ ' + Number(val || 0).toLocaleString('en-IN');
const fmtCount = (val) => formatNumber(Number(val || 0));
const asText = (val) => (val === undefined || val === null || val === '' ? '—' : String(val));
const fullDate = (val) => (val ? formatDateFull(String(val).slice(0, 10)) : '—');
const shortDate = (val) => (val ? formatLongDate(String(val).slice(0, 10)) : '—');
const toNum = (val) => (val === '' || val === undefined || val === null ? 0 : Number(val));

const TONE_BY_STATUS = {
  Active: 'good',
  Present: 'good',
  Approved: 'good',
  Paid: 'good',
  credit: 'good',
  Closed: 'info',
  Inactive: 'slate',
  Finalized: 'cobalt',
  Draft: 'warn',
  Pending: 'warn',
  Late: 'warn',
  'Half Day': 'warn',
  'On Leave': 'warn',
  Open: 'warn',
  Rejected: 'bad',
  Absent: 'bad',
  deduction: 'bad',
  Terminated: 'bad'
};

const toneFor = (value) => TONE_BY_STATUS[value] || 'slate';

/* ------------------------------------------------------------------ *
 * Data hooks
 * ------------------------------------------------------------------ */

function useCollection(url) {
  const [rows, setRows] = useState([]);
  const [kpis, setKpis] = useState(null);
  const [loading, setLoading] = useState(Boolean(url));
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  useLiveSync(() => {
    if (url) setTick((n) => n + 1);
  }, ['hr', 'staff', 'branches', 'roles', 'logins', 'shifts', 'leave-types', 'offer-letters', 'offer-letter-templates', 'accounts']);

  useEffect(() => {
    if (!url) return undefined;
    let alive = true;
    if (rows.length === 0) setLoading(true);
    apiFetch(url).then((res) => {
      if (!alive) return;
      const payload = res.data || {};
      if (res.ok && payload.success) {
        setRows(Array.isArray(payload.data) ? payload.data : []);
        setKpis(payload.kpis || null);
        setError('');
      } else {
        setRows([]);
        setKpis(null);
        setError(payload.message || res.error || 'The HR service is not reachable right now.');
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [url, tick]);

  const reload = () => setTick((n) => n + 1);
  return { rows, kpis, loading, error, reload };
}

function useStaffOptions(active) {
  const state = useCollection(active ? '/api/staff' : null);
  const options = useMemo(
    () =>
      state.rows.map((s) => ({
        value: s._id,
        label: s.name || s.staffCode || 'Unnamed employee'
      })),
    [state.rows]
  );
  return { options, loading: state.loading };
}

function useBranches(active = true) {
  const [branches, setBranches] = useState([]);
  const [tick, setTick] = useState(0);
  useLiveSync(() => {
    if (active) setTick((n) => n + 1);
  }, ['branches', 'hr', 'roles', 'logins']);
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    apiFetch('/api/hr/branches/options').then((res) => {
      if (!alive) return;
      const payload = res.data || {};
      if (res.ok && payload.success && Array.isArray(payload.data)) {
        const arr = [...payload.data];
        arr.defaultBranch = payload.defaultBranch || (arr.length > 0 ? arr[0] : '');
        setBranches(arr);
      }
    });
    return () => {
      alive = false;
    };
  }, [active, tick]);
  return branches;
}

/** Branch dropdown options, always including the record's current value. */
function branchOptions(list, current, withAll) {
  const out = withAll ? ['All Branches', ...list] : ['', ...list];
  if (current && out.indexOf(current) < 0) out.push(current);
  return out;
}

function useGlobalBranch() {
  const store = typeof window !== 'undefined' ? window.TesslyBranch : null;
  const [st, setSt] = useState(() => (store ? store.snapshot() : { activeBranch: 'All Branches', defaultBranch: '', branches: [], allowAll: true, locked: false }));
  useEffect(() => (store ? store.subscribe(setSt) : undefined), [store]);
  const branchParam = st.activeBranch && st.activeBranch !== 'All Branches' ? st.activeBranch : '';
  return {
    activeBranch: st.activeBranch || 'All Branches',
    branchParam,
    defaultBranch: st.defaultBranch || '',
    branches: st.branches || [],
    allowAll: st.allowAll !== false,
    locked: Boolean(st.locked)
  };
}

/* ------------------------------------------------------------------ *
 * Shared presentational primitives
 * ------------------------------------------------------------------ */

function renderKpiValue(val) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return jsx(AnimatedNumber, { className: 'kpi__value', value: val, fmt: (v) => fmtCount(Math.round(v)) });
  }
  if (typeof val === 'string') {
    const t = val.trim();
    const inrM = t.match(/^(-?)₹\s*([0-9,]+(?:\.[0-9]+)?)$/);
    if (inrM) {
      const sign = inrM[1] === '-' ? -1 : 1;
      const num = sign * Number(inrM[2].replace(/,/g, ''));
      const dec = inrM[2].includes('.') ? 2 : 0;
      if (Number.isFinite(num)) {
        return jsx(AnimatedNumber, {
          className: 'kpi__value',
          value: num,
          fmt: (v) => `${v < 0 ? '-' : ''}₹${new Intl.NumberFormat('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(dec ? Math.abs(v) : Math.round(Math.abs(v)))}`
        });
      }
    }
    const pctM = t.match(/^(-?[0-9]+(?:\.[0-9]+)?)\s*%$/);
    if (pctM) {
      const num = Number(pctM[1]);
      if (Number.isFinite(num)) return jsx(AnimatedNumber, { className: 'kpi__value', value: num, fmt: (v) => `${Math.round(v)}%` });
    }
    const intM = t.match(/^-?[0-9,]+$/);
    if (intM) {
      const num = Number(t.replace(/,/g, ''));
      if (Number.isFinite(num)) return jsx(AnimatedNumber, { className: 'kpi__value', value: num, fmt: (v) => fmtCount(Math.round(v)) });
    }
  }
  return jsx('span', { className: 'kpi__value', children: val });
}

function KpiRow({ items, className }) {
  return jsxs('div', {
    className: className ? `kpis ${className}` : 'kpis',
    children: items.filter(Boolean).map((item) =>
      jsxs('div', {
        className: 'kpi',
        'data-tone': item.tone,
        'data-tile': '',
        key: item.label,
        children: [
          jsxs('span', {
            className: 'kpi__label',
            children: [
              item.icon ? jsx('span', { className: 'kpi__icon', children: jsx(Icon, { name: item.icon }) }) : null,
              item.label
            ]
          }),
          renderKpiValue(item.value),
          item.foot ? jsx('span', { className: 'kpi__foot', children: item.foot }) : null
        ]
      })
    )
  });
}

function HrField({ label, required, error, className, asDiv, htmlFor, children }) {
  const Tag = asDiv ? 'div' : 'label';
  const labelNode = asDiv && htmlFor
    ? jsx('label', { className: 'field__label', htmlFor, children: required ? [label, jsx('b', { className: 'req', children: ' *' })] : label })
    : jsx('span', { className: 'field__label', children: required ? [label, jsx('b', { className: 'req', children: ' *' })] : label });
  return jsxs(Tag, {
    className: `field${error ? ' is-bad' : ''}${className ? ` ${className}` : ''}`,
    children: [
      jsxs('span', {
        className: 'field__label-row',
        children: [labelNode]
      }),
      children,
      error ? jsx('small', { className: 'field__err', children: error }) : null
    ]
  });
}

function ActionButton({ icon, label, onClick, disabled, variant = 'default', danger = false }) {
  return jsx('button', {
    type: 'button',
    className: `action-btn action-btn--${variant}${danger ? ' action-btn--delete' : ''}`,
    title: label,
    'aria-label': label,
    disabled: !!disabled,
    onClick,
    children: jsx(Icon, { name: icon })
  });
}

function RowActions({ onEdit, onDelete, editLabel = 'Edit', deleteLabel = 'Delete', extra = null }) {
  return jsxs('div', {
    className: 'hr-row-actions',
    children: [
      extra,
      jsx(ActionButton, {
        icon: 'edit',
        label: editLabel,
        variant: 'edit',
        onClick: onEdit
      }),
      jsx(ActionButton, {
        icon: 'trash',
        label: deleteLabel,
        variant: 'delete',
        danger: true,
        onClick: onDelete
      })
    ].filter(Boolean)
  });
}

function HrTable({ head, headNode, rows, renderRow, emptyTitle, emptyText, emptyIcon, paged, loading, loadingText }) {
  const offset = paged && paged.pagination ? paged.pagination.from - 1 : 0;
  let tableHead = Array.isArray(head) ? [...head] : head;
  const hasHead = Array.isArray(tableHead) && tableHead.length > 0;
  const hasSno = (hasHead && (tableHead[0] === 'S No' || tableHead[0] === 'S NO' || tableHead[0] === '#')) ||
    (headNode && headNode.props && Array.isArray(headNode.props.children) && headNode.props.children[0]?.key === 'sno');

  // Auto-detect if renderRow produces more cells than head (e.g. actions column omitted in head)
  if (hasHead && rows && rows.length > 0 && typeof renderRow === 'function') {
    try {
      const sample = renderRow(rows[0], 0);
      const cells = sample && sample.props && Array.isArray(sample.props.children)
        ? sample.props.children
        : (sample && sample.props && sample.props.children ? [sample.props.children] : []);
      const expectedCount = hasSno ? tableHead.length - 1 : tableHead.length;
      if (cells.length > expectedCount && !tableHead.some((h) => typeof h === 'string' && /action/i.test(h))) {
        tableHead.push('Actions');
      }
    } catch (e) { }
  }

  let theadElement = headNode;
  if (!headNode && hasHead) {
    const theadChildren = hasSno
      ? tableHead.map((h) => jsx('th', { key: h, style: { textAlign: 'center' }, children: h }))
      : [
        jsx('th', { key: 'sno', style: { width: 56, minWidth: 56, maxWidth: 56, textAlign: 'center', paddingLeft: 8, paddingRight: 8 }, children: 'S No' }),
        ...tableHead.map((h) => jsx('th', { key: h, style: { textAlign: 'center' }, children: h }))
      ];
    theadElement = jsx('tr', { children: theadChildren });
  } else if (headNode && !hasSno && headNode.props && Array.isArray(headNode.props.children)) {
    const snoTh = jsx('th', { key: 'sno', style: { width: 56, minWidth: 56, maxWidth: 56, textAlign: 'center', paddingLeft: 8, paddingRight: 8 }, children: 'S No' });
    theadElement = {
      ...headNode,
      props: {
        ...headNode.props,
        children: [snoTh, ...headNode.props.children]
      }
    };
  }
  const colCount = hasHead ? (hasSno ? tableHead.length : tableHead.length + 1) : (headNode ? 99 : 1);

  const tableEl = jsx('div', {
    className: 'table-wrap',
    children: jsxs('table', {
      className: 'table table--stack',
      children: [
        jsx('thead', { children: theadElement }),
        jsx('tbody', {
          children: !rows.length
            ? [jsx('tr', { key: 'empty', className: 'cd-empty-row', children: jsx('td', { colSpan: colCount, className: 'cd-empty-td', children: jsx(EmptyState, loading ? { icon: 'clock', title: 'Loading…', text: loadingText || 'Fetching the latest records.' } : { icon: emptyIcon || 'search', title: emptyTitle || 'Nothing to show yet', text: emptyText || '' }) }) })]
            : rows.map((row, i) => {
              const trNode = renderRow(row, i);
              if (!hasSno && trNode && trNode.props) {
                const existingChildren = Array.isArray(trNode.props.children) ? trNode.props.children : [trNode.props.children];
                const snoTd = jsx('td', {
                  key: 'sno-' + i,
                  style: { width: 56, minWidth: 56, maxWidth: 56, textAlign: 'center', paddingLeft: 8, paddingRight: 8, verticalAlign: 'middle' },
                  children: jsx('span', {
                    className: `sno-pill ${i + offset < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`,
                    children: i + offset + 1
                  })
                });
                return {
                  ...trNode,
                  props: {
                    ...trNode.props,
                    children: [snoTd, ...existingChildren]
                  }
                };
              }
              return trNode;
            })
        })
      ]
    })
  });
  return paged && paged.pager ? jsxs(Fragment, { children: [tableEl, paged.pager] }) : tableEl;
}

function HrToolbar({ children }) {
  return jsx('div', { className: 'toolbar hr-toolbar', children });
}

function PreviewBox({ title, children }) {
  return jsxs('div', {
    className: 'hr-preview',
    children: [
      jsx('span', { className: 'hr-preview__title', children: title }),
      jsx('div', { className: 'hr-preview__body', children })
    ]
  });
}

function ImpactChips({ impact }) {
  if (!impact) return null;
  return jsxs('div', {
    className: 'hr-impact',
    children: [
      jsxs('span', {
        className: 'hr-impact__chip',
        children: [jsx('small', { children: 'Days' }), jsx('b', { children: fmtCount(impact.days) })]
      }),
      jsxs('span', {
        className: 'hr-impact__chip hr-impact__chip--good',
        children: [jsx('small', { children: 'Paid days' }), jsx('b', { children: fmtCount(impact.paidDays) })]
      }),
      jsxs('span', {
        className: 'hr-impact__chip hr-impact__chip--bad',
        children: [jsx('small', { children: 'LOP days' }), jsx('b', { children: fmtCount(impact.lopDays) })]
      })
    ]
  });
}

function StatusCell({ value }) {
  if (!value) return jsx('span', { className: 'muted', children: '—' });
  return jsx(StatusPill, { kind: toneFor(value), children: value });
}

function SortHead({ label, field, sort, onSort, className }) {
  const on = sort.field === field;
  return jsx('th', {
    className: className || '',
    children: jsx('button', {
      type: 'button',
      className: `hr-sort${on ? ' is-on' : ''}`,
      onClick: () => onSort(field),
      children: [label, on ? jsx(Icon, { name: sort.dir === 'asc' ? 'up' : 'down' }) : null]
    })
  });
}

function sortRows(rows, sort, accessors) {
  const get = accessors[sort.field];
  if (!get) return rows;
  const factor = sort.dir === 'asc' ? 1 : -1;
  return rows.slice().sort((a, b) => {
    const av = get(a);
    const bv = get(b);
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor;
    return String(av ?? '').localeCompare(String(bv ?? '')) * factor;
  });
}

function matchesQuery(row, query, fields) {
  if (!query.trim()) return true;
  const q = query.trim().toLowerCase();
  return fields.some((f) => String(row[f] ?? '').toLowerCase().includes(q));
}

/* ------------------------------------------------------------------ *
 * Generic configuration-driven module
 * (Leave Types, Shifts, Salary Structures, Advances, Adjustments)
 * ------------------------------------------------------------------ */

const GROUP_LABELS = {
  earnings: 'Earnings',
  deductions: 'Deductions',
  theme: 'Theme & Typography'
};

const EARNING_KEYS = [
  'basic',
  'hra',
  'transportAllowance',
  'telephoneAllowance',
  'foodAllowance',
  'specialAllowance',
  'otherEarnings'
];
const DEDUCTION_KEYS = ['pf', 'esi', 'tds', 'otherDeductions'];

const numberField = (name, label, group) => ({
  name,
  label,
  type: 'number',
  group,
  placeholder: '0'
});
const textField = (name, label, extra) =>
  Object.assign({ name, label, type: 'text' }, extra || {});

const HR_MODULE_CONFIG = {
  branches: {
    endpoint: '/api/hr/branches',
    entity: 'branch',
    cardTitle: 'Branch directory',
    cardSub: 'Active branches appear in every branch dropdown across the CRM.',
    formTitle: 'Add branch',
    formSub: 'Renaming a branch updates the employees and leave types that use it.',
    needsStaff: false,
    initial: () => ({
      logo: '',
      themeColor: '',
      secondaryColor: '',
      themeMode: '',
      themeType: '',
      headerFont: '',
      paragraphFont: '',
      showThemeToggle: false,
      name: '',
      city: '',
      address: '',
      phone: '',
      email: '',
      manager: '',
      ipRestrictionMode: '',
      allowedIps: [],
      status: 'Active',
      isDefault: false
    }),
    fields: [
      { name: 'logo', label: 'Branch logo', type: 'image', span: 'span-2' },
      textField('name', 'Branch name', { required: true, placeholder: 'Bandra' }),
      textField('city', 'City', { placeholder: 'Mumbai' }),
      textField('manager', 'Branch manager', { placeholder: 'Full name' }),
      { name: 'phone', label: 'Phone', type: 'text', placeholder: '+91 98765 43210' },
      { name: 'email', label: 'Email', type: 'email', placeholder: 'branch@company.com' },
      {
        name: 'ipRestrictionMode',
        label: 'Office IP access mode',
        type: 'select',
        placeholder: 'Disabled (Access from anywhere)',
        options: [
          { value: 'attendance_only', label: 'Attendance only (Office Wi-Fi for punch)' },
          { value: 'strict', label: 'Strict (Office Wi-Fi for login & CRM)' }
        ]
      },
      {
        name: 'allowedIps',
        label: 'Allowed office public IP(s) / CIDR',
        type: 'ipList',
        span: 'span-2',
        placeholder: 'e.g. 49.205.112.40 or 49.205.112.0/24 (comma or new line separated)'
      },
      { name: 'address', label: 'Address', type: 'textarea', span: 'span-2', placeholder: 'Street, area' },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] },
      { name: 'isDefault', label: 'Default option', type: 'toggle', span: 'span-2', onText: 'Default branch', offText: 'Not the default', description: 'New records, filters and dropdowns across the CRM start with this branch.' },
      {
        name: 'themeColor',
        label: 'Primary Theme Color (Hex)',
        group: 'theme',
        type: 'color',
        span: 'span-2',
        placeholder: '#7627C4',
        description: 'Primary brand accent color (e.g. #7627c4) & branch badge color'
      },
      {
        name: 'secondaryColor',
        label: 'Secondary Theme Color (Hex)',
        group: 'theme',
        type: 'color',
        span: 'span-2',
        placeholder: '#4D33B6',
        description: 'Secondary supporting color token'
      },
      {
        name: 'themeMode',
        label: 'Theme Mode',
        group: 'theme',
        type: 'select',
        placeholder: 'Select mode…',
        options: ['Day', 'Night', 'Auto']
      },
      {
        name: 'themeType',
        label: 'Theme Type',
        group: 'theme',
        type: 'select',
        placeholder: 'Select type…',
        options: ['Lite', 'Dark']
      },
      {
        name: 'headerFont',
        label: 'Header Font Family',
        group: 'theme',
        type: 'select',
        placeholder: 'Select header font…',
        options: ['Outfit', 'Plus Jakarta Sans', 'Inter', 'Cabinet Grotesk']
      },
      {
        name: 'paragraphFont',
        label: 'Paragraph Font Family',
        group: 'theme',
        type: 'select',
        placeholder: 'Select paragraph font…',
        options: ['Inter', 'Plus Jakarta Sans', 'Roboto']
      },
      {
        name: 'showThemeToggle',
        label: 'Show Public Theme Switcher',
        group: 'theme',
        type: 'toggle',
        span: 'span-2',
        onText: 'Enabled',
        offText: 'Disabled',
        description: 'Allows visitors/users to toggle light and dark mode'
      }
    ],
    payload: (values) => {
      const cleanHex = (raw) => {
        const s = String(raw || '').trim().toLowerCase();
        return /^[0-9a-f]{6}$/.test(s) ? `#${s}` : s;
      };
      return {
        logo: values.logo || '',
        themeColor: cleanHex(values.themeColor),
        secondaryColor: cleanHex(values.secondaryColor),
        themeMode: values.themeMode || '',
        themeType: values.themeType || '',
        headerFont: values.headerFont || '',
        paragraphFont: values.paragraphFont || '',
        showThemeToggle: Boolean(values.showThemeToggle),
        name: values.name.trim(),
        city: (values.city || '').trim(),
        manager: (values.manager || '').trim(),
        phone: (values.phone || '').trim(),
        email: (values.email || '').trim(),
        ipRestrictionMode: values.ipRestrictionMode || 'disabled',
        allowedIps: Array.isArray(values.allowedIps)
          ? values.allowedIps
          : String(values.allowedIps || '').split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean),
        address: (values.address || '').trim(),
        status: values.status || 'Active',
        isDefault: Boolean(values.isDefault)
      };
    },
    kpis: (k) => [
      { label: 'Total branches', value: fmtCount(k.total), tone: 'cobalt', icon: 'building' },
      { label: 'Active branches', value: fmtCount(k.active), tone: 'teal', icon: 'check' },
      { label: 'Inactive branches', value: fmtCount(k.inactive), tone: 'amber', icon: 'clock' }
    ],
    columns: [
      {
        head: 'Icon',
        cell: (r) =>
          jsx('span', {
            className: 'branch-logo-thumb branch-logo-thumb--cell',
            style: r.themeColor ? { borderColor: r.themeColor, boxShadow: `0 0 0 2px ${r.themeColor}22`, color: r.themeColor } : undefined,
            children: r.logo ? jsx('img', { src: r.logo, alt: `${r.name} logo` }) : jsx(Icon, { name: 'building' })
          })
      },
      {
        head: 'Branch',
        cell: (r) => jsxs('span', {
          className: 'branch-name-cell',
          children: [
            r.themeColor ? jsx('span', { className: 'branch-color-dot', style: { background: r.themeColor }, title: `Theme: ${r.themeColor.toUpperCase()}` }) : null,
            jsx('b', { children: r.name })
          ]
        })
      },
      {
        head: 'Address',
        cell: (r) => r.address
          ? jsx('span', { className: 'branch-address', title: r.address, children: r.address })
          : jsx('span', { className: 'faint', children: '—' })
      },
      { head: 'City', cell: (r) => asText(r.city) },
      { head: 'Contact', cell: (r) => asText(r.phone || r.email) },
      { head: 'Employees', cell: (r) => fmtCount(r.staffCount) },
      {
        head: 'Office IP',
        cell: (r) => {
          const ips = Array.isArray(r.allowedIps) ? r.allowedIps.filter(Boolean) : [];
          const mode = r.ipRestrictionMode || 'disabled';
          const modeLabel = mode === 'strict' ? 'Strict' : (mode === 'attendance_only' ? 'Attendance' : 'Open');
          const tone = mode === 'strict' ? 'strict' : (mode === 'attendance_only' ? 'amber' : 'neutral');
          if (!ips.length && mode === 'disabled') {
            return jsx('span', { className: 'faint', children: 'Any IP (Open)' });
          }
          return jsxs('div', {
            className: 'branch-ip-cell',
            children: [
              jsx('span', { className: `branch-ip-badge branch-ip-badge--${tone}`, children: modeLabel }),
              ips.length
                ? jsxs('span', {
                  className: 'branch-ip-list',
                  title: ips.join(', '),
                  children: [ips[0], ips.length > 1 ? ` +${ips.length - 1}` : '']
                })
                : jsx('span', { className: 'faint', children: 'No IP set' })
            ]
          });
        }
      },
      {
        head: 'Default',
        cell: (r) => r.isDefault
          ? jsxs('span', { className: 'branch-default-pill', children: [jsx(Icon, { name: 'check' }), 'Default'] })
          : jsx('span', { className: 'faint', children: '—' })
      },
      { head: 'Status', cell: (r) => jsx(StatusCell, { value: r.status }) }
    ],
    // Overall head-count across all branches, shown beside the search.
    toolbarExtra: (k, rows) => {
      const n = typeof k.employees === 'number' ? k.employees : rows.reduce((t, r) => t + (r.staffCount || 0), 0);
      return jsxs('span', { className: 'branch-emp-total', children: [jsx(Icon, { name: 'team' }), jsx('b', { children: fmtCount(n) }), ` employee${n === 1 ? '' : 's'} across all branches`] });
    },
    label: (r) => r.name
  },

  'leave-types': {
    endpoint: '/api/hr/leave-types',
    entity: 'leave type',
    cardTitle: 'Leave type catalogue',
    cardSub: 'Quotas, paid status and branch scope for every leave type.',
    formTitle: 'Add leave type',
    needsStaff: false,
    initial: () => ({
      name: '',
      monthlyQuota: '',
      annualQuota: '',
      paid: false,
      branch: '',
      status: 'Active'
    }),
    fields: [
      textField('name', 'Leave type name', { required: true, placeholder: 'Casual Leave' }),
      numberField('monthlyQuota', 'Monthly quota', 'main'),
      numberField('annualQuota', 'Annual quota', 'main'),
      { name: 'paid', label: 'Paid leave', type: 'toggle', onText: 'Paid', offText: 'Unpaid' },
      { name: 'branch', label: 'Branch scope', type: 'branch' },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] }
    ],
    payload: (values) => ({
      name: values.name.trim(),
      monthlyQuota: toNum(values.monthlyQuota),
      annualQuota: toNum(values.annualQuota),
      paid: Boolean(values.paid),
      branch: (values.branch || '').trim() || 'All Branches',
      status: values.status
    }),
    kpis: (k) => [
      { label: 'Total types', value: fmtCount(k.total), tone: 'cobalt', icon: 'tag' },
      { label: 'Paid types', value: fmtCount(k.paid), tone: 'teal', icon: 'check' },
      { label: 'Unpaid types', value: fmtCount(k.unpaid), tone: 'amber', icon: 'clock' }
    ],
    columns: [
      {
        head: 'Type',
        cell: (r) => jsx('b', { children: r.name })
      },
      { head: 'Monthly', cell: (r) => `${fmtCount(r.monthlyQuota)} days` },
      { head: 'Annual', cell: (r) => `${fmtCount(r.annualQuota)} days` },
      {
        head: 'Paid',
        cell: (r) => jsx(StatusPill, { kind: r.paid ? 'good' : 'warn', children: r.paid ? 'Paid' : 'Unpaid' })
      },
      { head: 'Branch', cell: (r) => asText(r.branch) },
      { head: 'Status', cell: (r) => jsx(StatusCell, { value: r.status }) }
    ],
    label: (r) => r.name
  },

  shifts: {
    endpoint: '/api/hr/shifts',
    entity: 'shift',
    cardTitle: 'Shift roster',
    cardSub: 'Every shift template with its late-mark rule and allowance.',
    formTitle: 'Add shift',
    formSub: 'Late marks are fined from the start time, flat or per minute.',
    needsStaff: false,
    initial: () => ({
      name: '',
      startTime: '',
      endTime: '',
      lateAfter: '',
      lateDeduction: '',
      lateDeductionPerMin: '',
      shiftAllowance: '',
      branch: '',
      status: 'Active'
    }),
    fields: [
      textField('name', 'Shift name', { required: true, placeholder: 'General Shift' }),
      { name: 'startTime', label: 'Start time', type: 'time' },
      { name: 'endTime', label: 'End time', type: 'time' },
      { name: 'lateAfter', label: 'Late after', type: 'time' },
      numberField('lateDeduction', 'Flat late fine', 'main'),
      numberField('lateDeductionPerMin', 'Late fine per minute', 'main'),
      numberField('shiftAllowance', 'Shift allowance', 'main'),
      { name: 'branch', label: 'Branch scope', type: 'branch' },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] }
    ],
    payload: (values) => ({
      name: values.name.trim(),
      startTime: values.startTime,
      endTime: values.endTime,
      lateAfter: values.lateAfter,
      lateDeduction: toNum(values.lateDeduction),
      lateDeductionPerMin: toNum(values.lateDeductionPerMin),
      shiftAllowance: toNum(values.shiftAllowance),
      branch: values.branch || 'All Branches',
      status: values.status
    }),
    kpis: (k) => [
      { label: 'Total shifts', value: fmtCount(k.total), tone: 'cobalt', icon: 'sun' },
      { label: 'Active shifts', value: fmtCount(k.active), tone: 'teal', icon: 'check' },
      { label: 'With allowance', value: fmtCount(k.withAllowance), tone: 'amber', icon: 'card' }
    ],
    columns: [
      { head: 'Shift', cell: (r) => jsx('b', { children: r.name }) },
      { head: 'Timings', cell: (r) => `${asText(r.startTime)} – ${asText(r.endTime)}` },
      { head: 'Late after', cell: (r) => asText(r.lateAfter) },
      {
        head: 'Late fine',
        cell: (r) =>
          `${fmtINR(r.lateDeduction)}${Number(r.lateDeductionPerMin) ? ` + ${fmtINR(r.lateDeductionPerMin)}/min` : ''}`
      },
      { head: 'Allowance', cell: (r) => fmtINR(r.shiftAllowance) },
      { head: 'Branch', cell: (r) => asText(r.branch || 'All Branches') },
      { head: 'Status', cell: (r) => jsx(StatusCell, { value: r.status }) }
    ],
    label: (r) => r.name
  },

  salary: {
    endpoint: '/api/salary-structures',
    entity: 'salary structure',
    cardTitle: 'Salary structures',
    cardSub: 'Gross, deductions and net are computed by the server on every save.',
    formTitle: 'Add salary structure',
    formSub: 'Earnings and deductions for one employee, effective from a date.',
    needsStaff: true,
    initial: () => ({
      staffRef: '',
      effectiveFrom: '',
      status: 'Active',
      basic: '',
      hra: '',
      transportAllowance: '',
      telephoneAllowance: '',
      foodAllowance: '',
      specialAllowance: '',
      otherEarnings: '',
      pf: '',
      esi: '',
      tds: '',
      otherDeductions: ''
    }),
    fields: [
      { name: 'staffRef', label: 'Employee', type: 'staff', required: true, span: 'span-2' },
      { name: 'effectiveFrom', label: 'Effective from', type: 'date' },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] },
      numberField('basic', 'Basic', 'earnings'),
      numberField('hra', 'HRA', 'earnings'),
      numberField('transportAllowance', 'Transport allowance', 'earnings'),
      numberField('telephoneAllowance', 'Telephone allowance', 'earnings'),
      numberField('foodAllowance', 'Food allowance', 'earnings'),
      numberField('specialAllowance', 'Special allowance', 'earnings'),
      numberField('otherEarnings', 'Other earnings', 'earnings'),
      numberField('pf', 'PF', 'deductions'),
      numberField('esi', 'ESI', 'deductions'),
      numberField('tds', 'TDS', 'deductions'),
      numberField('otherDeductions', 'Other deductions', 'deductions')
    ],
    payload: (values) => {
      const out = {
        staffRef: values.staffRef,
        effectiveFrom: values.effectiveFrom,
        status: values.status
      };
      EARNING_KEYS.forEach((k) => {
        out[k] = toNum(values[k]);
      });
      DEDUCTION_KEYS.forEach((k) => {
        out[k] = toNum(values[k]);
      });
      return out;
    },
    preview: (values) => {
      const gross = EARNING_KEYS.reduce((sum, k) => sum + toNum(values[k]), 0);
      const deductions = DEDUCTION_KEYS.reduce((sum, k) => sum + toNum(values[k]), 0);
      return jsxs('div', {
        className: 'hr-preview__row',
        children: [
          jsx('span', { children: 'Gross earnings (preview)' }),
          jsx('b', { children: fmtINR(gross) })
        ]
      });
    },
    kpis: (k) => [
      { label: 'Structures', value: fmtCount(k.total), tone: 'cobalt', icon: 'card' },
      { label: 'Active', value: fmtCount(k.active), tone: 'teal', icon: 'check' },
      { label: 'Total gross', value: fmtINR(k.totalGross), tone: 'slate', icon: 'finance' },
      { label: 'Total net', value: fmtINR(k.totalNet), tone: 'amber', icon: 'receipt' }
    ],
    columns: [
      {
        head: 'Employee',
        cell: (r) =>
          jsxs('span', {
            className: 'li__main',
            children: [jsx('b', { children: r.staffName || '—' }), jsx('small', { children: r.staffId || '' })]
          })
      },
      { head: 'Effective from', cell: (r) => shortDate(r.effectiveFrom) },
      { head: 'Gross', cell: (r) => fmtINR(r.gross) },
      { head: 'Deductions', cell: (r) => fmtINR(r.totalDeductions) },
      { head: 'Net', cell: (r) => jsx('b', { children: fmtINR(r.netSalary) }) },
      { head: 'Status', cell: (r) => jsx(StatusCell, { value: r.status }) }
    ],
    label: (r) => r.staffName
  },

  advances: {
    endpoint: '/api/hr/advances',
    entity: 'salary advance',
    cardTitle: 'Advance ledger',
    cardSub: 'Issued advances, instalment recovery and the outstanding balance.',
    formTitle: 'Issue salary advance',
    formSub: 'The server rounds the monthly recovery up to the next rupee.',
    needsStaff: true,
    initial: () => ({
      staffRef: '',
      amount: '',
      installments: '',
      issuedDate: '',
      reason: '',
      status: 'Active'
    }),
    fields: [
      { name: 'staffRef', label: 'Employee', type: 'staff', required: true, span: 'span-2' },
      numberField('amount', 'Amount', 'main'),
      numberField('installments', 'Instalments', 'main'),
      { name: 'issuedDate', label: 'Issued date', type: 'date' },
      textField('reason', 'Reason', { placeholder: 'Festival advance' }),
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Closed'] }
    ],
    payload: (values) => ({
      staffRef: values.staffRef,
      amount: toNum(values.amount),
      installments: Math.max(1, toNum(values.installments)),
      issuedDate: values.issuedDate,
      reason: values.reason.trim(),
      status: values.status
    }),
    preview: (values) => {
      const amount = toNum(values.amount);
      const installments = Math.max(1, toNum(values.installments));
      return jsxs('div', {
        className: 'hr-preview__row',
        children: [
          jsx('span', { children: 'Monthly recovery (preview)' }),
          jsx('b', { children: fmtINR(Math.ceil(amount / installments)) })
        ]
      });
    },
    kpis: (k) => [
      { label: 'Active advances', value: fmtCount(k.active), tone: 'cobalt', icon: 'receipt' },
      { label: 'Outstanding', value: fmtINR(k.outstanding), tone: 'amber', icon: 'clock' },
      { label: 'Disbursed', value: fmtINR(k.disbursed), tone: 'teal', icon: 'check' }
    ],
    columns: [
      { head: 'Employee', cell: (r) => jsx('b', { children: r.staffName || '—' }) },
      { head: 'Amount', cell: (r) => fmtINR(r.amount) },
      { head: 'Instalments', cell: (r) => `${fmtCount(r.installments)} × ${fmtINR(r.perInstallment)}` },
      { head: 'Recovered', cell: (r) => fmtINR(r.recovered) },
      { head: 'Balance', cell: (r) => jsx('b', { children: fmtINR(r.balance) }) },
      { head: 'Issued', cell: (r) => shortDate(r.issuedDate) },
      { head: 'Status', cell: (r) => jsx(StatusCell, { value: r.status }) }
    ],
    label: (r) => r.staffName
  },

  adjustments: {
    endpoint: '/api/hr/adjustments',
    entity: 'payroll adjustment',
    cardTitle: 'Adjustment registry',
    cardSub: 'One-off credits and deductions that land in a single payroll period.',
    formTitle: 'Add adjustment',
    formSub: 'Credits add to the payout, deductions are taken out of it.',
    needsStaff: true,
    initial: () => ({
      staffRef: '',
      period: '',
      type: '',
      label: '',
      amount: ''
    }),
    fields: [
      { name: 'staffRef', label: 'Employee', type: 'staff', required: true, span: 'span-2' },
      { name: 'period', label: 'Period (YYYY-MM)', type: 'month', required: true },
      { name: 'type', label: 'Type', type: 'select', options: ['credit', 'deduction'] },
      textField('label', 'Label', { placeholder: 'Festival bonus', span: 'span-2' }),
      numberField('amount', 'Amount', 'main')
    ],
    payload: (values) => ({
      staffRef: values.staffRef,
      period: values.period,
      type: values.type,
      label: values.label.trim(),
      amount: toNum(values.amount)
    }),
    kpis: (k) => [
      { label: 'Adjustments', value: fmtCount(k.total), tone: 'cobalt', icon: 'layers' },
      { label: 'Credits', value: fmtINR(k.credits), tone: 'teal', icon: 'up' },
      { label: 'Deductions', value: fmtINR(k.deductions), tone: 'amber', icon: 'down' }
    ],
    columns: [
      { head: 'Employee', cell: (r) => jsx('b', { children: r.staffName || '—' }) },
      { head: 'Period', cell: (r) => asText(r.period) },
      { head: 'Type', cell: (r) => jsx(StatusPill, { kind: toneFor(r.type), children: r.type }) },
      { head: 'Label', cell: (r) => asText(r.label) },
      { head: 'Amount', cell: (r) => fmtINR(r.amount) }
    ],
    label: (r) => r.label || r.staffName
  }
};

function GenericHrModule({ config }) {
  const staff = useStaffOptions(config.needsStaff);
  const hasBranchField = config.fields.some((f) => f.type === 'branch');
  const branchList = useBranches(hasBranchField);
  const { branchParam: gBranch } = useGlobalBranch();
  const [values, setValues] = useState(config.initial);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [ipDetecting, setIpDetecting] = useState(false);
  const [detectedIpInfo, setDetectedIpInfo] = useState(null);
  const [query, setQuery] = useState('');
  const hasBranchScope = hasBranchField || config.endpoint === '/api/hr/advances' || config.endpoint === '/api/hr/adjustments' || config.endpoint === '/api/salary-structures';
  const paged = usePaged(config.endpoint, { q: query.trim(), ...(hasBranchScope && gBranch ? { branch: gBranch } : {}) });
  const { rows, kpis, loading, error, reload } = paged;
  const total = paged.pagination ? paged.pagination.total : 0;

  const kpiData = kpis || {};
  const visible = rows;

  const setValue = (name, value) => setValues((prev) => ({ ...prev, [name]: value }));

  const startEdit = (row) => {
    const next = config.initial();
    config.fields.forEach((f) => {
      if (row[f.name] !== undefined && row[f.name] !== null) next[f.name] = row[f.name];
    });
    setValues(next);
    setDetectedIpInfo(null);
    setEditingId(row._id);
  };

  const resetForm = () => {
    setValues(config.initial());
    setDetectedIpInfo(null);
    setEditingId(null);
  };

  const handleSubmit = async (ev) => {
    ev.preventDefault();
    if (saving) return;
    const missing = config.fields.find((f) => {
      if (!f.required) return false;
      const value = values[f.name];
      return value === '' || value === undefined || value === null;
    });
    if (missing) {
      toast(`${missing.label} is required`, { icon: 'x' });
      return;
    }
    if (config.endpoint === '/api/hr/branches') {
      const modeVal = values.ipRestrictionMode || 'disabled';
      const parsedIps = Array.isArray(values.allowedIps)
        ? values.allowedIps
        : String(values.allowedIps || '').split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
      if (modeVal !== 'disabled' && parsedIps.length === 0) {
        toast('Add at least one office public IP or CIDR before enabling office IP restriction', { icon: 'x' });
        return;
      }
    }
    if (hasBranchField && window.TesslyBranch) {
      const brVal = values.branch || branchList.defaultBranch || 'All Branches';
      const brErr = window.TesslyBranch.validate(brVal, { allowAll: true });
      if (brErr) {
        toast(brErr, { icon: 'x' });
        return;
      }
    }
    setSaving(true);
    const url = editingId ? `${config.endpoint}/${editingId}` : config.endpoint;
    const res = await apiFetch(url, {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(config.payload(values))
    });
    setSaving(false);
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || `${config.entity} saved`, { icon: 'check' });
      resetForm();
      reload();
      if (config.entity === 'branch') window.TesslyBranch?.refresh?.(true);
    } else {
      toast((res.data && res.data.message) || res.error || `Could not save the ${config.entity}`, { icon: 'x' });
    }
  };

  const handleDelete = async (row, anchor) => {
    const ok = await confirmModal(
      {
        title: `Delete this ${config.entity}?`,
        text: `${config.label(row) || 'This record'} will be permanently removed.`,
        ok: 'Delete',
        danger: true
      },
      anchor
    );
    if (!ok) return;
    const res = await apiFetch(`${config.endpoint}/${row._id}`, { method: 'DELETE' });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || `${config.entity} deleted`, { icon: 'trash' });
      reload();
      if (config.entity === 'branch') window.TesslyBranch?.refresh?.(true);
    } else {
      toast((res.data && res.data.message) || res.error || `Could not delete the ${config.entity}`, { icon: 'x' });
    }
  };

  const groups = [];
  config.fields.forEach((f) => {
    const name = f.group || 'main';
    let bucket = groups.find((g) => g.name === name);
    if (!bucket) {
      bucket = { name, label: GROUP_LABELS[name] || '', fields: [] };
      groups.push(bucket);
    }
    bucket.fields.push(f);
  });

  const renderControl = (field) => {
    const value = values[field.name];
    if (field.type === 'toggle') {
      // Setting row: switch + state line + description, left-aligned in a soft bordered box.
      return jsxs('label', {
        className: 'toggle-control toggle-row' + (value ? ' is-on' : ''),
        children: [
          jsx(CheckboxToggle, {
            on: Boolean(value),
            label: field.label,
            onChange: () => setValue(field.name, !value)
          }),
          jsxs('span', {
            className: 'toggle-row__txt',
            children: [
              jsx('b', { children: value ? (field.onText || 'Enabled') : (field.offText || 'Disabled') }),
              jsx('small', { children: field.description || 'Set as default option' })
            ]
          })
        ]
      });
    }
    if (field.type === 'select') {
      const normalizedVal = field.name === 'ipRestrictionMode' && value === 'disabled'
        ? ''
        : (value === undefined ? '' : value);
      return jsx(
        'select',
        {
          className: 'select',
          name: field.name,
          value: normalizedVal,
          onChange: (ev) => setValue(field.name, ev.target.value)
        },
        [
          jsx('option', { value: '', key: '__none', children: field.placeholder || 'Select…' }),
          ...(field.options || []).map((opt) => {
            const ov = typeof opt === 'object' && opt !== null ? opt.value : opt;
            const ol = typeof opt === 'object' && opt !== null ? opt.label : opt;
            return jsx('option', { value: ov, key: String(ov), children: ol });
          })
        ]
      );
    }
    if (field.type === 'ipList') {
      const textVal = Array.isArray(value) ? value.join(', ') : String(value || '');
      const chips = Array.isArray(value)
        ? value.filter(Boolean)
        : String(value || '').split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
      const handleDetectIp = async () => {
        if (ipDetecting) return;
        setIpDetecting(true);
        try {
          const res = await apiFetch('/api/hr/branches/my-ip');
          const ip = res?.data?.data?.ip || '';
          const matched = res?.data?.data?.matchedBranches || [];
          if (!res.ok || !ip) {
            toast((res.data && res.data.message) || 'Could not detect current public IP', { icon: 'x' });
            return;
          }
          setDetectedIpInfo({ ip, matchedBranches: matched });
          const next = chips.some((c) => c.toLowerCase() === ip.toLowerCase()) ? chips : [...chips, ip];
          setValue(field.name, next.join(', '));
          toast(`Detected office public IP: ${ip}`, { icon: 'check' });
        } finally {
          setIpDetecting(false);
        }
      };
      const removeChip = (targetIp) => {
        const next = chips.filter((c) => c.toLowerCase() !== targetIp.toLowerCase());
        setValue(field.name, next.join(', '));
      };
      return jsxs('div', {
        className: 'ip-list-field',
        children: [
          jsxs('div', {
            className: 'ip-list-field__row',
            children: [
              jsx('input', {
                className: 'input',
                type: 'text',
                name: field.name,
                'data-testid': 'branch-allowed-ips-input',
                autoComplete: 'off',
                autoCorrect: 'off',
                autoCapitalize: 'none',
                spellCheck: false,
                value: textVal,
                placeholder: field.placeholder || 'e.g. 49.205.112.40, 49.205.112.0/24',
                onChange: (ev) => setValue(field.name, ev.target.value)
              }),
              jsx('button', {
                type: 'button',
                className: 'btn btn--ghost btn--sm ip-list-field__detect',
                'data-testid': 'detect-office-ip-btn',
                disabled: ipDetecting,
                onClick: handleDetectIp,
                children: ipDetecting ? 'Detecting…' : 'Use Current Public IP'
              })
            ]
          }),
          chips.length
            ? jsx('div', {
              className: 'ip-list-field__chips',
              children: chips.map((ipEntry) =>
                jsxs('span', {
                  className: 'ip-chip',
                  key: ipEntry,
                  children: [
                    jsx('code', { children: ipEntry }),
                    jsx('button', {
                      type: 'button',
                      className: 'ip-chip__remove',
                      'aria-label': `Remove IP ${ipEntry}`,
                      onClick: () => removeChip(ipEntry),
                      children: '×'
                    })
                  ]
                })
              )
            })
            : null,
          jsx('small', {
            className: 'faint ip-list-field__hint',
            'aria-live': 'polite',
            children: detectedIpInfo
              ? `Detected public IP: ${detectedIpInfo.ip}${detectedIpInfo.matchedBranches.length ? ` · Currently matches: ${detectedIpInfo.matchedBranches.map((b) => b.name).join(', ')}` : ' · Not yet matched to any active branch'}`
              : 'Enter static office broadband WAN IP(s) or CIDR subnets. Super Admins and logins marked "Allow remote access" are exempt.'
          })
        ]
      });
    }
    if (field.type === 'branch') {
      const effBranch = value !== undefined && value !== null ? value : '';
      return jsx(BranchSelectField, {
        value: effBranch,
        hideLabel: true,
        allowAll: true,
        extraOptions: branchList,
        onChange: (ev) => setValue(field.name, ev && ev.target ? ev.target.value : ev)
      });
    }
    if (field.type === 'staff') {
      return jsx(
        'select',
        {
          className: 'select',
          value: value || '',
          onChange: (ev) => setValue(field.name, ev.target.value)
        },
        [
          jsx('option', {
            value: '',
            key: '__none',
            children: staff.loading ? 'Loading employees…' : 'Select an employee'
          }),
          ...staff.options.map((opt) => jsx('option', { value: opt.value, key: opt.value, children: opt.label }))
        ]
      );
    }
    if (field.type === 'color') {
      const BRANCH_SWATCHES = ['#1f2937', '#347571', '#3f8447', '#96c941', '#a55621', '#d9642b', '#ac2b41', '#8a3de0', '#7627c4', '#2a4fd2', '#3a62e5', '#3883c3'];
      const curHex = String(value || '').trim().toLowerCase();
      const validHex = /^#[0-9a-f]{6}$/.test(curHex) ? curHex : '';
      const presets = validHex && !BRANCH_SWATCHES.includes(validHex) ? [...BRANCH_SWATCHES, validHex] : BRANCH_SWATCHES;
      return jsxs('div', {
        className: 'branch-color-field',
        'data-testid': `branch-color-picker-${field.name}`,
        children: [
          jsxs('div', {
            className: 'branch-color-swatches',
            role: 'radiogroup',
            'aria-label': `${field.label} presets`,
            children: [
              ...presets.map((hex) =>
                jsx('button', {
                  key: hex,
                  type: 'button',
                  role: 'radio',
                  'aria-checked': String(validHex === hex),
                  title: hex.toUpperCase(),
                  className: 'branch-color-sw' + (validHex === hex ? ' is-on' : ''),
                  style: { background: hex },
                  onClick: () => setValue(field.name, hex),
                  children: validHex === hex
                    ? jsx(Icon, { name: 'check' })
                    : null
                })
              ),
              jsxs('div', {
                className: 'branch-color-hex',
                title: 'Enter hex color code or click swatch wheel',
                onClick: (ev) => {
                  if (ev.target.closest('.branch-color-wheel-wrap')) return;
                  const inp = ev.currentTarget.querySelector('.branch-color-input');
                  if (inp) inp.focus();
                },
                children: [
                  jsxs('span', {
                    className: 'branch-color-wheel-wrap',
                    style: validHex ? { background: validHex } : undefined,
                    children: [
                      jsx('input', {
                        type: 'color',
                        className: 'branch-color-wheel',
                        'aria-label': `Choose custom ${field.label}`,
                        value: validHex || (field.name === 'secondaryColor' ? '#4d33b6' : '#7627c4'),
                        onChange: (ev) => setValue(field.name, ev.target.value.toLowerCase())
                      }),
                      jsx('span', { className: 'branch-color-wheel-dot', style: { background: validHex || (field.name === 'secondaryColor' ? '#4d33b6' : '#7627c4') } })
                    ]
                  }),
                  jsx('input', {
                    id: `branch-hex-${field.name}`,
                    type: 'text',
                    className: 'branch-color-input',
                    value: value || '',
                    placeholder: field.placeholder || 'Default',
                    spellCheck: false,
                    autoComplete: 'off',
                    'aria-label': `${field.label} hex code`,
                    onChange: (ev) => {
                      const raw = ev.target.value.replace(/\s+/g, '').slice(0, 7);
                      const full = /^#?[0-9a-fA-F]{6}$/.test(raw)
                        ? (raw.startsWith('#') ? raw.toLowerCase() : `#${raw.toLowerCase()}`)
                        : raw;
                      setValue(field.name, full);
                    },
                    onBlur: (ev) => {
                      const raw = ev.target.value.replace(/\s+/g, '');
                      if (/^[0-9a-fA-F]{6}$/.test(raw)) {
                        setValue(field.name, `#${raw.toLowerCase()}`);
                      } else if (raw !== ev.target.value) {
                        setValue(field.name, raw);
                      }
                    }
                  })
                ]
              }),
              validHex
                ? jsx('button', {
                  type: 'button',
                  className: 'btn btn--sm btn--ghost',
                  onClick: () => setValue(field.name, ''),
                  children: 'Use default'
                })
                : null
            ]
          }),
          field.description ? jsx('small', { className: 'faint', children: field.description }) : null
        ]
      });
    }
    if (field.type === 'image') {
      const onPick = (ev) => {
        const file = ev.target.files && ev.target.files[0];
        ev.target.value = '';
        if (!file) return;
        if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { toast('Logo must be a PNG, JPEG or WebP image', { icon: 'x' }); return; }
        if (file.size > 1024 * 1024) { toast('Logo must be under 1 MB', { icon: 'x' }); return; }
        const reader = new FileReader();
        reader.onload = () => setValue(field.name, String(reader.result || ''));
        reader.readAsDataURL(file);
      };
      return jsxs('div', {
        className: 'branch-logo-field',
        children: [
          jsx('span', {
            className: 'branch-logo-thumb branch-logo-thumb--lg',
            children: value ? jsx('img', { src: value, alt: 'Branch logo' }) : jsx(Icon, { name: 'building' })
          }),
          jsxs('label', {
            className: 'btn btn--sm',
            children: [value ? 'Change logo' : 'Upload logo', jsx('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onChange: onPick })]
          }),
          value ? jsx('button', { type: 'button', className: 'btn btn--sm btn--ghost', onClick: () => setValue(field.name, ''), children: 'Remove' }) : null,
          jsx('small', { className: 'faint', children: 'PNG, JPEG or WebP · max 1 MB' })
        ]
      });
    }
    if (field.type === 'textarea') {
      return jsx('textarea', {
        className: 'textarea',
        rows: 3,
        value: value === undefined ? '' : value,
        placeholder: field.placeholder || '',
        onChange: (ev) => setValue(field.name, ev.target.value)
      });
    }
    return jsx('input', {
      className: 'input',
      type: field.type === 'number' ? 'number' : field.type,
      step: field.type === 'number' ? 'any' : undefined,
      value: value === undefined || value === null ? '' : value,
      placeholder: field.placeholder || '',
      onChange: (ev) => setValue(field.name, ev.target.value)
    });
  };

  return jsxs('div', {
    className: 'hr-stack',
    children: [
      jsx(KpiRow, { items: config.kpis(kpiData) }),
      error
        ? jsx('div', {
          className: 'hr-banner hr-banner--bad',
          children: [jsx(Icon, { name: 'x' }), jsx('span', { children: error })]
        })
        : null,
      jsxs('div', {
        className: 'st-grid hr-split',
        children: [
          jsx(Card, {
            title: editingId ? `Edit ${config.entity}` : config.formTitle,
            sub: config.formSub,
            tools: editingId
              ? jsx('button', {
                type: 'button',
                className: 'btn btn--sm btn--ghost',
                onClick: resetForm,
                children: 'Cancel edit'
              })
              : null,
            children: jsxs('form', {
              noValidate: true,
              onSubmit: handleSubmit,
              children: [
                ...groups.map((group) =>
                  jsxs('section', {
                    className: 'hr-group',
                    key: group.name,
                    children: [
                      group.label ? jsx('h4', { className: 'hr-group__title', children: group.label }) : null,
                      jsxs('div', {
                        className: 'form-grid',
                        children: group.fields.map((field) =>
                          jsx(HrField, {
                            key: field.name,
                            label: field.label,
                            required: field.required,
                            className: field.span || '',
                            asDiv: ['color', 'ipList', 'image', 'branch'].includes(field.type),
                            htmlFor: field.type === 'color' ? `branch-hex-${field.name}` : undefined,
                            children: renderControl(field)
                          })
                        )
                      })
                    ]
                  })
                ),
                config.preview
                  ? jsx(PreviewBox, { title: 'Preview', children: config.preview(values) })
                  : null,
                jsxs('div', {
                  className: 'st-actions',
                  children: [
                    editingId
                      ? jsx('button', {
                        type: 'button',
                        className: 'btn btn--ghost',
                        onClick: resetForm,
                        children: 'Discard'
                      })
                      : null,
                    jsx('button', {
                      type: 'submit',
                      className: 'btn btn--primary',
                      disabled: saving,
                      children: saving ? 'Saving…' : editingId ? 'Save changes' : `Create ${config.entity}`
                    })
                  ]
                })
              ]
            })
          }),
          jsx(Card, {
            title: config.cardTitle,
            sub: `${total} record${total === 1 ? '' : 's'}`,
            flush: true,
            children: jsxs('div', {
              children: [
                jsx(HrToolbar, {
                  children: config.toolbarExtra
                    ? [jsx(SearchInput, { key: 'q', value: query, onChange: setQuery, placeholder: 'Search…' }), jsx('span', { key: 'x', className: 'hr-toolbar__extra', children: config.toolbarExtra(kpiData, rows) })]
                    : jsx(SearchInput, { value: query, onChange: setQuery, placeholder: 'Search…' })
                }),
                jsx(HrTable, {
                  loading,
                  loadingText: 'Fetching the latest records.',
                  head: [...config.columns.map((c) => c.head), 'Actions'],
                  rows: visible,
                  paged,
                  emptyIcon: 'search',
                  emptyTitle: query ? 'No matching records' : 'No records yet',
                  emptyText: query ? 'Try a different search term.' : `Create the first ${config.entity} to get started.`,
                  renderRow: (row) =>
                    jsx('tr', {
                      'data-row': '',
                      key: row._id,
                      children: [
                        ...config.columns.map((c) => jsx('td', { key: c.head, children: c.cell(row) })),
                        jsx('td', {
                          className: 'hr-actions-cell',
                          children: jsx(RowActions, {
                            extra: config.entity === 'branch' && !row.isDefault
                              ? jsx(ActionButton, {
                                icon: 'star',
                                label: 'Set as default branch',
                                variant: 'default',
                                onClick: async () => {
                                  const res = await apiFetch(`/api/hr/branches/${row._id}/default`, { method: 'PUT' });
                                  if (res.ok && res.data && res.data.success) {
                                    toast(`${row.name} is now the default branch`, { icon: 'check' });
                                    reload();
                                    window.TesslyBranch?.refresh?.(true);
                                  } else {
                                    toast((res.data && res.data.message) || res.error || 'Could not set default branch', { icon: 'x' });
                                  }
                                }
                              })
                              : null,
                            onEdit: () => startEdit(row),
                            onDelete: (ev) => handleDelete(row, ev.currentTarget)
                          })
                        })
                      ]
                    })
                })
              ]
            })
          })
        ]
      })
    ]
  });
}

/* ------------------------------------------------------------------ *
 * Employees
 * ------------------------------------------------------------------ */

const STAFF_STATUSES = ['Active', 'Inactive', 'On Leave', 'Terminated'];
const STAFF_REQUIRED = ['firstName', 'branch', 'joiningDate'];
const STAFF_NUMERIC = [
  'basic',
  'hra',
  'transportAllowance',
  'telephoneAllowance',
  'foodAllowance',
  'specialAllowance',
  'otherEarnings',
  'otherDeductions'
];
const STAFF_GROUPS = [
  {
    label: 'Personal',
    fields: ['salutation', 'firstName', 'middleName', 'lastName', 'email', 'phone', 'dob', 'gender', 'maritalStatus', 'bloodGroup', 'nationality']
  },
  {
    label: 'Employment',
    fields: ['department', 'role', 'branch', 'shift', 'employmentType', 'joiningDate', 'status', 'biometricId']
  },
  { label: 'Salary elements', fields: STAFF_NUMERIC },
  { label: 'Bank settlement', fields: ['bankName', 'bankBranch', 'accountNumber', 'ifscCode', 'iban'] },
  { label: 'Portal access', fields: ['password', 'confirmPassword'] }
];

const ROLE_ACCESS_SUMMARY = {
  'Super Admin': 'Full CRM access: Dashboard, Clients, Deals, Reach, Invoices & Tax Settings, Accounts, HR & Payroll, Masters, Team, and Settings.',
  Admin: 'Full CRM access: Dashboard, Clients, Deals, Reach, Invoices & Tax Settings, Accounts, HR & Payroll, Masters, Team, and Settings.',
  Manager: 'Operational access: Dashboard, Clients, Deals, Reach, Invoices, Accounts, HR (Employees, Offer Letters, Attendance, Leave), and Team. Restricted from Settings, Masters, and Payroll.',
  Staff: 'Workspace access only: Dashboard, Clients, Projects, Deals, Inbox, Calendar, Outreach, and Playbooks. Restricted from Invoices, Accounts, HR, Masters, Team, and Settings.'
};

function isRoleAvailableForBranch(roleObj, branchName) {
  if (!roleObj || !branchName) return false;
  const scope = roleObj.accessScope || (Array.isArray(roleObj.branches) && roleObj.branches.some((b) => /^all(\s+branches)?$/i.test(String(b || ''))) ? 'global' : 'branch');
  if (scope === 'global') return true;
  const brs = Array.isArray(roleObj.branches) ? roleObj.branches : [];
  if (brs.some((b) => /^all(\s+branches)?$/i.test(String(b || '')))) return true;
  const allowedLow = new Set(brs.map((b) => String(b || '').trim().toLowerCase()).filter(Boolean));
  const targets = window.TesslyBranch?.splitList
    ? window.TesslyBranch.splitList(branchName)
    : String(branchName).split(',').map((s) => s.trim()).filter(Boolean);
  if (!targets.length || targets.some((t) => /^all(\s+branches)?$/i.test(t))) return true;
  return targets.every((t) => allowedLow.has(t.toLowerCase()));
}

function displayRoleName(rawName, rolesCatalog) {
  const clean = String(rawName || '').trim();
  if (!clean) return '';
  if (clean.toLowerCase() === 'admin' || clean.toLowerCase() === 'superadmin') {
    const found = Array.isArray(rolesCatalog) && rolesCatalog.find((r) => r && (r.key === 'admin' || r.slug === 'admin'));
    return (found && found.name) || 'Super Admin';
  }
  return clean;
}

const staffSelect = (name, label, options, value) =>
  jsx(
    HrField,
    { label },
    jsx(
      'select',
      { className: 'select', name, defaultValue: value || '' },
      options.map((opt) => jsx('option', { value: opt, key: opt || '__none', children: opt || 'Select' }))
    )
  );


const goStaff = (p) => {
  if (window.__navigate) window.__navigate(p);
  else { history.pushState(null, '', p); window.dispatchEvent(new Event('popstate')); }
};

const STAFF_SECTION_INFO = {
  'Personal': ['user', 'Name, contact details, date of birth and personal info.'],
  'Employment': ['team', 'Designation, branch, shift and joining details.'],
  'Salary elements': ['card', 'Monthly salary components that feed payroll.'],
  'Bank settlement': ['finance', 'Where the salary is paid.'],
  'Portal access': ['lock', 'Set a login password. Employees sign in using their Email ID and Role.']
};

function renderStaffField(key, ctx) {
  const { staff, isEdit, shiftOptions, branchList, snap, setSnap } = ctx;
  {
    if (key === 'createLogin') {
      return jsx(
        HrField,
        { key, label: 'Enable CRM login' },
        jsx('input', {
          type: 'checkbox',
          name: 'createLogin',
          defaultChecked: Boolean(staff && staff.createLogin)
        })
      );
    }
    if (key === 'username') {
      return jsx(
        HrField,
        { key, label: 'Login username' },
        jsx('input', {
          className: 'input',
          type: 'text',
          name: 'username',
          placeholder: 'e.g. john.doe (no spaces)',
          autoComplete: 'username',
          defaultValue: staff && staff.username ? staff.username : ''
        })
      );
    }
    if (key === 'password') {
      return jsx(
        HrField,
        { key, label: isEdit && staff && staff.createLogin ? 'New password (leave blank to keep)' : 'Login password' },
        jsx('input', {
          className: 'input',
          type: 'password',
          name: 'password',
          placeholder: 'Minimum 6 characters',
          autoComplete: 'new-password'
        })
      );
    }
    if (key === 'confirmPassword') {
      return jsx(
        HrField,
        { key, label: 'Confirm password' },
        jsx('input', {
          className: 'input',
          type: 'password',
          name: 'confirmPassword',
          placeholder: 'Re-enter the password',
          autoComplete: 'new-password'
        })
      );
    }
    if (key === 'shift') {
      return jsx(
        HrField,
        { key, label: 'Shift' },
        jsx(
          'select',
          {
            className: 'select',
            name: 'shift',
            defaultValue: staff && staff.shift ? staff.shift : ''
          },
          [
            jsx('option', { value: '', key: '__none', children: 'No shift' }),
            ...shiftOptions.map((opt) =>
              jsx('option', { value: opt.value, key: opt.value, children: opt.label })
            )
          ]
        )
      );
    }
    if (key === 'branch') {
      const current = (snap && snap.branch !== undefined) ? snap.branch : (staff && staff.branch ? staff.branch : '');
      return jsx(BranchSelectField, {
        key,
        label: 'Branch',
        name: 'branch',
        required: true,
        autoDefault: !isEdit,
        value: current,
        extraOptions: branchList,
        onChange: (ev) => {
          const val = ev && ev.target ? ev.target.value : ev;
          const avail = (Array.isArray(ctx.roleOptions) ? ctx.roleOptions : [])
            .filter((r) => isRoleAvailableForBranch(r, val))
            .map((r) => r.name);
          if (setSnap) {
            setSnap((prev) => {
              const next = { ...prev, branch: val };
              if (next.accessLevel && !avail.includes(next.accessLevel)) next.accessLevel = '';
              return next;
            });
          }
          const roleSel = document.querySelector('#hr-staff-form select[name="accessLevel"]');
          if (roleSel && roleSel.value && !avail.includes(roleSel.value)) {
            roleSel.value = '';
          }
        }
      });
    }
    if (key === 'status') {
      return staffSelect('status', 'Status', ['', ...STAFF_STATUSES], staff && staff.status ? staff.status : 'Active');
    }
    if (key === 'gender') {
      return staffSelect('gender', 'Gender', ['', 'Male', 'Female', 'Other'], staff && staff.gender);
    }
    if (key === 'maritalStatus') {
      return staffSelect(
        'maritalStatus',
        'Marital status',
        ['', 'Single', 'Married', 'Divorced', 'Widowed'],
        staff && staff.maritalStatus
      );
    }
    if (key === 'employmentType') {
      return staffSelect(
        'employmentType',
        'Employment type',
        ['', 'Full-time', 'Part-time', 'Contract', 'Intern'],
        staff && staff.employmentType ? staff.employmentType : ''
      );
    }
    if (key === 'bloodGroup') {
      return staffSelect(
        'bloodGroup',
        'Blood group',
        ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
        staff && staff.bloodGroup
      );
    }
    if (key === 'role') {
      const selectedBranch = (snap && snap.branch !== undefined)
        ? snap.branch
        : (staff && staff.branch ? staff.branch : '');
      const allRoleOpts = Array.isArray(ctx.roleOptions) ? ctx.roleOptions : [];
      const activeRoleNames = (selectedBranch
        ? allRoleOpts.filter((r) => isRoleAvailableForBranch(r, selectedBranch))
        : allRoleOpts
      ).map((r) => r.name).filter(Boolean);
      const curVal = (snap && snap.role !== undefined)
        ? snap.role
        : (staff && staff.role ? displayRoleName(staff.role, allRoleOpts) : '');
      const opts = curVal && !activeRoleNames.includes(curVal)
        ? [curVal, ...activeRoleNames]
        : activeRoleNames;
      return jsx(
        HrField,
        { key, label: 'Role' },
        jsx(
          'select',
          {
            className: 'select',
            name: 'role',
            'data-testid': 'staff-employment-role-select',
            value: curVal,
            onChange: (ev) => {
              const val = ev.target.value;
              if (setSnap) setSnap((prev) => ({ ...prev, role: val }));
            }
          },
          [
            jsx('option', { value: '', key: '__none', children: 'Select role' }),
            ...opts.map((rn) => jsx('option', { value: rn, key: rn, children: rn }))
          ]
        )
      );
    }
    if (key === 'accessLevel') {
      const selectedBranch = (snap && snap.branch !== undefined)
        ? snap.branch
        : (staff && staff.branch ? staff.branch : '');
      const allRoleOpts = Array.isArray(ctx.roleOptions) ? ctx.roleOptions : [];
      const roleOpts = selectedBranch
        ? allRoleOpts.filter((r) => isRoleAvailableForBranch(r, selectedBranch)).map((r) => r.name)
        : [];
      const rawVal = (snap && snap.accessLevel !== undefined)
        ? snap.accessLevel
        : (staff && staff.accessLevel ? displayRoleName(staff.accessLevel, allRoleOpts) : '');
      const curVal = rawVal && roleOpts.includes(rawVal) ? rawVal : '';
      return jsx(
        HrField,
        { key, label: 'Login role (page access)' },
        jsx(
          'select',
          {
            className: 'select',
            name: 'accessLevel',
            'data-testid': 'staff-role-select',
            'data-role-id': (() => {
              const matched = allRoleOpts.find((r) => String(r.name || '').toLowerCase() === String(curVal || '').toLowerCase());
              return matched && matched._id ? String(matched._id) : '';
            })(),
            value: curVal,
            onChange: (ev) => {
              const val = ev.target.value;
              const matched = allRoleOpts.find((r) => String(r.name || '').toLowerCase() === String(val || '').toLowerCase());
              if (setSnap) setSnap((prev) => ({ ...prev, accessLevel: val, roleId: matched && matched._id ? String(matched._id) : '' }));
            }
          },
          [
            jsx('option', {
              value: '',
              key: '__none',
              children: selectedBranch ? 'Select role…' : 'Select branch first…'
            }),
            ...roleOpts.map((rn) => jsx('option', { value: rn, key: rn, children: rn }))
          ]
        )
      );
    }
    if (key === 'salutation') {
      return staffSelect('salutation', 'Salutation', ['', 'Mr', 'Mrs', 'Ms', 'Dr'], isEdit ? (staff && staff.salutation ? staff.salutation : '') : 'Mr');
    }
    const numeric = STAFF_NUMERIC.indexOf(key) >= 0;
    const LABELS = { dob: 'Date of birth', bankBranch: 'Bank branch', ifscCode: 'IFSC code', iban: 'IBAN', biometricId: 'Biometric ID', hra: 'HRA' };
    const label = LABELS[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
    const value = staff && staff[key] !== undefined && staff[key] !== null ? staff[key] : '';
    return jsx(
      HrField,
      { key, label, required: STAFF_REQUIRED.indexOf(key) >= 0 },
      jsx('input', {
        className: 'input',
        type: numeric ? 'number' : (key === 'dob' || key === 'joiningDate' ? 'date' : 'text'),
        step: numeric ? 'any' : undefined,
        min: numeric ? '0' : undefined,
        name: key,
        defaultValue: value
      })
    );

  }
}

function StaffFormPage({ editId }) {
  const isEdit = !!editId;
  const shifts = useCollection('/api/hr/shifts');
  const branchList = useBranches();
  const { branchParam: gBranch } = useGlobalBranch();
  const [roleOptions, setRoleOptions] = useState([]);
  const [staff, setStaff] = useState(null);
  const [salaryIncrements, setSalaryIncrements] = useState([]);
  const [loaded, setLoaded] = useState(!editId);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useFormMode();
  const [step, setStep] = useState(0);
  const [snap, setSnap] = useState({});

  useEffect(() => {
    apiFetch('/api/roles/options').then((res) => {
      if (res.ok && res.data && Array.isArray(res.data.data)) setRoleOptions(res.data.data);
    });
  }, []);

  useLiveSync(() => {
    apiFetch('/api/roles/options').then((res) => {
      if (res.ok && res.data && Array.isArray(res.data.data)) setRoleOptions(res.data.data);
    });
    if (editId) {
      apiFetch(`/api/staff/${editId}`).then((res) => {
        if (res.ok && res.data && res.data.data) {
          setStaff(res.data.data);
          setSalaryIncrements(Array.isArray(res.data.salaryIncrements) ? res.data.salaryIncrements : []);
        }
      });
    }
  }, ['roles', 'hr', 'staff', 'salary']);

  useEffect(() => {
    if (!editId) return;
    apiFetch(`/api/staff/${editId}`).then((res) => {
      if (res.ok && res.data && res.data.data) {
        setStaff(res.data.data);
        setSalaryIncrements(Array.isArray(res.data.salaryIncrements) ? res.data.salaryIncrements : []);
      }
      else toast('Employee not found', { icon: 'x' });
      setLoaded(true);
    });
  }, [editId]);

  // New employee form starts with unselected branch

  const shiftOptions = shifts.rows.map((s) => ({ value: s._id, label: s.name }));
  const ctx = { staff, isEdit, shiftOptions, branchList, roleOptions, snap, setSnap };

  const readForm = () => {
    const el = document.getElementById('hr-staff-form');
    const out = {};
    if (el) new FormData(el).forEach((v, k) => { out[k] = v; });
    return out;
  };
  const stepProblem = (i) => {
    const v = readForm();
    if (i === 0 && !String(v.firstName || '').trim()) return 'First name is required';
    if (i === 1 && !String(v.branch || '').trim()) return 'Branch is required';
    if (i === 1 && !v.joiningDate) return 'Joining date is required';
    if (i === 4 && (v.password || v.confirmPassword)) {
      const email = String(v.email || (staff && staff.email) || '').trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Valid email in Personal details is required for CRM login';
      if (!v.password || String(v.password).length < 6) return 'Password must be at least 6 characters';
      if (v.password !== v.confirmPassword) return 'Password and confirm password do not match';
    }
    return '';
  };
  const goNext = (target) => {
    for (let i = step; i < target; i += 1) {
      const p = stepProblem(i);
      if (p) { toast(p, { icon: 'x' }); if (i !== step) setStep(i); return; }
    }
    setStep(target);
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (saving) return;
    const form = ev.currentTarget;
    if (mode === 'wizard' && step < STAFF_GROUPS.length - 1) { goNext(step + 1); return; }
    const data = new FormData(form);
    const payload = {};
    data.forEach((value, key) => {
      payload[key] = value;
    });
    STAFF_NUMERIC.forEach((key) => {
      payload[key] = toNum(payload[key]);
    });
    if ((!payload.branch || !String(payload.branch).trim()) && window.TesslyBranch?.isLocked?.()) {
      const tbSnap = window.TesslyBranch.snapshot();
      payload.branch = (tbSnap.branches && tbSnap.branches[0]) || tbSnap.activeBranch || '';
    }
    if (!payload.firstName || !String(payload.firstName).trim()) {
      toast('First name is required', { icon: 'x' });
      return;
    }
    if (!payload.branch || !String(payload.branch).trim()) {
      toast('Branch is required', { icon: 'x' });
      return;
    }
    if (window.TesslyBranch) {
      const brErr = window.TesslyBranch.validate(payload.branch, { allowAll: false });
      if (brErr) {
        toast(brErr, { icon: 'x' });
        return;
      }
    }
    if (!payload.joiningDate) {
      toast('Joining date is required', { icon: 'x' });
      return;
    }
    const cleanEmail = String(payload.email || (staff && staff.email) || '').trim().toLowerCase();
    const derivedRole = String(payload.role || (staff && staff.role) || '').trim()
      || displayRoleName(staff && staff.accessLevel, roleOptions)
      || 'Staff';
    const hasPasswordInput = Boolean(String(payload.password || '') || String(payload.confirmPassword || ''));
    if (hasPasswordInput) {
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        toast('Valid email in Section 1 is required to create a CRM login', { icon: 'x' });
        return;
      }
      if (!payload.password || String(payload.password).length < 6) {
        toast('Password must be at least 6 characters', { icon: 'x' });
        return;
      }
      if (payload.password !== payload.confirmPassword) {
        toast('Password and confirm password do not match', { icon: 'x' });
        return;
      }
      payload.createLogin = true;
      payload.email = cleanEmail;
      payload.username = cleanEmail;
      payload.accessLevel = derivedRole;
    } else {
      payload.createLogin = isEdit ? Boolean(staff && staff.createLogin) : false;
      if (payload.createLogin) {
        if (cleanEmail) payload.username = cleanEmail;
        else if (staff && staff.username) payload.username = staff.username;
        payload.accessLevel = derivedRole;
      }
      delete payload.password;
    }
    if (!payload.shift) { if (isEdit) payload.shift = null; else delete payload.shift; }
    delete payload.confirmPassword;
    const roleMatch = roleOptions.find((r) => String(r.name || '').toLowerCase() === String(payload.accessLevel || derivedRole || '').toLowerCase());
    if (roleMatch && roleMatch._id) {
      payload.roleId = String(roleMatch._id);
    } else if (snap && snap.roleId) {
      payload.roleId = snap.roleId;
    }
    if (isEdit) {
      delete payload.staffCode;
      delete payload.employeeCode;
    }
    setSaving(true);
    try {
      const url = isEdit ? `/api/staff/${staff._id}` : '/api/staff';
      const res = await apiFetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      if (res.ok && res.data && res.data.success) {
        toast(res.data.message || 'Employee saved', { icon: 'check' });
        goStaff('/hr/staff');
      } else {
        toast((res.data && res.data.message) || res.error || 'Could not save the employee', { icon: 'x' });
      }
    } finally {
      setSaving(false);
    }

  };

  const sectionFields = (g) => {
    // portal access: only Login password & Confirm password (email ID & role come from sections 1 & 2)
    if (g.label !== 'Portal access') return g.fields;
    return ['password', 'confirmPassword'];
  };

  const selectedAccessRole = snap.role !== undefined
    ? snap.role
    : ((staff && (staff.role || staff.accessLevel)) ? displayRoleName(staff.role || staff.accessLevel, roleOptions) : '');
  const ICONS = { 'Personal': 'user', 'Employment': 'team', 'Salary elements': 'card', 'Bank settlement': 'finance', 'Portal access': 'lock' };
  const steps = STAFF_GROUPS.map((g) => ({
    id: g.label,
    label: g.label,
    title: g.label,
    icon: ICONS[g.label] || 'note',
    desc: STAFF_SECTION_INFO[g.label] ? STAFF_SECTION_INFO[g.label][1] : '',
    badge: isEdit ? 'Editing' : 'New employee',
    content: jsx(Panel, {
      children: jsxs('div', {
        style: { minWidth: 0 },
        children: [
          jsx('div', {
            className: g.label === 'Portal access' ? 'form-grid' : 'form-grid form-grid--3',
            children: sectionFields(g).map((key) => renderStaffField(key, ctx))
          }),
          g.label === 'Salary elements' && isEdit
            ? jsxs('div', {
                style: { marginTop: 14, minWidth: 0, maxWidth: '100%' },
                children: [
                  jsxs('div', {
                    className: 'form-grid',
                    style: { padding: '10px 12px', borderRadius: 10, background: 'var(--card-2)', border: '1px solid var(--line)' },
                    children: [
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { className: 'field__label', children: 'Revision Effective Date (if salary changed)' }),
                          jsx('input', { className: 'input', type: 'date', name: 'salaryEffectiveDate', defaultValue: new Date().toISOString().slice(0, 10) })
                        ]
                      }),
                      jsxs('label', {
                        className: 'field',
                        children: [
                          jsx('span', { className: 'field__label', children: 'Revision Reason / Note' }),
                          jsx('input', { className: 'input', type: 'text', name: 'salaryRevisionReason', placeholder: 'e.g. Annual Appraisal 2027' })
                        ]
                      })
                    ]
                  }),
                  jsx(SalaryIncrementHistoryTable, { increments: salaryIncrements })
                ]
              })
            : null
        ]
      })
    })
  }));

  const num = (v) => Number(v) || 0;
  const fullName = [snap.salutation, snap.firstName, snap.middleName, snap.lastName].filter(Boolean).join(' ');
  const initials = [snap.firstName, snap.lastName].filter(Boolean).map((w) => String(w)[0].toUpperCase()).join('') || 'NE';
  const earnings = ['basic', 'hra', 'transportAllowance', 'telephoneAllowance', 'foodAllowance', 'specialAllowance', 'otherEarnings'].reduce((t, k) => t + num(snap[k]), 0);
  const gross = earnings - num(snap.otherDeductions);
  const preview = jsx(PreviewCard, {
    initials,
    title: fullName || (staff && staff.name) || 'New Employee',
    subtitle: [snap.role, snap.department].filter(Boolean).join(' · ') || 'Role not set',
    tabs: [
      { label: 'Employment', rows: [['Branch', snap.branch], ['Type', snap.employmentType], ['Joining date', snap.joiningDate ? fmtDate(snap.joiningDate) : ''], ['Status', snap.status], ['Biometric ID', snap.biometricId]] },
      { label: 'Salary', rows: [['Basic', snap.basic ? fmtINR(num(snap.basic)) : ''], ['Total earnings', earnings ? fmtINR(earnings) : ''], ['Deductions', snap.otherDeductions ? fmtINR(num(snap.otherDeductions)) : ''], ['Net monthly', earnings ? fmtINR(gross) : ''], ['Bank', snap.bankName], ['Bank branch', snap.bankBranch]] },
      { label: 'Portal', rows: [['Login email', snap.email || (staff && staff.email) || (staff && staff.username) || ''], ['Login role', selectedAccessRole], ['Login', ((snap.password && String(snap.password).length >= 6) || (staff && staff.createLogin)) ? 'Enabled' : 'Not created']] }
    ]
  });

  return jsx('div', {
    className: 'page hr',
    children: !loaded
      ? jsx('div', { style: { padding: 24, color: 'var(--muted)' }, children: 'Loading employee…' })
      : jsx('form', {
        id: 'hr-staff-form',
        noValidate: true,
        onSubmit: submit,
        key: staff ? staff._id : 'new',
        onInput: () => setSnap(readForm()),
        onChange: () => setSnap(readForm()),
        children: jsx(FormWizard, {
          icon: 'team',
          title: isEdit ? `Edit ${staff ? staff.name || 'employee' : 'employee'}` : 'Add employee',
          subtitle: isEdit && staff ? staff.staffCode : 'Register a new person on the roster — step by step, with a live preview.',
          steps, step, setStep, mode, setMode, preview,
          backLabel: 'Back',
          onBack: () => goStaff('/hr/staff'),
          onCancel: () => goStaff('/hr/staff'),
          onNext: goNext,
          submitLabel: isEdit ? 'Save changes' : 'Create employee',
          saving
        })
      })
  });
}

function StaffEmployeesPage() {
  const shifts = useCollection('/api/hr/shifts');
  const everyone = useCollection('/api/staff'); // full roster only to list the department filter options
  const branchList = useBranches();
  const { activeBranch: gActiveBranch } = useGlobalBranch();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('All');
  const [department, setDepartment] = useState('All');
  const [branch, setBranch] = useState(gActiveBranch || 'All Branches');
  useEffect(() => {
    setBranch(gActiveBranch || 'All Branches');
  }, [gActiveBranch]);
  const [sort, setSort] = useState({ field: 'name', dir: 'asc' });
  // Server-side filtering, ordering and pagination (10 per page)
  const paged = usePaged('/api/staff', {
    q: query.trim(),
    status: status === 'All' ? '' : status,
    department: department === 'All' ? '' : department,
    branch: branch === 'All Branches' ? '' : branch,
    sort: sort.field,
    dir: sort.dir
  }, { noun: 'employees' });
  const { rows, kpis, loading, error } = paged;
  const reload = () => { paged.reload(); everyone.reload(); };

  const kpiData = kpis || {};
  const departments = useMemo(
    () => Array.from(new Set(everyone.rows.map((r) => r.department).filter(Boolean))).sort(),
    [everyone.rows]
  );
  const visible = rows;

  const onSort = (field) =>
    setSort((prev) =>
      prev.field === field ? { field, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { field, dir: 'asc' }
    );

  const openStaffDrawer = (mode, staff) => goStaff(mode === 'edit' ? `/hr/staff/${staff._id}` : '/hr/staff/new');

  const handleDelete = async (row, anchor) => {
    const ok = await confirmModal(
      {
        title: 'Delete this employee?',
        text: `${row.name || row.staffCode} and the linked payroll records will be removed.`,
        ok: 'Delete',
        danger: true
      },
      anchor
    );
    if (!ok) return;
    const res = await apiFetch(`/api/staff/${row._id}`, { method: 'DELETE' });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || 'Employee deleted', { icon: 'trash' });
      reload();
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not delete the employee', { icon: 'x' });
    }
  };

  const staffHead = jsx('tr', {
    children: [
      jsx('th', { key: 'id', children: 'Staff ID' }),
      jsx(SortHead, { key: 'name', label: 'Name', field: 'name', sort, onSort }),
      jsx(SortHead, { key: 'role', label: 'Role', field: 'role', sort, onSort }),
      jsx(SortHead, { key: 'department', label: 'Department', field: 'department', sort, onSort }),
      jsx(SortHead, { key: 'branch', label: 'Branch', field: 'branch', sort, onSort }),
      jsx('th', { key: 'status', children: 'Status' }),
      jsx(SortHead, { key: 'salary', label: 'Salary', field: 'salary', sort, onSort, className: 'num' }),
      jsx('th', { key: 'actions', children: 'Actions' })
    ]
  });

  return jsxs('div', {
    className: 'hr-stack',
    children: [
      jsx(KpiRow, {
        items: [
          { label: 'Total staff', value: fmtCount(kpiData.totalStaff), tone: 'cobalt', icon: 'team' },
          { label: 'Active', value: fmtCount(kpiData.activeStaff), tone: 'teal', icon: 'check' },
          { label: 'On leave', value: fmtCount(kpiData.onLeave), tone: 'amber', icon: 'calendar' },
          { label: 'Trainers', value: fmtCount(kpiData.trainers), tone: 'slate', icon: 'trophy' }
        ]
      }),
      error
        ? jsx('div', {
          className: 'hr-banner hr-banner--bad',
          children: [jsx(Icon, { name: 'x' }), jsx('span', { children: error })]
        })
        : null,
      jsx(Card, {
        title: 'Employee directory',
        sub: `${paged.pagination ? paged.pagination.total : 0} people`,
        flush: true,
        children: jsxs('div', {
          children: [
            jsx(HrToolbar, {
              children: [
                jsx(SearchInput, { value: query, onChange: setQuery, placeholder: 'Search name, code, role…' }),
                jsx(
                  'select',
                  {
                    className: 'select hr-filter',
                    value: status,
                    onChange: (ev) => setStatus(ev.target.value),
                    'aria-label': 'Filter by status'
                  },
                  ['All', ...STAFF_STATUSES].map((opt) => jsx('option', { value: opt, key: opt, children: opt }))
                ),
                jsx(
                  'select',
                  {
                    className: 'select hr-filter',
                    value: department,
                    onChange: (ev) => setDepartment(ev.target.value),
                    'aria-label': 'Filter by department'
                  },
                  ['All', ...departments].map((opt) => jsx('option', { value: opt, key: opt, children: opt }))
                ),
                (() => {
                  const tbSnap = window.TesslyBranch?.snapshot?.() || {};
                  const brLocked = Boolean(tbSnap.locked);
                  const allowAllBr = tbSnap.allowAll !== false;
                  const lockedBr = brLocked ? ((tbSnap.branches && tbSnap.branches[0]) || branchList[0] || '') : '';
                  const filterOpts = (brLocked && lockedBr)
                    ? [lockedBr]
                    : (allowAllBr ? ['All Branches', ...branchList] : [...branchList]);
                  return jsx(
                    'select',
                    {
                      className: 'select hr-filter',
                      value: (brLocked && lockedBr) ? lockedBr : branch,
                      disabled: brLocked,
                      'aria-disabled': brLocked ? 'true' : undefined,
                      title: brLocked ? `Locked to your login branch: ${lockedBr}` : undefined,
                      onChange: (ev) => { if (!brLocked) setBranch(ev.target.value); },
                      'aria-label': 'Filter by branch'
                    },
                    filterOpts.map((opt) => jsx('option', { value: opt, key: opt, children: opt }))
                  );
                })(),
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--primary',
                  onClick: () => openStaffDrawer('create', null),
                  children: [jsx(Icon, { name: 'plus' }), 'Add employee']
                })
              ]
            }),
            jsx(HrTable, {
              loading,
              loadingText: 'Fetching the roster.',
              head: [],
              headNode: staffHead,
              rows: visible,
              paged,
              emptyIcon: 'team',
              emptyTitle: query || status !== 'All' ? 'No matching employees' : 'No employees yet',
              emptyText: 'Add the first employee to start the roster.',
              renderRow: (row) =>
                jsx('tr', {
                  'data-row': '',
                  key: row._id,
                  children: [
                    jsx('td', { children: jsx('b', { children: asText(row.staffCode) }) }),
                    jsx('td', {
                      children: jsx('b', { children: asText(row.name) })
                    }),
                    jsx('td', { children: asText(row.role) }),
                    jsx('td', { children: asText(row.department) }),
                    jsx('td', { children: asText(row.branch) }),
                    jsx('td', { children: jsx(StatusCell, { value: row.status }) }),
                    jsx('td', {
                      className: 'num',
                      children: jsxs('span', {
                        className: 'li__main',
                        children: [
                          jsx('b', { children: fmtINR(row.salary) }),
                          jsx('small', { children: `Net ${fmtINR(row.netSalary)}` })
                        ]
                      })
                    }),
                    jsx('td', {
                      className: 'hr-actions-cell',
                      children: jsxs('div', {
                        className: 'hr-row-actions',
                        children: [
                          jsx(ActionButton, {
                            icon: 'eye',
                            label: 'View employee',
                            variant: 'view',
                            onClick: () => openDrawer(jsx(StaffOverviewDrawer, {
                              staffId: row._id,
                              initialRow: row,
                              onEditEmployee: () => { closeDrawer(); openStaffDrawer('edit', row); },
                              onChanged: reload
                            }))
                          }),
                          jsx(ActionButton, {
                            icon: 'edit',
                            label: 'Edit employee',
                            variant: 'edit',
                            onClick: () => openStaffDrawer('edit', row)
                          }),
                          jsx(ActionButton, {
                            icon: 'trash',
                            label: 'Delete employee',
                            variant: 'delete',
                            danger: true,
                            onClick: (ev) => handleDelete(row, ev.currentTarget)
                          })
                        ]
                      })
                    })
                  ]
                })
            })
          ]
        })
      })
    ]
  });
}

/* ------------------------------------------------------------------ *
 * Biometric attendance
 * ------------------------------------------------------------------ */

const ATTENDANCE_STATUSES = ['Present', 'Late', 'Absent', 'Half Day', 'On Leave'];

function AttendancePage() {
  const { branchParam: gBranch } = useGlobalBranch();
  const df = useDateFilter();
  const [month, setMonth] = useState('');
  const [status, setStatus] = useState('All');
  const [query, setQuery] = useState('');

  const paged = usePaged('/api/hr/staff-attendance', { month, startDate: (!month && df.isFiltered) ? df.startDate : '', endDate: (!month && df.isFiltered) ? df.endDate : '', status: status === 'All' ? '' : status, branch: gBranch, q: query.trim() }, { noun: 'records' });
  const { rows, kpis, loading, error, reload } = paged;
  const staff = useStaffOptions(true);
  const kpiData = kpis || {};
  const visible = rows;

  const openAttendanceDrawer = (mode, record) => {
    const isEdit = mode === 'edit';
    const submit = async (ev) => {
      ev.preventDefault();
      const data = new FormData(ev.currentTarget);
      const payload = {
        staffRef: data.get('staffRef') || '',
        date: data.get('date') || '',
        status: data.get('status') || '',
        checkIn: data.get('checkIn') || '',
        checkOut: data.get('checkOut') || '',
        remarks: data.get('remarks') || ''
      };
      if (!payload.staffRef || !payload.date || !payload.status) {
        toast('Employee, date and status are required', { icon: 'x' });
        return;
      }
      const target = isEdit ? `/api/hr/staff-attendance/${record._id}` : '/api/hr/staff-attendance';
      const res = await apiFetch(target, {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      if (res.ok && res.data && res.data.success) {
        toast(res.data.message || 'Attendance saved', { icon: 'check' });
        closeDrawer();
        reload();
      } else {
        toast((res.data && res.data.message) || res.error || 'Could not save the attendance record', { icon: 'x' });
      }
    };

    openDrawer(
      jsxs(ModalDrawer, {
        title: isEdit ? 'Edit attendance record' : 'Log attendance',
        sub: 'Working hours and late fines are calculated by the server.',
        foot: jsxs(Fragment, {
          children: [
            jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: closeDrawer, children: 'Cancel' }),
            jsx('button', {
              type: 'submit',
              form: 'hr-attendance-form',
              className: 'btn btn--primary',
              children: isEdit ? 'Save changes' : 'Log attendance'
            })
          ]
        }),
        children: jsxs('form', {
          id: 'hr-attendance-form',
          noValidate: true,
          onSubmit: submit,
          children: jsx('div', {
            className: 'form-grid',
            children: [
              jsx(
                HrField,
                { label: 'Employee', required: true, className: 'span-2' },
                jsx(
                  'select',
                  { className: 'select', name: 'staffRef', defaultValue: record && record.staffRef ? record.staffRef : '' },
                  [
                    jsx('option', {
                      value: '',
                      key: '__none',
                      children: staff.loading ? 'Loading employees…' : 'Select an employee'
                    }),
                    ...staff.options.map((opt) =>
                      jsx('option', { value: opt.value, key: opt.value, children: opt.label })
                    )
                  ]
                )
              ),
              jsx(
                HrField,
                { label: 'Date', required: true },
                jsx('input', {
                  className: 'input',
                  type: 'date',
                  name: 'date',
                  defaultValue: record && record.date ? record.date : ''
                })
              ),
              jsx(
                HrField,
                { label: 'Status' },
                jsx(
                  'select',
                  { className: 'select', name: 'status', defaultValue: record && record.status ? record.status : '' },
                  [
                    jsx('option', { value: '', key: '__none', children: 'Select…' }),
                    ...ATTENDANCE_STATUSES.map((opt) => jsx('option', { value: opt, key: opt, children: opt }))
                  ]
                )
              ),
              jsx(
                HrField,
                { label: 'Check in' },
                jsx('input', {
                  className: 'input',
                  type: 'time',
                  name: 'checkIn',
                  defaultValue: record && record.checkIn && record.checkIn !== '—' ? record.checkIn : ''
                })
              ),
              jsx(
                HrField,
                { label: 'Check out' },
                jsx('input', {
                  className: 'input',
                  type: 'time',
                  name: 'checkOut',
                  defaultValue: record && record.checkOut && record.checkOut !== '—' ? record.checkOut : ''
                })
              ),
              jsx(
                HrField,
                { label: 'Remarks', className: 'span-2' },
                jsx('textarea', {
                  className: 'textarea',
                  name: 'remarks',
                  rows: 2,
                  defaultValue: record && record.remarks ? record.remarks : ''
                })
              )
            ]
          })
        })
      })
    );
  };

  const handleDelete = async (row, anchor) => {
    const ok = await confirmModal(
      {
        title: 'Delete this attendance record?',
        text: `${row.staffName || 'This record'} on ${fmtDate(row.date)} will be removed.`,
        ok: 'Delete',
        danger: true
      },
      anchor
    );
    if (!ok) return;
    const res = await apiFetch(`/api/hr/staff-attendance/${row._id}`, { method: 'DELETE' });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || 'Attendance record deleted', { icon: 'trash' });
      reload();
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not delete the record', { icon: 'x' });
    }
  };

  return jsxs('div', {
    className: 'hr-stack',
    children: [
      jsx(KpiRow, {
        className: 'hr-kpis-5',
        items: [
          { label: 'Total logs', value: fmtCount(kpiData.totalLogs), tone: 'cobalt', icon: 'clock' },
          { label: 'Present', value: fmtCount(kpiData.present), tone: 'teal', icon: 'check' },
          { label: 'Late', value: fmtCount(kpiData.late), tone: 'amber', icon: 'clock' },
          { label: 'Absent', value: fmtCount(kpiData.absent), tone: 'slate', icon: 'x' },
          { label: 'On leave', value: fmtCount(kpiData.onLeave), tone: 'citron', icon: 'calendar' }
        ]
      }),
      error
        ? jsx('div', {
          className: 'hr-banner hr-banner--bad',
          children: [jsx(Icon, { name: 'x' }), jsx('span', { children: error })]
        })
        : null,
      jsx(Card, {
        title: 'Attendance ledger',
        sub: kpiData.workingHours ? `${kpiData.workingHours} logged in the current view` : 'Daily punch records',
        flush: true,
        children: jsxs('div', {
          children: [
            jsx(HrToolbar, {
              children: [
                jsx(SearchInput, { value: query, onChange: setQuery, placeholder: 'Search staff or date…' }),
                jsx('input', {
                  className: 'input hr-filter',
                  type: 'month',
                  value: month,
                  onChange: (ev) => setMonth(ev.target.value),
                  'aria-label': 'Filter by month'
                }),
                jsx(
                  'select',
                  {
                    className: 'select hr-filter',
                    value: status,
                    onChange: (ev) => setStatus(ev.target.value),
                    'aria-label': 'Filter by status'
                  },
                  ['All', ...ATTENDANCE_STATUSES].map((opt) =>
                    jsx('option', { value: opt, key: opt, children: opt })
                  )
                ),
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--primary',
                  onClick: () => openAttendanceDrawer('create', null),
                  children: [jsx(Icon, { name: 'plus' }), 'Log attendance']
                })
              ]
            }),
            jsx(HrTable, {
              loading,
              loadingText: 'Fetching attendance records.',
              head: ['Date', 'Staff', 'Role', 'Check in', 'Check out', 'Working hours', 'Status', 'Actions'],
              rows: visible,
              paged,
              emptyIcon: 'clock',
              emptyTitle: 'No attendance records',
              emptyText: 'Log a record manually or wait for the biometric device.',
              renderRow: (row) =>
                jsx('tr', {
                  'data-row': '',
                  key: row._id,
                  children: [
                    jsx('td', { children: fullDate(row.date) }),
                    jsx('td', {
                      children: jsxs('span', {
                        className: 'li__main',
                        children: [
                          jsx('b', { children: asText(row.staffName) }),
                          jsx('small', { children: asText(row.staffId) })
                        ]
                      })
                    }),
                    jsx('td', { children: asText(row.role) }),
                    jsx('td', { children: asText(row.checkIn) }),
                    jsx('td', { children: asText(row.checkOut) }),
                    jsx('td', { children: asText(row.workingHours) }),
                    jsx('td', { children: jsx(StatusCell, { value: row.status }) }),
                    jsx('td', {
                      className: 'hr-actions-cell',
                      children: jsx(RowActions, {
                        onEdit: () => openAttendanceDrawer('edit', row),
                        onDelete: (ev) => handleDelete(row, ev.currentTarget)
                      })
                    })
                  ]
                })
            })
          ]
        })
      })
    ]
  });
}

/* ------------------------------------------------------------------ *
 * Leave requests
 * ------------------------------------------------------------------ */

function LeavePage() {
  const { branchParam: gBranch } = useGlobalBranch();
  const df = useDateFilter();
  const [query, setQuery] = useState('');
  const paged = usePaged('/api/hr/leave', { q: query.trim(), branch: gBranch, startDate: df.isFiltered ? df.startDate : '', endDate: df.isFiltered ? df.endDate : '' }, { noun: 'requests' });
  const { rows, kpis, loading, error, reload } = paged;
  const staff = useStaffOptions(true);
  const leaveTypes = useCollection('/api/hr/leave-types');
  const kpiData = kpis || {};

  const [values, setValues] = useState({
    staffRef: '',
    leaveType: '',
    fromDate: '',
    toDate: '',
    reason: ''
  });
  const [impact, setImpact] = useState(null);
  const [saving, setSaving] = useState(false);
  const visible = rows;

  const setValue = (name, value) => setValues((prev) => ({ ...prev, [name]: value }));

  const requestedDays = useMemo(() => {
    if (!values.fromDate || !values.toDate) return 0;
    const from = new Date(`${values.fromDate}T12:00:00`);
    const to = new Date(`${values.toDate}T12:00:00`);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0;
    const diff = Math.round((to.getTime() - from.getTime()) / 86400000);
    return diff < 0 ? 0 : diff + 1;
  }, [values.fromDate, values.toDate]);

  const handleSubmit = async (ev) => {
    ev.preventDefault();
    if (saving) return;
    if (!values.staffRef || !values.leaveType || !values.fromDate || !values.toDate) {
      toast('Employee, leave type and both dates are required', { icon: 'x' });
      return;
    }
    setSaving(true);
    const res = await apiFetch('/api/hr/leave', {
      method: 'POST',
      body: JSON.stringify({
        staffRef: values.staffRef,
        leaveType: values.leaveType,
        fromDate: values.fromDate,
        toDate: values.toDate,
        reason: values.reason.trim()
      })
    });
    setSaving(false);
    if (res.ok && res.data && res.data.success) {
      const created = res.data.data || {};
      setImpact({ days: created.days, paidDays: created.paidDays, lopDays: created.lopDays });
      toast(res.data.message || 'Leave request submitted', { icon: 'check' });
      setValues({ staffRef: '', leaveType: '', fromDate: '', toDate: '', reason: '' });
      reload();
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not submit the leave request', { icon: 'x' });
    }
  };

  const decide = async (row, action, anchor) => {
    if (action === 'reject') {
      openDrawer(
        jsxs(ModalDrawer, {
          title: 'Reject leave request',
          sub: `${row.staffName || 'Employee'} · ${fmtDate(row.fromDate)} → ${fmtDate(row.toDate)}`,
          foot: jsxs(Fragment, {
            children: [
              jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: closeDrawer, children: 'Cancel' }),
              jsx('button', {
                type: 'submit',
                form: 'hr-reject-form',
                className: 'btn btn--primary',
                children: 'Reject request'
              })
            ]
          }),
          children: jsx(
            'form',
            {
              id: 'hr-reject-form',
              noValidate: true,
              onSubmit: async (ev) => {
                ev.preventDefault();
                const reason = new FormData(ev.currentTarget).get('reason') || '';
                const res = await apiFetch(`/api/hr/leave/${row._id}/reject`, {
                  method: 'POST',
                  body: JSON.stringify({ reason: String(reason) })
                });
                if (res.ok && res.data && res.data.success) {
                  toast(res.data.message || 'Leave request rejected', { icon: 'check' });
                  closeDrawer();
                  reload();
                } else {
                  toast((res.data && res.data.message) || res.error || 'Could not reject the request', { icon: 'x' });
                }
              }
            },
            jsx(
              HrField,
              { label: 'Reason for rejection' },
              jsx('textarea', {
                className: 'textarea',
                name: 'reason',
                rows: 3,
                placeholder: 'Why is this request rejected?'
              })
            )
          )
        })
      );
      return;
    }
    const ok = await confirmModal(
      {
        title: 'Approve this leave request?',
        text: `${row.staffName || 'Employee'} · ${fmtCount(row.days)} day(s) with ${fmtCount(row.lopDays)} loss-of-pay day(s).`,
        ok: 'Approve'
      },
      anchor
    );
    if (!ok) return;
    const res = await apiFetch(`/api/hr/leave/${row._id}/approve`, { method: 'POST' });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || 'Leave request approved', { icon: 'check' });
      reload();
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not approve the request', { icon: 'x' });
    }
  };

  const handleDelete = async (row, anchor) => {
    const ok = await confirmModal(
      {
        title: 'Delete this leave request?',
        text: `${row.staffName || 'Employee'} · ${fmtDate(row.fromDate)} → ${fmtDate(row.toDate)}`,
        ok: 'Delete',
        danger: true
      },
      anchor
    );
    if (!ok) return;
    const res = await apiFetch(`/api/hr/leave/${row._id}`, { method: 'DELETE' });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || 'Leave request deleted', { icon: 'trash' });
      reload();
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not delete the request', { icon: 'x' });
    }
  };

  return jsxs('div', {
    className: 'hr-stack',
    children: [
      jsx(KpiRow, {
        items: [
          { label: 'Pending', value: fmtCount(kpiData.pending), tone: 'amber', icon: 'clock' },
          { label: 'Approved', value: fmtCount(kpiData.approved), tone: 'teal', icon: 'check' },
          { label: 'Rejected', value: fmtCount(kpiData.rejected), tone: 'slate', icon: 'x' }
        ]
      }),
      error
        ? jsx('div', {
          className: 'hr-banner hr-banner--bad',
          children: [jsx(Icon, { name: 'x' }), jsx('span', { children: error })]
        })
        : null,
      jsxs('div', {
        className: 'st-grid hr-split',
        children: [
          jsx(Card, {
            title: 'Apply for leave',
            sub: 'Pay impact is calculated by the server once the request is submitted.',
            children: jsxs('form', {
              noValidate: true,
              onSubmit: handleSubmit,
              children: [
                jsxs('div', {
                  className: 'form-grid',
                  children: [
                    jsx(
                      HrField,
                      { label: 'Employee', required: true, className: 'span-2' },
                      jsx(
                        'select',
                        {
                          className: 'select',
                          value: values.staffRef,
                          onChange: (ev) => setValue('staffRef', ev.target.value)
                        },
                        [
                          jsx('option', {
                            value: '',
                            key: '__none',
                            children: staff.loading ? 'Loading employees…' : 'Select an employee'
                          }),
                          ...staff.options.map((opt) =>
                            jsx('option', { value: opt.value, key: opt.value, children: opt.label })
                          )
                        ]
                      )
                    ),
                    jsx(
                      HrField,
                      { label: 'Leave type', required: true, className: 'span-2' },
                      jsx(
                        'select',
                        {
                          className: 'select',
                          value: values.leaveType,
                          onChange: (ev) => setValue('leaveType', ev.target.value)
                        },
                        [
                          jsx('option', { value: '', key: '__none', children: 'Select a leave type' }),
                          ...leaveTypes.rows.map((t) =>
                            jsx('option', { value: t._id, key: t._id, children: t.name })
                          )
                        ]
                      )
                    ),
                    jsx(
                      HrField,
                      { label: 'From date', required: true },
                      jsx('input', {
                        className: 'input',
                        type: 'date',
                        value: values.fromDate,
                        onChange: (ev) => setValue('fromDate', ev.target.value)
                      })
                    ),
                    jsx(
                      HrField,
                      { label: 'To date', required: true },
                      jsx('input', {
                        className: 'input',
                        type: 'date',
                        value: values.toDate,
                        onChange: (ev) => setValue('toDate', ev.target.value)
                      })
                    ),
                    jsx(
                      HrField,
                      { label: 'Reason', className: 'span-2' },
                      jsx('textarea', {
                        className: 'textarea',
                        rows: 2,
                        value: values.reason,
                        onChange: (ev) => setValue('reason', ev.target.value),
                        placeholder: 'Why is this leave needed?'
                      })
                    )
                  ]
                }),
                jsx(PreviewBox, {
                  title: 'Pay impact',
                  children: jsxs('div', {
                    className: 'hr-preview__row',
                    children: [
                      jsx('span', { children: 'Requested days (preview)' }),
                      jsx('b', { children: fmtCount(requestedDays) })
                    ]
                  })
                }),
                impact
                  ? jsx(PreviewBox, {
                    title: 'Last submitted impact (from server)',
                    children: jsx(ImpactChips, { impact })
                  })
                  : null,
                jsxs('div', {
                  className: 'st-actions',
                  children: [
                    jsx('button', {
                      type: 'submit',
                      className: 'btn btn--primary',
                      disabled: saving,
                      children: saving ? 'Submitting…' : 'Submit request'
                    })
                  ]
                })
              ]
            })
          }),
          jsx(Card, {
            title: 'Leave history',
            sub: `${paged.pagination ? paged.pagination.total : 0} request${paged.pagination && paged.pagination.total === 1 ? '' : 's'}`,
            tools: jsx(SearchInput, { value: query, onChange: setQuery, placeholder: 'Search requests…' }),
            flush: true,
            children: jsx(HrTable, {
              loading,
              loadingText: 'Fetching leave requests.',
              head: ['Employee', 'Type', 'From', 'To', 'Days', 'Paid', 'LOP', 'Status', 'Actions'],
              rows: visible,
              paged,
              emptyIcon: 'calendar',
              emptyTitle: 'No leave requests',
              emptyText: 'Use the form to apply for leave.',
              renderRow: (row) =>
                jsx('tr', {
                  'data-row': '',
                  key: row._id,
                  children: [
                    jsx('td', {
                      children: jsxs('span', {
                        className: 'li__main',
                        children: [
                          jsx('b', { children: asText(row.staffName) }),
                          jsx('small', { children: asText(row.staffId) })
                        ]
                      })
                    }),
                    jsx('td', { children: asText(row.leaveTypeName || row.leaveType) }),
                    jsx('td', { children: fullDate(row.fromDate) }),
                    jsx('td', { children: fullDate(row.toDate) }),
                    jsx('td', { children: fmtCount(row.days) }),
                    jsx('td', { children: fmtCount(row.paidDays) }),
                    jsx('td', { children: fmtCount(row.lopDays) }),
                    jsx('td', { children: jsx(StatusCell, { value: row.status }) }),
                    jsx('td', {
                      className: 'hr-actions-cell',
                      children: jsxs('div', {
                        className: 'hr-row-actions',
                        children: [
                          row.status === 'Pending'
                            ? jsx(ActionButton, {
                              icon: 'check',
                              label: 'Approve leave',
                              variant: 'approve',
                              onClick: (ev) => decide(row, 'approve', ev.currentTarget)
                            })
                            : null,
                          row.status === 'Pending'
                            ? jsx(ActionButton, {
                              icon: 'x',
                              label: 'Reject leave',
                              variant: 'reject',
                              danger: true,
                              onClick: (ev) => decide(row, 'reject', ev.currentTarget)
                            })
                            : null,
                          jsx(ActionButton, {
                            icon: 'trash',
                            label: 'Delete leave request',
                            variant: 'delete',
                            danger: true,
                            onClick: (ev) => handleDelete(row, ev.currentTarget)
                          })
                        ]
                      })
                    })
                  ]
                })
            })
          })
        ]
      })
    ]
  });
}

/* ------------------------------------------------------------------ *
 * Payroll & payslips
 * ------------------------------------------------------------------ */

function PayslipDoc({ run, slip }) {
  const attendance = slip.attendance || {};
  const bank = slip.bank || {};
  const earnings = [
    ['Gross pay', slip.grossPay],
    ['Shift differential', slip.shiftDifferential],
    ['Credits', slip.credits]
  ].filter((row) => Number(row[1]) > 0);
  const deductions = [
    ['Loss of pay', slip.lopDeduction],
    ['Fixed deductions', slip.fixedDeductions],
    ['Advance recovery', slip.advanceRecovery],
    ['Ad-hoc deductions', slip.adHocDeductions],
    ['Late fines', slip.lateFines]
  ].filter((row) => Number(row[1]) > 0);

  return jsx('div', {
    className: 'hr-payslip hr-print-area',
    children: [
      jsxs('div', {
        className: 'hr-payslip__head',
        children: [
          jsxs('div', {
            children: [jsx('b', { children: 'Payslip' }), jsx('small', { children: slip.payslipNo || '—' })]
          }),
          jsxs('div', {
            children: [
              jsx('b', { children: slip.staffName || '—' }),
              jsx('small', { children: `${slip.designation || 'Staff'} · ${slip.branch || '—'}` })
            ]
          }),
          jsxs('div', {
            children: [
              jsx('b', { children: `Period ${run.period}` }),
              jsx('small', { children: `Run ${run.status || 'Draft'}` })
            ]
          })
        ]
      }),
      jsxs('div', {
        className: 'hr-payslip__cols',
        children: [
          jsxs('div', {
            className: 'hr-payslip__col',
            children: [
              jsx('h5', { children: 'Earnings' }),
              ...earnings.map((row) =>
                jsxs('div', {
                  className: 'hr-payslip__line',
                  key: row[0],
                  children: [jsx('span', { children: row[0] }), jsx('b', { children: fmtINR(row[1]) })]
                })
              ),
              jsxs('div', {
                className: 'hr-payslip__line hr-payslip__line--total',
                children: [
                  jsx('span', { children: 'Total earnings' }),
                  jsx('b', { children: fmtINR(slip.totalEarnings) })
                ]
              })
            ]
          }),
          jsxs('div', {
            className: 'hr-payslip__col',
            children: [
              jsx('h5', { children: 'Deductions' }),
              ...deductions.map((row) =>
                jsxs('div', {
                  className: 'hr-payslip__line',
                  key: row[0],
                  children: [jsx('span', { children: row[0] }), jsx('b', { children: fmtINR(row[1]) })]
                })
              ),
              jsxs('div', {
                className: 'hr-payslip__line hr-payslip__line--total',
                children: [
                  jsx('span', { children: 'Total deductions' }),
                  jsx('b', { children: fmtINR(slip.totalDeductions) })
                ]
              })
            ]
          })
        ]
      }),
      jsxs('div', {
        className: 'hr-payslip__cols',
        children: [
          jsxs('div', {
            className: 'hr-payslip__col',
            children: [
              jsx('h5', { children: 'Attendance' }),
              jsxs('div', {
                className: 'hr-payslip__line',
                children: [jsx('span', { children: 'Present' }), jsx('b', { children: fmtCount(attendance.present) })]
              }),
              jsxs('div', {
                className: 'hr-payslip__line',
                children: [jsx('span', { children: 'Late' }), jsx('b', { children: fmtCount(attendance.late) })]
              }),
              jsxs('div', {
                className: 'hr-payslip__line',
                children: [jsx('span', { children: 'Absent' }), jsx('b', { children: fmtCount(attendance.absent) })]
              }),
              jsxs('div', {
                className: 'hr-payslip__line',
                children: [jsx('span', { children: 'Half days' }), jsx('b', { children: fmtCount(attendance.halfDay) })]
              }),
              jsxs('div', {
                className: 'hr-payslip__line',
                children: [jsx('span', { children: 'On leave' }), jsx('b', { children: fmtCount(attendance.onLeave) })]
              }),
              jsxs('div', {
                className: 'hr-payslip__line',
                children: [jsx('span', { children: 'LOP days' }), jsx('b', { children: fmtCount(slip.lopDays) })]
              })
            ]
          }),
          jsxs('div', {
            className: 'hr-payslip__col',
            children: [
              jsx('h5', { children: 'Bank details' }),
              jsxs('div', {
                className: 'hr-payslip__line',
                children: [jsx('span', { children: 'Bank' }), jsx('b', { children: asText(bank.bankName) })]
              }),
              bank.bankBranch
                ? jsxs('div', {
                  className: 'hr-payslip__line',
                  children: [jsx('span', { children: 'Bank branch' }), jsx('b', { children: asText(bank.bankBranch) })]
                })
                : null,
              jsxs('div', {
                className: 'hr-payslip__line',
                children: [jsx('span', { children: 'Account' }), jsx('b', { children: asText(bank.accountNumber) })]
              }),
              jsxs('div', {
                className: 'hr-payslip__line',
                children: [jsx('span', { children: 'IFSC' }), jsx('b', { children: asText(bank.ifscCode) })]
              }),
              jsxs('div', {
                className: 'hr-payslip__line hr-payslip__line--total',
                children: [jsx('span', { children: 'Net payout' }), jsx('b', { children: fmtINR(slip.netPayout) })]
              })
            ]
          })
        ]
      })
    ]
  });
}

function PayrollPage() {
  const { activeBranch: gActiveBranch, branchParam: gBranch, defaultBranch: gDefaultBranch } = useGlobalBranch();
  const { rows, kpis, loading, error, reload } = useCollection(`/api/hr/payroll${gBranch ? `?branch=${encodeURIComponent(gBranch)}` : ''}`);
  const branches = useBranches();
  const kpiData = kpis || {};

  const initPayBranch = (gActiveBranch && gActiveBranch !== 'All Branches') ? gActiveBranch : (gDefaultBranch || 'All Branches');
  const [period, setPeriod] = useState('');
  const [branch, setBranch] = useState(initPayBranch);
  useEffect(() => {
    setBranch((gActiveBranch && gActiveBranch !== 'All Branches') ? gActiveBranch : (gDefaultBranch || 'All Branches'));
  }, [gActiveBranch, gDefaultBranch]);
  const [autoReconcile, setAutoReconcile] = useState(false);
  const [running, setRunning] = useState(false);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const openRun = async (id) => {
    setSelected(id);
    setDetail(null);
    setDetailLoading(true);
    const res = await apiFetch(`/api/hr/payroll/${id}`);
    setDetailLoading(false);
    if (res.ok && res.data && res.data.success) {
      setDetail(res.data.data);
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not load the payroll run', { icon: 'x' });
    }
  };

  const runPayroll = async () => {
    if (running) return;
    if (!period) {
      toast('Choose a payroll period first', { icon: 'x' });
      return;
    }
    setRunning(true);
    const res = await apiFetch('/api/hr/payroll/run', {
      method: 'POST',
      body: JSON.stringify({ period, branch, autoReconcile })
    });
    setRunning(false);
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || 'Payroll processed', { icon: 'check' });
      reload();
      if (res.data.data && res.data.data._id) openRun(res.data.data._id);
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not run payroll', { icon: 'x' });
    }
  };

  const advanceRun = async (run, action, anchor) => {
    const ok = await confirmModal(
      {
        title: action === 'pay' ? 'Mark this run as paid?' : 'Finalize this payroll run?',
        text: `${run.period} · ${run.branch || 'All Branches'} · ${fmtCount(run.employeeCount)} employee(s).`,
        ok: action === 'pay' ? 'Mark paid' : 'Finalize'
      },
      anchor
    );
    if (!ok) return;
    const res = await apiFetch(`/api/hr/payroll/${run._id}/${action}`, { method: 'POST' });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || 'Payroll run updated', { icon: 'check' });
      reload();
      if (selected === run._id) openRun(run._id);
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not update the run', { icon: 'x' });
    }
  };

  const handleDelete = async (run, anchor) => {
    const ok = await confirmModal(
      {
        title: 'Delete this payroll run?',
        text: `${run.period} · ${run.branch || 'All Branches'}. Advance recoveries will be reversed.`,
        ok: 'Delete',
        danger: true
      },
      anchor
    );
    if (!ok) return;
    const res = await apiFetch(`/api/hr/payroll/${run._id}`, { method: 'DELETE' });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || 'Payroll run deleted', { icon: 'trash' });
      if (selected === run._id) {
        setSelected(null);
        setDetail(null);
      }
      reload();
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not delete the run', { icon: 'x' });
    }
  };

  const openPayslip = (slip) => {
    const run = detail || {};
    openDrawer(
      jsxs(ModalDrawer, {
        title: `Payslip · ${slip.payslipNo || ''}`,
        sub: `${slip.staffName || '—'} · ${slip.designation || 'Staff'}`,
        foot: jsxs(Fragment, {
          children: [
            jsx('button', {
              type: 'button',
              className: 'btn btn--primary',
              onClick: () => {
                document.body.classList.add('hr-printing');
                window.print();
                document.body.classList.remove('hr-printing');
              },
              children: [jsx(Icon, { name: 'download' }), 'Print']
            })
          ]
        }),
        children: jsx(PayslipDoc, { run, slip })
      })
    );
  };

  const payslips = (detail && detail.payslips) || [];

  return jsxs('div', {
    className: 'hr-stack',
    children: [
      jsx(KpiRow, {
        items: [
          { label: 'Total runs', value: fmtCount(kpiData.totalRuns), tone: 'cobalt', icon: 'finance' },
          { label: 'Finalized', value: fmtCount(kpiData.finalized), tone: 'teal', icon: 'check' },
          { label: 'Paid', value: fmtCount(kpiData.paid), tone: 'slate', icon: 'card' }
        ]
      }),
      Number(kpiData.pendingLeaves) > 0
        ? jsx('div', {
          className: 'hr-banner hr-banner--warn',
          children: [
            jsx(Icon, { name: 'clock' }),
            jsx('span', {
              children: `${fmtCount(kpiData.pendingLeaves)} leave request(s) are still pending and will not be reflected in this payroll.`
            }),
            jsx('a', { className: 'hr-banner__link', href: '/hr/leave', children: 'Review pending leave' })
          ]
        })
        : null,
      error
        ? jsx('div', {
          className: 'hr-banner hr-banner--bad',
          children: [jsx(Icon, { name: 'x' }), jsx('span', { children: error })]
        })
        : null,
      jsx(Card, {
        title: 'Execution control',
        sub: 'Pick a period, run the payroll and finalise it before payment.',
        children: jsxs('div', {
          className: 'hr-controls',
          children: [
            jsx(
              HrField,
              { label: 'Period' },
              jsx('input', {
                className: 'input',
                type: 'month',
                value: period,
                onChange: (ev) => setPeriod(ev.target.value)
              })
            ),
            jsx(BranchSelectField, {
              label: 'Branch',
              allowAll: true,
              value: branch,
              extraOptions: branches,
              onChange: (ev) => setBranch(ev && ev.target ? ev.target.value : ev)
            }),
            jsx(
              HrField,
              { label: 'Reconciliation' },
              jsx(CheckboxToggle, {
                on: autoReconcile,
                label: 'Auto-reconcile advances',
                onChange: () => setAutoReconcile((v) => !v)
              })
            ),
            jsx('button', {
              type: 'button',
              className: 'btn btn--primary',
              onClick: runPayroll,
              disabled: running,
              children: [jsx(Icon, { name: 'play' }), running ? 'Running…' : 'Run payroll']
            })
          ]
        })
      }),
      jsx(Card, {
        title: 'Payroll runs',
        sub: `${rows.length} run${rows.length === 1 ? '' : 's'}`,
        flush: true,
        children: jsx(HrTable, {
          loading,
          loadingText: 'Fetching payroll runs.',
          head: ['Period', 'Branch', 'Status', 'Employees', 'Gross', 'Deductions', 'Net', 'Actions'],
          rows,
          emptyIcon: 'finance',
          emptyTitle: 'No payroll runs yet',
          emptyText: 'Choose a period above and run the payroll.',
          renderRow: (run) =>
            jsx('tr', {
              'data-row': '',
              key: run._id,
              className: selected === run._id ? 'is-selected' : '',
              children: [
                jsx('td', { children: asText(run.period) }),
                jsx('td', { children: asText(run.branch) }),
                jsx('td', { children: jsx(StatusCell, { value: run.status }) }),
                jsx('td', { children: fmtCount(run.employeeCount) }),
                jsx('td', { children: fmtINR(run.totalGross) }),
                jsx('td', { children: fmtINR(run.totalDeductions) }),
                jsx('td', { children: jsx('b', { children: fmtINR(run.totalNet) }) }),
                jsx('td', {
                  className: 'hr-actions-cell',
                  children: jsxs('div', {
                    className: 'hr-row-actions',
                    children: [
                      jsx(ActionButton, {
                        icon: 'eye',
                        label: 'View payroll run',
                        variant: 'view',
                        onClick: () => openRun(run._id)
                      }),
                      run.status === 'Draft'
                        ? jsx(ActionButton, {
                          icon: 'check',
                          label: 'Finalize payroll run',
                          variant: 'approve',
                          onClick: (ev) => advanceRun(run, 'finalize', ev.currentTarget)
                        })
                        : null,
                      run.status === 'Finalized'
                        ? jsx(ActionButton, {
                          icon: 'card',
                          label: 'Mark payroll as paid',
                          variant: 'collect',
                          onClick: (ev) => advanceRun(run, 'pay', ev.currentTarget)
                        })
                        : null,
                      jsx(ActionButton, {
                        icon: 'trash',
                        label: 'Delete payroll run',
                        variant: 'delete',
                        danger: true,
                        onClick: (ev) => handleDelete(run, ev.currentTarget)
                      })
                    ]
                  })
                })
              ]
            })
        })
      }),
      selected
        ? jsx(Card, {
          title: `Payslips · ${detail ? detail.period : ''}`,
          sub: detailLoading ? 'Loading payslips…' : `${payslips.length} payslip${payslips.length === 1 ? '' : 's'}`,
          flush: true,
          children: jsx(HrTable, {
            loading: detailLoading,
            loadingText: 'Fetching payslips.',
            head: ['Payslip no', 'Employee', 'Role', 'Gross', 'Earnings', 'Deductions', 'Net', 'Actions'],
            rows: payslips,
            emptyIcon: 'receipt',
            emptyTitle: 'No payslips',
            emptyText: 'This run has no employee payslips.',
            renderRow: (slip) =>
              jsx('tr', {
                'data-row': '',
                key: slip.payslipNo || slip.staffRef,
                children: [
                  jsx('td', { children: asText(slip.payslipNo) }),
                  jsx('td', { children: asText(slip.staffName) }),
                  jsx('td', { children: asText(slip.designation) }),
                  jsx('td', { children: fmtINR(slip.grossPay) }),
                  jsx('td', { children: fmtINR(slip.totalEarnings) }),
                  jsx('td', { children: fmtINR(slip.totalDeductions) }),
                  jsx('td', { children: jsx('b', { children: fmtINR(slip.netPayout) }) }),
                  jsx('td', {
                    className: 'hr-actions-cell',
                    children: jsx(ActionButton, {
                      icon: 'printer',
                      label: 'View & Print Payslip',
                      variant: 'print',
                      onClick: () => openPayslip(slip)
                    })
                  })
                ]
              })
          })
        })
        : null
    ]
  });
}

/* ------------------------------------------------------------------ *
 * Offer Letter Components & Full Flow
 * ------------------------------------------------------------------ */

function OfferLetterDoc({ offer, template, accentColor }) {
  const o = offer || {};
  const tpl = template || {};
  const savedColors = typeof readOlColors === "function" ? readOlColors() : {};
  const inferredCode = tpl.code || (
    /executive/i.test(o.templateName || tpl.name || "") ? "OLT-EXEC"
      : /tech|engineer/i.test(o.templateName || tpl.name || "") ? "OLT-TECH"
        : "OLT-CORP"
  );
  const color = accentColor
    || savedColors[tpl._id]
    || savedColors[inferredCode]
    || (inferredCode === "OLT-EXEC" ? "#1e293b" : inferredCode === "OLT-TECH" ? "#0891b2" : "#4d33b6");

  const basicPct = tpl?.salaryStructure?.basicPercent ?? 50;
  const hraPct = tpl?.salaryStructure?.hraPercent ?? 20;
  const splPct = tpl?.salaryStructure?.specialAllowancePercent ?? 30;

  const salary = o.salaryBreakdown || {};
  const annualCtc = Number(o.ctc || 0) || (salary.monthlyGross ? salary.monthlyGross * 12 : 0);
  const monthlyGross = salary.monthlyGross || Math.round(annualCtc / 12);
  const basic = salary.basic || Math.round((monthlyGross * basicPct) / 100);
  const hra = salary.hra || Math.round((monthlyGross * hraPct) / 100);
  const special = salary.specialAllowance || Math.max(0, monthlyGross - basic - hra);
  const actualBasicPct = monthlyGross > 0 ? Math.round((basic / monthlyGross) * 100) : basicPct;
  const actualHraPct = monthlyGross > 0 ? Math.round((hra / monthlyGross) * 100) : hraPct;
  const actualSplPct = Math.max(0, 100 - actualBasicPct - actualHraPct);

  const orgBrand = (typeof window !== "undefined" && (window.__tesslyBranding?.siteName || window.__tesslyBranding?.companyName)) || "Organization";
  const termsList = Array.isArray(o.terms) && o.terms.length
    ? o.terms
    : (Array.isArray(tpl.terms) && tpl.terms.length ? tpl.terms : []);

  const cleanDate = (val, fallback) => {
    if (!val) return fallback;
    const raw = String(val).includes("T") ? String(val).split("T")[0] : String(val);
    return typeof fmtDate === "function" && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? fmtDate(raw) : raw;
  };

  const cand = {
    name: o.candidateName || "—",
    role: o.position || "—",
    department: o.department || "—",
    email: o.candidateEmail || "—",
    phone: o.candidatePhone || "—",
    address: o.candidateAddress || "—",
    branch: o.branch || "—",
    joiningDate: cleanDate(o.joiningDate, "—"),
    expiryDate: cleanDate(o.expiryDate, "—"),
    offerNumber: o.offerNumber || "—",
    issueDate: cleanDate(o.issueDate, "—")
  };

  let body = o.bodyText || (
    "We are pleased to extend an offer of employment for the position of " + cand.role +
    " within the " + cand.department + " Department at " + orgBrand + " (" + cand.branch + ").\n\n" +
    "Your scheduled commencement date is " + cand.joiningDate + ". You will receive a total Cost to Company (CTC) of " +
    fmtINR(annualCtc) + " per annum, structured into standard statutory components and allowances as outlined in Annexure A.\n\n" +
    "Please review the terms of appointment below and signify your acceptance by signing and returning a copy of this letter on or before " + cand.expiryDate + "."
  );
  if (!body.trim().startsWith("Dear")) {
    body = "Dear " + cand.name + ",\n\n" + body;
  }

  const headVariant = inferredCode === "OLT-EXEC"
    ? "ol-doc__head ol-doc__head--exec"
    : inferredCode === "OLT-TECH"
      ? "ol-doc__head ol-doc__head--tech"
      : "ol-doc__head";

  const letterBadge = inferredCode === "OLT-EXEC"
    ? "Executive Appointment"
    : inferredCode === "OLT-TECH"
      ? "Engineering & Technical Offer"
      : "Offer & Appointment Letter";

  const letterHeading = tpl.headerTitle || (
    inferredCode === "OLT-EXEC"
      ? "Executive Employment & Appointment Letter"
      : inferredCode === "OLT-TECH"
        ? "Technical Offer of Employment"
        : "Offer of Employment & Appointment Letter"
  );

  const divisionLine = inferredCode === "OLT-EXEC"
    ? `${orgBrand} · Office of the Managing Director`
    : inferredCode === "OLT-TECH"
      ? `${orgBrand} · Engineering & People Operations`
      : `${orgBrand} · Human Resources`;

  const renderClause = (text, idx) => {
    const str = String(text || "");
    const colonIdx = str.indexOf(":");
    if (colonIdx > 0 && colonIdx < 36) {
      return jsxs("li", {
        key: idx,
        children: [
          jsx("strong", { style: { color: "#0f172a" }, children: str.slice(0, colonIdx + 1) }),
          str.slice(colonIdx + 1)
        ]
      });
    }
    return jsx("li", { key: idx, children: str });
  };

  return jsxs("article", {
    className: "spec-sheet ol-paper",
    "data-spec-sheet": "offer-letter",
    "data-template": inferredCode.toLowerCase(),
    style: { "--ol-accent": color },
    children: [
      // 1. Formal Corporate Letterhead (no invoice polygon banner or YOUR LOGO box)
      inferredCode !== "OLT-EXEC" ? jsx("div", { className: "ol-doc__topbar" }) : null,
      jsxs("header", {
        className: headVariant,
        children: [
          jsxs("div", {
            className: "ol-doc__brand",
            children: [
              jsx("div", { className: "ol-doc__monogram", "aria-hidden": "true", children: (orgBrand[0] || "C").toUpperCase() }),
              jsxs("div", {
                children: [
                  jsx("div", { className: "ol-doc__company", children: orgBrand }),
                  jsx("div", { className: "ol-doc__division", children: divisionLine }),
                  jsx("div", { className: "ol-doc__office", children: cand.branch })
                ]
              })
            ]
          }),
          jsxs("div", {
            className: "ol-doc__meta",
            children: [
              jsx("div", { className: "ol-doc__tag", children: letterBadge }),
              jsxs("div", { children: ["Ref No: ", jsx("strong", { style: { color: "#0f172a" }, children: cand.offerNumber })] }),
              jsxs("div", { children: ["Date: ", jsx("strong", { style: { color: "#0f172a" }, children: cand.issueDate })] })
            ]
          })
        ]
      }),

      // 2. Document Title & Confidentiality Classification
      jsxs("div", {
        className: "ol-doc__title-band",
        children: [
          jsx("h2", { className: "ol-doc__title", children: letterHeading }),
          jsx("span", { className: "ol-doc__confidential", children: "Private & Confidential" })
        ]
      }),

      // 3. Formal Recipient Address Block (Business Letter Style)
      jsxs("div", {
        className: "ol-doc__recipient-row",
        children: [
          jsxs("div", {
            className: "ol-doc__to",
            children: [
              jsx("div", { className: "ol-doc__to-label", children: "To" }),
              jsx("div", { className: "ol-doc__to-name", children: cand.name }),
              cand.address ? jsx("div", { children: cand.address }) : null,
              jsxs("div", {
                style: { color: "#64748b", marginTop: "2px" },
                children: [cand.email, cand.phone ? " · " + cand.phone : ""]
              })
            ]
          }),
          jsxs("div", {
            className: "ol-doc__validity",
            children: [
              jsxs("div", { children: ["Joining Date: ", jsx("strong", { style: { color: "#0f172a" }, children: cand.joiningDate })] }),
              jsxs("div", { children: ["Offer Valid Until: ", jsx("strong", { style: { color: "#0f172a" }, children: cand.expiryDate })] })
            ]
          })
        ]
      }),

      // 4. Compact Appointment Summary Strip (HR-specific, replaces Invoice Bill-To/Issued-By cards)
      jsxs("div", {
        className: "ol-doc__summary",
        children: [
          jsxs("div", {
            className: "ol-doc__summary-item",
            children: [jsx("span", { children: "Designation" }), jsx("strong", { children: cand.role })]
          }),
          jsxs("div", {
            className: "ol-doc__summary-item",
            children: [jsx("span", { children: "Department & Location" }), jsx("strong", { children: `${cand.department} · ${cand.branch}` })]
          }),
          jsxs("div", {
            className: "ol-doc__summary-item",
            children: [jsx("span", { children: "Commencement Date" }), jsx("strong", { children: cand.joiningDate })]
          }),
          jsxs("div", {
            className: "ol-doc__summary-item ol-doc__summary-item--ctc",
            children: [jsx("span", { children: "Annual CTC" }), jsx("strong", { children: fmtINR(annualCtc) })]
          })
        ]
      }),

      // 5. Subject & Offer Narrative
      jsxs("div", {
        className: "ol-doc__letter",
        children: [
          jsx("p", {
            className: "ol-doc__subject",
            children: "Subject: " + (o.subject || ("Offer of Employment — " + cand.role + " at " + orgBrand))
          }),
          jsx("p", {
            className: "ol-doc__body",
            children: body
          })
        ]
      }),

      // 6. Annexure A — Compensation Structure (Integrated CTC Footer Row, no Invoice Subtotal Card)
      jsxs("section", {
        className: "ol-doc__section",
        children: [
          jsx("h3", { className: "ol-doc__section-title", children: "Annexure A — Compensation Structure (CTC Breakdown)" }),
          jsx("div", {
            className: "ol-doc__table-card",
            children: jsxs("table", {
              className: "ol-doc__table",
              "data-spec-items": "true",
              children: [
                jsx("thead", {
                  children: jsxs("tr", {
                    children: [
                      jsx("th", { style: { textAlign: "left" }, children: "Compensation Component" }),
                      jsx("th", { className: "ol-center", style: { width: "16%" }, children: "Allocation" }),
                      jsx("th", { className: "ol-num", style: { width: "22%" }, children: "Monthly (₹)" }),
                      jsx("th", { className: "ol-num", style: { width: "22%" }, children: "Annual (₹)" })
                    ]
                  })
                }),
                jsxs("tbody", {
                  children: [
                    jsxs("tr", {
                      children: [
                        jsx("td", { style: { fontWeight: "600" }, children: "Basic Salary" }),
                        jsx("td", { className: "ol-center", children: actualBasicPct + "%" }),
                        jsx("td", { className: "ol-num", children: fmtINR(basic) }),
                        jsx("td", { className: "ol-num", children: fmtINR(basic * 12) })
                      ]
                    }),
                    jsxs("tr", {
                      children: [
                        jsx("td", { style: { fontWeight: "600" }, children: "House Rent Allowance (HRA)" }),
                        jsx("td", { className: "ol-center", children: actualHraPct + "%" }),
                        jsx("td", { className: "ol-num", children: fmtINR(hra) }),
                        jsx("td", { className: "ol-num", children: fmtINR(hra * 12) })
                      ]
                    }),
                    jsxs("tr", {
                      children: [
                        jsx("td", { style: { fontWeight: "600" }, children: "Special & Statutory Allowances" }),
                        jsx("td", { className: "ol-center", children: actualSplPct + "%" }),
                        jsx("td", { className: "ol-num", children: fmtINR(special) }),
                        jsx("td", { className: "ol-num", children: fmtINR(special * 12) })
                      ]
                    })
                  ]
                }),
                jsx("tfoot", {
                  children: jsxs("tr", {
                    children: [
                      jsx("td", { children: "Total Cost to Company (CTC)" }),
                      jsx("td", { className: "ol-center", children: "100%" }),
                      jsx("td", { className: "ol-num", children: fmtINR(monthlyGross) }),
                      jsx("td", { className: "ol-num ol-doc__ctc-val", children: fmtINR(annualCtc) })
                    ]
                  })
                })
              ]
            })
          })
        ]
      }),

      // 7. Key Employment Terms & Conditions
      jsxs("section", {
        className: "ol-doc__section",
        children: [
          jsx("h3", { className: "ol-doc__section-title", children: "Key Employment Terms & Conditions" }),
          jsx("ol", {
            className: "ol-doc__terms",
            children: termsList.map(renderClause)
          })
        ]
      }),

      // 8. Formal Bilateral Signatures & Candidate Acceptance
      jsxs("div", {
        className: "ol-doc__signatures",
        children: [
          jsxs("div", {
            className: "ol-doc__sig-col",
            children: [
              jsx("div", { className: "ol-doc__sig-head", children: `For ${orgBrand}` }),
              jsx("div", { className: "ol-doc__sig-note", children: "Authorized Signatory — Human Resources" }),
              jsx("div", { className: "ol-doc__sig-rule" }),
              jsx("div", { className: "ol-doc__sig-name", children: o.signatoryName || tpl.signatoryName || "—" }),
              jsx("div", { className: "ol-doc__sig-role", children: o.signatoryDesignation || tpl.signatoryDesignation || "Authorised Signatory" })
            ]
          }),
          jsxs("div", {
            className: "ol-doc__sig-col ol-doc__sig-col--right",
            children: [
              jsx("div", { className: "ol-doc__sig-head", children: "Candidate Acceptance & Acknowledgment" }),
              jsx("div", { className: "ol-doc__sig-note", children: "I have read and accept the offer of employment on the terms stated above." }),
              jsx("div", { className: "ol-doc__sig-rule" }),
              jsx("div", { className: "ol-doc__sig-name", children: cand.name }),
              jsx("div", { className: "ol-doc__sig-date", children: "Signature & Date (Due by " + cand.expiryDate + ")" })
            ]
          })
        ]
      }),

      // 9. Clean HR Document Footer (no GSTIN / Tax Invoice metadata)
      jsxs("footer", {
        className: "ol-doc__footer",
        children: [
          jsx("span", { children: `Private & Confidential · Human Resources · ${orgBrand}` }),
          jsxs("span", { children: ["Ref: ", jsx("b", { children: cand.offerNumber })] })
        ]
      })
    ]
  });
}

const fmtDate = (d) => {
  if (!d) return "—";
  try {
    if (typeof window !== "undefined" && typeof window.__tlFmtDate === "function") {
      return window.__tlFmtDate(d);
    }
    const raw = String(d).trim();
    const dp = (() => {
      try {
        return (typeof window !== "undefined" && window.__tlDisplayPrefs) || JSON.parse(localStorage.getItem("tessly:display-prefs") || "null") || {};
      } catch {
        return {};
      }
    })();
    let s = raw;
    if (s.includes("T") && dp.timezone) {
      try {
        const parts = new Intl.DateTimeFormat("en-CA", {
          timeZone: dp.timezone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit"
        }).formatToParts(new Date(s));
        const y = parts.find((p) => p.type === "year")?.value;
        const m = parts.find((p) => p.type === "month")?.value;
        const day = parts.find((p) => p.type === "day")?.value;
        if (y && m && day) s = `${y}-${m}-${day}`;
      } catch {}
    } else if (s.includes("T")) {
      s = s.split("T")[0];
    }
    const parts = s.split("-");
    if (parts.length === 3) {
      const [yr, mo, day] = parts;
      if (dp.dateFormat === "DD/MM/YYYY") return `${day}/${mo}/${yr}`;
      if (dp.dateFormat === "MM/DD/YYYY") return `${mo}/${day}/${yr}`;
      if (dp.dateFormat === "YYYY-MM-DD") return `${yr}-${mo}-${day}`;
      const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const moLabel = months[parseInt(mo, 10) - 1] || mo;
      return `${day} ${moLabel} ${yr}`;
    }
    return s;
  } catch {
    return String(d);
  }
};

const getInitials = (name) => {
  if (!name) return "OL";
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

function OfferLettersPage() {
  const branchList = useBranches();
  const { activeBranch: gActiveBranch, branchParam: gBranch } = useGlobalBranch();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All");
  const [branch, setBranch] = useState(gActiveBranch || "All Branches");
  useEffect(() => {
    setBranch(gActiveBranch || "All Branches");
  }, [gActiveBranch]);
  const [loading, setLoading] = useState(false);
  const [offers, setOffers] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [kpis, setKpis] = useState({ totalOffers: 0, sentCount: 0, acceptedCount: 0, totalCtcCommitted: 0 });
  const [tick, setTick] = useState(0);

  const reload = () => setTick((n) => n + 1);

  // Fetch offer letters
  useEffect(() => {
    let alive = true;
    if (!offers.length) setLoading(true);
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (status !== "All") params.set("status", status);
    if (branch !== "All Branches") params.set("branch", branch);

    apiFetch("/api/hr/offer-letters?" + params.toString()).then((res) => {
      if (!alive) return;
      if (res.ok && res.data && res.data.success) {
        setOffers(Array.isArray(res.data.data) ? res.data.data : []);
        setKpis(res.data.kpis || { totalOffers: 0, sentCount: 0, acceptedCount: 0, totalCtcCommitted: 0 });
      } else {
        setOffers([]);
      }
      setLoading(false);
    });

    return () => {
      alive = false;
    };
  }, [query, status, branch, tick]);

  // Fetch templates for form dropdown
  useEffect(() => {
    apiFetch("/api/hr/offer-letter-templates").then((res) => {
      if (res.ok && res.data && res.data.success && Array.isArray(res.data.data)) {
        setTemplates(res.data.data);
      }
    });
  }, [tick]);

  useLiveSync(reload, ['offer-letters', 'offer-letter-templates', 'staff', 'branches']);

  const openPreview = (offer) => {
    const stBadge = offer.status === "Accepted"
      ? "paid"
      : offer.status === "Declined"
        ? "overdue"
        : offer.status === "Sent"
          ? "sent"
          : "draft";

    const matchedTpl = (templates || []).find(
      (t) => (offer.templateRef && String(t._id) === String(offer.templateRef)) || (offer.templateName && t.name === offer.templateName)
    ) || null;

    openDrawer(
      jsxs(ModalDrawer, {
        title: offer.offerNumber || "OL-2026-0001",
        sub: `${offer.candidateName} — ${offer.position} (${offer.branch})`,
        tools: jsx("span", {
          className: `fi-badge-pill ${stBadge}`,
          children: offer.status || "Draft"
        }),
        foot: jsxs(Fragment, {
          children: [
            jsxs("button", {
              className: "btn btn--ghost ol-print-btn",
              type: "button",
              onClick: () => {
                document.body.classList.add("hr-printing");
                window.print();
                document.body.classList.remove("hr-printing");
              },
              children: [jsx(Icon, { name: "download" }), "Print / Save PDF"]
            }),
            jsx("button", {
              className: "btn btn--primary",
              type: "button",
              onClick: () => openDrawer(null),
              children: "Close"
            })
          ]
        }),
        children: [
          jsx("div", {
            id: "printable-offer-letter-doc",
            className: "hr-print-area",
            "data-wide-drawer": "true",
            style: { overflowX: "auto", padding: "10px 0" },
            children: jsx(OfferLetterDoc, { offer, template: matchedTpl })
          })
        ]
      })
    );
  };

  const openDrawerForm = (existing = null) => {
    const isEdit = Boolean(existing && existing._id);
    let state = {
      templateId: existing?.templateRef || "",
      candidateName: existing?.candidateName || "",
      candidateEmail: existing?.candidateEmail || "",
      candidatePhone: existing?.candidatePhone || "",
      candidateAddress: existing?.candidateAddress || "",
      position: existing?.position || "",
      department: existing?.department || "",
      branch: existing?.branch || "",
      joiningDate: existing?.joiningDate ? existing.joiningDate.split("T")[0] : "",
      expiryDate: existing?.expiryDate ? existing.expiryDate.split("T")[0] : "",
      ctc: existing?.ctc !== undefined ? String(existing.ctc) : "",
      status: existing?.status || "",
      notes: existing?.notes || ""
    };

    const update = (k, v) => {
      state[k] = v;
      renderDrawer();
    };

    const submit = async () => {
      if (!state.candidateName || !state.position || !state.ctc) {
        toast("Candidate Name, Position and CTC are required", { icon: "x" });
        return;
      }
      if (window.TesslyBranch) {
        const brErr = window.TesslyBranch.validate(state.branch, { allowAll: false });
        if (brErr) {
          toast(brErr, { icon: "x" });
          return;
        }
      }

      const payload = {
        templateId: state.templateId,
        candidateName: state.candidateName,
        candidateEmail: state.candidateEmail,
        candidatePhone: state.candidatePhone,
        candidateAddress: state.candidateAddress,
        position: state.position,
        department: state.department,
        branch: state.branch,
        joiningDate: state.joiningDate,
        expiryDate: state.expiryDate,
        ctc: Number(state.ctc),
        status: state.status,
        notes: state.notes
      };

      const url = isEdit ? "/api/hr/offer-letters/" + existing._id : "/api/hr/offer-letters";
      const method = isEdit ? "PUT" : "POST";

      const res = await apiFetch(url, { method, body: JSON.stringify(payload) });
      if (res.ok && res.data && res.data.success) {
        toast(res.data.message || (isEdit ? "Offer letter updated" : "Offer letter created"), { icon: "check" });
        closeDrawer();
        reload();
      } else {
        toast((res.data && res.data.message) || res.error || "Failed to save offer letter", { icon: "x" });
      }
    };

    const renderDrawer = () => {
      const ctcNum = Number(state.ctc) || 0;
      const mGross = Math.round(ctcNum / 12);
      const selTpl = templates.find((t) => t._id === state.templateId) || templates[0];
      const basicPct = selTpl?.salaryStructure?.basicPercent ?? 50;
      const hraPct = selTpl?.salaryStructure?.hraPercent ?? 20;
      const basic = Math.round((mGross * basicPct) / 100);
      const hra = Math.round((mGross * hraPct) / 100);
      const special = mGross - basic - hra;

      openDrawer(
        jsxs(ModalDrawer, {
          title: isEdit ? "Edit Offer Letter · " + existing.offerNumber : "Generate Offer Letter",
          sub: "Fill candidate details, position and annual CTC to generate an appointment letter.",
          foot: jsxs(Fragment, {
            children: [
              jsx("button", { type: "button", className: "btn btn--ghost", onClick: closeDrawer, children: "Cancel" }),
              jsx("button", {
                type: "button",
                className: "btn btn--primary",
                onClick: submit,
                children: [jsx(Icon, { name: isEdit ? "check" : "plus" }), isEdit ? "Save Changes" : "Create Offer Letter"]
              })
            ]
          }),
          children: jsxs("div", {
            className: "form-grid",
            children: [
              // Template Selector
              jsx(
                HrField,
                { label: "Offer Letter Template", required: true },
                jsx(
                  "select",
                  {
                    className: "select",
                    value: state.templateId,
                    onChange: (e) => update("templateId", e.target.value)
                  },
                  [
                    jsx("option", { value: "", key: "__none", children: "Select template…" }),
                    ...templates.map((t) =>
                      jsx("option", { value: t._id, key: t._id, children: t.name + (t.isDefault ? " (Default)" : "") })
                    )
                  ]
                )
              ),
              // Candidate Name
              jsx(
                HrField,
                { label: "Candidate Full Name", required: true },
                jsx("input", {
                  className: "input",
                  placeholder: "e.g. Full Name",
                  value: state.candidateName,
                  onChange: (e) => update("candidateName", e.target.value)
                })
              ),
              // Email
              jsx(
                HrField,
                { label: "Candidate Email", required: true },
                jsx("input", {
                  className: "input",
                  type: "email",
                  placeholder: "aditya@example.com",
                  value: state.candidateEmail,
                  onChange: (e) => update("candidateEmail", e.target.value)
                })
              ),
              // Phone
              jsx(
                HrField,
                { label: "Contact Phone Number" },
                jsx("input", {
                  className: "input",
                  placeholder: "+91 98210 55432",
                  value: state.candidatePhone,
                  onChange: (e) => update("candidatePhone", e.target.value)
                })
              ),
              // Position / Designation
              jsx(
                HrField,
                { label: "Position / Designation", required: true },
                jsx("input", {
                  className: "input",
                  placeholder: "e.g. Senior Project Architect",
                  value: state.position,
                  onChange: (e) => update("position", e.target.value)
                })
              ),
              // Department
              jsx(
                HrField,
                { label: "Department", required: true },
                jsx(
                  "select",
                  {
                    className: "select",
                    value: state.department,
                    onChange: (e) => update("department", e.target.value)
                  },
                  [
                    jsx("option", { value: "", key: "__none", children: "Select department…" }),
                    ...["Operations", "Design", "Sales", "Finance", "Engineering", "Human Resources"].map((d) =>
                      jsx("option", { value: d, key: d, children: d })
                    )
                  ]
                )
              ),
              jsx(BranchSelectField, {
                label: 'Branch Location',
                required: true,
                allowAll: false,
                value: state.branch,
                extraOptions: branchList,
                onChange: (e) => update('branch', e && e.target ? e.target.value : e)
              }),
              // Joining Date
              jsx(
                HrField,
                { label: "Anticipated Joining Date", required: true },
                jsx("input", {
                  className: "input",
                  type: "date",
                  value: state.joiningDate,
                  onChange: (e) => update("joiningDate", e.target.value)
                })
              ),
              // Expiry Date
              jsx(
                HrField,
                { label: "Offer Acceptance Deadline" },
                jsx("input", {
                  className: "input",
                  type: "date",
                  value: state.expiryDate,
                  onChange: (e) => update("expiryDate", e.target.value)
                })
              ),
              // Annual CTC
              jsx(
                HrField,
                { label: "Annual Cost to Company (CTC in ₹)", required: true },
                jsx("input", {
                  className: "input",
                  type: "number",
                  placeholder: "720000",
                  value: state.ctc,
                  onChange: (e) => update("ctc", e.target.value)
                })
              ),
              // Status
              jsx(
                HrField,
                { label: "Offer Status" },
                jsx(
                  "select",
                  {
                    className: "select",
                    value: state.status,
                    onChange: (e) => update("status", e.target.value)
                  },
                  [
                    jsx("option", { value: "", key: "__none", children: "Select status…" }),
                    ...["Draft", "Sent", "Accepted", "Declined"].map((s) =>
                      jsx("option", { value: s, key: s, children: s })
                    )
                  ]
                )
              ),
              // Live CTC preview banner
              jsxs("div", {
                className: "sd-stat-banner",
                style: { gridColumn: "1 / -1" },
                children: [
                  jsxs("div", {
                    className: "sd-stat-block",
                    children: [
                      jsx("span", { className: "kpi__label", children: "Monthly Gross Package" }),
                      jsx("b", { style: { fontSize: "18px", color: "var(--primary)" }, children: fmtINR(mGross) }),
                      jsx("small", { style: { color: "var(--muted)" }, children: "Basic: " + fmtINR(basic) + " · HRA: " + fmtINR(hra) + " · Special: " + fmtINR(special) })
                    ]
                  }),
                  jsxs("div", {
                    className: "sd-stat-block sd-stat-block--right",
                    children: [
                      jsx("span", { className: "kpi__label", children: "Annual CTC" }),
                      jsx("b", { style: { fontSize: "18px" }, children: fmtINR(ctcNum) })
                    ]
                  })
                ]
              }),
              // Address
              jsx(
                HrField,
                { label: "Candidate Residential Address", className: "field--full" },
                jsx("textarea", {
                  className: "input",
                  rows: 2,
                  placeholder: "Enter candidate address...",
                  value: state.candidateAddress,
                  onChange: (e) => update("candidateAddress", e.target.value)
                })
              ),
              // Notes
              jsx(
                HrField,
                { label: "Internal Notes", className: "field--full" },
                jsx("textarea", {
                  className: "input",
                  rows: 2,
                  placeholder: "Confidential recruitment notes...",
                  value: state.notes,
                  onChange: (e) => update("notes", e.target.value)
                })
              )
            ]
          })
        })
      );
    };

    renderDrawer();
  };

  const removeOffer = async (offer, anchor) => {
    const ok = await confirmModal(
      {
        title: "Delete offer " + offer.offerNumber + "?",
        text: "Candidate: " + offer.candidateName + " (" + offer.position + "). This action cannot be undone.",
        ok: "Delete offer",
        danger: true
      },
      anchor
    );
    if (!ok) return;

    const res = await apiFetch("/api/hr/offer-letters/" + offer._id, { method: "DELETE" });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || "Offer letter removed", { icon: "trash" });
      reload();
    } else {
      toast((res.data && res.data.message) || res.error || "Failed to delete offer letter", { icon: "x" });
    }
  };

  return jsxs("div", {
    className: "hr-stack",
    children: [
      // KPI Row
      jsx(KpiRow, {
        items: [
          { label: "Total Offers", value: kpis.totalOffers || 0, tone: "slate", icon: "receipt" },
          { label: "Sent / In Review", value: kpis.sentCount || 0, tone: "sky", icon: "calendar" },
          { label: "Accepted", value: kpis.acceptedCount || 0, tone: "good", icon: "check" },
          { label: "CTC Committed", value: fmtINR(kpis.totalCtcCommitted || 0), tone: "cobalt", icon: "finance" }
        ]
      }),
      // Register Card
      jsx(Card, {
        title: "Employment Offer Letters",
        sub: "Issue, track and print formal candidate offer letters with structured salary schedules.",
        children: jsxs("div", {
          children: [
            // Toolbar
            jsxs("div", {
              className: "ol-toolbar",
              children: [
                jsxs("div", {
                  className: "ol-toolbar__left",
                  children: [
                    jsx(SearchInput, {
                      value: query,
                      placeholder: "Search candidate, position or offer #...",
                      onChange: setQuery
                    }),
                    jsxs("div", {
                      className: "ol-status-tabs",
                      children: ["All", "Draft", "Sent", "Accepted", "Declined"].map((s) =>
                        jsx("button", {
                          type: "button",
                          className: "ol-status-tab" + (status === s ? " is-active" : ""),
                          onClick: () => setStatus(s),
                          key: s,
                          children: s
                        })
                      )
                    }),
                    jsx(
                      "select",
                      {
                        className: "select",
                        style: { width: "auto", minWidth: "150px" },
                        value: branch,
                        onChange: (e) => setBranch(e.target.value)
                      },
                      ["All Branches", ...(branchList || [])].map((b) =>
                        jsx("option", { value: b, key: b, children: b })
                      )
                    )
                  ]
                }),
                jsx("button", {
                  type: "button",
                  className: "btn btn--primary",
                  onClick: () => openDrawerForm(),
                  children: [jsx(Icon, { name: "plus" }), "New Offer Letter"]
                })
              ]
            }),
            // Table
            jsx(HrTable, {
              head: [],
              headNode: jsx("tr", {
                children: [
                  jsx("th", { key: "sno", style: { width: 44, minWidth: 44, maxWidth: 44, textAlign: "center", paddingLeft: 4, paddingRight: 4 }, children: "S No" }),
                  jsx("th", { key: "offerNo", style: { width: 120, minWidth: 120, textAlign: "center" }, children: "Offer No" }),
                  jsx("th", { key: "candidate", className: "ol-candidate-head", style: { minWidth: 180, textAlign: "left", paddingLeft: "14px" }, children: "Candidate" }),
                  jsx("th", { key: "position", style: { minWidth: 145, textAlign: "center" }, children: "Position & Dept" }),
                  jsx("th", { key: "branch", style: { width: 100, textAlign: "center" }, children: "Branch" }),
                  jsx("th", { key: "joiningDate", style: { width: 110, textAlign: "center" }, children: "Joining Date" }),
                  jsx("th", { key: "ctc", style: { width: 115, textAlign: "center" }, children: "Annual CTC" }),
                  jsx("th", { key: "status", style: { width: 100, textAlign: "center" }, children: "Status" }),
                  jsx("th", { key: "actions", style: { width: 115, textAlign: "center" }, children: "Actions" })
                ]
              }),
              rows: offers,
              emptyIcon: "receipt",
              emptyTitle: "No offer letters found",
              emptyText: "Generate your first candidate offer letter using the button above.",
              renderRow: (offer, i) => {
                const mGross = offer.salaryBreakdown?.monthlyGross || Math.round((offer.ctc || 0) / 12);
                return jsx("tr", {
                  "data-row": "",
                  className: "is-click",
                  key: offer._id,
                  style: { cursor: "pointer" },
                  onClick: (e) => {
                    if (e.target.closest("button, a, input, select")) return;
                    openPreview(offer);
                  },
                  children: [
                    jsx("td", {
                      style: { width: 56, minWidth: 56, maxWidth: 56, textAlign: "center", paddingLeft: 8, paddingRight: 8, verticalAlign: "middle" },
                      children: jsx("span", {
                        className: `sno-pill ${i < 3 ? "sno-pill--top" : "sno-pill--normal"}`,
                        children: (i ?? 0) + 1
                      })
                    }),
                    jsx("td", {
                      style: { textAlign: "center" },
                      children: jsx("span", { className: "ol-offer-no-pill", children: offer.offerNumber })
                    }),
                    jsx("td", {
                      className: "ol-candidate-cell",
                      style: { textAlign: "left", paddingLeft: "20px" },
                      children: jsxs("div", {
                        style: { display: "flex", alignItems: "center", gap: "10px", textAlign: "left" },
                        children: [
                          jsx("div", {
                            className: "ol-avatar",
                            children: getInitials(offer.candidateName)
                          }),
                          jsxs("div", {
                            style: { display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 },
                            children: [
                              jsx("b", { style: { fontSize: "13.5px", color: "var(--text)", fontWeight: "700" }, children: offer.candidateName }),
                              jsx("span", { style: { fontSize: "12px", color: "var(--muted)" }, children: offer.candidateEmail })
                            ]
                          })
                        ]
                      })
                    }),
                    jsx("td", {
                      style: { textAlign: "center" },
                      children: jsxs("div", {
                        style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" },
                        children: [
                          jsx("b", { style: { fontSize: "13px", fontWeight: "600", color: "var(--text)" }, children: offer.position }),
                          jsx("span", { className: "ol-dept-pill", children: offer.department })
                        ]
                      })
                    }),
                    jsx("td", {
                      style: { textAlign: "center" },
                      children: jsxs("span", {
                        className: "branch-pill",
                        children: [
                          jsx(Icon, { name: "globe" }),
                          offer.branch
                        ]
                      })
                    }),
                    jsx("td", {
                      style: { textAlign: "center" },
                      children: jsxs("div", {
                        style: { display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12.5px", fontWeight: "600", color: "var(--text)" },
                        children: [
                          jsx(Icon, { name: "calendar" }),
                          fmtDate(offer.joiningDate)
                        ]
                      })
                    }),
                    jsx("td", {
                      style: { textAlign: "center" },
                      children: jsxs("div", {
                        style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "2px" },
                        children: [
                          jsx("b", { style: { fontSize: "13.5px", fontWeight: "800", color: "var(--text)", fontFamily: "monospace" }, children: fmtINR(offer.ctc || 0) }),
                          jsx("span", { style: { fontSize: "11px", color: "var(--muted)", fontFamily: "monospace" }, children: fmtINR(mGross) + "/mo" })
                        ]
                      })
                    }),
                    jsx("td", {
                      style: { textAlign: "center" },
                      children: jsx(StatusPill, {
                        kind: offer.status === "Accepted" ? "good" : offer.status === "Declined" ? "bad" : offer.status === "Sent" ? "info" : "slate",
                        children: offer.status || "Draft"
                      })
                    }),
                    jsx("td", {
                      className: "hr-actions-cell",
                      style: { textAlign: "center" },
                      children: jsxs("div", {
                        className: "hr-row-actions",
                        style: { display: "inline-flex", alignItems: "center", gap: "6px", justifyContent: "center" },
                        children: [
                          jsx("button", {
                            type: "button",
                            className: "action-btn action-btn--view action-btn--print",
                            title: "View & Print Offer Letter",
                            "aria-label": "View & Print Offer Letter",
                            onClick: (e) => { e.stopPropagation(); openPreview(offer); },
                            children: jsx(Icon, { name: "receipt" })
                          }),
                          jsx("button", {
                            type: "button",
                            className: "action-btn action-btn--edit",
                            title: "Edit Offer Letter",
                            "aria-label": "Edit Offer Letter",
                            onClick: (e) => { e.stopPropagation(); openDrawerForm(offer); },
                            children: jsx(Icon, { name: "edit" })
                          }),
                          jsx("button", {
                            type: "button",
                            className: "action-btn action-btn--delete",
                            title: "Delete Offer Letter",
                            "aria-label": "Delete Offer Letter",
                            onClick: (e) => { e.stopPropagation(); removeOffer(offer, e.currentTarget); },
                            children: jsx(Icon, { name: "trash" })
                          })
                        ]
                      })
                    })
                  ]
                });
              }
            })
          ]
        })
      })
    ]
  });
}

const EMPTY_PREVIEW_OFFER = {
  candidateName: "{candidateName}",
  position: "{position}",
  department: "{department}",
  branch: "{branch}",
  candidateEmail: "",
  candidatePhone: "",
  candidateAddress: "",
  joiningDate: "{joiningDate}",
  expiryDate: "{expiryDate}",
  offerNumber: "—",
  ctc: 0
};

const OL_COLOR_PRESETS = ["#4d33b6", "#2563eb", "#0891b2", "#059669", "#d97706", "#e5252a", "#db2777", "#0f172a"];

const readOlColors = () => {
  try {
    const srv = typeof window !== "undefined" && window.__tlPreferences && window.__tlPreferences.offerLetterTemplateColors;
    if (srv && typeof srv === "object" && Object.keys(srv).length) return srv;
    return JSON.parse(localStorage.getItem("tessly:offerLetterTemplateColors") || "{}") || {};
  } catch (e) {
    return {};
  }
};

const writeOlColor = (id, hex) => {
  try {
    const all = { ...readOlColors() };
    if (hex) all[id] = hex;
    else delete all[id];
    localStorage.setItem("tessly:offerLetterTemplateColors", JSON.stringify(all));
    if (typeof window !== "undefined" && window.__tlSavePreferences) {
      window.__tlSavePreferences({ offerLetterTemplateColors: all });
    }
  } catch (e) { }
};

function renderOlSwatch(tpl, activeColor) {
  const code = tpl?.code || "";
  const label = code === "OLT-EXEC" ? "EXECUTIVE" : code === "OLT-TECH" ? "TECHNICAL" : "CORPORATE";
  return jsxs("svg", {
    viewBox: "0 0 794 130",
    width: "100%",
    height: "60",
    preserveAspectRatio: "none",
    "aria-hidden": "true",
    children: [
      jsx("rect", { x: 0, y: 0, width: 794, height: 130, fill: "#ffffff" }),
      jsx("rect", { x: 0, y: 0, width: 794, height: 6, fill: activeColor }),
      jsx("rect", { x: 36, y: 32, width: 36, height: 36, rx: 6, fill: activeColor }),
      jsx("text", { x: 54, y: 57, fill: "#ffffff", fontSize: 20, fontWeight: 900, textAnchor: "middle", fontFamily: "sans-serif", children: "A" }),
      jsx("rect", { x: 86, y: 36, width: 140, height: 12, rx: 2, fill: "#1e293b" }),
      jsx("rect", { x: 86, y: 54, width: 90, height: 8, rx: 2, fill: "#94a3b8" }),
      jsx("rect", { x: 620, y: 36, width: 138, height: 26, rx: 13, fill: "color-mix(in srgb, " + activeColor + " 12%, transparent)" }),
      jsx("text", { x: 689, y: 53, fill: activeColor, fontSize: 13, fontWeight: 800, textAnchor: "middle", letterSpacing: "0.08em", fontFamily: "sans-serif", children: label }),
      jsx("line", { x1: 36, y1: 96, x2: 758, y2: 96, stroke: "#e2e8f0", strokeWidth: 1.5 })
    ]
  });
}

function OfferLetterTemplatesStudioPage() {
  const { branchParam: gBranch, locked, branches, defaultBranch } = useGlobalBranch();
  const defaultNewBranch = locked && branches[0] ? branches[0] : (defaultBranch || branches[0] || '');
  const tplEndpoint = gBranch ? `/api/hr/offer-letter-templates?branch=${encodeURIComponent(gBranch)}` : "/api/hr/offer-letter-templates";
  const { rows: templates, loading, reload } = useCollection(tplEndpoint);
  const { rows: liveOffers } = useCollection(gBranch ? `/api/hr/offer-letters?branch=${encodeURIComponent(gBranch)}` : "/api/hr/offer-letters");
  const [selectedId, setSelectedId] = useState("");
  const [colors, setColors] = useState(() => readOlColors());
  const [sampleIdx, setSampleIdx] = useState(0);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    if (templates && templates.length && !selectedId) {
      const def = templates.find((t) => t.isDefault);
      setSelectedId((def && def._id) || templates[0]._id);
    }
  }, [templates, selectedId]);

  const activeTemplate = (templates && templates.find((t) => t._id === selectedId)) || (templates && templates[0]) || {
    name: "",
    code: "",
    description: "",
    salaryStructure: { basicPercent: 0, hraPercent: 0, specialAllowancePercent: 0 }
  };

  const activeColor = colors[activeTemplate?._id] || colors[activeTemplate?.code] || (activeTemplate?.code === "OLT-EXEC" ? "#e5252a" : activeTemplate?.code === "OLT-TECH" ? "#0891b2" : "#4d33b6");
  const previewPool = Array.isArray(liveOffers) && liveOffers.length ? liveOffers : [];
  const curOffer = previewPool[sampleIdx] || previewPool[0] || EMPTY_PREVIEW_OFFER;
  const orgBrand = (typeof window !== "undefined" && (window.__tesslyBranding?.siteName || window.__tesslyBranding?.companyName)) || "";

  const handleColorChange = (hex) => {
    const next = { ...colors };
    const key = activeTemplate?._id || activeTemplate?.code || "custom";
    if (hex) next[key] = hex;
    else delete next[key];
    setColors(next);
    writeOlColor(key, hex);
  };

  const handleSetDefault = async () => {
    if (!activeTemplate?._id) return;
    const res = await apiFetch("/api/hr/offer-letter-templates/" + activeTemplate._id + "/default", { method: "PUT" });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || "Template set as default", { icon: "check" });
      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 1800);
      reload();
    }
  };

  const openTemplateDrawer = (existing = null) => {
    const isEdit = Boolean(existing && existing._id);
    let state = {
      name: existing?.name || "",
      code: existing?.code || "",
      branch: existing?.branch || defaultNewBranch,
      description: existing?.description || "",
      headerTitle: existing?.headerTitle || "",
      subject: existing?.subject || "",
      basicPercent: existing?.salaryStructure?.basicPercent !== undefined ? String(existing.salaryStructure.basicPercent) : "",
      hraPercent: existing?.salaryStructure?.hraPercent !== undefined ? String(existing.salaryStructure.hraPercent) : "",
      specialAllowancePercent: existing?.salaryStructure?.specialAllowancePercent !== undefined ? String(existing.salaryStructure.specialAllowancePercent) : "",
      bodyTemplate: existing?.bodyTemplate || "",
      termsText: Array.isArray(existing?.terms) ? existing.terms.join("\n") : "",
      isDefault: existing ? Boolean(existing.isDefault) : false,
      signatoryName: existing?.signatoryName || "",
      signatoryDesignation: existing?.signatoryDesignation || ""
    };

    const update = (k, v) => {
      state[k] = v;
      render();
    };

    const submit = async () => {
      if (!state.name || !state.code) {
        toast("Template Name and Code are required", { icon: "x" });
        return;
      }

      const terms = state.termsText.split("\n").map((t) => t.trim()).filter(Boolean);
      const payload = {
        name: state.name,
        code: state.code.toUpperCase(),
        branch: state.branch || defaultNewBranch,
        description: state.description,
        headerTitle: state.headerTitle,
        subject: state.subject,
        bodyTemplate: state.bodyTemplate,
        terms,
        salaryStructure: {
          basicPercent: state.basicPercent === "" ? 0 : Number(state.basicPercent) || 0,
          hraPercent: state.hraPercent === "" ? 0 : Number(state.hraPercent) || 0,
          specialAllowancePercent: state.specialAllowancePercent === "" ? 0 : Number(state.specialAllowancePercent) || 0
        },
        isDefault: state.isDefault,
        signatoryName: state.signatoryName,
        signatoryDesignation: state.signatoryDesignation
      };

      const url = isEdit ? "/api/hr/offer-letter-templates/" + existing._id : "/api/hr/offer-letter-templates";
      const method = isEdit ? "PUT" : "POST";

      const res = await apiFetch(url, { method, body: JSON.stringify(payload) });
      if (res.ok && res.data && res.data.success) {
        toast(res.data.message || (isEdit ? "Template updated" : "Template created"), { icon: "check" });
        closeDrawer();
        reload();
      } else {
        toast((res.data && res.data.message) || res.error || "Failed to save template", { icon: "x" });
      }
    };

    const render = () => {
      openDrawer(
        jsxs(ModalDrawer, {
          title: isEdit ? "Edit Template · " + existing.name : "New Offer Letter Template",
          sub: "Define default contract clauses, dynamic replacement tokens and salary allocation percentages.",
          foot: jsxs(Fragment, {
            children: [
              jsx("button", { type: "button", className: "btn btn--ghost", onClick: closeDrawer, children: "Cancel" }),
              jsx("button", {
                type: "button",
                className: "btn btn--primary",
                onClick: submit,
                children: [jsx(Icon, { name: isEdit ? "check" : "plus" }), isEdit ? "Save Template" : "Create Template"]
              })
            ]
          }),
          children: jsxs("div", {
            className: "form-grid",
            children: [
              jsx(
                HrField,
                { label: "Template Name", required: true },
                jsx("input", {
                  className: "input",
                  placeholder: "e.g. Standard Corporate Offer",
                  value: state.name,
                  onChange: (e) => update("name", e.target.value)
                })
              ),
              jsx(
                HrField,
                { label: "Template Code (Uppercase)", required: true },
                jsx("input", {
                  className: "input",
                  placeholder: "e.g. OLT-CORP",
                  value: state.code,
                  onChange: (e) => update("code", e.target.value)
                })
              ),
              jsx(BranchSelectField, {
                allowAll: true,
                label: "Branch",
                value: state.branch,
                onChange: (e) => update("branch", e.target.value)
              }),
              jsx(
                HrField,
                { label: "Description", className: "field--full" },
                jsx("input", {
                  className: "input",
                  placeholder: "Brief purpose or role target for this template...",
                  value: state.description,
                  onChange: (e) => update("description", e.target.value)
                })
              ),
              jsx(
                HrField,
                { label: "Basic Salary %" },
                jsx("input", {
                  className: "input",
                  type: "number",
                  value: state.basicPercent,
                  onChange: (e) => update("basicPercent", e.target.value)
                })
              ),
              jsx(
                HrField,
                { label: "HRA %" },
                jsx("input", {
                  className: "input",
                  type: "number",
                  value: state.hraPercent,
                  onChange: (e) => update("hraPercent", e.target.value)
                })
              ),
              jsx(
                HrField,
                { label: "Special Allowance %" },
                jsx("input", {
                  className: "input",
                  type: "number",
                  value: state.specialAllowancePercent,
                  onChange: (e) => update("specialAllowancePercent", e.target.value)
                })
              ),
              jsx(
                HrField,
                { label: "Email / Document Subject Line", className: "field--full" },
                jsx("input", {
                  className: "input",
                  value: state.subject,
                  onChange: (e) => update("subject", e.target.value)
                })
              ),
              jsx(
                HrField,
                { label: "Appointment Letter Body Template", className: "field--full" },
                jsx("textarea", {
                  className: "input",
                  rows: 5,
                  value: state.bodyTemplate,
                  onChange: (e) => update("bodyTemplate", e.target.value)
                })
              ),
              jsx("div", {
                style: { gridColumn: "1 / -1", fontSize: "11px", color: "var(--muted)", background: "var(--well)", padding: "8px 12px", borderRadius: "8px" },
                children: "Available tokens: {candidateName}, {position}, {department}, {branch}, {joiningDate}, {ctc}, {expiryDate}, {companyName}"
              }),
              jsx(
                HrField,
                { label: "Key Contractual Terms (One per line)", className: "field--full" },
                jsx("textarea", {
                  className: "input",
                  rows: 4,
                  value: state.termsText,
                  onChange: (e) => update("termsText", e.target.value)
                })
              ),
              jsx(
                HrField,
                { label: "System Default" },
                jsx(CheckboxToggle, {
                  on: state.isDefault,
                  label: "Set as Default Template",
                  onChange: () => update("isDefault", !state.isDefault)
                })
              )
            ]
          })
        })
      );
    };

    render();
  };

  const removeTemplate = async (tpl, anchor) => {
    const ok = await confirmModal(
      {
        title: "Delete template " + tpl.name + "?",
        text: "This template will be permanently removed. Existing offer letters will preserve their text.",
        ok: "Delete template",
        danger: true
      },
      anchor
    );
    if (!ok) return;

    const res = await apiFetch("/api/hr/offer-letter-templates/" + tpl._id, { method: "DELETE" });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || "Template deleted", { icon: "trash" });
      reload();
    } else {
      toast((res.data && res.data.message) || res.error || "Failed to delete template", { icon: "x" });
    }
  };

  let previewBody = (activeTemplate?.bodyTemplate || "Offer for {position} in {department}" + (orgBrand ? " at " + orgBrand : "") + ".")
    .replace(/{candidateName}/g, curOffer.candidateName || "—")
    .replace(/{position}/g, curOffer.position || "—")
    .replace(/{department}/g, curOffer.department || "—")
    .replace(/{branch}/g, curOffer.branch || "—")
    .replace(/{joiningDate}/g, curOffer.joiningDate ? fmtDate(curOffer.joiningDate) : "—")
    .replace(/{expiryDate}/g, curOffer.expiryDate ? fmtDate(curOffer.expiryDate) : "—")
    .replace(/{ctc}/g, curOffer.ctc ? "₹" + Number(curOffer.ctc).toLocaleString("en-IN") : "₹ 0")
    .replace(/{companyName}/g, orgBrand);

  if (!previewBody.trim().startsWith("Dear")) {
    previewBody = "Dear " + (curOffer.candidateName || "Candidate") + ",\n\n" + previewBody;
  }

  return jsxs("div", {
    className: "page hr commissions-page tmpl-studio-wrapper",
    children: [
      jsx(PageHeader, {
        crumbs: [
          { label: "Workspace" },
          { label: "Masters", href: "/clients/service-types" },
          { label: "Offer Letter Templates" }
        ],
        title: "Offer Letter Templates",
        sub: "Spec-faithful A4 layout picker for employment contracts & executive appointment documents."
        // Actions moved into the page: New Template -> Template Library head; candidate + Set as Default -> Live Preview bar.
      }),
      jsxs("div", {
        className: "tmpl-page",
        "data-tmpl-layout": "page",
        "data-spec-page": "offer-letter-templates",
        children: [
          jsxs("div", {
            className: "tmpl-grid",
            children: [
              // LEFT: Template Library
              jsxs("div", {
                className: "tmpl-gallery",
                "data-tmpl-gallery": "true",
                children: [
                  jsxs("div", {
                    className: "tmpl-gallery__head",
                    children: [jsxs("h3", {
                      children: [
                        "Template Library ",
                        jsx("span", {
                          style: { color: "var(--muted)", fontWeight: "500", fontSize: "12px" },
                          children: "(" + templates.length + " templates)"
                        })
                      ]
                    }),
                    jsx("button", {
                      type: "button",
                      className: "btn btn--sm btn--outline tmpl-gallery__new",
                      onClick: () => openTemplateDrawer(),
                      children: [jsx(Icon, { name: "plus" }), "New Template"]
                    })]
                  }),
                  templates.map((tpl) => {
                    const isSel = tpl._id === selectedId;
                    const isDef = Boolean(tpl.isDefault);
                    const tplColor = colors[tpl._id] || colors[tpl.code] || (tpl.code === "OLT-EXEC" ? "#e5252a" : tpl.code === "OLT-TECH" ? "#0891b2" : "#4d33b6");
                    const tag = tpl.code === "OLT-CORP" ? "Corporate - A4" : tpl.code === "OLT-EXEC" ? "Executive - A4" : tpl.code === "OLT-TECH" ? "Engineering - A4" : "Custom - A4";

                    return jsxs("div", {
                      key: tpl._id,
                      className: "tmpl-card ol-tpl-card" + (isSel ? " is-selected" : "") + (isDef ? " is-default" : ""),
                      "data-template-card": tpl.code || tpl._id,
                      "data-default": isDef ? "true" : "false",
                      onClick: () => setSelectedId(tpl._id),
                      children: [
                        jsx("div", {
                          className: "tmpl-card__swatch",
                          children: renderOlSwatch(tpl, tplColor)
                        }),
                        jsxs("div", {
                          className: "tmpl-card__body",
                          children: [
                            jsxs("div", {
                              style: { display: "flex", alignItems: "center", gap: "8px", justifyContent: "space-between" },
                              children: [
                                jsxs("b", {
                                  style: { fontSize: "14px", letterSpacing: "-0.01em", display: "inline-flex", alignItems: "center", gap: "8px" },
                                  children: [
                                    tpl.name,
                                    isDef ? jsxs("span", { className: "tmpl-default-pill", children: [jsx(Icon, { name: "check" }), "Default"] }) : null
                                  ]
                                }),
                                jsx("span", { className: "tmpl-card__tag", style: { color: tplColor }, children: tag })
                              ]
                            }),
                            jsx("p", {
                              className: "muted",
                              style: { fontSize: "12.5px", lineHeight: 1.5, margin: "6px 0 10px" },
                              children: tpl.description || "Standard appointment letter template."
                            }),
                            jsxs("div", {
                              style: { display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "12px" },
                              children: [
                                jsx("span", { className: "tmpl-badge", children: "Basic " + (tpl.salaryStructure?.basicPercent ?? 0) + "%" }),
                                jsx("span", { className: "tmpl-badge", children: "HRA " + (tpl.salaryStructure?.hraPercent ?? 0) + "%" }),
                                jsx("span", { className: "tmpl-badge", children: "Special " + (tpl.salaryStructure?.specialAllowancePercent ?? 0) + "%" }),
                                jsx("span", { className: "tmpl-badge", children: tpl.branch || "All Branches" }),
                                jsx("span", { className: "tmpl-badge", children: "A4 Contract" })
                              ]
                            }),
                            jsxs("div", {
                              style: { display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: "8px", borderTop: "1px solid var(--line)" },
                              children: [
                                jsxs("div", {
                                  style: { display: "flex", alignItems: "center", gap: "8px" },
                                  children: [
                                    jsx("button", {
                                      type: "button",
                                      className: "btn btn--xs btn--ghost",
                                      onClick: (e) => { e.stopPropagation(); openTemplateDrawer(tpl); },
                                      children: [jsx(Icon, { name: "edit" }), "Edit Clauses"]
                                    }),
                                    !isDef ? jsx("button", {
                                      type: "button",
                                      className: "btn btn--xs btn--ghost",
                                      style: { color: "var(--bad)" },
                                      onClick: (e) => { e.stopPropagation(); removeTemplate(tpl, e.currentTarget); },
                                      children: [jsx(Icon, { name: "trash" }), "Delete"]
                                    }) : null
                                  ]
                                }),
                                isSel ? jsxs("div", {
                                  className: "tmpl-card__pick",
                                  style: { color: tplColor, fontWeight: 700, fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "4px" },
                                  children: [jsx(Icon, { name: "check" }), "Selected"]
                                }) : null
                              ]
                            })
                          ]
                        })
                      ]
                    });
                  })
                ]
              }),
              // RIGHT: Live Preview Studio
              jsxs("div", {
                className: "tmpl-preview",
                "data-spec-preview": activeTemplate?.code || "custom",
                children: [
                  jsxs("div", {
                    className: "tmpl-preview__bar",
                    children: [
                      jsxs("span", {
                        style: { fontSize: "12px", fontWeight: "700", letterSpacing: "0.03em" },
                        children: [
                          "LIVE PREVIEW ",
                          jsxs("i", {
                            className: "muted",
                            style: { fontWeight: "500" },
                            children: ["· " + (activeTemplate?.name || "Offer Letter") + " · Appointment Letter"]
                          })
                        ]
                      }),
                      jsxs("div", {
                        className: "tmpl-color",
                        children: [
                          jsx("span", { className: "tmpl-color__label", children: "Colour" }),
                          ...OL_COLOR_PRESETS.map((hex) =>
                            jsx("button", {
                              key: hex,
                              type: "button",
                              className: "tmpl-swatch" + (activeColor.toLowerCase() === hex.toLowerCase() ? " is-on" : ""),
                              style: { background: hex },
                              onClick: () => handleColorChange(hex)
                            })
                          ),
                          jsx("input", {
                            type: "color",
                            className: "tmpl-color__input",
                            "aria-label": "Custom colour",
                            value: activeColor,
                            onChange: (e) => handleColorChange(e.target.value)
                          }),
                          jsx("button", {
                            type: "button",
                            className: "btn btn--sm btn--ghost",
                            disabled: !colors[activeTemplate?._id] && !colors[activeTemplate?.code],
                            onClick: () => handleColorChange(""),
                            children: "Reset"
                          })
                        ]
                      }),
                      jsxs("div", {
                        className: "row",
                        style: { gap: "6px" },
                        children: [
                          jsxs("span", { className: "tmpl-kpi", children: ["Sheet ", jsx("b", { children: "794 × 1050" })] }),
                          jsxs("span", { className: "tmpl-kpi", children: ["Page ", jsx("b", { children: "A4" })] })
                        ]
                      }),
                      jsxs("div", {
                        className: "tmpl-preview__actions", children: [
                          previewPool.length ? jsxs("div", {
                            style: { display: "flex", alignItems: "center", gap: "6px" },
                            children: [
                              jsx("span", { style: { fontSize: "12px", fontWeight: "600", color: "var(--muted)" }, children: "Candidate:" }),
                              jsx("select", {
                                className: "select",
                                style: { height: "34px", fontSize: "12px", minWidth: "170px" },
                                value: sampleIdx,
                                onChange: (e) => setSampleIdx(Number(e.target.value)),
                                children: previewPool.map((c, i) =>
                                  jsx("option", { key: c._id || i, value: i, children: (c.candidateName || "—") + (c.position ? " (" + c.position + ")" : "") })
                                )
                              })
                            ]
                          }) : null,
                          jsx("button", {
                            type: "button",
                            className: "btn btn--sm btn--primary",
                            onClick: handleSetDefault,
                            children: [jsx(Icon, { name: "check" }), isSaved ? "Saved as Default" : "Set as Default"]
                          })
                        ]
                      })
                    ]
                  }),
                  jsx("div", {
                    className: "tmpl-preview__stage",
                    children: jsx(OfferLetterDoc, {
                      offer: {
                        candidateName: curOffer.candidateName,
                        position: curOffer.position,
                        department: curOffer.department,
                        branch: curOffer.branch,
                        candidateEmail: curOffer.candidateEmail,
                        candidatePhone: curOffer.candidatePhone,
                        candidateAddress: curOffer.candidateAddress,
                        joiningDate: curOffer.joiningDate,
                        expiryDate: curOffer.expiryDate,
                        offerNumber: curOffer.offerNumber,
                        ctc: Number(curOffer.ctc || 0),
                        salaryBreakdown: curOffer.salaryBreakdown || {
                          basic: Math.round(((Number(curOffer.ctc || 0) / 12) * (activeTemplate?.salaryStructure?.basicPercent ?? 0)) / 100),
                          hra: Math.round(((Number(curOffer.ctc || 0) / 12) * (activeTemplate?.salaryStructure?.hraPercent ?? 0)) / 100),
                          specialAllowance: Math.round(((Number(curOffer.ctc || 0) / 12) * (activeTemplate?.salaryStructure?.specialAllowancePercent ?? 0)) / 100),
                          monthlyGross: Math.round(Number(curOffer.ctc || 0) / 12)
                        },
                        terms: activeTemplate?.terms,
                        bodyText: previewBody
                      },
                      template: activeTemplate,
                      accentColor: activeColor
                    })
                  })
                ]
              })
            ]
          })
        ]
      })
    ]
  });
}




/* ------------------------------------------------------------------ *
 * Roles & Access Management (Theme-Based Full CRUD + Page Restrictions)
 * ------------------------------------------------------------------ */

const ROLE_COLORS = [
  { id: 'primary', label: 'Primary', hex: 'var(--primary, #7627c4)' },
  { id: 'cobalt', label: 'Cobalt', hex: 'var(--cobalt, #3b6ff5)' },
  { id: 'teal', label: 'Teal', hex: 'var(--teal, #0d9488)' },
  { id: 'amber', label: 'Amber', hex: 'var(--amber, #d97706)' },
  { id: 'good', label: 'Green', hex: 'var(--good, #16a34a)' },
  { id: 'slate', label: 'Slate', hex: 'var(--slate, #64748b)' }
];

const ROLE_PRESETS = {
  Staff: ['/today', '/clients', '/tasks', '/projects', '/deals', '/reports', '/inbox', '/team-chat', '/social-calendar', '/calendar', '/outreach', '/hr/attendance', '/hr/daily-reports', '/library', '/profile', '/support'],
  Manager: ['/today', '/clients', '/tasks', '/projects', '/deals', '/reports', '/inbox', '/team-chat', '/social-calendar', '/calendar', '/outreach', '/finance', '/accounts', '/hr/staff', '/hr/offer-letters', '/hr/attendance', '/hr/daily-reports', '/hr/leave', '/team', '/library', '/profile', '/support']
};

const PAGE_SHORT_CODES = {
  '/today': 'DB',
  '/clients': 'CL',
  '/tasks': 'TK',
  '/projects': 'PR',
  '/deals': 'DL',
  '/reports': 'MR',
  '/inbox': 'IB',
  '/team-chat': 'TC',
  '/social-calendar': 'SC',
  '/calendar': 'CA',
  '/outreach': 'OR',
  '/finance': 'IN',
  '/finance/settings': 'TB',
  '/accounts': 'AC',
  '/hr/staff': 'EM',
  '/hr/offer-letters': 'OL',
  '/hr/attendance': 'AT',
  '/hr/daily-reports': 'DR',
  '/hr/leave': 'LV',
  '/hr/salary': 'SL',
  '/hr/advances': 'AD',
  '/hr/adjustments': 'AJ',
  '/hr/payroll': 'PY',
  '/clients/service-types': 'ST',
  '/clients/project-stages': 'PS',
  '/accounts/expense-categories': 'EC',
  '/accounts/asset-categories': 'AS',
  '/hr/leave-types': 'LT',
  '/hr/branches': 'BR',
  '/hr/shifts': 'SH',
  '/hr/roles': 'RL',
  '/hr/logins': 'LG',
  '/hr/offer-letter-templates': 'OT',
  '/team': 'TM',
  '/library': 'PB',
  '/settings': 'SE',
  '/audit-log': 'AL',
  '/profile': 'PF',
  '/support': 'SP'
};

const toShortCode = (text, fallback = 'PG') => {
  const clean = String(text || '').trim().replace(/[^a-zA-Z0-9\s]/g, ' ');
  const parts = clean.split(/\s+/).filter(Boolean);
  if (!parts.length) return fallback;
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
};

function CircleBadgeStack({ isAll, items, allTitle, kind }) {
  if (isAll) {
    return jsx('div', {
      className: 'rl-circle-stack',
      'data-circle-kind': kind,
      title: allTitle || 'All',
      children: jsx('span', { className: 'rl-circle rl-circle--all', children: 'ALL' })
    });
  }
  const list = Array.isArray(items) ? items : [];
  if (!list.length) {
    return jsx('span', { className: 'muted', children: '—' });
  }
  const visible = list.length > 3 ? list.slice(0, 2) : list;
  const extra = list.length > 3 ? list.length - 2 : 0;
  const fullTooltip = list.map((it) => it.label).join(', ');
  return jsxs('div', {
    className: 'rl-circle-stack',
    'data-circle-kind': kind,
    title: fullTooltip,
    children: [
      ...visible.map((it, idx) => {
        const bCol = String(it.themeColor || (window.TesslyBranch?.getColor?.(it.label) || '')).trim();
        let circleStyle;
        if (/^#[0-9a-f]{6}$/i.test(bCol)) {
          const num = parseInt(bCol.slice(1), 16);
          const dR = Math.max(0, (num >> 16) - 28);
          const dG = Math.max(0, ((num >> 8) & 0xff) - 28);
          const dB = Math.max(0, (num & 0xff) - 28);
          const darkCol = '#' + (0x1000000 + dR * 0x10000 + dG * 0x100 + dB).toString(16).slice(1);
          const yiq = (((num >> 16) * 299) + (((num >> 8) & 0xff) * 587) + ((num & 0xff) * 114)) / 1000;
          circleStyle = { background: `linear-gradient(135deg, ${bCol}, ${darkCol})`, color: yiq >= 150 ? '#111827' : '#ffffff' };
        }
        return jsx(
          'span',
          {
            key: `${it.key || it.code}-${idx}`,
            className: 'rl-circle rl-circle--item',
            style: circleStyle,
            title: it.label,
            children: it.code
          }
        );
      }),
      extra > 0
        ? jsx('span', {
          key: '__more',
          className: 'rl-circle rl-circle--item rl-circle--more',
          title: fullTooltip,
          children: `+${extra}`
        })
        : null
    ]
  });
}

const DEFAULT_OWN_SCOPABLE_PAGES = ['/today', '/clients', '/tasks', '/projects', '/deals', '/inbox', '/calendar', '/outreach', '/hr/daily-reports', '/hr/logins'];
const DEFAULT_READ_ONLY_PAGES = ['/today'];
const DEFAULT_SHARED_MASTER_PAGES = [
  '/clients/service-types', '/clients/project-stages',
  '/accounts/expense-categories', '/accounts/asset-categories',
  '/hr/leave-types', '/hr/branches', '/hr/offer-letter-templates'
];
const DEFAULT_ADMIN_ONLY_PAGES = ['/settings', '/hr/roles', '/audit-log'];

function buildInitialAccessMatrix(catalogList, opts = {}) {
  const {
    seedAccess = null,
    allowedPages = [],
    hasFullAccess = false,
    readOnlySet = new Set(DEFAULT_READ_ONLY_PAGES),
    ownSet = new Set(DEFAULT_OWN_SCOPABLE_PAGES),
    defaultOwn = false
  } = opts;
  const allowSet = new Set(Array.isArray(allowedPages) ? allowedPages : []);
  const matrix = {};
  const paths = (catalogList || []).flatMap((g) => (g.pages || []).map((p) => p.path));
  paths.forEach((path) => {
    const raw = seedAccess && seedAccess[path] && typeof seedAccess[path] === 'object' ? seedAccess[path] : null;
    const isReadOnly = readOnlySet.has(path);
    const isOwnCapable = ownSet.has(path);
    let view = false;
    let edit = false;
    let del = false;
    let own = false;
    if (raw) {
      view = Boolean(raw.view);
      edit = view && !isReadOnly ? Boolean(raw.edit) : false;
      del = view && !isReadOnly ? Boolean(raw.delete) : false;
      own = view && isOwnCapable ? Boolean(raw.own) : false;
    } else if (hasFullAccess || allowSet.has(path)) {
      view = true;
      edit = !isReadOnly;
      del = !isReadOnly;
      own = isOwnCapable ? Boolean(defaultOwn) : false;
    }
    const entry = { view, edit, delete: del };
    if (isOwnCapable) entry.own = own;
    matrix[path] = entry;
  });
  return matrix;
}

const DEFAULT_CLIENT_SECTIONS = [
  { id: 'General', label: 'General', desc: 'Corporate coordinates, contacts & timeline' },
  { id: 'Projects', label: 'Projects', desc: 'Project timelines, budgets & stages' },
  { id: 'Credentials', label: 'Login Credentials', desc: 'Encrypted vault logins & keys' },
  { id: 'Social', label: 'Social Media', desc: 'Connected social & GitHub channels' },
  { id: 'Complaints', label: 'Complaints', desc: 'Project-wise client issues, priority & resolution tracking' },
  { id: 'Invoices', label: 'Invoices', desc: 'Statutory tax invoices & demand totals' },
  { id: 'Payments', label: 'Transaction History', desc: 'Transaction history, receipts & settled ledger' },
  { id: 'Expenses', label: 'Expenses', desc: 'Client-tagged expenses & spend ledger' },
  { id: 'Billing', label: 'Monthly Billing', desc: 'Retainer schedule & GST billing setup' },
  { id: 'Estimations', label: 'Project Estimation', desc: 'Project-wise quoted cost, GST & remaining estimate' },
  { id: 'Documents', label: 'Contracts & Documents', desc: 'Signed agreements & file repository' }
];

function RolesPage() {
  const { branchParam: gBranch } = useGlobalBranch();
  const branchList = useBranches();
  const [roles, setRoles] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [clientSectionCatalog, setClientSectionCatalog] = useState(DEFAULT_CLIENT_SECTIONS);
  const [branchCatalog, setBranchCatalog] = useState([]);
  const [ownScopablePages, setOwnScopablePages] = useState(DEFAULT_OWN_SCOPABLE_PAGES);
  const [readOnlyPages, setReadOnlyPages] = useState(DEFAULT_READ_ONLY_PAGES);
  const [sharedMasterPages, setSharedMasterPages] = useState(DEFAULT_SHARED_MASTER_PAGES);
  const [adminOnlyPages, setAdminOnlyPages] = useState(DEFAULT_ADMIN_ONLY_PAGES);
  const [kpis, setKpis] = useState({ total: 0, active: 0, custom: 0, assignedUsers: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [scopeFilter, setScopeFilter] = useState('All');
  const [branchFilter, setBranchFilter] = useState(gBranch || 'All');
  const [modal, setModal] = useState(null);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const branchDdRef = useRef(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBranchMenuOpen(false);
  }, [Boolean(modal)]);

  useEffect(() => {
    if (!branchMenuOpen) return;
    const onDown = (ev) => {
      if (branchDdRef.current && !branchDdRef.current.contains(ev.target)) {
        setBranchMenuOpen(false);
      }
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') setBranchMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [branchMenuOpen]);

  useEffect(() => {
    setBranchFilter(gBranch || 'All');
  }, [gBranch]);

  const ownSet = useMemo(() => new Set(ownScopablePages), [ownScopablePages]);
  const readOnlySet = useMemo(() => new Set(readOnlyPages), [readOnlyPages]);
  const sharedMasterSet = useMemo(() => new Set(sharedMasterPages), [sharedMasterPages]);
  const adminOnlySet = useMemo(() => new Set(adminOnlyPages), [adminOnlyPages]);

  const loadRoles = async (opts = {}) => {
    if (!opts.silent) setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (statusFilter !== 'All') params.set('status', statusFilter);
    if (scopeFilter !== 'All') params.set('scope', scopeFilter);
    if (branchFilter && branchFilter !== 'All' && branchFilter !== 'All Branches') params.set('branch', branchFilter);
    const qs = params.toString();
    const res = await apiFetch('/api/roles' + (qs ? '?' + qs : ''));
    if (res.ok && res.data && res.data.success) {
      setRoles(res.data.data || []);
      if (Array.isArray(res.data.pageCatalog)) setCatalog(res.data.pageCatalog);
      if (Array.isArray(res.data.clientSectionCatalog) && res.data.clientSectionCatalog.length) {
        setClientSectionCatalog(res.data.clientSectionCatalog);
      }
      if (Array.isArray(res.data.branchCatalog)) setBranchCatalog(res.data.branchCatalog);
      if (Array.isArray(res.data.ownScopablePages)) setOwnScopablePages(res.data.ownScopablePages);
      if (Array.isArray(res.data.readOnlyPages)) setReadOnlyPages(res.data.readOnlyPages);
      if (Array.isArray(res.data.sharedMasterPages)) setSharedMasterPages(res.data.sharedMasterPages);
      if (Array.isArray(res.data.adminOnlyPages)) setAdminOnlyPages(res.data.adminOnlyPages);
      if (res.data.kpis) setKpis(res.data.kpis);
    } else {
      setError((res.data && res.data.message) || res.error || 'Could not load roles');
    }
    if (!opts.silent) setLoading(false);
  };

  useEffect(() => {
    loadRoles();
  }, [query, statusFilter, scopeFilter, branchFilter]);

  useLiveSync(() => {
    loadRoles({ silent: true });
  }, ['roles', 'branches', 'staff', 'logins']);

  const activeBranches = useMemo(() => {
    if (branchCatalog.length) return branchCatalog;
    return (branchList || []).map((name) => ({ name, code: toShortCode(name, 'BR') }));
  }, [branchCatalog, branchList]);

  const branchCodeMap = useMemo(() => {
    const map = {};
    activeBranches.forEach((b) => {
      map[String(b.name || '').toLowerCase()] = (b.code || toShortCode(b.name, 'BR')).toUpperCase().slice(0, 3);
    });
    return map;
  }, [activeBranches]);

  const allClientSectionIds = useMemo(() => clientSectionCatalog.map((s) => s.id), [clientSectionCatalog]);
  const allPaths = useMemo(() => catalog.flatMap((g) => g.pages.map((p) => p.path)), [catalog]);
  const labelByPath = useMemo(() => {
    const map = {};
    catalog.forEach((g) => g.pages.forEach((p) => { map[p.path] = p.label; }));
    return map;
  }, [catalog]);

  const openCreate = (seed = null) => {
    const seedScope = seed
      ? (seed.accessScope || (Array.isArray(seed.branches) && !seed.branches.some((b) => /^all/i.test(b)) ? 'branch' : 'global'))
      : 'global';
    const defaultBranches = seed
      ? (Array.isArray(seed.branches) && seed.branches.length && !seed.branches.some((b) => /^all/i.test(b)) ? seed.branches : ['All Branches'])
      : ['All Branches'];
    const hasFull = seed ? Boolean(seed.hasFullAccess) : false;
    const branchUniv = seed ? (seed.branchUniversalAccess !== undefined ? Boolean(seed.branchUniversalAccess) : true) : true;
    const access = buildInitialAccessMatrix(catalog, {
      seedAccess: seed && seed.access ? seed.access : null,
      allowedPages: seed ? (seed.allowedPages || []) : [],
      hasFullAccess: hasFull,
      readOnlySet,
      ownSet,
      defaultOwn: seedScope === 'branch' && !branchUniv
    });
    const seedClientSections = seed
      ? (seed.hasFullAccess
        ? allClientSectionIds
        : (Array.isArray(seed.allowedClientSections) && seed.allowedClientSections.length ? seed.allowedClientSections : allClientSectionIds))
      : [];
    setModal({
      id: null,
      isSystem: false,
      slug: '',
      key: '',
      name: seed ? `${seed.name} Copy` : '',
      status: seed ? (seed.status || 'Active') : 'Active',
      color: seed ? (seed.color || 'primary') : 'primary',
      accessScope: seedScope,
      branches: new Set(defaultBranches),
      branchUniversalAccess: branchUniv,
      hasFullAccess: hasFull,
      allowedClientSections: new Set(seedClientSections),
      access
    });
  };

  const openEdit = (row) => {
    const rowBranches = Array.isArray(row.branches) && row.branches.length ? row.branches : ['All Branches'];
    const rowScope = row.accessScope || (rowBranches.some((b) => /^all/i.test(b)) ? 'global' : 'branch');
    const hasFull = Boolean(row.hasFullAccess);
    const branchUniv = row.branchUniversalAccess !== undefined ? Boolean(row.branchUniversalAccess) : true;
    const access = buildInitialAccessMatrix(catalog, {
      seedAccess: row.access || null,
      allowedPages: row.allowedPages || [],
      hasFullAccess: hasFull,
      readOnlySet,
      ownSet,
      defaultOwn: rowScope === 'branch' && !branchUniv
    });
    const rowClientSections = Array.isArray(row.allowedClientSections) && row.allowedClientSections.length
      ? row.allowedClientSections
      : (hasFull || row.slug === 'admin' || row.key === 'admin' || (Array.isArray(row.allowedPages) && row.allowedPages.includes('/clients')) ? allClientSectionIds : []);
    setModal({
      id: row._id,
      isSystem: Boolean(row.isSystem),
      slug: row.slug || '',
      key: row.key || row.slug || '',
      name: row.name || '',
      status: row.status || (row.isActive === false ? 'Inactive' : 'Active'),
      color: row.color || 'primary',
      accessScope: rowScope,
      branches: new Set(rowBranches),
      branchUniversalAccess: branchUniv,
      hasFullAccess: hasFull,
      allowedClientSections: new Set(rowClientSections),
      access
    });
  };

  const isAdminRoot = (m) => m && (m.key === 'admin' || m.slug === 'admin');
  const isBranchAdminModal = (m) => m && (m.key === 'branchadmin' || m.slug === 'branch-admin' || m.slug === 'branchadmin');

  const isCellLocked = (m, path, action) => {
    if (!m) return true;
    if (readOnlySet.has(path) && (action === 'edit' || action === 'delete')) return true;
    if (isAdminRoot(m) && (path === '/hr/roles' || path === '/settings' || path === '/today') && action === 'view') return true;
    if (isAdminRoot(m) && (path === '/hr/roles' || path === '/settings') && (action === 'edit' || action === 'delete')) return true;
    if (isBranchAdminModal(m) && adminOnlySet.has(path)) return true;
    if (m.accessScope === 'branch' && sharedMasterSet.has(path) && (action === 'edit' || action === 'delete')) return true;
    return false;
  };

  const setScopeMode = (mode) => {
    if (mode === 'global') setBranchMenuOpen(false);
    setModal((prev) => {
      if (!prev || isAdminRoot(prev) || isBranchAdminModal(prev)) return prev;
      if (mode === 'global') {
        return { ...prev, accessScope: 'global', branches: new Set(['All Branches']) };
      }
      const existingSpecific = [...prev.branches].filter((b) => !/^all/i.test(b));
      return { ...prev, accessScope: 'branch', branches: new Set(existingSpecific) };
    });
  };

  const toggleAllBranches = () => {
    setModal((prev) => {
      if (!prev || isAdminRoot(prev)) return prev;
      if (prev.accessScope === 'global' || prev.branches.has('All Branches')) {
        const first = activeBranches[0] ? [activeBranches[0].name] : [];
        return { ...prev, accessScope: 'branch', branches: new Set(first) };
      }
      return { ...prev, accessScope: 'global', branches: new Set(['All Branches']) };
    });
  };

  const toggleBranchItem = (branchName) => {
    setModal((prev) => {
      if (!prev || isAdminRoot(prev)) return prev;
      const next = new Set(prev.branches);
      next.delete('All Branches');
      if (next.has(branchName)) next.delete(branchName);
      else next.add(branchName);
      return { ...prev, accessScope: 'branch', branches: next };
    });
  };

  const toggleClientSection = (secId) => {
    setModal((prev) => {
      if (!prev) return prev;
      const next = new Set(prev.allowedClientSections || []);
      if (next.has(secId)) next.delete(secId);
      else next.add(secId);
      return { ...prev, allowedClientSections: next };
    });
  };

  const toggleAction = (path, action) => {
    setModal((prev) => {
      if (!prev || isCellLocked(prev, path, action)) return prev;
      const isRo = readOnlySet.has(path);
      const isOwnCap = ownSet.has(path);
      const cur = prev.access[path] || { view: false, edit: false, delete: false, ...(isOwnCap ? { own: false } : {}) };
      const nextVal = !cur[action];
      let nextEntry;
      if (action === 'view') {
        nextEntry = nextVal
          ? { view: true, edit: cur.edit, delete: cur.delete, ...(isOwnCap ? { own: cur.own } : {}) }
          : { view: false, edit: false, delete: false, ...(isOwnCap ? { own: false } : {}) };
      } else {
        nextEntry = {
          view: nextVal ? true : cur.view,
          edit: isRo ? false : (action === 'edit' ? nextVal : cur.edit),
          delete: isRo ? false : (action === 'delete' ? nextVal : cur.delete)
        };
        if (isOwnCap) {
          nextEntry.own = action === 'own' ? nextVal : Boolean(cur.own);
        }
      }
      let nextClientSections = prev.allowedClientSections;
      if (path === '/clients' && nextEntry.view && (!nextClientSections || nextClientSections.size === 0)) {
        nextClientSections = new Set(allClientSectionIds);
      }
      return { ...prev, allowedClientSections: nextClientSections, access: { ...prev.access, [path]: nextEntry } };
    });
  };

  const toggleGroupAction = (groupPages, mode) => {
    setModal((prev) => {
      if (!prev) return prev;
      const nextAccess = { ...prev.access };
      if (mode === 'all') {
        const allFullOn = groupPages.every((pg) => {
          const e = nextAccess[pg.path] || {};
          if (!e.view) return false;
          if (!readOnlySet.has(pg.path) && !isCellLocked(prev, pg.path, 'edit') && (!e.edit || !e.delete)) return false;
          return true;
        });
        const enable = !allFullOn;
        groupPages.forEach((pg) => {
          if (isCellLocked(prev, pg.path, 'view')) return;
          const isRo = readOnlySet.has(pg.path);
          const isOwnCap = ownSet.has(pg.path);
          const prevOwn = Boolean(nextAccess[pg.path]?.own);
          nextAccess[pg.path] = enable
            ? {
              view: true,
              edit: !isRo && !isCellLocked(prev, pg.path, 'edit'),
              delete: !isRo && !isCellLocked(prev, pg.path, 'delete'),
              ...(isOwnCap ? { own: prevOwn } : {})
            }
            : { view: false, edit: false, delete: false, ...(isOwnCap ? { own: false } : {}) };
        });
      } else {
        const anyMissing = groupPages.some((pg) => {
          if (isCellLocked(prev, pg.path, mode)) return false;
          return !nextAccess[pg.path]?.[mode];
        });
        const enable = anyMissing;
        groupPages.forEach((pg) => {
          if (isCellLocked(prev, pg.path, mode)) return;
          const isRo = readOnlySet.has(pg.path);
          const isOwnCap = ownSet.has(pg.path);
          const cur = nextAccess[pg.path] || { view: false, edit: false, delete: false };
          if (mode === 'view') {
            nextAccess[pg.path] = enable
              ? { view: true, edit: cur.edit, delete: cur.delete, ...(isOwnCap ? { own: Boolean(cur.own) } : {}) }
              : { view: false, edit: false, delete: false, ...(isOwnCap ? { own: false } : {}) };
          } else if (mode === 'edit' || mode === 'delete') {
            if (isRo) return;
            nextAccess[pg.path] = {
              view: enable ? true : cur.view,
              edit: mode === 'edit' ? enable : cur.edit,
              delete: mode === 'delete' ? enable : cur.delete,
              ...(isOwnCap ? { own: Boolean(cur.own) } : {})
            };
          }
        });
      }
      let nextClientSections = prev.allowedClientSections;
      if (nextAccess['/clients']?.view && (!nextClientSections || nextClientSections.size === 0)) {
        nextClientSections = new Set(allClientSectionIds);
      }
      return { ...prev, allowedClientSections: nextClientSections, access: nextAccess };
    });
  };

  const applyPreset = (presetKey) => {
    setModal((prev) => {
      if (!prev) return prev;
      if (presetKey === 'all') {
        const nextAccess = buildInitialAccessMatrix(catalog, {
          hasFullAccess: true,
          readOnlySet,
          ownSet,
          defaultOwn: prev.accessScope === 'branch' && !prev.branchUniversalAccess
        });
        if (isBranchAdminModal(prev)) {
          DEFAULT_ADMIN_ONLY_PAGES.forEach((ap) => {
            nextAccess[ap] = { view: false, edit: false, delete: false };
          });
        }
        return { ...prev, hasFullAccess: true, allowedClientSections: new Set(allClientSectionIds), access: nextAccess };
      }
      if (presetKey === 'none') {
        return {
          ...prev,
          hasFullAccess: false,
          allowedClientSections: new Set(),
          access: buildInitialAccessMatrix(catalog, {
            allowedPages: ['/today', '/profile'],
            readOnlySet,
            ownSet
          })
        };
      }
      if (presetKey === 'Staff') {
        const staffAccess = buildInitialAccessMatrix(catalog, {
          allowedPages: ROLE_PRESETS.Staff,
          readOnlySet,
          ownSet,
          defaultOwn: false
        });
        ['/library', '/profile', '/support'].forEach((p) => {
          if (staffAccess[p]) staffAccess[p] = { view: true, edit: p === '/profile' || p === '/support', delete: false };
        });
        return {
          ...prev,
          hasFullAccess: false,
          allowedClientSections: staffAccess['/clients']?.view ? new Set(allClientSectionIds) : prev.allowedClientSections,
          access: staffAccess
        };
      }
      const presetAccess = buildInitialAccessMatrix(catalog, {
        allowedPages: ROLE_PRESETS[presetKey] || [],
        readOnlySet,
        ownSet
      });
      return {
        ...prev,
        hasFullAccess: false,
        allowedClientSections: presetAccess['/clients']?.view ? new Set(allClientSectionIds) : new Set(),
        access: presetAccess
      };
    });
  };

  const handleToggleActive = async (row) => {
    if (row.key === 'admin' || row.slug === 'admin') {
      toast('Super Admin role cannot be deactivated', { icon: 'x' });
      return;
    }
    const res = await apiFetch(`/api/roles/${row._id}/toggle-active`, { method: 'PATCH' });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || 'Role status updated', { icon: 'check' });
      loadRoles();
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not update role status', { icon: 'x' });
    }
  };

  const handleSave = async (ev) => {
    ev.preventDefault();
    if (!modal || saving) return;
    const name = String(modal.name || '').trim();
    if (!name || name.length < 2) {
      toast('Role name must be at least 2 characters', { icon: 'x' });
      return;
    }
    if (!modal.status) {
      toast('Select role status', { icon: 'x' });
      return;
    }
    const isGlobal = isAdminRoot(modal) || modal.accessScope === 'global';
    const branches = isGlobal
      ? ['All Branches']
      : [...modal.branches].filter((b) => b && !/^all/i.test(b));
    if (!isGlobal && !branches.length) {
      toast('Select at least one branch for branch-scoped role', { icon: 'x' });
      return;
    }
    const cleanAccess = {};
    const pages = [];
    allPaths.forEach((p) => {
      const e = modal.access[p] || {};
      const v = Boolean(e.view);
      const isRo = readOnlySet.has(p);
      const isOwnCap = ownSet.has(p);
      const entry = {
        view: v,
        edit: v && !isRo ? Boolean(e.edit) : false,
        delete: v && !isRo ? Boolean(e.delete) : false
      };
      if (isOwnCap) entry.own = v ? Boolean(e.own) : false;
      cleanAccess[p] = entry;
      if (v) pages.push(p);
    });
    if (!pages.length && !modal.hasFullAccess) {
      toast('Select at least one allowed page for this role', { icon: 'x' });
      return;
    }
    const effectivePages = pages;
    const hasClientsAccess = Boolean(modal.access?.['/clients']?.view) || (!modal.access?.['/clients'] && (modal.hasFullAccess || effectivePages.includes('/clients')));
    const clientSections = !hasClientsAccess
      ? []
      : allClientSectionIds.filter((sid) => modal.allowedClientSections && modal.allowedClientSections.has(sid));
    if (hasClientsAccess && !clientSections.length) {
      toast(`Select at least 1 Client header section (0 / ${allClientSectionIds.length} selected)`, { icon: 'x' });
      return;
    }
    setSaving(true);
    try {
      const url = modal.id ? `/api/roles/${modal.id}` : '/api/roles';
      const payload = {
        name,
        status: modal.status,
        isActive: modal.status === 'Active',
        color: modal.color,
        accessScope: isGlobal ? 'global' : 'branch',
        branches,
        branchUniversalAccess: isGlobal ? true : Boolean(modal.branchUniversalAccess),
        hasFullAccess: Boolean(modal.hasFullAccess),
        access: cleanAccess,
        allowedPages: effectivePages,
        allowedClientSections: clientSections
      };
      const res = await apiFetch(url, {
        method: modal.id ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      if (res.ok && res.data && res.data.success) {
        toast(res.data.message || 'Role saved', { icon: 'check' });
        setModal(null);
        loadRoles();
      } else {
        toast((res.data && res.data.message) || res.error || 'Could not save role', { icon: 'x' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row, anchor) => {
    if (row.isSystem || row.key === 'admin' || row.key === 'branchadmin' || row.slug === 'admin') {
      toast(`Built-in role "${row.name}" cannot be deleted`, { icon: 'x' });
      return;
    }
    const ok = await confirmModal(
      {
        title: `Delete role "${row.name}"?`,
        text: 'This removes the custom role permanently. Roles currently assigned to active users cannot be deleted.',
        confirmLabel: 'Delete role',
        danger: true
      },
      anchor
    );
    if (!ok) return;
    const res = await apiFetch(`/api/roles/${row._id}`, { method: 'DELETE' });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || 'Role deleted', { icon: 'check' });
      loadRoles();
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not delete role', { icon: 'x' });
    }
  };

  const selectedCount = modal ? allPaths.filter((p) => modal.access[p]?.view).length : 0;

  return jsxs('div', {
    className: 'hr-stack rl-page',
    children: [
      jsx(KpiRow, {
        items: [
          { label: 'Total roles', value: fmtCount(kpis.total), tone: 'cobalt', icon: 'lock' },
          { label: 'Active roles', value: fmtCount(kpis.active), tone: 'teal', icon: 'check' },
          { label: 'Custom roles', value: fmtCount(kpis.custom), tone: 'amber', icon: 'layers' },
          { label: 'Assigned users', value: fmtCount(kpis.assignedUsers), tone: 'slate', icon: 'team' }
        ]
      }),
      error
        ? jsx('div', {
          className: 'hr-banner hr-banner--bad',
          children: [jsx(Icon, { name: 'x' }), jsx('span', { children: error })]
        })
        : null,
      jsx(Card, {
        title: 'Role directory & page access',
        sub: `${roles.length} role${roles.length === 1 ? '' : 's'} configured${branchFilter !== 'All' ? ` · Branch: ${branchFilter}` : ''} · controls cross-branch/branch scope and API enforcement`,
        flush: true,
        children: jsxs('div', {
          children: [
            jsx(HrToolbar, {
              children: [
                jsx(SearchInput, { value: query, onChange: setQuery, placeholder: 'Search role name or branch…' }),
                jsx(
                  'select',
                  {
                    className: 'select hr-filter',
                    value: branchFilter,
                    onChange: (ev) => setBranchFilter(ev.target.value),
                    'aria-label': 'Filter by branch',
                    'data-testid': 'role-branch-filter',
                    children: ['All', ...activeBranches.map((b) => b.name)].map((opt) =>
                      jsx('option', { value: opt, key: opt, children: opt === 'All' ? 'All Branches' : opt })
                    )
                  }
                ),
                jsx(
                  'select',
                  {
                    className: 'select hr-filter',
                    value: scopeFilter,
                    onChange: (ev) => setScopeFilter(ev.target.value),
                    'aria-label': 'Filter by access scope',
                    'data-testid': 'role-scope-filter',
                    children: [
                      jsx('option', { value: 'All', key: 'All', children: 'All Scopes' }),
                      jsx('option', { value: 'global', key: 'global', children: 'Global Scope' }),
                      jsx('option', { value: 'branch', key: 'branch', children: 'Branch Scope' })
                    ]
                  }
                ),
                jsx(
                  'select',
                  {
                    className: 'select hr-filter',
                    value: statusFilter,
                    onChange: (ev) => setStatusFilter(ev.target.value),
                    'aria-label': 'Filter by role status',
                    children: ['All', 'Active', 'Inactive'].map((opt) => jsx('option', { value: opt, key: opt, children: opt }))
                  }
                ),
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--primary',
                  'data-testid': 'new-role-btn',
                  onClick: () => openCreate(null),
                  children: [jsx(Icon, { name: 'plus' }), 'New Role']
                })
              ]
            }),
            jsx('div', {
              className: 'table-wrap rl-table-wrap',
              tabIndex: 0,
              role: 'region',
              'aria-label': 'Roles and page permissions table',
              children: jsxs('table', {
                className: 'table rl-table rl-roles-table',
                children: [
                  jsx('thead', {
                    children: jsxs('tr', {
                      children: [
                        jsx('th', { className: 'col-sno', children: 'S NO' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Role' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Scope' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Branches' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Client Sections' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Allowed Pages' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Users' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Status' }),
                        jsx('th', { style: { textAlign: 'right' }, children: 'Actions' })
                      ]
                    })
                  }),
                  jsx('tbody', {
                    children: loading
                      ? [
                        jsx('tr', {
                          key: 'loading',
                          className: 'cd-empty-row',
                          children: jsx('td', {
                            colSpan: 9,
                            className: 'cd-empty-td',
                            children: jsx(EmptyState, { icon: 'clock', title: 'Loading roles…', text: 'Fetching role definitions, branch scopes, and page access matrix.' })
                          })
                        })
                      ]
                      : roles.length === 0
                        ? [
                          jsx('tr', {
                            key: 'empty',
                            className: 'cd-empty-row',
                            children: jsx('td', {
                              colSpan: 9,
                              className: 'cd-empty-td',
                              children: jsx(EmptyState, {
                                icon: 'lock',
                                title: 'No matching roles',
                                text: 'Create a custom role or adjust your branch/scope/status filter.',
                                action: jsx('button', { type: 'button', className: 'btn btn--primary btn--sm', onClick: () => openCreate(null), children: '+ New Role' })
                              })
                            })
                          })
                        ]
                        : roles.map((row, idx) => {
                          const visiblePages = (row.allowedPages || []).filter((p) => labelByPath[p]);
                          const allPagesEnabled = (row.hasFullAccess && visiblePages.length >= Math.max(1, allPaths.length - 3)) || (allPaths.length > 0 && visiblePages.length >= allPaths.length);
                          const pageItems = visiblePages.map((p) => ({
                            key: p,
                            code: PAGE_SHORT_CODES[p] || toShortCode(labelByPath[p], 'PG'),
                            label: labelByPath[p]
                          }));
                          const rowBranches = Array.isArray(row.branches) && row.branches.length ? row.branches : ['All Branches'];
                          const allBranchesEnabled = row.accessScope === 'global' || rowBranches.some((b) => /^all(\s+branches)?$/i.test(String(b || '')));
                          const branchItems = allBranchesEnabled
                            ? []
                            : rowBranches.map((b) => ({
                              key: b,
                              code: branchCodeMap[String(b).toLowerCase()] || toShortCode(b, 'BR'),
                              label: b
                            }));
                          const isBranchRole = row.accessScope === 'branch' || !allBranchesEnabled;
                          const isRowActive = row.isActive !== false && row.status !== 'Inactive';
                          const isProtectedRole = row.isSystem || row.key === 'admin' || row.key === 'branchadmin' || row.slug === 'admin';
                          return jsxs('tr', {
                            key: row._id,
                            'data-row': '',
                            'data-role-name': row.name,
                            children: [
                              jsx('td', {
                                className: 'col-sno',
                                children: jsx('span', { className: `sno-pill ${idx < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: idx + 1 })
                              }),
                              jsx('td', {
                                className: 'rl-role-cell',
                                style: { textAlign: 'center' },
                                children: jsx('span', { className: `rl-badge rl-badge--${row.color || 'primary'}`, children: row.name })
                              }),
                              jsx('td', {
                                className: 'rl-scope-cell',
                                style: { textAlign: 'center' },
                                children: jsxs('div', {
                                  className: 'rl-role-tags',
                                  children: [
                                    jsx('span', {
                                      className: `rl-scope-pill ${isBranchRole ? 'rl-scope-pill--branch' : 'rl-scope-pill--global'}`,
                                      children: isBranchRole ? 'Branch' : 'Global'
                                    }),
                                    row.hasFullAccess
                                      ? jsx('span', { className: 'rl-scope-pill rl-scope-pill--full', children: 'Full' })
                                      : null,
                                    isBranchRole && row.branchUniversalAccess === false
                                      ? jsx('span', { className: 'rl-scope-pill rl-scope-pill--own', children: 'Own' })
                                      : null
                                  ]
                                })
                              }),
                              jsx('td', {
                                className: 'rl-circle-cell',
                                children: jsx(CircleBadgeStack, {
                                  kind: 'branches',
                                  isAll: allBranchesEnabled,
                                  items: branchItems,
                                  allTitle: 'All Branches'
                                })
                              }),
                              jsx('td', {
                                style: { textAlign: 'center' },
                                children: (() => {
                                  const hasClientsPage = (Array.isArray(row.allowedPages) && row.allowedPages.includes('/clients')) ||
                                    (row.hasFullAccess && (!row.access?.['/clients'] || row.access['/clients'].view !== false));
                                  if (!hasClientsPage) {
                                    return jsx('span', { className: 'muted', 'data-testid': 'role-client-sec-count', title: 'Clients page not enabled for this role', children: '—' });
                                  }
                                  const secs = Array.isArray(row.allowedClientSections) && row.allowedClientSections.length
                                    ? row.allowedClientSections
                                    : allClientSectionIds;
                                  const totalSecs = allClientSectionIds.length || 9;
                                  const isAllSecs = secs.length >= totalSecs;
                                  return jsx('span', {
                                    className: `rl-count-pill${isAllSecs ? ' is-all' : ''}`,
                                    'data-testid': 'role-client-sec-count',
                                    title: `Client 360° Header Sections: ${secs.join(', ')}`,
                                    children: isAllSecs ? `All ${totalSecs}` : `${secs.length} / ${totalSecs}`
                                  });
                                })()
                              }),
                              jsx('td', {
                                className: 'rl-circle-cell',
                                children: jsx(CircleBadgeStack, {
                                  kind: 'pages',
                                  isAll: allPagesEnabled,
                                  items: pageItems,
                                  allTitle: `All ${visiblePages.length} pages enabled`
                                })
                              }),
                              jsx('td', {
                                style: { textAlign: 'center' },
                                children: jsx('span', { className: 'rl-users-pill', children: `${row.userCount || 0} user${row.userCount === 1 ? '' : 's'}` })
                              }),
                              jsx('td', {
                                style: { textAlign: 'center' },
                                children: jsxs('button', {
                                  type: 'button',
                                  className: `rl-status-toggle${isRowActive ? ' is-active' : ''}`,
                                  'data-testid': 'toggle-role-active',
                                  disabled: row.key === 'admin' || row.slug === 'admin',
                                  title: row.key === 'admin' || row.slug === 'admin' ? 'Super Admin is always active' : 'Toggle active status',
                                  onClick: () => handleToggleActive(row),
                                  children: [
                                    jsx('span', { className: 'rl-status-toggle__knob' }),
                                    jsx('span', { children: isRowActive ? 'Active' : 'Inactive' })
                                  ]
                                })
                              }),
                              jsx('td', {
                                className: 'hr-actions-cell',
                                style: { textAlign: 'right' },
                                children: jsxs('div', {
                                  className: 'hr-row-actions',
                                  style: { justifyContent: 'flex-end' },
                                  children: [
                                    jsx(ActionButton, {
                                      icon: 'edit',
                                      label: `Edit ${row.name}`,
                                      variant: 'edit',
                                      onClick: () => openEdit(row)
                                    }),
                                    jsx(ActionButton, {
                                      icon: 'copy',
                                      label: `Duplicate ${row.name}`,
                                      variant: 'view',
                                      onClick: () => openCreate(row)
                                    }),
                                    !isProtectedRole
                                      ? jsx(ActionButton, {
                                        icon: 'trash',
                                        label: `Delete ${row.name}`,
                                        variant: 'delete',
                                        danger: true,
                                        onClick: (ev) => handleDelete(row, ev.currentTarget)
                                      })
                                      : null
                                  ].filter(Boolean)
                                })
                              })
                            ]
                          });
                        })
                  })
                ]
              })
            })
          ]
        })
      }),

      // CREATE / EDIT ROLE MODAL
      modal
        ? jsx('div', {
          className: 'scrim rl-scrim',
          onClick: () => !saving && setModal(null),
          children: jsxs('div', {
            className: 'card rl-modal',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': modal.id ? `Edit Role ${modal.name}` : 'Create Role',
            onClick: (ev) => ev.stopPropagation(),
            children: [
              jsxs('div', {
                className: 'rl-modal__head',
                children: [
                  jsxs('div', {
                    children: [
                      jsx('h2', { className: 'rl-modal__title', children: modal.id ? `Edit Role — ${modal.name}` : 'Create New Role' }),
                      jsx('p', { className: 'rl-modal__sub', children: 'Configure cross-branch or branch scope, Clients header sections, and View / Edit / Delete / Own-Only page matrix.' })
                    ]
                  }),
                  jsx('button', {
                    type: 'button',
                    className: 'ibtn ibtn--sm',
                    'aria-label': 'Close modal',
                    onClick: () => !saving && setModal(null),
                    children: jsx(Icon, { name: 'x' })
                  })
                ]
              }),
              jsxs('form', {
                className: 'rl-form',
                onSubmit: handleSave,
                children: [
                  jsxs('div', {
                    className: 'rl-modal__body',
                    children: [
                      jsxs('div', {
                        className: 'rl-identity-card',
                        children: [
                          jsxs('div', {
                            className: 'form-grid form-grid--2 rl-meta-grid rl-meta-grid--2',
                            children: [
                              jsxs('label', {
                                className: 'field',
                                children: [
                                  jsx('span', { children: 'Role Name *' }),
                                  jsx('input', {
                                    className: 'input',
                                    name: 'roleName',
                                    required: true,
                                    disabled: modal.isSystem || isAdminRoot(modal) || isBranchAdminModal(modal),
                                    value: modal.name,
                                    placeholder: 'e.g. Accountant, Branch Coordinator',
                                    onChange: (ev) => setModal((p) => ({ ...p, name: ev.target.value }))
                                  })
                                ]
                              }),
                              jsxs('label', {
                                className: 'field',
                                children: [
                                  jsx('span', { children: 'Status' }),
                                  jsxs('select', {
                                    className: 'select',
                                    name: 'roleStatus',
                                    disabled: isAdminRoot(modal),
                                    value: modal.status,
                                    onChange: (ev) => setModal((p) => ({ ...p, status: ev.target.value })),
                                    children: [
                                      jsx('option', { value: '', children: 'Select…' }),
                                      jsx('option', { value: 'Active', children: 'Active' }),
                                      jsx('option', { value: 'Inactive', children: 'Inactive' })
                                    ]
                                  })
                                ]
                              })
                            ]
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'rl-scope-panel',
                        children: [
                          jsxs('div', {
                            className: 'rl-scope-panel__head',
                            children: [
                              jsxs('div', {
                                className: 'rl-scope-panel__title',
                                children: [
                                  jsxs('div', {
                                    className: 'rl-scope-panel__title-row',
                                    children: [
                                      jsx('b', { children: 'Access Scope & Branch Isolation' }),
                                      jsx('span', {
                                        className: `rl-count-pill${modal.accessScope === 'global' || modal.branches.has('All Branches') ? ' is-all' : ''}`,
                                        children: modal.accessScope === 'global' || modal.branches.has('All Branches')
                                          ? 'All Branches'
                                          : `${modal.branches.size} / ${activeBranches.length} branch${modal.branches.size === 1 ? '' : 'es'}`
                                      })
                                    ]
                                  }),
                                  jsx('small', {
                                    children: isAdminRoot(modal)
                                      ? 'Super Admin always holds global cross-branch access.'
                                      : (isBranchAdminModal(modal)
                                        ? 'Branch Admin is isolated to assigned branch(es) and cannot manage Settings, Roles, or Shared Masters.'
                                        : (modal.accessScope === 'global'
                                          ? 'Cross-branch visibility across every active location.'
                                          : 'Users assigned to this role are strictly isolated to the selected branch(es) below.'))
                                  })
                                ]
                              }),
                              jsxs('div', {
                                className: 'rl-scope-seg',
                                children: [
                                  jsx('button', {
                                    type: 'button',
                                    'data-testid': 'scope-global',
                                    className: modal.accessScope === 'global' ? 'is-on' : '',
                                    disabled: isAdminRoot(modal) || isBranchAdminModal(modal),
                                    onClick: () => setScopeMode('global'),
                                    children: 'Global · Cross-Branch'
                                  }),
                                  jsx('button', {
                                    type: 'button',
                                    'data-testid': 'scope-branch',
                                    className: modal.accessScope === 'branch' ? 'is-on' : '',
                                    disabled: isAdminRoot(modal) || isBranchAdminModal(modal),
                                    onClick: () => setScopeMode('branch'),
                                    children: 'Branch Restricted'
                                  })
                                ]
                              })
                            ]
                          }),
                          modal.accessScope === 'branch'
                            ? jsx('div', {
                              className: 'rl-scope-panel__branches',
                              children: jsxs('div', {
                                className: 'field rl-scope-panel__branch-field',
                                ref: branchDdRef,
                                children: [
                                  jsx('span', { children: 'Allowed Branches *' }),
                                  jsxs('div', {
                                    className: `rl-branch-dd${branchMenuOpen ? ' is-open' : ''}`,
                                    children: [
                                      jsxs('button', {
                                        type: 'button',
                                        className: 'select rl-branch-dd__trigger',
                                        'data-testid': 'branch-dropdown-trigger',
                                        disabled: isAdminRoot(modal),
                                        'aria-haspopup': 'listbox',
                                        'aria-expanded': branchMenuOpen,
                                        onClick: () => !isAdminRoot(modal) && setBranchMenuOpen((o) => !o),
                                        children: [
                                          jsx('span', {
                                            className: 'rl-branch-dd__chips',
                                            children: modal.branches.size > 0 && !modal.branches.has('All Branches')
                                              ? [...modal.branches].filter((b) => !/^all/i.test(b)).map((bName) => {
                                                const code = branchCodeMap[String(bName).toLowerCase()] || toShortCode(bName, 'BR');
                                                return jsxs('span', {
                                                  key: bName,
                                                  className: 'rl-branch-dd__chip',
                                                  children: [
                                                    jsx('span', { className: 'rl-branch-pill__dot', children: code }),
                                                    jsx('span', { children: bName })
                                                  ]
                                                });
                                              })
                                              : jsx('span', { className: 'rl-branch-dd__ph', children: 'Select allowed branch(es)…' })
                                          })
                                        ]
                                      }),
                                      branchMenuOpen
                                        ? jsx('div', {
                                          className: 'theme-dropdown rl-branch-dd__menu',
                                          role: 'listbox',
                                          'aria-multiselectable': 'true',
                                          children: activeBranches.length
                                            ? activeBranches.map((br) => {
                                              const isOn = modal.accessScope === 'branch' && !modal.branches.has('All Branches') && modal.branches.has(br.name);
                                              const code = (br.code || toShortCode(br.name, 'BR')).toUpperCase().slice(0, 3);
                                              return jsxs('button', {
                                                key: br.name,
                                                type: 'button',
                                                role: 'option',
                                                'aria-selected': isOn,
                                                'data-branch-opt': br.name,
                                                disabled: isAdminRoot(modal),
                                                className: `theme-dropdown-item rl-branch-dd__opt${isOn ? ' is-selected is-on' : ''}`,
                                                onClick: () => toggleBranchItem(br.name),
                                                children: [
                                                  jsxs('span', {
                                                    className: 'rl-branch-dd__opt-label',
                                                    children: [
                                                      jsx('span', { className: 'rl-branch-pill__dot', children: code }),
                                                      jsx('span', { className: 'theme-dropdown-text', children: br.name })
                                                    ]
                                                  }),
                                                  isOn
                                                    ? jsx('span', {
                                                      className: 'theme-dropdown-check',
                                                      children: jsx(Icon, { name: 'check' })
                                                    })
                                                    : null
                                                ]
                                              });
                                            })
                                            : jsx('div', { className: 'muted', style: { padding: '8px 12px', fontSize: 12 }, children: 'No active branches available' })
                                        })
                                        : null
                                    ]
                                  })
                                ]
                              })
                            })
                            : null,
                          jsxs('div', {
                            className: 'rl-toggle-cards',
                            children: [
                              jsxs('label', {
                                className: `rl-toggle-card${modal.hasFullAccess ? ' is-on' : ''}${isAdminRoot(modal) ? ' is-disabled' : ''}`,
                                title: modal.hasFullAccess
                                  ? 'Default full access (*); explicit matrix denials still apply.'
                                  : 'Grant full access to unconfigured pages by default.',
                                children: [
                                  jsx('span', {
                                    className: 'rl-toggle-card__txt',
                                    children: jsx('b', { children: 'Universal Full Access' })
                                  }),
                                  jsxs('span', {
                                    className: 'rl-switch',
                                    children: [
                                      jsx('input', {
                                        type: 'checkbox',
                                        'data-testid': 'toggle-has-full-access',
                                        disabled: isAdminRoot(modal),
                                        checked: modal.hasFullAccess,
                                        onChange: (ev) => {
                                          const on = ev.target.checked;
                                          setModal((p) => {
                                            if (!p) return p;
                                            if (!on) {
                                              const clearedAccess = buildInitialAccessMatrix(catalog, {
                                                allowedPages: [],
                                                hasFullAccess: false,
                                                readOnlySet,
                                                ownSet,
                                                defaultOwn: false
                                              });
                                              if (isAdminRoot(p)) {
                                                ['/today', '/hr/roles', '/settings'].forEach((rp) => {
                                                  if (clearedAccess[rp]) clearedAccess[rp] = { view: true, edit: rp !== '/today', delete: rp !== '/today' };
                                                });
                                              }
                                              return { ...p, hasFullAccess: false, allowedClientSections: new Set(), access: clearedAccess };
                                            }
                                            const nextAccess = buildInitialAccessMatrix(catalog, {
                                              hasFullAccess: true,
                                              readOnlySet,
                                              ownSet,
                                              defaultOwn: p.accessScope === 'branch' && !p.branchUniversalAccess
                                            });
                                            if (isBranchAdminModal(p)) {
                                              DEFAULT_ADMIN_ONLY_PAGES.forEach((ap) => {
                                                nextAccess[ap] = { view: false, edit: false, delete: false };
                                              });
                                            }
                                            return { ...p, hasFullAccess: true, allowedClientSections: new Set(allClientSectionIds), access: nextAccess };
                                          });
                                        }
                                      }),
                                      jsx('span', { className: 'rl-switch__track' })
                                    ]
                                  })
                                ]
                              }),
                              jsxs('label', {
                                className: `rl-toggle-card${modal.branchUniversalAccess ? ' is-on' : ''}${modal.accessScope !== 'branch' ? ' is-disabled' : ''}`,
                                title: modal.accessScope !== 'branch'
                                  ? 'Available when Branch Restricted scope is active.'
                                  : (modal.branchUniversalAccess
                                    ? 'Sees all records in assigned branch(es) unless Own Only is checked.'
                                    : 'Defaults own-scopable pages to Own Only unless cleared.'),
                                children: [
                                  jsx('span', {
                                    className: 'rl-toggle-card__txt',
                                    children: jsx('b', { children: 'Branch-Wide Record Default' })
                                  }),
                                  jsxs('span', {
                                    className: 'rl-switch',
                                    children: [
                                      jsx('input', {
                                        type: 'checkbox',
                                        'data-testid': 'toggle-branch-universal',
                                        disabled: modal.accessScope !== 'branch',
                                        checked: modal.accessScope !== 'branch' ? true : modal.branchUniversalAccess,
                                        onChange: (ev) => {
                                          const val = ev.target.checked;
                                          setModal((p) => ({ ...p, branchUniversalAccess: val }));
                                        }
                                      }),
                                      jsx('span', { className: 'rl-switch__track' })
                                    ]
                                  })
                                ]
                              })
                            ]
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'rl-presets-bar',
                        children: [
                          jsxs('div', {
                            className: 'rl-presets-bar__title',
                            children: [
                              jsx('b', { children: 'Page-Wise Permissions Matrix' }),
                              jsx('span', { className: 'rl-count-pill', children: `${selectedCount} / ${allPaths.length} pages viewable` })
                            ]
                          }),
                          jsxs('div', {
                            className: 'rl-presets-bar__btns',
                            children: [
                              jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => applyPreset('all'), children: 'Select All' }),
                              jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => applyPreset('Manager'), children: 'Manager Preset' }),
                              jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => applyPreset('Staff'), children: 'Staff Preset' }),
                              jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => applyPreset('none'), children: 'Minimal' })
                            ]
                          })
                        ]
                      }),
                      jsx('div', {
                        className: 'rl-perm-grid',
                        children: catalog.map((grp) => {
                          const grpViewCount = grp.pages.filter((p) => modal.access[p.path]?.view).length;
                          const grpAllView = grp.pages.every((pg) => isCellLocked(modal, pg.path, 'view') || modal.access[pg.path]?.view);
                          const grpEditEligible = grp.pages.filter((pg) => !isCellLocked(modal, pg.path, 'edit'));
                          const grpAllEdit = grpEditEligible.length > 0 && grpEditEligible.every((pg) => modal.access[pg.path]?.edit);
                          const grpDelEligible = grp.pages.filter((pg) => !isCellLocked(modal, pg.path, 'delete'));
                          const grpAllDel = grpDelEligible.length > 0 && grpDelEligible.every((pg) => modal.access[pg.path]?.delete);
                          return jsxs('section', {
                            key: grp.group,
                            className: 'rl-perm-group',
                            children: [
                              jsxs('header', {
                                className: 'rl-perm-group__head',
                                children: [
                                  jsxs('span', {
                                    className: 'rl-perm-group__title',
                                    children: [
                                      jsx('b', { children: grp.group }),
                                      jsx('small', { children: `${grpViewCount}/${grp.pages.length}` })
                                    ]
                                  }),
                                  jsxs('div', {
                                    className: 'rl-perm-group__bulk',
                                    children: [
                                      jsx('button', {
                                        type: 'button',
                                        className: `rl-perm-bulk-btn${grpAllView && grpAllEdit && grpAllDel ? ' is-on' : ''}`,
                                        onClick: () => toggleGroupAction(grp.pages, 'all'),
                                        children: 'All'
                                      }),
                                      jsx('button', {
                                        type: 'button',
                                        className: `rl-perm-bulk-btn${grpAllView ? ' is-on' : ''}`,
                                        onClick: () => toggleGroupAction(grp.pages, 'view'),
                                        children: 'View'
                                      }),
                                      grpEditEligible.length > 0
                                        ? jsx('button', {
                                          type: 'button',
                                          className: `rl-perm-bulk-btn${grpAllEdit ? ' is-on' : ''}`,
                                          onClick: () => toggleGroupAction(grp.pages, 'edit'),
                                          children: 'Edit'
                                        })
                                        : null,
                                      grpDelEligible.length > 0
                                        ? jsx('button', {
                                          type: 'button',
                                          className: `rl-perm-bulk-btn${grpAllDel ? ' is-on' : ''}`,
                                          onClick: () => toggleGroupAction(grp.pages, 'delete'),
                                          children: 'Del'
                                        })
                                        : null
                                    ].filter(Boolean)
                                  })
                                ]
                              }),
                              jsxs('div', {
                                className: 'rl-matrix-cols',
                                children: [
                                  jsx('span', { children: 'Page' }),
                                  jsx('span', { title: 'View / Read', children: 'V' }),
                                  jsx('span', { title: 'Create / Edit', children: 'E' }),
                                  jsx('span', { title: 'Delete', children: 'D' }),
                                  jsx('span', { title: 'Own-Only Record Scoping', children: 'Own' })
                                ]
                              }),
                              jsx('div', {
                                className: 'rl-perm-group__list',
                                children: grp.pages.map((pg) => {
                                  const entry = modal.access[pg.path] || { view: false, edit: false, delete: false };
                                  const isRo = readOnlySet.has(pg.path);
                                  const isSharedM = sharedMasterSet.has(pg.path);
                                  const isAdminOnly = adminOnlySet.has(pg.path);
                                  const isOwnCap = ownSet.has(pg.path);
                                  const lockV = isCellLocked(modal, pg.path, 'view');
                                  const lockE = isCellLocked(modal, pg.path, 'edit');
                                  const lockD = isCellLocked(modal, pg.path, 'delete');
                                  const lockO = !isOwnCap || isAdminRoot(modal);
                                  const rowNode = jsxs('div', {
                                    key: pg.path,
                                    className: `rl-matrix-row${entry.view ? ' is-on' : ''}${isRo ? ' is-ro' : ''}`,
                                    'data-matrix-row': pg.path,
                                    children: [
                                      jsxs('div', {
                                        className: 'rl-perm-item__txt',
                                        children: [
                                          jsxs('b', {
                                            children: [
                                              pg.label,
                                              isRo ? jsx('span', { className: 'rl-tag-mini', title: 'Read-only view', children: 'RO' }) : null,
                                              isSharedM ? jsx('span', { className: 'rl-tag-mini', title: 'Shared Master (Super Admin writes only)', children: 'Master' }) : null,
                                              isAdminOnly ? jsx('span', { className: 'rl-tag-mini', title: 'Super Admin only', children: 'SA' }) : null
                                            ]
                                          }),
                                          jsx('small', { children: pg.desc })
                                        ]
                                      }),
                                      jsx('div', {
                                        className: 'rl-matrix-cell',
                                        children: jsx('input', {
                                          type: 'checkbox',
                                          className: 'rl-perm-check',
                                          'data-page-path': pg.path,
                                          'data-action': 'view',
                                          'aria-label': `View ${pg.label}`,
                                          checked: Boolean(entry.view),
                                          disabled: lockV,
                                          onChange: () => toggleAction(pg.path, 'view')
                                        })
                                      }),
                                      jsx('div', {
                                        className: 'rl-matrix-cell',
                                        children: jsx('input', {
                                          type: 'checkbox',
                                          className: 'rl-perm-check',
                                          'data-page-edit': pg.path,
                                          'data-action': 'edit',
                                          'aria-label': `Edit ${pg.label}`,
                                          checked: Boolean(entry.edit),
                                          disabled: lockE,
                                          onChange: () => toggleAction(pg.path, 'edit')
                                        })
                                      }),
                                      jsx('div', {
                                        className: 'rl-matrix-cell',
                                        children: jsx('input', {
                                          type: 'checkbox',
                                          className: 'rl-perm-check',
                                          'data-page-delete': pg.path,
                                          'data-action': 'delete',
                                          'aria-label': `Delete ${pg.label}`,
                                          checked: Boolean(entry.delete),
                                          disabled: lockD,
                                          onChange: () => toggleAction(pg.path, 'delete')
                                        })
                                      }),
                                      jsx('div', {
                                        className: 'rl-matrix-cell',
                                        children: isOwnCap
                                          ? jsx('input', {
                                            type: 'checkbox',
                                            className: 'rl-perm-check',
                                            'data-page-own': pg.path,
                                            'data-action': 'own',
                                            'aria-label': `Own Only ${pg.label}`,
                                            checked: Boolean(entry.own),
                                            disabled: lockO,
                                            onChange: () => toggleAction(pg.path, 'own')
                                          })
                                          : jsx('span', { className: 'muted', style: { fontSize: 11 }, children: '—' })
                                      })
                                    ]
                                  });
                                  if (pg.path !== '/clients' || !entry.view) return rowNode;
                                  const selectedSecs = allClientSectionIds.filter((sid) => modal.allowedClientSections && modal.allowedClientSections.has(sid));
                                  const secCount = selectedSecs.length;
                                  const totalSecCount = clientSectionCatalog.length || 9;
                                  return jsxs(Fragment, {
                                    key: pg.path,
                                    children: [
                                      rowNode,
                                      jsxs('div', {
                                        className: 'rl-csec-inline',
                                        'data-testid': 'client-sections-inline',
                                        children: [
                                          jsxs('div', {
                                            className: 'rl-csec-inline__head',
                                            children: [
                                              jsx('span', { className: 'rl-csec-inline__title', children: 'Client Sections' }),
                                              jsx('span', {
                                                className: `rl-count-pill${secCount >= totalSecCount ? ' is-all' : (secCount === 0 ? ' is-warn' : '')}`,
                                                'data-testid': 'client-sections-count',
                                                children: `${secCount} / ${totalSecCount}`
                                              }),
                                              jsxs('div', {
                                                className: 'rl-csec-inline__acts',
                                                children: [
                                                  jsx('button', {
                                                    type: 'button',
                                                    className: 'rl-perm-bulk-btn',
                                                    'data-testid': 'client-sections-select-all',
                                                    onClick: () => setModal((p) => p ? { ...p, allowedClientSections: new Set(allClientSectionIds) } : p),
                                                    children: 'All'
                                                  }),
                                                  jsx('button', {
                                                    type: 'button',
                                                    className: 'rl-perm-bulk-btn',
                                                    'data-testid': 'client-sections-clear-all',
                                                    onClick: () => setModal((p) => p ? { ...p, allowedClientSections: new Set() } : p),
                                                    children: 'Clear'
                                                  })
                                                ]
                                              })
                                            ]
                                          }),
                                          jsx('div', {
                                            className: 'rl-csec-inline__list',
                                            children: clientSectionCatalog.map((sec) => {
                                              const isOn = modal.allowedClientSections && modal.allowedClientSections.has(sec.id);
                                              return jsxs('label', {
                                                key: sec.id,
                                                className: `rl-csec-chip${isOn ? ' is-on' : ''}`,
                                                children: [
                                                  jsx('input', {
                                                    type: 'checkbox',
                                                    className: 'rl-perm-check',
                                                    'data-testid': `client-sec-${sec.id}`,
                                                    checked: Boolean(isOn),
                                                    onChange: () => toggleClientSection(sec.id)
                                                  }),
                                                  jsx('span', { children: sec.label })
                                                ]
                                              });
                                            })
                                          })
                                        ]
                                      })
                                    ]
                                  });
                                })
                              })
                            ]
                          });
                        })
                      })
                    ]
                  }),
                  jsxs('div', {
                    className: 'rl-modal__foot',
                    children: [
                      jsx('span', { className: 'muted', style: { fontSize: 'var(--fs-xs)' }, children: 'Changes apply immediately across sidebar, route guards, UI action controls, and APIs.' }),
                      jsxs('div', {
                        style: { display: 'flex', gap: 10 },
                        children: [
                          jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => !saving && setModal(null), children: 'Cancel' }),
                          jsx('button', { type: 'submit', className: 'btn btn--primary', 'data-testid': 'save-role-btn', disabled: saving, children: saving ? 'Saving…' : (modal.id ? 'Save Role Changes' : 'Create Role') })
                        ]
                      })
                    ]
                  })
                ]
              })
            ]
          })
        })
        : null
    ]
  });
}

function UserLoginsPage() {
  const { branchParam: gBranch } = useGlobalBranch();
  const branchList = useBranches();
  const [logins, setLogins] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [branchCatalog, setBranchCatalog] = useState([]);
  const [rolesCatalog, setRolesCatalog] = useState([]);
  const [kpis, setKpis] = useState({ total: 0, active: 0, inactive: 0, admins: 0 });
  const [isOwnOnly, setIsOwnOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState(gBranch || 'All');
  const [roleFilter, setRoleFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [modal, setModal] = useState(null);
  const [showPwd, setShowPwd] = useState(false);
  const [saving, setSaving] = useState(false);

  const canEdit = typeof window !== 'undefined' && typeof window.canPage === 'function' ? window.canPage('/hr/logins', 'edit') : true;
  const canDelete = typeof window !== 'undefined' && typeof window.canPage === 'function' ? window.canPage('/hr/logins', 'delete') : true;
  const myId = (typeof window !== 'undefined' && window.getRbacSession && window.getRbacSession()?.id) || '';

  useEffect(() => {
    setBranchFilter(gBranch || 'All');
  }, [gBranch]);

  const loadLogins = async (opts = {}) => {
    if (!opts.silent) setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (branchFilter && branchFilter !== 'All' && branchFilter !== 'All Branches') params.set('branch', branchFilter);
    if (roleFilter !== 'All') {
      params.set('role', roleFilter);
      const matchedRF = rolesCatalog.find((r) => String(r.name || '').toLowerCase() === String(roleFilter).toLowerCase());
      if (matchedRF && matchedRF._id) params.set('roleId', String(matchedRF._id));
    }
    if (statusFilter !== 'All') params.set('status', statusFilter);
    const qs = params.toString();
    const res = await apiFetch('/api/hr/logins' + (qs ? '?' + qs : ''));
    if (res.ok && res.data && res.data.success) {
      setLogins(res.data.data || []);
      if (res.data.kpis) setKpis(res.data.kpis);
      if (Array.isArray(res.data.branchCatalog)) setBranchCatalog(res.data.branchCatalog);
      if (Array.isArray(res.data.rolesCatalog)) setRolesCatalog(res.data.rolesCatalog);
      setIsOwnOnly(Boolean(res.data.isOwnOnly));
    } else {
      setError((res.data && res.data.message) || res.error || 'Could not load login accounts');
    }
    if (!opts.silent) setLoading(false);
  };

  const loadStaffList = async () => {
    const res = await apiFetch('/api/staff?limit=500');
    if (res.ok && res.data && Array.isArray(res.data.data)) {
      setStaffList(res.data.data);
    }
  };

  useEffect(() => {
    loadLogins();
  }, [query, branchFilter, roleFilter, statusFilter]);

  useEffect(() => {
    loadStaffList();
  }, []);

  useLiveSync(() => {
    loadLogins({ silent: true });
    loadStaffList();
  }, ['logins', 'roles', 'staff', 'branches', 'auth']);

  const activeBranches = useMemo(() => {
    if (branchCatalog.length) return branchCatalog;
    return (branchList || []).map((name) => ({ name, code: toShortCode(name, 'BR') }));
  }, [branchCatalog, branchList]);

  const roleColorMap = useMemo(() => {
    const map = {};
    rolesCatalog.forEach((r) => {
      const c = r.color || 'primary';
      map[String(r.name).toLowerCase()] = c;
      if (r.key === 'admin' || r.slug === 'admin') map.admin = c;
    });
    return map;
  }, [rolesCatalog]);

  const staffDisplayName = (s) =>
    [s && s.firstName, s && s.middleName, s && s.lastName].filter(Boolean).join(' ').trim() ||
    (s && (s.name || s.staffId)) ||
    '';

  const resolveStaffRole = (s) => {
    const raw = (s && (s.role || s.accessLevel)) || '';
    if (!raw) return '';
    const exact = rolesCatalog.find((r) => String(r.name || '').toLowerCase() === String(raw).trim().toLowerCase());
    return exact ? exact.name : displayRoleName(raw, rolesCatalog);
  };

  const openCreate = () => {
    setShowPwd(false);
    loadStaffList();
    const tbSnap = window.TesslyBranch?.snapshot?.() || {};
    const defaultLoginBr = (tbSnap.locked && tbSnap.branches && tbSnap.branches[0])
      ? tbSnap.branches[0]
      : '';
    setModal({
      id: null,
      staffRef: '',
      staffId: '',
      name: '',
      username: '',
      email: '',
      phone: '',
      accessLevel: '',
      roleId: '',
      branch: defaultLoginBr,
      active: true,
      allowRemoteAccess: false,
      password: ''
    });
  };

  const openEdit = (row) => {
    setShowPwd(false);
    const matchedRoleObj = rolesCatalog.find((r) => String(r._id || '') === String(row.roleId || '') || String(r.name || '').toLowerCase() === String(row.accessLevel || row.role || '').toLowerCase());
    setModal({
      id: row._id,
      staffRef: row.staffRef || '',
      staffId: row.staffId || '',
      name: row.name || '',
      username: row.username || '',
      email: row.email || '',
      phone: row.phone || '',
      accessLevel: matchedRoleObj ? matchedRoleObj.name : displayRoleName(row.accessLevel || row.role || '', rolesCatalog),
      roleId: row.roleId || (matchedRoleObj ? matchedRoleObj._id : ''),
      branch: row.branch || '',
      active: row.active !== false,
      allowRemoteAccess: Boolean(row.allowRemoteAccess),
      password: ''
    });
  };

  const handleToggleActive = async (row) => {
    if (myId && String(row._id) === String(myId)) {
      toast('You cannot deactivate your own active login account', { icon: 'x' });
      return;
    }
    const res = await apiFetch(`/api/hr/logins/${row._id}/toggle-active`, { method: 'PATCH' });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || 'Login status updated', { icon: 'check' });
      loadLogins();
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not update status', { icon: 'x' });
    }
  };

  const handleDelete = async (row, anchor) => {
    if (myId && String(row._id) === String(myId)) {
      toast('You cannot delete your own active login account', { icon: 'x' });
      return;
    }
    const ok = await confirmModal(
      {
        title: `Delete login "${row.username}"?`,
        text: 'This removes portal sign-in access for this account immediately.',
        confirmLabel: 'Delete Login',
        danger: true
      },
      anchor
    );
    if (!ok) return;
    const res = await apiFetch(`/api/hr/logins/${row._id}`, { method: 'DELETE' });
    if (res.ok && res.data && res.data.success) {
      toast(res.data.message || 'Login deleted', { icon: 'check' });
      loadLogins();
    } else {
      toast((res.data && res.data.message) || res.error || 'Could not delete login', { icon: 'x' });
    }
  };

  const handleSave = async (ev) => {
    ev.preventDefault();
    if (!modal || saving) return;
    if (!modal.name.trim() || modal.name.trim().length < 2) {
      toast('Full name must be at least 2 characters', { icon: 'x' });
      return;
    }
    if (!modal.username.trim() || modal.username.trim().length < 3 || /\s/.test(modal.username.trim())) {
      toast('Username must be at least 3 characters without spaces', { icon: 'x' });
      return;
    }
    if (!modal.id && (!modal.password || modal.password.length < 6)) {
      toast('Password must be at least 6 characters', { icon: 'x' });
      return;
    }
    if (!modal.branch) {
      toast('Please select a branch', { icon: 'x' });
      return;
    }
    if (!modal.accessLevel) {
      toast('Please select an access role', { icon: 'x' });
      return;
    }
    if (modal.active === null || modal.active === undefined) {
      toast('Please select login status', { icon: 'x' });
      return;
    }
    if (modal.id && modal.password && modal.password.length < 6) {
      toast('New password must be at least 6 characters', { icon: 'x' });
      return;
    }
    setSaving(true);
    try {
      const url = modal.id ? `/api/hr/logins/${modal.id}` : '/api/hr/logins';
      const matchedModalRole = rolesCatalog.find((r) => String(r._id || '') === String(modal.roleId || '') || String(r.name || '').toLowerCase() === String(modal.accessLevel || '').toLowerCase());
      const payload = {
        name: modal.name.trim(),
        username: modal.username.trim(),
        email: modal.email.trim(),
        phone: modal.phone.trim(),
        accessLevel: modal.accessLevel,
        ...(matchedModalRole && matchedModalRole._id ? { roleId: String(matchedModalRole._id) } : modal.roleId ? { roleId: modal.roleId } : {}),
        branch: modal.branch,
        active: modal.active,
        allowRemoteAccess: Boolean(modal.allowRemoteAccess)
      };
      if (modal.staffRef) payload.staffRef = modal.staffRef;
      if (modal.staffId) payload.staffId = modal.staffId;
      if (modal.password) payload.password = modal.password;
      const res = await apiFetch(url, {
        method: modal.id ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      if (res.ok && res.data && res.data.success) {
        toast(res.data.message || 'Login saved', { icon: 'check' });
        setModal(null);
        loadLogins();
      } else {
        toast((res.data && res.data.message) || res.error || 'Could not save login account', { icon: 'x' });
      }
    } finally {
      setSaving(false);
    }
  };

  const isSelfEditing = modal && myId && String(modal.id) === String(myId);

  return jsxs('div', {
    className: 'hr-stack rl-page',
    children: [
      jsx(KpiRow, {
        items: [
          { label: 'Total logins', value: fmtCount(kpis.total), tone: 'cobalt', icon: 'team' },
          { label: 'Active accounts', value: fmtCount(kpis.active), tone: 'teal', icon: 'check' },
          { label: 'Inactive', value: fmtCount(kpis.inactive), tone: 'slate', icon: 'lock' },
          { label: 'Admin logins', value: fmtCount(kpis.admins), tone: 'amber', icon: 'layers' }
        ]
      }),
      error
        ? jsx('div', {
          className: 'hr-banner hr-banner--bad',
          children: [jsx(Icon, { name: 'x' }), jsx('span', { children: error })]
        })
        : null,
      jsx(Card, {
        title: 'Portal Login Accounts',
        sub: `${logins.length} account${logins.length === 1 ? '' : 's'}${isOwnOnly ? ' · Own-Only access enabled' : ''}`,
        flush: true,
        children: jsxs('div', {
          children: [
            jsx(HrToolbar, {
              children: [
                jsx(SearchInput, { value: query, onChange: setQuery, placeholder: 'Search name, username, email, or role…' }),
                (() => {
                  const tbSnap = window.TesslyBranch?.snapshot?.() || {};
                  const brLocked = Boolean(tbSnap.locked);
                  const allowAllBr = tbSnap.allowAll !== false;
                  const lockedBr = brLocked ? ((tbSnap.branches && tbSnap.branches[0]) || (activeBranches[0]?.name) || '') : '';
                  const opts = (brLocked && lockedBr)
                    ? [lockedBr]
                    : (allowAllBr ? ['All', ...activeBranches.map((b) => b.name)] : activeBranches.map((b) => b.name));
                  return jsx('select', {
                    className: 'select hr-filter',
                    value: (brLocked && lockedBr) ? lockedBr : branchFilter,
                    disabled: brLocked,
                    'aria-disabled': brLocked ? 'true' : undefined,
                    title: brLocked ? `Locked to your login branch: ${lockedBr}` : undefined,
                    onChange: (ev) => { if (!brLocked) setBranchFilter(ev.target.value); },
                    'aria-label': 'Filter by branch',
                    'data-testid': 'login-branch-filter',
                    children: opts.map((opt) =>
                      jsx('option', { value: opt, key: opt, children: opt === 'All' ? 'All Branches' : opt })
                    )
                  });
                })(),
                jsx('select', {
                  className: 'select hr-filter',
                  value: roleFilter,
                  onChange: (ev) => setRoleFilter(ev.target.value),
                  'aria-label': 'Filter by role',
                  'data-testid': 'login-role-filter',
                  children: ['All', ...rolesCatalog.map((r) => r.name)].map((opt) =>
                    jsx('option', { value: opt, key: opt, children: opt === 'All' ? 'All Roles' : opt })
                  )
                }),
                jsx('select', {
                  className: 'select hr-filter',
                  value: statusFilter,
                  onChange: (ev) => setStatusFilter(ev.target.value),
                  'aria-label': 'Filter by status',
                  children: ['All', 'Active', 'Inactive'].map((opt) =>
                    jsx('option', { value: opt, key: opt, children: opt })
                  )
                }),
                canEdit && !isOwnOnly
                  ? jsx('button', {
                    type: 'button',
                    className: 'btn btn--primary',
                    'data-testid': 'new-login-btn',
                    onClick: openCreate,
                    children: [jsx(Icon, { name: 'plus' }), 'New Login']
                  })
                  : null
              ].filter(Boolean)
            }),
            jsx('div', {
              className: 'table-wrap rl-table-wrap',
              tabIndex: 0,
              role: 'region',
              'aria-label': 'Portal login accounts table',
              children: jsxs('table', {
                className: 'table rl-table',
                children: [
                  jsx('thead', {
                    children: jsxs('tr', {
                      children: [
                        jsx('th', { className: 'col-sno', children: 'S NO' }),
                        jsx('th', { children: 'Account' }),
                        jsx('th', { children: 'Assigned Role' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Branch' }),
                        jsx('th', { children: 'Last Login' }),
                        jsx('th', { style: { textAlign: 'center' }, children: 'Status' }),
                        jsx('th', { style: { textAlign: 'right' }, children: 'Actions' })
                      ]
                    })
                  }),
                  jsx('tbody', {
                    children: loading
                      ? [
                        jsx('tr', {
                          key: 'loading',
                          className: 'cd-empty-row',
                          children: jsx('td', {
                            colSpan: 7,
                            className: 'cd-empty-td',
                            children: jsx(EmptyState, { icon: 'clock', title: 'Loading login accounts…', text: 'Fetching portal users, assigned roles, and branch scopes.' })
                          })
                        })
                      ]
                      : logins.length === 0
                        ? [
                          jsx('tr', {
                            key: 'empty',
                            className: 'cd-empty-row',
                            children: jsx('td', {
                              colSpan: 7,
                              className: 'cd-empty-td',
                              children: jsx(EmptyState, {
                                icon: 'lock',
                                title: 'No matching login accounts',
                                text: 'Adjust your search/filters or add a new portal login account.'
                              })
                            })
                          })
                        ]
                        : logins.map((row, idx) => {
                          const rColor = roleColorMap[String(row.accessLevel || row.role).toLowerCase()] || 'primary';
                          const isSelf = myId && String(row._id) === String(myId);
                          const isActive = row.active !== false;
                          return jsxs('tr', {
                            key: row._id,
                            'data-row': '',
                            'data-login-username': row.username,
                            children: [
                              jsx('td', {
                                className: 'col-sno',
                                children: jsx('span', { className: `sno-pill ${idx < 3 ? 'sno-pill--top' : 'sno-pill--normal'}`, children: idx + 1 })
                              }),
                              jsx('td', {
                                children: jsxs('div', {
                                  className: 'rl-name-cell',
                                  children: [
                                    jsxs('b', {
                                      style: { fontSize: 'var(--fs-md)' },
                                      children: [
                                        row.name || row.username,
                                        isSelf ? jsx('span', { className: 'rl-tag-mini', children: 'You' }) : null,
                                        row.allowRemoteAccess
                                          ? jsx('span', {
                                            className: 'rl-tag-mini rl-tag-mini--remote',
                                            title: 'Allowed outside branch office IP',
                                            children: 'Remote OK'
                                          })
                                          : null
                                      ]
                                    }),
                                    jsx('small', {
                                      className: 'rl-kind',
                                      children: `@${row.username}${row.email ? ` · ${row.email}` : ''}`
                                    })
                                  ]
                                })
                              }),
                              jsx('td', {
                                children: jsx('span', {
                                  className: `rl-badge rl-badge--${rColor}`,
                                  children: displayRoleName(row.accessLevel || row.role, rolesCatalog)
                                })
                              }),
                              jsx('td', {
                                style: { textAlign: 'center' },
                                children: jsx('span', { className: 'rl-users-pill', children: asText(row.branch) })
                              }),
                              jsx('td', {
                                children: jsx('span', {
                                  className: 'rl-desc',
                                  children: row.lastLogin ? fullDate(row.lastLogin) : 'Never'
                                })
                              }),
                              jsx('td', {
                                style: { textAlign: 'center' },
                                children: jsxs('button', {
                                  type: 'button',
                                  className: `rl-status-toggle${isActive ? ' is-active' : ''}`,
                                  'data-testid': 'toggle-login-active',
                                  disabled: !canEdit || isOwnOnly || isSelf,
                                  title: isSelf ? 'Cannot deactivate your own login' : 'Toggle active status',
                                  onClick: () => handleToggleActive(row),
                                  children: [
                                    jsx('span', { className: 'rl-status-toggle__knob' }),
                                    jsx('span', { children: isActive ? 'Active' : 'Inactive' })
                                  ]
                                })
                              }),
                              jsx('td', {
                                className: 'hr-actions-cell',
                                style: { textAlign: 'right' },
                                children: jsxs('div', {
                                  className: 'hr-row-actions',
                                  style: { justifyContent: 'flex-end' },
                                  children: [
                                    canEdit
                                      ? jsx(ActionButton, {
                                        icon: 'edit',
                                        label: `Edit ${row.username}`,
                                        variant: 'edit',
                                        onClick: () => openEdit(row)
                                      })
                                      : null,
                                    canDelete && !isOwnOnly && !isSelf
                                      ? jsx(ActionButton, {
                                        icon: 'trash',
                                        label: `Delete ${row.username}`,
                                        variant: 'delete',
                                        danger: true,
                                        onClick: (ev) => handleDelete(row, ev.currentTarget)
                                      })
                                      : null
                                  ].filter(Boolean)
                                })
                              })
                            ]
                          });
                        })
                  })
                ]
              })
            })
          ]
        })
      }),
      modal
        ? jsx('div', {
          className: 'scrim rl-scrim',
          onClick: () => !saving && setModal(null),
          children: jsxs('div', {
            className: 'card rl-modal',
            style: { maxWidth: 660 },
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': modal.id ? `Edit Login ${modal.username}` : 'Create Login Account',
            onClick: (ev) => ev.stopPropagation(),
            children: [
              jsxs('div', {
                className: 'rl-modal__head',
                children: [
                  jsxs('div', {
                    children: [
                      jsx('h2', { className: 'rl-modal__title', children: modal.id ? `Edit Login — ${modal.username}` : 'Create Login Account' }),
                      jsx('p', { className: 'rl-modal__sub', children: 'Configure portal login credentials, assigned role permissions, and branch assignment.' })
                    ]
                  }),
                  jsx('button', {
                    type: 'button',
                    className: 'ibtn ibtn--sm',
                    'aria-label': 'Close modal',
                    onClick: () => !saving && setModal(null),
                    children: jsx(Icon, { name: 'x' })
                  })
                ]
              }),
              jsxs('form', {
                className: 'rl-form',
                onSubmit: handleSave,
                children: [
                  jsx('div', {
                    className: 'rl-modal__body',
                    children: jsx('div', {
                      className: 'rl-identity-card',
                      children: jsxs('div', {
                        className: 'form-grid',
                        children: [
                          jsxs('label', {
                            className: 'field',
                            children: [
                              jsx('span', { children: 'Full Name *' }),
                              modal.id
                                ? jsx('input', {
                                  className: 'input',
                                  name: 'loginName',
                                  readOnly: true,
                                  disabled: true,
                                  value: modal.name
                                })
                                : jsx('select', {
                                  className: 'select',
                                  name: 'loginName',
                                  'data-testid': 'login-staff-select',
                                  required: true,
                                  value: modal.staffRef || '',
                                  onChange: (ev) => {
                                    const sid = ev.target.value;
                                    const chosen = staffList.find((s) => String(s._id) === String(sid));
                                    if (!chosen) {
                                      setModal((p) => ({
                                        ...p,
                                        staffRef: '',
                                        staffId: '',
                                        name: '',
                                        email: '',
                                        phone: '',
                                        branch: '',
                                        accessLevel: '',
                                        roleId: ''
                                      }));
                                      return;
                                    }
                                    const fullName = staffDisplayName(chosen);
                                    const staffRole = resolveStaffRole(chosen);
                                    const matchedStaffRoleObj = rolesCatalog.find((r) => String(r._id || '') === String(chosen.roleId || '') || String(r.name || '').toLowerCase() === String(staffRole || '').toLowerCase());
                                    const suggestedUser =
                                      chosen.username ||
                                      fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
                                    setModal((p) => ({
                                      ...p,
                                      staffRef: String(chosen._id),
                                      staffId: chosen.staffId || '',
                                      name: fullName,
                                      email: chosen.email || '',
                                      phone: chosen.phone || p.phone || '',
                                      branch: chosen.branch || p.branch || '',
                                      accessLevel: matchedStaffRoleObj ? matchedStaffRoleObj.name : staffRole,
                                      roleId: chosen.roleId || (matchedStaffRoleObj ? matchedStaffRoleObj._id : ''),
                                      username: p.username || suggestedUser
                                    }));
                                  },
                                  children: [
                                    jsx('option', { value: '', key: '__none', children: 'Select staff…' }),
                                    ...staffList.map((s) => {
                                      const label = staffDisplayName(s);
                                      const meta = [s.role || s.accessLevel, s.branch].filter(Boolean).join(' · ');
                                      return jsx('option', {
                                        value: String(s._id),
                                        key: String(s._id),
                                        children: meta ? `${label} (${meta})` : label
                                      });
                                    })
                                  ]
                                })
                            ]
                          }),
                          jsxs('label', {
                            className: 'field',
                            children: [
                              jsx('span', { children: 'Username *' }),
                              jsx('input', {
                                className: 'input',
                                name: 'loginUsername',
                                required: true,
                                value: modal.username,
                                placeholder: 'e.g. priya.raman',
                                onChange: (ev) => setModal((p) => ({ ...p, username: ev.target.value }))
                              })
                            ]
                          }),
                          jsxs('label', {
                            className: 'field',
                            children: [
                              jsx('span', { children: 'Email' }),
                              jsx('input', {
                                className: 'input',
                                name: 'loginEmail',
                                type: 'email',
                                readOnly: true,
                                disabled: true,
                                value: modal.email,
                                placeholder: 'Auto-filled from staff'
                              })
                            ]
                          }),
                          jsxs('label', {
                            className: 'field',
                            children: [
                              jsx('span', { children: 'Phone' }),
                              jsx('input', {
                                className: 'input',
                                name: 'loginPhone',
                                value: modal.phone,
                                placeholder: '+91 98200 00000',
                                onChange: (ev) => setModal((p) => ({ ...p, phone: ev.target.value }))
                              })
                            ]
                          }),
                          jsx(BranchSelectField, {
                            label: 'Home Branch',
                            name: 'loginBranch',
                            required: true,
                            allowAll: false,
                            disabled: isOwnOnly,
                            value: modal.branch,
                            extraOptions: activeBranches.map((b) => b.name),
                            onChange: (ev) => {
                              const nextBranch = ev && ev.target ? ev.target.value : ev;
                              setModal((p) => ({ ...p, branch: nextBranch }));
                            }
                          }),
                          jsxs('label', {
                            className: 'field',
                            children: [
                              jsx('span', { children: 'Assigned Role *' }),
                              jsx('input', {
                                className: 'input',
                                name: 'loginRole',
                                'data-testid': 'login-role-readonly',
                                readOnly: true,
                                disabled: true,
                                value: modal.accessLevel || '',
                                placeholder: 'Auto-filled from staff'
                              })
                            ]
                          }),
                          jsxs('label', {
                            className: 'field',
                            children: [
                              jsx('span', { children: modal.id ? 'New Password (optional)' : 'Password *' }),
                              jsxs('div', {
                                style: { display: 'flex', gap: 6 },
                                children: [
                                  jsx('input', {
                                    className: 'input',
                                    name: 'loginPassword',
                                    type: showPwd ? 'text' : 'password',
                                    required: !modal.id,
                                    value: modal.password,
                                    placeholder: modal.id ? 'Leave blank to keep current' : 'Minimum 6 characters',
                                    onChange: (ev) => setModal((p) => ({ ...p, password: ev.target.value }))
                                  }),
                                  jsx('button', {
                                    type: 'button',
                                    className: 'btn btn--ghost btn--sm',
                                    onClick: () => setShowPwd((v) => !v),
                                    children: showPwd ? 'Hide' : 'Show'
                                  })
                                ]
                              })
                            ]
                          }),
                          jsxs('label', {
                            className: 'field',
                            children: [
                              jsx('span', { children: 'Status' }),
                              jsxs('select', {
                                className: 'select',
                                name: 'loginStatus',
                                disabled: isSelfEditing || isOwnOnly,
                                value: modal.active === null || modal.active === undefined ? '' : (modal.active ? 'Active' : 'Inactive'),
                                onChange: (ev) => setModal((p) => ({
                                  ...p,
                                  active: ev.target.value === '' ? null : ev.target.value === 'Active'
                                })),
                                children: [
                                  jsx('option', { value: '', key: '__none', children: 'Select status…' }),
                                  jsx('option', { value: 'Active', children: 'Active' }),
                                  jsx('option', { value: 'Inactive', children: 'Inactive' })
                                ]
                              })
                            ]
                          }),
                          jsxs('div', {
                            className: 'field span-2',
                            children: [
                              jsx('span', { children: 'Office Network Exemption' }),
                              jsxs('label', {
                                className: 'rl-switch-row',
                                children: [
                                  jsx('input', {
                                    type: 'checkbox',
                                    name: 'allowRemoteAccess',
                                    'data-testid': 'allow-remote-access-toggle',
                                    switch: '',
                                    className: 'rl-switch-input',
                                    disabled: isOwnOnly,
                                    checked: Boolean(modal.allowRemoteAccess),
                                    onChange: (ev) => setModal((p) => ({ ...p, allowRemoteAccess: ev.target.checked }))
                                  }),
                                  jsxs('span', {
                                    className: 'rl-switch-copy',
                                    children: [
                                      jsx('b', {
                                        children: modal.allowRemoteAccess
                                          ? 'Remote access enabled (bypasses Branch Office IP)'
                                          : 'Enforce Branch Office IP policy'
                                      }),
                                      jsx('small', {
                                        children: 'Allow signing in and punching attendance from outside the assigned branch office Wi-Fi.'
                                      })
                                    ]
                                  })
                                ]
                              })
                            ]
                          })
                        ]
                      })
                    })
                  }),
                  jsxs('div', {
                    className: 'rl-modal__foot',
                    children: [
                      jsx('span', { className: 'muted', style: { fontSize: 'var(--fs-xs)' }, children: 'Password resets immediately rotate auth sessions.' }),
                      jsxs('div', {
                        style: { display: 'flex', gap: 10 },
                        children: [
                          jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => !saving && setModal(null), children: 'Cancel' }),
                          jsx('button', { type: 'submit', className: 'btn btn--primary', 'data-testid': 'save-login-btn', disabled: saving, children: saving ? 'Saving…' : (modal.id ? 'Save Changes' : 'Create Login') })
                        ]
                      })
                    ]
                  })
                ]
              })
            ]
          })
        })
        : null
    ]
  });
}

function DailyReportReviewDrawer({ report, onDone }) {
  const [remark, setRemark] = useState('');
  const [saving, setSaving] = useState(false);

  const addRemark = async (ev) => {
    ev.preventDefault();
    if (!remark.trim()) return;
    setSaving(true);
    const res = await apiFetch(`/api/hr/daily-reports/${report._id}/remark`, {
      method: 'POST',
      body: JSON.stringify({ text: remark })
    });
    setSaving(false);
    if (res.ok) {
      toast('Remark added', { icon: 'check' });
      closeDrawer();
      onDone?.();
    } else {
      toast(res.data?.message || 'Could not save remark', { icon: 'x' });
    }
  };

  return jsx(ModalDrawer, {
    title: `${report.staffName} · ${report.date}`,
    sub: `${report.branch || 'All Branches'} · In: ${report.checkIn || '—'} · Out: ${report.checkOut || '—'} (${report.workingMinutes || 0} min)`,
    foot: jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: closeDrawer, children: 'Close' }),
    children: jsxs('div', {
      className: 'hr-stack',
      children: [
        jsxs('div', {
          className: 'card',
          style: { padding: 12 },
          children: [
            jsx('b', { children: 'Work Summary' }),
            jsx('p', { style: { margin: '6px 0 0', whiteSpace: 'pre-wrap' }, children: report.summary })
          ]
        }),
        report.blockers
          ? jsxs('div', {
              className: 'card',
              style: { padding: 12 },
              children: [jsx('b', { children: 'Blockers' }), jsx('p', { style: { margin: '6px 0 0' }, children: report.blockers })]
            })
          : null,
        (report.attachments || []).length
          ? jsxs('div', {
              style: { display: 'flex', gap: 8, flexWrap: 'wrap' },
              children: report.attachments.map((a, idx) => jsx('a', { key: idx, href: a.url, target: '_blank', rel: 'noopener noreferrer', className: 'btn btn--ghost btn--sm', children: a.name }))
            })
          : null,
        jsxs('form', {
          onSubmit: addRemark,
          className: 'card',
          style: { padding: 12, display: 'flex', flexDirection: 'column', gap: 8 },
          children: [
            jsx('b', { children: `Admin Remarks (${(report.adminRemarks || []).length})` }),
            (report.adminRemarks || []).map((r, i) => jsxs('div', { key: i, style: { fontSize: 13 }, children: [jsx('b', { children: `${r.authorName}: ` }), r.text] })),
            jsxs('div', {
              style: { display: 'flex', gap: 8 },
              children: [
                jsx('input', { className: 'input', style: { flex: 1 }, value: remark, onChange: (e) => setRemark(e.target.value), placeholder: 'Write review remark…' }),
                jsx('button', { type: 'submit', className: 'btn btn--primary btn--sm', disabled: saving, children: saving ? 'Saving…' : 'Add Remark' })
              ]
            })
          ]
        })
      ]
    })
  });
}

function DailyReportsPage() {
  const [statusData, setStatusData] = useState(null);
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [summary, setSummary] = useState('');
  const [blockers, setBlockers] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    const [stRes, listRes] = await Promise.all([
      apiFetch('/api/hr/daily-reports/my-status'),
      apiFetch(`/api/hr/daily-reports${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)
    ]);
    if (stRes.ok && stRes.data?.data) {
      const d = stRes.data.data;
      setStatusData(d);
      if (d.report) {
        setSummary((prev) => prev || d.report.summary || '');
        setBlockers((prev) => prev || d.report.blockers || '');
        setAttachments((prev) => (prev.length ? prev : (d.report.attachments || [])));
      }
    }
    if (listRes.ok && Array.isArray(listRes.data?.data)) setRows(listRes.data.data);
  };

  useEffect(() => { load(); }, [q]);
  useLiveSync(() => { load(); }, ['hr', 'tasks', 'daily-reports']);

  const punch = async (mode) => {
    const res = await apiFetch('/api/hr/daily-reports/punch', { method: 'POST', body: JSON.stringify({ mode }) });
    if (res.ok) { toast(res.data?.message || 'Recorded', { icon: 'check' }); load(); }
    else toast(res.data?.message || 'Punch failed', { icon: 'x' });
  };

  const uploadFile = async (ev) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = String(reader.result || '').split(',')[1] || '';
      const res = await apiFetch('/api/uploads', { method: 'POST', body: JSON.stringify({ filename: f.name, data: base64, contentType: f.type }) });
      if (res.ok && res.data?.url) {
        setAttachments((prev) => [...prev, { name: f.name, url: res.data.url, contentType: f.type, size: f.size }]);
        toast('Attachment added', { icon: 'check' });
      }
    };
    reader.readAsDataURL(f);
  };

  const submitReport = async (ev) => {
    ev.preventDefault();
    if (!summary.trim()) return toast('Summary is required', { icon: 'x' });
    setSaving(true);
    const res = await apiFetch('/api/hr/daily-reports', {
      method: 'POST',
      body: JSON.stringify({
        date: statusData?.date,
        summary,
        blockers,
        attachments,
        taskIds: (statusData?.assignedTasks || []).map((t) => String(t._id)),
        taskCodes: (statusData?.assignedTasks || []).map((t) => t.taskCode)
      })
    });
    setSaving(false);
    if (res.ok) { toast(res.data?.message || 'Daily report saved', { icon: 'check' }); load(); }
    else toast(res.data?.message || 'Save failed', { icon: 'x' });
  };

  const att = statusData?.attendance;

  return jsxs('div', {
    className: 'hr-stack',
    children: [
      jsx(Card, {
        title: `My Today Attendance & Daily Log (${statusData?.date || '—'} · ${statusData?.timezone || 'Asia/Kolkata'})`,
        children: jsxs('div', {
          className: 'hr-stack',
          children: [
            jsxs('div', {
              style: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' },
              children: [
                jsx('button', { type: 'button', className: 'btn btn--primary', disabled: Boolean(att?.checkIn), onClick: () => punch('checkin'), children: att?.checkIn ? `Checked In: ${att.checkIn}` : 'Check In Now' }),
                jsx('button', { type: 'button', className: 'btn btn--ghost', disabled: !att?.checkIn || Boolean(att?.checkOut), onClick: () => punch('checkout'), children: att?.checkOut ? `Checked Out: ${att.checkOut} (${statusData?.workingMinutes || 0} min)` : 'Check Out Now' }),
                (statusData?.assignedTasks || []).length
                  ? jsxs('span', { className: 'muted', style: { fontSize: 12 }, children: ['Assigned Tasks: ', statusData.assignedTasks.map((t) => t.taskCode).join(', ')] })
                  : null
              ]
            }),
            jsxs('form', {
              onSubmit: submitReport,
              className: 'form-grid',
              children: [
                jsxs('label', { className: 'field span-2', children: [jsx('span', { className: 'field__label', children: 'Daily Work Summary *' }), jsx('textarea', { className: 'input', rows: 3, style: { height: 'auto', padding: 10 }, value: summary, onChange: (e) => setSummary(e.target.value), placeholder: 'What did you complete today on assigned tasks?' })] }),
                jsxs('label', { className: 'field span-2', children: [jsx('span', { className: 'field__label', children: 'Blockers / Notes' }), jsx('input', { className: 'input', value: blockers, onChange: (e) => setBlockers(e.target.value), placeholder: 'Any blockers or pending client inputs…' })] }),
                jsxs('div', {
                  className: 'field span-2',
                  style: { display: 'flex', flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
                  children: [
                    jsxs('label', { className: 'btn btn--ghost btn--sm', children: ['Attach File', jsx('input', { type: 'file', style: { display: 'none' }, onChange: uploadFile })] }),
                    ...attachments.map((a, idx) => jsx('span', { key: idx, className: 'pill', children: a.name })),
                    jsx('button', { type: 'submit', className: 'btn btn--primary', style: { marginLeft: 'auto' }, disabled: saving, children: saving ? 'Saving…' : statusData?.report ? 'Update Daily Report' : 'Submit Daily Report' })
                  ]
                })
              ]
            })
          ]
        })
      }),
      jsx(Card, {
        title: 'Daily Work Reports Ledger',
        tools: jsx(SearchInput, { value: q, onChange: setQ, placeholder: 'Search staff or summary…' }),
        children: !rows.length
          ? jsx(EmptyState, { icon: 'note', title: 'No daily reports yet', text: 'Check in and submit your first daily report above.' })
          : jsx('div', {
              className: 'table-wrap',
              children: jsxs('table', {
                className: 'table table--stack',
                children: [
                  jsx('thead', {
                    children: jsxs('tr', {
                      children: [
                        jsx('th', { children: 'Date' }),
                        jsx('th', { children: 'Employee' }),
                        jsx('th', { children: 'Check In / Out' }),
                        jsx('th', { children: 'Summary' }),
                        jsx('th', { children: 'Status' }),
                        jsx('th', { children: 'Actions' })
                      ]
                    })
                  }),
                  jsx('tbody', {
                    children: rows.map((r) =>
                      jsxs('tr', {
                        key: r._id,
                        children: [
                          jsx('td', { 'data-label': 'Date', children: fmtDate(r.date) }),
                          jsx('td', { 'data-label': 'Employee', children: jsx('b', { children: r.staffName }) }),
                          jsx('td', { 'data-label': 'Check In / Out', children: `${r.checkIn || '—'} → ${r.checkOut || '—'} (${r.workingMinutes || 0}m)` }),
                          jsx('td', { 'data-label': 'Summary', children: String(r.summary || '').slice(0, 90) }),
                          jsx('td', { 'data-label': 'Status', children: jsx(StatusPill, { tone: r.status === 'Reviewed' ? 'good' : 'cobalt', children: r.status }) }),
                          jsx('td', { 'data-label': 'Actions', children: jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => openDrawer(jsx(DailyReportReviewDrawer, { report: r, onDone: load })), children: 'Review' }) })
                        ]
                      })
                    )
                  })
                ]
              })
            })
      })
    ]
  });
}

function HrPage({ route }) {
  const rawSub = route && route.sub ? String(route.sub) : "";
  const sub = HR_PAGES[rawSub] ? rawSub : DEFAULT_SUB;
  const meta = HR_PAGES[sub];

  if (sub === "staff" && route && route.param) {
    return jsx(StaffFormPage, { editId: route.param === "new" ? null : route.param }, "sf-" + route.param);
  }

  if (sub === "offer-letter-templates") {
    return jsx(OfferLetterTemplatesStudioPage, {});
  }

  let content = null;
  if (sub === "staff") content = jsx(StaffEmployeesPage, {});
  else if (sub === "roles") content = jsx(RolesPage, {});
  else if (sub === "logins") content = jsx(UserLoginsPage, {});
  else if (sub === "offer-letters") content = jsx(OfferLettersPage, {});
  else if (sub === "attendance") content = jsx(AttendancePage, {});
  else if (sub === "daily-reports") content = jsx(DailyReportsPage, {});
  else if (sub === "leave") content = jsx(LeavePage, {});
  else if (sub === "payroll") content = jsx(PayrollPage, {});
  else content = jsx(GenericHrModule, { config: HR_MODULE_CONFIG[sub] });

  return jsxs("div", {
    className: "page hr",
    children: [
      jsx(PageHeader, {
        crumbs: [
          { label: "Workspace" },
          (sub === "logins")
            ? { label: "Studio", href: "/profile" }
            : (sub === "branches" || sub === "leave-types" || sub === "shifts" || sub === "roles" || sub === "offer-letter-templates")
              ? { label: "Masters", href: "/clients/service-types" }
              : { label: "Human Resources", href: "/hr/staff" },
          { label: meta.title }
        ],
        title: meta.title,
        sub: meta.sub
      }),
      jsx("div", { className: "hr-stack", children: content })
    ]
  });
}

export default HrPage;