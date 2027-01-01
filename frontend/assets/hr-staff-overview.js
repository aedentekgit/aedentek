import {
  useLiveSync,
  D as toast,
  b as closeDrawer,
  c as EmptyState,
  g as SearchInput,
  h as StatusPill,
  s as ModalDrawer,
  vt as Icon
} from './ui-D4_WaMI9.js';
import {
  jsx,
  jsxs,
  Fragment,
  useState,
  useEffect,
  useMemo,
  wfFetch,
  fmtDateTime
} from './workflow-shared.js';

const fmtINR = (val) => `₹ ${Math.round(Number(val || 0)).toLocaleString('en-IN')}`;
const asText = (v) => (v === undefined || v === null || v === '' ? '—' : String(v));

const TX_TONE = {
  'Payroll Payslip': 'cobalt',
  'Employee Expense': 'amber',
  'Employee Inward': 'good',
  'Salary Advance': 'primary',
  Adjustment: 'slate'
};

const COMP_LABELS = [
  { key: 'basic', label: 'Basic Salary' },
  { key: 'hra', label: 'HRA' },
  { key: 'transportAllowance', label: 'Transport Allowance' },
  { key: 'telephoneAllowance', label: 'Telephone Allowance' },
  { key: 'foodAllowance', label: 'Food Allowance' },
  { key: 'specialAllowance', label: 'Special Allowance' },
  { key: 'otherEarnings', label: 'Other Earnings' },
  { key: 'otherDeductions', label: 'Other Deductions' }
];

export function SalaryIncrementHistoryTable({ increments = [], title = 'Salary Increment & Revision History' }) {
  return jsxs('div', {
    className: 'card',
    style: { padding: 14, marginTop: 14, minWidth: 0, maxWidth: '100%', overflow: 'hidden' },
    children: [
      jsxs('div', {
        className: 'toolbar',
        style: { marginBottom: 10, justifyContent: 'space-between', alignItems: 'center', gap: 8 },
        children: [
          jsx('b', { style: { fontSize: 13.5 }, children: `${title} (${increments.length})` })
        ]
      }),
      !increments.length
        ? jsx('small', { className: 'muted', children: 'No salary increments or revisions recorded yet.' })
        : jsx('div', {
            className: 'table-wrap',
            style: { margin: 0, width: '100%', maxWidth: '100%', overflowX: 'auto' },
            children: jsxs('table', {
              className: 'table table--stack',
              style: { fontSize: 12.5 },
              children: [
                jsx('thead', {
                  children: jsxs('tr', {
                    children: [
                      jsx('th', { children: 'Effective Date' }),
                      jsx('th', { children: 'Mode' }),
                      jsx('th', { children: 'Previous → New Gross' }),
                      jsx('th', { children: 'Change' }),
                      jsx('th', { children: 'Reason' }),
                      jsx('th', { children: 'Applied By' })
                    ]
                  })
                }),
                jsx('tbody', {
                  children: increments.map((r) => {
                    const inc = Number(r.incrementAmount || 0);
                    const sign = inc >= 0 ? '+' : '-';
                    return jsxs('tr', {
                      key: r._id,
                      children: [
                        jsx('td', { 'data-label': 'Effective Date', style: { whiteSpace: 'nowrap' }, children: r.effectiveDate }),
                        jsx('td', { 'data-label': 'Mode', children: jsx(StatusPill, { tone: 'cobalt', children: r.mode }) }),
                        jsx('td', { 'data-label': 'Previous → New Gross', children: `${fmtINR(r.previousGross)} → ${fmtINR(r.newGross)}` }),
                        jsx('td', {
                          'data-label': 'Change',
                          style: { fontWeight: 700, color: inc >= 0 ? 'var(--good, #16a34a)' : 'var(--bad, #dc2626)' },
                          children: `${sign}${fmtINR(Math.abs(inc))} (${r.incrementPercent}%)`
                        }),
                        jsx('td', { 'data-label': 'Reason', children: asText(r.reason) }),
                        jsx('td', { 'data-label': 'Applied By', children: `${asText(r.appliedByName)} · ${fmtDateTime(r.createdAt)}` })
                      ]
                    });
                  })
                })
              ]
            })
          })
    ]
  });
}

