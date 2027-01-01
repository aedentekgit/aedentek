import {
  useLiveSync,
  useBranch,
  BranchSelectField,
  D as toast,
  S as confirmModal,
  b as closeDrawer,
  c as EmptyState,
  g as SearchInput,
  h as StatusPill,
  m as PageHeader,
  r as Card,
  s as ModalDrawer,
  vt as Icon,
  w as openDrawer
} from './ui-D4_WaMI9.js';
import {
  jsx,
  jsxs,
  Fragment,
  useState,
  useEffect,
  wfFetch,
  streamUploadFile,
  fmtBytes,
  fmtDateTime,
  fetchClientOptions
} from './workflow-shared.js';

function ReportUploadDrawer({ clients = [], defaultBranch = '', onDone }) {
  const curYm = new Date().toISOString().slice(0, 7);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [file, setFile] = useState(null);
  const [v, setV] = useState({
    clientId: clients[0]?.id || '',
    branch: defaultBranch || '',
    title: '',
    reportKind: 'Monthly Report',
    monthKey: curYm,
    notes: ''
  });

  const submit = async (ev) => {
    ev.preventDefault();
    if (!v.clientId || !v.title.trim() || !file) {
      return toast('Client, title, and report file are required', { icon: 'x' });
    }
    setSaving(true);
    try {
      const up = await streamUploadFile(file, setProgress);
      const [year, month] = v.monthKey.split('-').map(Number);
      const res = await wfFetch('/api/monthly-reports', {
        method: 'POST',
        body: JSON.stringify({
          clientId: v.clientId,
          branch: v.branch,
          title: v.title,
          reportKind: v.reportKind,
          month,
          year,
          notes: v.notes,
          file: {
            originalName: up.originalName,
            url: up.url,
            mimeType: up.contentType,
            sizeBytes: up.sizeBytes
          }
        })
      });
      if (res.ok) {
        toast(res.data?.message || 'Report uploaded', { icon: 'check' });
        closeDrawer();
        onDone?.();
      } else {
        toast(res.data?.message || 'Failed to save report metadata', { icon: 'x' });
      }
    } catch (e) {
      toast(e.message || 'Streaming upload failed', { icon: 'x' });
    } finally {
      setSaving(false);
    }
  };

  return jsx(ModalDrawer, {
    title: 'Upload Monthly / Review Report',
    sub: 'Binary streaming upload directly to storage (supports multi-GB files).',
    foot: jsxs(Fragment, {
      children: [
        jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: closeDrawer, children: 'Cancel' }),
        jsx('button', { type: 'submit', form: 'monthly-report-form', className: 'btn btn--primary', disabled: saving, children: saving ? `Uploading ${progress}%…` : 'Upload Report' })
      ]
    }),
    children: jsxs('form', {
      id: 'monthly-report-form',
      onSubmit: submit,
      className: 'form-grid',
      children: [
        jsxs('label', {
          className: 'field',
          children: [
            jsx('span', { className: 'field__label', children: 'Client *' }),
            jsxs('select', {
              className: 'select',
              value: v.clientId,
              onChange: (e) => {
                const cid = e.target.value;
                const cl = clients.find((c) => c.id === cid);
                setV((p) => ({ ...p, clientId: cid, branch: cl?.branch || p.branch }));
              },
              children: clients.map((c) => jsx('option', { key: c.id, value: c.id, children: c.name }))
            })
          ]
        }),
        jsxs('label', { className: 'field', children: [jsx('span', { className: 'field__label', children: 'Branch' }), jsx(BranchSelectField, { value: v.branch, onChange: (br) => setV((p) => ({ ...p, branch: br })) })] }),
        jsxs('label', { className: 'field span-2', children: [jsx('span', { className: 'field__label', children: 'Report Title *' }), jsx('input', { className: 'input', value: v.title, onChange: (e) => setV((p) => ({ ...p, title: e.target.value })), placeholder: 'e.g. Q4 Review & Traffic Report' })] }),
        jsxs('label', {
          className: 'field',
          children: [
            jsx('span', { className: 'field__label', children: 'Report Type' }),
            jsxs('select', {
              className: 'select',
              value: v.reportKind,
              onChange: (e) => setV((p) => ({ ...p, reportKind: e.target.value })),
              children: ['Monthly Report', 'Review Report', 'Analytics', 'Deliverable Archive', 'Other'].map((k) => jsx('option', { key: k, value: k, children: k }))
            })
          ]
        }),
        jsxs('label', { className: 'field', children: [jsx('span', { className: 'field__label', children: 'Month / Year *' }), jsx('input', { className: 'input', type: 'month', value: v.monthKey, onChange: (e) => setV((p) => ({ ...p, monthKey: e.target.value })) })] }),
        jsxs('label', {
          className: 'field span-2',
          children: [
            jsx('span', { className: 'field__label', children: 'Report File * (PDF, Video, Excel, Docs, Archives)' }),
            jsx('input', { type: 'file', className: 'input', style: { padding: 8 }, onChange: (e) => setFile(e.target.files?.[0] || null) })
          ]
        }),
        jsxs('label', { className: 'field span-2', children: [jsx('span', { className: 'field__label', children: 'Notes' }), jsx('textarea', { className: 'input', rows: 2, style: { height: 'auto', padding: 10 }, value: v.notes, onChange: (e) => setV((p) => ({ ...p, notes: e.target.value })) })] })
      ]
    })
  });
}

