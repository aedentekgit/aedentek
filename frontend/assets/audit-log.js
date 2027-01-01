import {
  useLiveSync,
  c as EmptyState,
  g as SearchInput,
  h as StatusPill,
  m as PageHeader,
  r as Card
} from './ui-D4_WaMI9.js';
import { jsx, jsxs, useState, useEffect, wfFetch, fmtDateTime } from './workflow-shared.js';

export default function AuditLogPage() {
  const [logs, setLogs] = useState([]);
  const [actions, setActions] = useState([]);
  const [action, setAction] = useState('ALL');
  const [q, setQ] = useState('');

  const load = async () => {
    const p = new URLSearchParams();
    if (action !== 'ALL') p.set('action', action);
    if (q.trim()) p.set('q', q.trim());
    const res = await wfFetch(`/api/audit-logs?${p.toString()}`);
    if (res.ok) {
      setLogs(Array.isArray(res.data?.data) ? res.data.data : []);
      setActions(Array.isArray(res.data?.actions) ? res.data.actions : []);
    }
  };

  useEffect(() => { load(); }, [action, q]);
  useLiveSync(() => { load(); }, ['tasks', 'social', 'monthly-reports', 'roles', 'auth', 'hr']);

  return jsxs('div', {
    className: 'page audit-log',
    children: [
      jsx(PageHeader, {
        crumbs: [{ label: 'Studio' }, { label: 'Audit Log' }],
        title: 'Audit Trail',
        sub: 'Persistent log of sign-ins, failed logins, task transitions, deliverables, social publishes & role changes.'
      }),
      jsx(Card, {
        children: jsxs('div', {
          className: 'acct-stack',
          children: [
            jsxs('div', {
              style: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' },
              children: [
                jsx('div', { style: { flex: '1 1 240px', minWidth: 200 }, children: jsx(SearchInput, { value: q, onChange: setQ, placeholder: 'Search actor, entity, IP…' }) }),
                jsxs('select', {
                  className: 'select',
                  style: { width: 'auto', minWidth: 190 },
                  value: action,
                  onChange: (e) => setAction(e.target.value),
                  children: [
                    jsx('option', { value: 'ALL', children: 'All Actions' }),
                    ...actions.map((a) => jsx('option', { key: a, value: a, children: a }))
                  ]
                })
              ]
            }),
            !logs.length
              ? jsx(EmptyState, { icon: 'lock', title: 'No audit entries yet', text: 'Activity events will appear here automatically.' })
              : jsx('div', {
                  className: 'table-wrap',
                  children: jsxs('table', {
                    className: 'table table--stack',
                    children: [
                      jsx('thead', {
                        children: jsxs('tr', {
                          children: [
                            jsx('th', { children: 'Time' }),
                            jsx('th', { children: 'Actor' }),
                            jsx('th', { children: 'Action' }),
                            jsx('th', { children: 'Entity' }),
                            jsx('th', { children: 'Branch' }),
                            jsx('th', { children: 'IP' })
                          ]
                        })
                      }),
                      jsx('tbody', {
                        children: logs.map((l) =>
                          jsxs('tr', {
                            key: l._id,
                            children: [
                              jsx('td', { 'data-label': 'Time', style: { whiteSpace: 'nowrap' }, children: fmtDateTime(l.createdAt) }),
                              jsx('td', { 'data-label': 'Actor', children: `${l.actorName || 'System'} (${l.actorRole || '—'})` }),
                              jsx('td', { 'data-label': 'Action', children: jsx(StatusPill, { tone: l.action.includes('FAIL') || l.action.includes('DELETE') ? 'bad' : 'cobalt', children: l.action }) }),
                              jsx('td', { 'data-label': 'Entity', children: `${l.entityType}${l.entityLabel ? `: ${l.entityLabel}` : ''}` }),
                              jsx('td', { 'data-label': 'Branch', children: l.branch || 'All Branches' }),
                              jsx('td', { 'data-label': 'IP', children: l.ip || '—' })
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