export function StaffOverviewDrawer({ staffId, initialRow = null, onEditEmployee = null, onChanged = null }) {
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);

  // Transaction History filters
  const [txQ, setTxQ] = useState('');
  const [txType, setTxType] = useState('ALL');
  const [txSort, setTxSort] = useState('desc');

  // Salary Increment form state
  const todayStr = new Date().toISOString().slice(0, 10);
  const [incMode, setIncMode] = useState('percentage');
  const [incTarget, setIncTarget] = useState('basic');
  const [incValue, setIncValue] = useState('');
  const [incDate, setIncDate] = useState(todayStr);
  const [incReason, setIncReason] = useState('');
  const [incComp, setIncComp] = useState({});
  const [savingInc, setSavingInc] = useState(false);

  const load = async () => {
    if (!staffId) return;
    const res = await wfFetch(`/api/staff/${encodeURIComponent(staffId)}/overview`);
    setLoading(false);
    if (res.ok && res.data?.data) {
      setOverview(res.data.data);
      const st = res.data.data.staff || {};
      setIncComp({
        basic: st.basic || 0,
        hra: st.hra || 0,
        transportAllowance: st.transportAllowance || 0,
        telephoneAllowance: st.telephoneAllowance || 0,
        foodAllowance: st.foodAllowance || 0,
        specialAllowance: st.specialAllowance || 0,
        otherEarnings: st.otherEarnings || 0,
        otherDeductions: st.otherDeductions || 0
      });
    } else if (!res.ok) {
      toast(res.data?.message || 'Unable to load employee overview', { icon: 'x' });
    }
  };

  useEffect(() => { load(); }, [staffId]);
  useLiveSync(() => { load(); }, ['hr', 'staff', 'salary', 'accounts']);

  const staff = overview?.staff || initialRow || {};
  const canSalary = overview ? overview.canManageSalary !== false : false;
  const summary = overview?.summary || {};
  const increments = Array.isArray(overview?.increments) ? overview.increments : [];
  const rawTx = Array.isArray(overview?.transactions) ? overview.transactions : [];

  const filteredTx = useMemo(() => {
    const q = txQ.trim().toLowerCase();
    const list = rawTx.filter((t) => {
      if (txType !== 'ALL' && t.type !== txType) return false;
      if (!q) return true;
      return `${t.date} ${t.type} ${t.reference} ${t.description} ${t.status}`.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) =>
      txSort === 'asc'
        ? String(a.sortKey || a.date).localeCompare(String(b.sortKey || b.date))
        : String(b.sortKey || b.date).localeCompare(String(a.sortKey || a.date))
    );
  }, [rawTx, txQ, txType, txSort]);

  // Live Before -> After Increment Preview
  const preview = useMemo(() => {
    const prevGross = Number(staff.salary) || 0;
    const prevDed = Number(staff.otherDeductions) || 0;
    const prevNet = Number(staff.netSalary) || Math.max(0, prevGross - prevDed);

    if (incMode === 'components') {
      const gross =
        (Number(incComp.basic) || 0) +
        (Number(incComp.hra) || 0) +
        (Number(incComp.transportAllowance) || 0) +
        (Number(incComp.telephoneAllowance) || 0) +
        (Number(incComp.foodAllowance) || 0) +
        (Number(incComp.specialAllowance) || 0) +
        (Number(incComp.otherEarnings) || 0);
      const net = Math.max(0, gross - (Number(incComp.otherDeductions) || 0));
      const delta = gross - prevGross;
      const pct = prevGross > 0 ? ((delta / prevGross) * 100).toFixed(2) : (delta > 0 ? '100' : '0');
      return { prevGross, prevNet, nextGross: gross, nextNet: net, delta, pct };
    }

    const v = Number(incValue) || 0;
    let delta = 0;
    if (v > 0) {
      if (incMode === 'percentage') {
        if (incTarget === 'all') {
          delta = Math.round(prevGross * (v / 100));
        } else {
          const base = Number(staff[incTarget]) || prevGross;
          delta = Math.round(base * (v / 100));
        }
      } else {
        delta = Math.round(v);
      }
    }
    const nextGross = prevGross + delta;
    const nextNet = Math.max(0, nextGross - prevDed);
    const pct = prevGross > 0 ? ((delta / prevGross) * 100).toFixed(2) : (delta > 0 ? '100' : '0');
    return { prevGross, prevNet, nextGross, nextNet, delta, pct };
  }, [staff, incMode, incTarget, incValue, incComp]);

  const submitIncrement = async (ev) => {
    ev.preventDefault();
    if (!canSalary) return;
    if (incMode !== 'components' && !(Number(incValue) > 0)) {
      return toast('Enter a positive increment value', { icon: 'x' });
    }
    setSavingInc(true);
    const payload =
      incMode === 'components'
        ? { mode: 'components', components: incComp, effectiveDate: incDate, reason: incReason }
        : { mode: incMode, targetComponent: incTarget, value: Number(incValue), effectiveDate: incDate, reason: incReason };

    const res = await wfFetch(`/api/staff/${encodeURIComponent(staff._id || staffId)}/increment`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    setSavingInc(false);
    if (res.ok) {
      toast(res.data?.message || 'Salary increment applied', { icon: 'check' });
      setIncValue('');
      setIncReason('');
      await load();
      onChanged?.();
    } else {
      toast(res.data?.message || 'Could not apply salary increment', { icon: 'x' });
    }
  };

  const initials = String(staff.name || 'EM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

  return jsx(ModalDrawer, {
    title: staff.name || 'Employee Profile',
    sub: `${staff.staffCode || '—'} · ${staff.role || 'Staff'}${staff.branch ? ` · ${staff.branch}` : ''}`,
    foot: jsxs(Fragment, {
      children: [
        onEditEmployee
          ? jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => onEditEmployee(staff), children: 'Edit Employee' })
          : null,
        jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: closeDrawer, children: 'Close' })
      ]
    }),
    children: jsxs('div', {
      className: 'acct-stack',
      style: { gap: 14 },
      children: [
        // Employee Identity Card
        jsxs('div', {
          className: 'card',
          style: {
            padding: 14,
            background: 'var(--card-2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12
          },
          children: [
            jsxs('div', {
              style: { display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 },
              children: [
                staff.photo
                  ? jsx('img', { src: staff.photo, alt: staff.name, style: { width: 46, height: 46, borderRadius: '50%', objectFit: 'cover', border: '1px solid var(--line)' } })
                  : jsx('div', {
                      style: {
                        width: 46,
                        height: 46,
                        borderRadius: '50%',
                        background: 'var(--primary)',
                        color: '#fff',
                        display: 'grid',
                        placeItems: 'center',
                        fontWeight: 700,
                        fontSize: 15,
                        flexShrink: 0
                      },
                      children: initials
                    }),
                jsxs('div', {
                  style: { minWidth: 0 },
                  children: [
                    jsxs('div', {
                      style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
                      children: [
                        jsx('b', { style: { fontSize: 15 }, children: asText(staff.name) }),
                        jsx(StatusPill, { tone: staff.status === 'Active' ? 'good' : staff.status === 'On Leave' ? 'warn' : 'slate', children: staff.status || 'Active' })
                      ]
                    }),
                    jsx('div', {
                      style: { fontSize: 12, color: 'var(--muted)', marginTop: 2 },
                      children: `${asText(staff.staffCode)}${staff.department ? ` · ${staff.department}` : ''} · Joined ${asText(staff.joiningDate)}`
                    })
                  ]
                })
              ]
            }),
            canSalary
              ? jsxs('div', {
                  style: { textAlign: 'right' },
                  children: [
                    jsx('div', { style: { fontSize: 11, color: 'var(--muted)', fontWeight: 600 }, children: 'CURRENT NET SALARY' }),
                    jsx('div', { style: { fontSize: 18, fontWeight: 800, color: 'var(--primary)' }, children: fmtINR(staff.netSalary) })
                  ]
                })
              : null
          ]
        }),

        // Section Tabs
        jsxs('div', {
          style: { display: 'flex', gap: 6, flexWrap: 'wrap', borderBottom: '1px solid var(--line)', paddingBottom: 10 },
          children: [
            jsx('button', {
              key: 'overview',
              type: 'button',
              className: `btn btn--sm ${tab === 'overview' ? 'btn--primary' : 'btn--ghost'}`,
              onClick: () => setTab('overview'),
              children: 'Overview'
            }),
            canSalary
              ? jsx('button', {
                  key: 'transactions',
                  type: 'button',
                  className: `btn btn--sm ${tab === 'transactions' ? 'btn--primary' : 'btn--ghost'}`,
                  onClick: () => setTab('transactions'),
                  children: `Transaction History (${rawTx.length})`
                })
              : null,
            canSalary
              ? jsx('button', {
                  key: 'increment',
                  type: 'button',
                  className: `btn btn--sm ${tab === 'increment' ? 'btn--primary' : 'btn--ghost'}`,
                  onClick: () => setTab('increment'),
                  children: `Salary & Increment (${increments.length})`
                })
              : null
          ]
        }),

        loading && !overview
          ? jsx('div', { style: { padding: 20, fontSize: 13, color: 'var(--muted)' }, children: 'Loading employee profile…' })
          : null,

        // TAB 1: Overview
        !loading && tab === 'overview'
          ? jsxs('div', {
              className: 'acct-stack',
              style: { gap: 12 },
              children: [
                jsxs('div', {
                  className: 'card',
                  style: { padding: 14 },
                  children: [
                    jsx('b', { style: { fontSize: 13.5, display: 'block', marginBottom: 10 }, children: 'Personal & Employment Details' }),
                    jsxs('div', {
                      className: 'form-grid',
                      style: { fontSize: 13 },
                      children: [
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Staff Code: ' }), jsx('b', { children: asText(staff.staffCode) })] }),
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Employee Code: ' }), jsx('b', { children: asText(staff.employeeCode) })] }),
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Email: ' }), asText(staff.email)] }),
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Phone: ' }), asText(staff.phone)] }),
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Role: ' }), asText(staff.role)] }),
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Department: ' }), asText(staff.department)] }),
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Branch: ' }), asText(staff.branch)] }),
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Shift: ' }), asText(staff.shiftName)] }),
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Employment Type: ' }), asText(staff.employmentType)] }),
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Joining Date: ' }), asText(staff.joiningDate)] }),
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Biometric ID: ' }), asText(staff.biometricId)] }),
                        jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Portal Username: ' }), asText(staff.username)] })
                      ]
                    })
                  ]
                }),
                canSalary
                  ? jsxs('div', {
                      className: 'card',
                      style: { padding: 14 },
                      children: [
                        jsx('b', { style: { fontSize: 13.5, display: 'block', marginBottom: 10 }, children: 'Compensation & Bank Settlement' }),
                        jsxs('div', {
                          className: 'form-grid',
                          style: { fontSize: 13 },
                          children: [
                            ...COMP_LABELS.map((c) =>
                              jsxs('div', { key: c.key, children: [jsx('span', { className: 'muted', children: `${c.label}: ` }), jsx('b', { children: fmtINR(staff[c.key]) })] })
                            ),
                            jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Gross Salary: ' }), jsx('b', { children: fmtINR(staff.salary) })] }),
                            jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Net Salary: ' }), jsx('b', { style: { color: 'var(--primary)' }, children: fmtINR(staff.netSalary) })] }),
                            jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Bank Name: ' }), asText(staff.bankName)] }),
                            jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Account #: ' }), asText(staff.accountNumber)] }),
                            jsxs('div', { children: [jsx('span', { className: 'muted', children: 'IFSC Code: ' }), asText(staff.ifscCode)] }),
                            jsxs('div', { children: [jsx('span', { className: 'muted', children: 'Bank Branch: ' }), asText(staff.bankBranch)] })
                          ]
                        })
                      ]
                    })
                  : null,
                (staff.documents || []).length
                  ? jsxs('div', {
                      className: 'card',
                      style: { padding: 14 },
                      children: [
                        jsx('b', { style: { fontSize: 13.5, display: 'block', marginBottom: 8 }, children: `Documents (${staff.documents.length})` }),
                        jsxs('div', {
                          style: { display: 'flex', gap: 8, flexWrap: 'wrap' },
                          children: staff.documents.map((d, i) =>
                            jsx('a', {
                              key: d.id || i,
                              href: d.url || d.data || '#',
                              target: '_blank',
                              rel: 'noopener noreferrer',
                              className: 'btn btn--ghost btn--sm',
                              children: d.name
                            })
                          )
                        })
                      ]
                    })
                  : null
              ]
            })
          : null,

        // TAB 2: Transaction History
        !loading && canSalary && tab === 'transactions'
          ? jsxs('div', {
              className: 'acct-stack',
              style: { gap: 12 },
              children: [
                jsxs('div', {
                  style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 10 },
                  children: [
                    jsxs('div', { className: 'kpi kpi--cobalt', style: { padding: 12 }, children: [jsx('span', { className: 'kpi__label', children: 'Payroll Paid' }), jsx('b', { className: 'kpi__value', style: { fontSize: 17, marginTop: 6 }, children: fmtINR(summary.totalPayrollPaid) })] }),
                    jsxs('div', { className: 'kpi kpi--amber', style: { padding: 12 }, children: [jsx('span', { className: 'kpi__label', children: 'Expenses Paid' }), jsx('b', { className: 'kpi__value', style: { fontSize: 17, marginTop: 6 }, children: fmtINR(summary.totalExpensesPaid) })] }),
                    jsxs('div', { className: 'kpi kpi--good', style: { padding: 12 }, children: [jsx('span', { className: 'kpi__label', children: 'Employee Inward' }), jsx('b', { className: 'kpi__value', style: { fontSize: 17, marginTop: 6 }, children: fmtINR(summary.totalInward) })] }),
                    jsxs('div', { className: 'kpi kpi--bad', style: { padding: 12 }, children: [jsx('span', { className: 'kpi__label', children: 'Advance Balance' }), jsx('b', { className: 'kpi__value', style: { fontSize: 17, marginTop: 6 }, children: fmtINR(summary.advanceBalance) })] })
                  ]
                }),
                jsxs('div', {
                  className: 'toolbar',
                  style: { gap: 8, marginBottom: 0 },
                  children: [
                    jsx(SearchInput, { value: txQ, onChange: setTxQ, placeholder: 'Search reference, notes…' }),
                    jsxs('select', {
                      className: 'select',
                      style: { width: 'auto', minWidth: 145 },
                      value: txType,
                      onChange: (e) => setTxType(e.target.value),
                      children: [
                        jsx('option', { value: 'ALL', children: 'All Types' }),
                        jsx('option', { value: 'Payroll Payslip', children: 'Payroll Payslip' }),
                        jsx('option', { value: 'Employee Expense', children: 'Employee Expense' }),
                        jsx('option', { value: 'Employee Inward', children: 'Employee Inward' }),
                        jsx('option', { value: 'Salary Advance', children: 'Salary Advance' }),
                        jsx('option', { value: 'Adjustment', children: 'Adjustment' })
                      ]
                    }),
                    jsxs('select', {
                      className: 'select',
                      style: { width: 'auto', minWidth: 125 },
                      value: txSort,
                      onChange: (e) => setTxSort(e.target.value),
                      children: [
                        jsx('option', { value: 'desc', children: 'Newest First' }),
                        jsx('option', { value: 'asc', children: 'Oldest First' })
                      ]
                    })
                  ]
                }),
                !filteredTx.length
                  ? jsx(EmptyState, { icon: 'receipt', title: 'No transactions found', text: 'Payroll runs, salary advances, expenses, and employee receipts will appear here automatically.' })
                  : jsx('div', {
                      className: 'table-wrap',
                      children: jsxs('table', {
                        className: 'table table--stack',
                        children: [
                          jsx('thead', {
                            children: jsxs('tr', {
                              children: [
                                jsx('th', { children: 'Date' }),
                                jsx('th', { children: 'Type' }),
                                jsx('th', { children: 'Reference' }),
                                jsx('th', { children: 'Description' }),
                                jsx('th', { children: 'Flow' }),
                                jsx('th', { children: 'Amount' }),
                                jsx('th', { children: 'Status' })
                              ]
                            })
                          }),
                          jsx('tbody', {
                            children: filteredTx.map((t) =>
                              jsxs('tr', {
                                key: t.id,
                                children: [
                                  jsx('td', { 'data-label': 'Date', style: { whiteSpace: 'nowrap' }, children: asText(t.date) }),
                                  jsx('td', { 'data-label': 'Type', children: jsx(StatusPill, { tone: TX_TONE[t.type] || 'slate', children: t.type }) }),
                                  jsx('td', { 'data-label': 'Reference', children: asText(t.reference) }),
                                  jsx('td', { 'data-label': 'Description', children: asText(t.description) }),
                                  jsx('td', { 'data-label': 'Flow', children: jsx(StatusPill, { tone: t.direction === 'Inflow' ? 'good' : 'cobalt', children: t.direction }) }),
                                  jsx('td', { 'data-label': 'Amount', style: { fontWeight: 700, whiteSpace: 'nowrap' }, children: fmtINR(t.amount) }),
                                  jsx('td', { 'data-label': 'Status', children: jsx(StatusPill, { tone: t.status === 'Paid' || t.status === 'Closed' ? 'good' : t.status === 'Active' ? 'amber' : 'slate', children: asText(t.status) }) })
                                ]
                              })
                            )
                          })
                        ]
                      })
                    })
              ]
            })
          : null,

        // TAB 3: Salary & Increment
        !loading && canSalary && tab === 'increment'
          ? jsxs('div', {
              className: 'acct-stack',
              style: { gap: 14 },
              children: [
                jsxs('form', {
                  onSubmit: submitIncrement,
                  className: 'card',
                  style: { padding: 14, display: 'flex', flexDirection: 'column', gap: 12 },
                  children: [
                    jsxs('div', {
                      style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
                      children: [
                        jsx('b', { style: { fontSize: 14 }, children: 'Apply Salary Increment / Revision' }),
                        jsx(StatusPill, { tone: 'cobalt', children: `Gross ${fmtINR(staff.salary)} · Net ${fmtINR(staff.netSalary)}` })
                      ]
                    }),
                    jsxs('div', {
                      style: { display: 'flex', gap: 6, flexWrap: 'wrap' },
                      children: [
                        jsx('button', { type: 'button', className: `btn btn--sm ${incMode === 'percentage' ? 'btn--primary' : 'btn--ghost'}`, onClick: () => setIncMode('percentage'), children: 'Percentage (%)' }),
                        jsx('button', { type: 'button', className: `btn btn--sm ${incMode === 'flat' ? 'btn--primary' : 'btn--ghost'}`, onClick: () => setIncMode('flat'), children: 'Flat Amount (₹)' }),
                        jsx('button', { type: 'button', className: `btn btn--sm ${incMode === 'components' ? 'btn--primary' : 'btn--ghost'}`, onClick: () => setIncMode('components'), children: 'Component Revision' })
                      ]
                    }),
                    incMode !== 'components'
                      ? jsxs('div', {
                          className: 'form-grid',
                          children: [
                            jsxs('label', {
                              className: 'field',
                              children: [
                                jsx('span', { className: 'field__label', children: 'Apply To' }),
                                jsxs('select', {
                                  className: 'select',
                                  value: incTarget,
                                  onChange: (e) => setIncTarget(e.target.value),
                                  children: [
                                    jsx('option', { value: 'basic', children: 'Basic Salary' }),
                                    incMode === 'percentage' ? jsx('option', { value: 'all', children: 'All Earning Components' }) : null,
                                    jsx('option', { value: 'hra', children: 'HRA' }),
                                    jsx('option', { value: 'specialAllowance', children: 'Special Allowance' }),
                                    jsx('option', { value: 'transportAllowance', children: 'Transport Allowance' }),
                                    jsx('option', { value: 'otherEarnings', children: 'Other Earnings' })
                                  ]
                                })
                              ]
                            }),
                            jsxs('label', {
                              className: 'field',
                              children: [
                                jsx('span', { className: 'field__label', children: incMode === 'percentage' ? 'Increment Percentage (%) *' : 'Increment Amount (₹) *' }),
                                jsx('input', {
                                  type: 'number',
                                  min: '0',
                                  step: incMode === 'percentage' ? '0.1' : '100',
                                  className: 'input',
                                  placeholder: incMode === 'percentage' ? 'e.g. 10' : 'e.g. 5000',
                                  value: incValue,
                                  onChange: (e) => setIncValue(e.target.value)
                                })
                              ]
                            })
                          ]
                        })
                      : jsxs('div', {
                          className: 'form-grid',
                          children: COMP_LABELS.map((c) =>
                            jsxs('label', {
                              key: c.key,
                              className: 'field',
                              children: [
                                jsx('span', { className: 'field__label', children: c.label }),
                                jsx('input', {
                                  type: 'number',
                                  min: '0',
                                  className: 'input',
                                  value: incComp[c.key] ?? 0,
                                  onChange: (e) => {
                                    const val = Math.max(0, Number(e.target.value) || 0);
                                    setIncComp((p) => ({ ...p, [c.key]: val }));
                                  }
                                })
                              ]
                            })
                          )
                        }),
                    jsxs('div', {
                      className: 'form-grid',
                      children: [
                        jsxs('label', {
                          className: 'field',
                          children: [
                            jsx('span', { className: 'field__label', children: 'Effective Date *' }),
                            jsx('input', { type: 'date', className: 'input', value: incDate, onChange: (e) => setIncDate(e.target.value) })
                          ]
                        }),
                        jsxs('label', {
                          className: 'field',
                          children: [
                            jsx('span', { className: 'field__label', children: 'Reason / Appraisal Note' }),
                            jsx('input', { className: 'input', placeholder: 'e.g. Annual Appraisal 2027', value: incReason, onChange: (e) => setIncReason(e.target.value) })
                          ]
                        })
                      ]
                    }),
                    // Before -> After Live Preview
                    jsxs('div', {
                      style: {
                        padding: '10px 12px',
                        borderRadius: 10,
                        background: 'var(--card-2)',
                        border: '1px solid var(--line)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                        fontSize: 12.5
                      },
                      children: [
                        jsxs('span', { children: ['Gross: ', jsx('b', { children: fmtINR(preview.prevGross) }), ' → ', jsx('b', { style: { color: 'var(--primary)' }, children: fmtINR(preview.nextGross) })] }),
                        jsxs('span', { children: ['Net: ', jsx('b', { children: fmtINR(preview.prevNet) }), ' → ', jsx('b', { style: { color: 'var(--good, #16a34a)' }, children: fmtINR(preview.nextNet) })] }),
                        jsxs('span', { children: ['Change: ', jsx('b', { children: `${preview.delta >= 0 ? '+' : ''}${fmtINR(preview.delta)} (${preview.pct}%)` })] })
                      ]
                    }),
                    jsxs('div', {
                      style: { display: 'flex', justifyContent: 'flex-end' },
                      children: [
                        jsx('button', { type: 'submit', className: 'btn btn--primary', disabled: savingInc, children: savingInc ? 'Applying…' : 'Apply Increment' })
                      ]
                    })
                  ]
                }),

                // Increment History
                jsx(SalaryIncrementHistoryTable, { increments, title: 'Increment History' })
              ]
            })
          : null
      ]
    })
  });
}