export default function MonthlyReportsPage() {
  const { activeBranch } = useBranch();
  const [rows, setRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [clientFilter, setClientFilter] = useState('ALL');
  const [monthKey, setMonthKey] = useState('');
  const [category, setCategory] = useState('ALL');
  const [q, setQ] = useState('');

  const load = async () => {
    const p = new URLSearchParams();
    if (activeBranch && !/^all/i.test(activeBranch)) p.set('branch', activeBranch);
    if (clientFilter !== 'ALL') p.set('clientId', clientFilter);
    if (monthKey) p.set('monthKey', monthKey);
    if (category !== 'ALL') p.set('category', category);
    if (q.trim()) p.set('q', q.trim());

    const [res, cOpts] = await Promise.all([wfFetch(`/api/monthly-reports?${p.toString()}`), fetchClientOptions()]);
    if (res.ok) setRows(Array.isArray(res.data?.data) ? res.data.data : []);
    setClients(cOpts);
  };

  useEffect(() => { load(); }, [activeBranch, clientFilter, monthKey, category, q]);
  useLiveSync(() => { load(); }, ['monthly-reports', 'clients']);

  const del = async (row) => {
    const ok = await confirmModal({ title: 'Delete report?', body: `Remove "${row.title}" and its file?`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    const res = await wfFetch(`/api/monthly-reports/${row._id}`, { method: 'DELETE' });
    if (res.ok) { toast('Report deleted', { icon: 'check' }); load(); }
  };

  return jsxs('div', {
    className: 'page monthly-reports',
    children: [
      jsx(PageHeader, {
        crumbs: [{ label: 'Workspace' }, { label: 'Monthly Reports' }],
        title: 'Monthly & Review Reports',
        sub: 'Client-scoped large file vault with streaming uploads, inline preview & downloads.'
      }),
      jsx(Card, {
        flush: true,
        children: jsxs(Fragment, {
          children: [
            jsxs('div', {
              className: 'toolbar',
              style: { padding: '14px 18px', marginBottom: 0, borderBottom: '1px solid var(--line)', gap: 10 },
              children: [
                jsx(SearchInput, { value: q, onChange: setQ, placeholder: 'Search report title or file…' }),
                jsxs('select', {
                  className: 'select',
                  style: { width: 'auto', minWidth: 155 },
                  value: clientFilter,
                  onChange: (e) => setClientFilter(e.target.value),
                  children: [jsx('option', { value: 'ALL', children: 'All Clients' }), ...clients.map((c) => jsx('option', { key: c.id, value: c.id, children: c.name }))]
                }),
                jsx('input', { className: 'input', style: { width: 'auto', minWidth: 155 }, type: 'month', value: monthKey, onChange: (e) => setMonthKey(e.target.value) }),
                jsxs('select', {
                  className: 'select',
                  style: { width: 'auto', minWidth: 135 },
                  value: category,
                  onChange: (e) => setCategory(e.target.value),
                  children: [
                    jsx('option', { value: 'ALL', children: 'All Types' }),
                    ...['Image', 'Video', 'PDF', 'Spreadsheet', 'Document', 'Presentation', 'Archive', 'Other'].map((c) => jsx('option', { key: c, value: c, children: c }))
                  ]
                }),
                jsx('button', {
                  type: 'button',
                  className: 'btn btn--primary',
                  style: { marginLeft: 'auto' },
                  onClick: () => openDrawer(jsx(ReportUploadDrawer, { clients, defaultBranch: activeBranch, onDone: load })),
                  children: [jsx(Icon, { name: 'plus' }), ' Upload Report']
                })
              ]
            }),
            !rows.length
              ? jsx('div', { style: { padding: 24 }, children: jsx(EmptyState, { icon: 'archive', title: 'No reports uploaded yet', text: 'Upload client monthly or review reports using streaming storage.' }) })
              : jsx('div', {
                  className: 'table-wrap',
                  children: jsxs('table', {
                    className: 'table table--stack',
                    children: [
                      jsx('thead', {
                        children: jsxs('tr', {
                          children: [
                            jsx('th', { children: 'Period' }),
                            jsx('th', { children: 'Client' }),
                            jsx('th', { children: 'Title' }),
                            jsx('th', { children: 'Category' }),
                            jsx('th', { children: 'Size' }),
                            jsx('th', { children: 'Uploaded By' }),
                            jsx('th', { children: 'Actions' })
                          ]
                        })
                      }),
                      jsx('tbody', {
                        children: rows.map((r) =>
                          jsxs('tr', {
                            key: r._id,
                            children: [
                              jsx('td', { 'data-label': 'Period', style: { whiteSpace: 'nowrap' }, children: r.monthKey }),
                              jsx('td', { 'data-label': 'Client', children: r.clientName }),
                              jsx('td', { 'data-label': 'Title', children: jsxs('div', { children: [jsx('b', { children: r.title }), jsx('small', { style: { display: 'block', color: 'var(--muted)' }, children: r.file?.originalName })] }) }),
                              jsx('td', { 'data-label': 'Category', children: jsx(StatusPill, { tone: 'cobalt', children: r.file?.category || 'Other' }) }),
                              jsx('td', { 'data-label': 'Size', children: fmtBytes(r.file?.sizeBytes) }),
                              jsx('td', { 'data-label': 'Uploaded By', children: `${r.uploadedByName} · ${fmtDateTime(r.createdAt)}` }),
                              jsx('td', {
                                'data-label': 'Actions',
                                children: jsxs('div', {
                                  style: { display: 'flex', gap: 6 },
                                  children: [
                                    jsx('a', { href: `/api/monthly-reports/${r._id}/file`, target: '_blank', rel: 'noopener noreferrer', className: 'btn btn--ghost btn--sm', children: 'View' }),
                                    jsx('a', { href: `/api/monthly-reports/${r._id}/file?download=1`, className: 'btn btn--ghost btn--sm', children: 'Download' }),
                                    jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', style: { color: 'var(--bad, #c0392b)' }, onClick: () => del(r), children: 'Delete' })
                                  ]
                                })
                              })
                            ]
                          })
                        )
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
