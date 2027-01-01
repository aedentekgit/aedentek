if (typeof document !== 'undefined' && !document.querySelector('link[href*="/assets/social-calendar.css"]')) {
  const scCss = document.createElement('link');
  scCss.rel = 'stylesheet';
  scCss.crossOrigin = 'anonymous';
  scCss.href = '/assets/social-calendar.css?v=20270101a';
  document.head.appendChild(scCss);
}
import {
  useLiveSync,
  useBranch,
  BranchSelectField,
  D as toast,
  b as closeDrawer,
  c as EmptyState,
  h as StatusPill,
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
  useMemo,
  wfFetch,
  streamUploadFile,
  fetchClientOptions
} from './workflow-shared.js';
import { SocialApisDrawer } from './social-api-panel.js';

const PLATFORMS = ['Instagram', 'Facebook', 'X', 'LinkedIn', 'YouTube', 'Threads'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const STATUS_TONE = {
  Draft: 'slate',
  'Pending Approval': 'amber',
  Approved: 'teal',
  Scheduled: 'cobalt',
  Publishing: 'primary',
  Published: 'good',
  Failed: 'bad',
  Cancelled: 'slate'
};

function formatTime12(hhmm) {
  const [hStr = '09', mStr = '00'] = String(hhmm || '09:00').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h)) return hhmm || '09:00 AM';
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(Number.isNaN(m) ? 0 : m).padStart(2, '0')} ${ampm}`;
}

function getMediaKind(mediaItem) {
  if (!mediaItem) return 'none';
  const ct = String(mediaItem.contentType || '').toLowerCase();
  const url = String(mediaItem.url || mediaItem.name || '').toLowerCase();
  if (ct.startsWith('video/') || /\.(mp4|mov|webm|mkv|avi)$/i.test(url)) return 'Video';
  if (ct.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(url)) return 'Image';
  return 'File';
}

function getMediaThumbUrl(mediaItem) {
  const raw = String(mediaItem?.url || '').trim();
  if (!raw) return '';
  const m = raw.match(/^\/uploads\/([^/?#]+)$/i);
  if (m) return `/api/social-calendar/media/${encodeURIComponent(m[1])}`;
  return raw;
}

function SocialPostDrawer({ post = null, clients = [], defaultClientId = '', defaultBranch = '', defaultDate = '', onDone }) {
  const editing = Boolean(post);
  const todayStr = new Date().toISOString().slice(0, 10);
  const [saving, setSaving] = useState(false);
  const [remark, setRemark] = useState('');
  const [v, setV] = useState({
    clientId: post?.clientId || (defaultClientId && defaultClientId !== 'ALL' ? defaultClientId : clients[0]?.id) || '',
    branch: post?.branch || defaultBranch || '',
    title: post?.title || '',
    caption: post?.caption || '',
    hashtags: post?.hashtags || '',
    platforms: post?.platforms || ['Instagram'],
    scheduledDate: post?.scheduledDate || defaultDate || todayStr,
    scheduledTime: post?.scheduledTime || '09:00',
    status: post?.status || 'Draft',
    media: post?.media || []
  });

  const togglePlatform = (p) => {
    setV((prev) => ({
      ...prev,
      platforms: prev.platforms.includes(p) ? prev.platforms.filter((x) => x !== p) : [...prev.platforms, p]
    }));
  };

  const handleMedia = async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const up = await streamUploadFile(file);
      setV((p) => ({
        ...p,
        media: [...p.media, { name: up.originalName, url: up.url, contentType: up.contentType, size: up.sizeBytes }]
      }));
      toast('Media attached', { icon: 'check' });
    } catch (e) {
      toast(e.message || 'Upload failed', { icon: 'x' });
    }
  };

  const removeMedia = (idx) => {
    setV((p) => ({ ...p, media: p.media.filter((_, i) => i !== idx) }));
  };

  const save = async (ev) => {
    ev.preventDefault();
    if (!v.clientId || !v.title.trim()) return toast('Client and title are required', { icon: 'x' });
    setSaving(true);
    const res = await wfFetch(editing ? `/api/social-posts/${post._id}` : '/api/social-posts', {
      method: editing ? 'PUT' : 'POST',
      body: JSON.stringify(v)
    });
    setSaving(false);
    if (res.ok) {
      toast(res.data?.message || 'Saved', { icon: 'check' });
      closeDrawer();
      onDone?.();
    } else {
      toast(res.data?.message || 'Save failed', { icon: 'x' });
    }
  };

  const actionCall = async (subPath, body = {}) => {
    const res = await wfFetch(`/api/social-posts/${post._id}/${subPath}`, { method: 'POST', body: JSON.stringify(body) });
    if (res.ok) {
      toast(res.data?.message || 'Updated', { icon: 'check' });
      closeDrawer();
      onDone?.();
    } else {
      toast(res.data?.message || 'Action failed', { icon: 'x' });
    }
  };

  return jsx(ModalDrawer, {
    title: editing ? post.title : 'Schedule Social Media Post',
    sub: editing ? `${post.clientName} · ${post.status}` : 'Plan, approve, and auto-publish across client social channels.',
    foot: jsxs(Fragment, {
      children: [
        editing && post.status !== 'Published'
          ? jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => actionCall('approve'), children: 'Approve & Schedule' })
          : null,
        editing && post.status !== 'Published'
          ? jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => actionCall('publish'), children: 'Publish Now' })
          : null,
        jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: closeDrawer, children: 'Cancel' }),
        jsx('button', { type: 'submit', form: 'social-post-form', className: 'btn btn--primary', disabled: saving, children: saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Post' })
      ]
    }),
    children: jsxs('div', {
      className: 'acct-stack',
      children: [
        jsxs('form', {
          id: 'social-post-form',
          onSubmit: save,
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
            jsxs('label', { className: 'field span-2', children: [jsx('span', { className: 'field__label', children: 'Post Title *' }), jsx('input', { className: 'input', value: v.title, onChange: (e) => setV((p) => ({ ...p, title: e.target.value })), placeholder: 'e.g. Republic Day Campaign Reel' })] }),
            jsxs('label', { className: 'field', children: [jsx('span', { className: 'field__label', children: 'Scheduled Date *' }), jsx('input', { className: 'input', type: 'date', value: v.scheduledDate, onChange: (e) => setV((p) => ({ ...p, scheduledDate: e.target.value })) })] }),
            jsxs('label', { className: 'field', children: [jsx('span', { className: 'field__label', children: 'Scheduled Time' }), jsx('input', { className: 'input', type: 'time', value: v.scheduledTime, onChange: (e) => setV((p) => ({ ...p, scheduledTime: e.target.value })) })] }),
            jsxs('div', {
              className: 'field span-2',
              children: [
                jsx('span', { className: 'field__label', children: 'Platforms' }),
                jsxs('div', {
                  style: { display: 'flex', gap: 6, flexWrap: 'wrap' },
                  children: PLATFORMS.map((pl) =>
                    jsx('button', {
                      type: 'button',
                      key: pl,
                      className: `btn btn--sm ${v.platforms.includes(pl) ? 'btn--primary' : 'btn--ghost'}`,
                      onClick: () => togglePlatform(pl),
                      children: pl
                    })
                  )
                })
              ]
            }),
            jsxs('label', { className: 'field span-2', children: [jsx('span', { className: 'field__label', children: 'Caption / Copy' }), jsx('textarea', { className: 'input', rows: 3, style: { height: 'auto', padding: 10 }, value: v.caption, onChange: (e) => setV((p) => ({ ...p, caption: e.target.value })) })] }),
            jsxs('label', { className: 'field span-2', children: [jsx('span', { className: 'field__label', children: 'Hashtags' }), jsx('input', { className: 'input', value: v.hashtags, onChange: (e) => setV((p) => ({ ...p, hashtags: e.target.value })), placeholder: '#marketing #brand' })] }),
            jsxs('div', {
              className: 'field span-2',
              children: [
                jsx('span', { className: 'field__label', children: 'Media Attachments' }),
                jsxs('div', {
                  style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
                  children: [
                    jsxs('label', { className: 'btn btn--ghost btn--sm', children: ['Upload Media', jsx('input', { type: 'file', accept: 'image/*,video/*', style: { display: 'none' }, onChange: handleMedia })] }),
                    ...v.media.map((m, idx) =>
                      jsxs('span', {
                        key: idx,
                        className: 'pill',
                        style: { display: 'inline-flex', alignItems: 'center', gap: 6 },
                        children: [
                          m.name,
                          jsx('button', { type: 'button', style: { border: 0, background: 'transparent', cursor: 'pointer', padding: 0, fontWeight: 700 }, onClick: () => removeMedia(idx), children: '×' })
                        ]
                      })
                    )
                  ]
                })
              ]
            })
          ]
        }),
        editing
          ? jsxs('div', {
              className: 'card',
              style: { padding: 12, display: 'flex', flexDirection: 'column', gap: 8 },
              children: [
                jsx('b', { children: `Remarks (${(post.remarks || []).length})` }),
                (post.remarks || []).map((r, i) => jsxs('div', { key: i, style: { fontSize: 13 }, children: [jsx('b', { children: `${r.authorName}: ` }), r.text] })),
                jsxs('div', {
                  style: { display: 'flex', gap: 8 },
                  children: [
                    jsx('input', { className: 'input', style: { flex: 1 }, placeholder: 'Add remark…', value: remark, onChange: (e) => setRemark(e.target.value) }),
                    jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => remark.trim() && actionCall('remarks', { text: remark }), children: 'Add Remark' })
                  ]
                })
              ]
            })
          : null,
        editing && (post.publishLog || []).length
          ? jsxs('div', {
              className: 'card',
              style: { padding: 12, display: 'flex', flexDirection: 'column', gap: 6 },
              children: [
                jsx('b', { children: 'Publish Log & Live Links' }),
                post.publishLog.map((l, i) =>
                  jsxs('div', {
                    key: i,
                    style: { display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 8 },
                    children: [
                      jsx('span', { children: `${l.platform} (${l.status}): ${l.message}` }),
                      l.postUrl ? jsx('a', { href: l.postUrl, target: '_blank', rel: 'noopener noreferrer', children: 'View Post' }) : null
                    ]
                  })
                )
              ]
            })
          : null
      ]
    })
  });
}

export default function SocialCalendarPage() {
  const { activeBranch } = useBranch();
  const [posts, setPosts] = useState([]);
  const [clients, setClients] = useState([]);
  const [clientFilter, setClientFilter] = useState('ALL');
  const [monthKey, setMonthKey] = useState(() => new Date().toISOString().slice(0, 7));
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState('calendar'); // 'calendar' | 'table'
  const [selectedIds, setSelectedIds] = useState([]);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [selYear, selMonth] = useMemo(() => {
    const [y, m] = (monthKey || '2026-12').split('-').map(Number);
    return [y || 2026, m || 12];
  }, [monthKey]);

  const yearOptions = useMemo(() => {
    const base = new Date().getFullYear();
    return Array.from({ length: 6 }, (_, i) => base - 2 + i);
  }, []);

  const load = async () => {
    const p = new URLSearchParams();
    if (activeBranch && !/^all/i.test(activeBranch)) p.set('branch', activeBranch);
    if (clientFilter !== 'ALL') p.set('clientId', clientFilter);
    if (monthKey) p.set('monthKey', monthKey);
    if (statusFilter !== 'ALL') p.set('status', statusFilter);
    const [res, cOpts] = await Promise.all([wfFetch(`/api/social-posts?${p.toString()}`), fetchClientOptions()]);
    if (res.ok) setPosts(Array.isArray(res.data?.data) ? res.data.data : []);
    setClients(cOpts);
  };

  useEffect(() => { load(); }, [activeBranch, clientFilter, monthKey, statusFilter]);
  useLiveSync(() => { load(); }, ['social', 'clients']);

  const shiftMonth = (delta) => {
    const d = new Date(selYear, selMonth - 1 + delta, 1);
    setMonthKey(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const jumpToToday = () => {
    setMonthKey(new Date().toISOString().slice(0, 7));
  };

  const bulkApprove = async () => {
    if (!selectedIds.length) return toast('Select posts first', { icon: 'x' });
    const res = await wfFetch('/api/social-posts/bulk-approve', { method: 'POST', body: JSON.stringify({ ids: selectedIds }) });
    if (res.ok) {
      toast(res.data?.message || 'Approved', { icon: 'check' });
      setSelectedIds([]);
      load();
    }
  };

  const calendarCells = useMemo(() => {
    const firstDow = new Date(selYear, selMonth - 1, 1).getDay(); // 0=Sun..6=Sat
    const dim = new Date(selYear, selMonth, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDow; i += 1) cells.push({ empty: true, key: `lead-${i}` });
    for (let day = 1; day <= dim; day += 1) {
      const dateStr = `${selYear}-${String(selMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ empty: false, key: dateStr, day, dateStr });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ empty: true, key: `trail-${cells.length}` });
    }
    return cells;
  }, [selYear, selMonth]);

  const postsByDate = useMemo(() => {
    const map = new Map();
    for (const p of posts) {
      if (!map.has(p.scheduledDate)) map.set(p.scheduledDate, []);
      map.get(p.scheduledDate).push(p);
    }
    return map;
  }, [posts]);

  const activeClientObj = clients.find((c) => c.id === clientFilter) || null;
  const activeClientLabel = activeClientObj ? activeClientObj.name : 'All Clients';
  const monthLabel = `${MONTH_NAMES[selMonth - 1] || ''} ${selYear}`;

  const openNewForDate = (dateStr = todayIso) => {
    openDrawer(jsx(SocialPostDrawer, { clients, defaultClientId: clientFilter, defaultBranch: activeBranch, defaultDate: dateStr, onDone: load }));
  };

  return jsxs('div', {
    className: 'page social-cal',
    children: [
      jsxs('div', {
        className: 'sc-stack',
        children: [
          // Select Client Calendar Card
          jsxs(Card, {
            className: 'sc-client-card',
            children: [
              jsxs('div', {
                className: 'sc-client-head',
                children: [
                  jsxs('div', {
                    className: 'sc-client-head__title',
                    children: [jsx(Icon, { name: 'clients' }), 'Select Client Calendar']
                  }),
                  jsx('span', {
                    className: 'sc-scope-badge',
                    children: `${activeBranch && !/^all/i.test(activeBranch) ? activeBranch : 'All Branches'} · ${clients.length} ${clients.length === 1 ? 'Client' : 'Clients'}`
                  })
                ]
              }),
              jsxs('div', {
                className: 'sc-client-strip',
                children: [
                  jsxs('button', {
                    type: 'button',
                    key: 'ALL',
                    className: `sc-client-tile ${clientFilter === 'ALL' ? 'is-active' : ''}`,
                    onClick: () => setClientFilter('ALL'),
                    children: [
                      clientFilter === 'ALL' ? jsx('span', { className: 'sc-client-tile__dot' }) : null,
                      jsx('span', { className: 'sc-client-tile__name', children: 'All Clients' }),
                      jsx('span', { className: 'sc-client-tile__sub', children: `${clients.length} active calendars` })
                    ]
                  }),
                  ...clients.map((c) => {
                    const isActive = clientFilter === c.id;
                    return jsxs('button', {
                      type: 'button',
                      key: c.id,
                      className: `sc-client-tile ${isActive ? 'is-active' : ''}`,
                      onClick: () => setClientFilter(c.id),
                      children: [
                        isActive ? jsx('span', { className: 'sc-client-tile__dot' }) : null,
                        jsx('span', { className: 'sc-client-tile__name', children: c.name }),
                        jsx('span', { className: 'sc-client-tile__sub', children: c.branch || c.id })
                      ]
                    });
                  })
                ]
              })
            ]
          }),

          // Month Controls, View Switch & Social APIs Toolbar Card (Single Horizontal Line)
          jsx(Card, {
            className: 'sc-controls-card',
            children: jsxs('div', {
              className: 'sc-controls-bar',
              children: [
                jsxs('div', {
                  className: 'sc-nav-group',
                  children: [
                    jsx('button', { type: 'button', className: 'sc-icon-btn', title: 'Previous month', onClick: () => shiftMonth(-1), children: jsx(Icon, { name: 'chev-l' }) }),
                    jsxs('select', {
                      className: 'select',
                      style: { width: 'auto', minWidth: 96 },
                      value: selMonth,
                      onChange: (e) => setMonthKey(`${selYear}-${String(Number(e.target.value)).padStart(2, '0')}`),
                      children: MONTH_NAMES.map((mName, idx) => jsx('option', { key: idx + 1, value: idx + 1, children: mName }))
                    }),
                    jsxs('select', {
                      className: 'select',
                      style: { width: 'auto', minWidth: 68 },
                      value: selYear,
                      onChange: (e) => setMonthKey(`${e.target.value}-${String(selMonth).padStart(2, '0')}`),
                      children: yearOptions.map((y) => jsx('option', { key: y, value: y, children: y }))
                    }),
                    jsx('button', { type: 'button', className: 'sc-icon-btn', title: 'Next month', onClick: () => shiftMonth(1), children: jsx(Icon, { name: 'chev-r' }) }),
                    jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: jumpToToday, children: 'Today' }),
                    jsxs('select', {
                      className: 'select',
                      style: { width: 'auto', minWidth: 102 },
                      value: statusFilter,
                      onChange: (e) => setStatusFilter(e.target.value),
                      children: [
                        jsx('option', { value: 'ALL', children: 'All Statuses' }),
                        ...Object.keys(STATUS_TONE).map((s) => jsx('option', { key: s, value: s, children: s }))
                      ]
                    }),
                    jsx('span', { className: 'sc-divider-v', 'aria-hidden': 'true' }),
                    jsxs('div', {
                      className: 'sc-seg',
                      role: 'tablist',
                      children: [
                        jsxs('button', {
                          type: 'button',
                          role: 'tab',
                          'aria-selected': viewMode === 'calendar',
                          className: `sc-seg__btn ${viewMode === 'calendar' ? 'is-active' : ''}`,
                          onClick: () => setViewMode('calendar'),
                          children: [jsx(Icon, { name: 'calendar' }), 'Calendar']
                        }),
                        jsxs('button', {
                          type: 'button',
                          role: 'tab',
                          'aria-selected': viewMode === 'table',
                          className: `sc-seg__btn ${viewMode === 'table' ? 'is-active' : ''}`,
                          onClick: () => setViewMode('table'),
                          children: [jsx(Icon, { name: 'layers' }), 'Page View']
                        })
                      ]
                    })
                  ]
                }),
                jsxs('div', {
                  className: 'sc-right-group',
                  children: [
                    jsxs('div', {
                      className: 'sc-summary',
                      children: [
                        jsx('span', { className: 'sc-summary__dot' }),
                        jsxs('span', { children: [jsx('b', { style: { color: 'var(--ink)' }, children: posts.length }), ` posts`] }),
                        jsx('span', { className: 'sc-scope-badge sc-scope-badge--clip', title: activeClientLabel, children: activeClientLabel })
                      ]
                    }),
                    selectedIds.length
                      ? jsx('button', { type: 'button', className: 'btn btn--primary btn--sm', onClick: bulkApprove, children: `Approve (${selectedIds.length})` })
                      : null,
                    jsxs('button', {
                      type: 'button',
                      className: 'btn btn--ghost btn--sm',
                      onClick: () => openDrawer(jsx(SocialApisDrawer, { initialClientId: clientFilter !== 'ALL' ? clientFilter : '', onSaved: load })),
                      children: [jsx(Icon, { name: 'settings' }), ' Social APIs']
                    }),
                    jsxs('button', {
                      type: 'button',
                      className: 'btn btn--primary btn--sm',
                      onClick: () => openNewForDate(todayIso),
                      children: [jsx(Icon, { name: 'plus' }), ' Add Post for Today']
                    })
                  ]
                })
              ]
            })
          }),

          // Calendar View vs Page View
          viewMode === 'calendar'
            ? jsx(Card, {
                className: 'sc-cal-shell',
                children: jsx('div', {
                  className: 'sc-cal-scroll',
                  children: jsxs('div', {
                    className: 'sc-cal-grid',
                    children: [
                      ...WEEKDAYS.map((w) => jsx('div', { key: w, className: 'sc-dow', children: w })),
                      ...calendarCells.map((cell) => {
                        if (cell.empty) {
                          return jsx('div', { key: cell.key, className: 'sc-cell sc-cell--empty' });
                        }
                        const dayPosts = postsByDate.get(cell.dateStr) || [];
                        const isToday = cell.dateStr === todayIso;
                        return jsxs('div', {
                          key: cell.key,
                          className: `sc-cell ${isToday ? 'sc-cell--today' : ''}`,
                          children: [
                            jsxs('div', {
                              className: 'sc-cell__head',
                              children: [
                                jsx('span', { className: 'sc-day-num', children: cell.day }),
                                jsx('button', {
                                  type: 'button',
                                  className: 'sc-day-add',
                                  title: `Schedule post on ${cell.dateStr}`,
                                  onClick: () => openNewForDate(cell.dateStr),
                                  children: '+'
                                })
                              ]
                            }),
                            dayPosts.map((p) => {
                              const firstMedia = (p.media || [])[0];
                              const mKind = getMediaKind(firstMedia);
                              const thumbSrc = getMediaThumbUrl(firstMedia);
                              return jsxs('button', {
                                type: 'button',
                                key: p._id,
                                className: 'sc-post-tile',
                                onClick: () => openDrawer(jsx(SocialPostDrawer, { post: p, clients, onDone: load })),
                                children: [
                                  jsxs('div', {
                                    className: 'sc-post-thumb',
                                    children: [
                                      mKind === 'Image' && thumbSrc
                                        ? jsx('img', { src: thumbSrc, alt: p.title, loading: 'lazy' })
                                        : jsxs('div', {
                                            className: 'sc-post-thumb__fallback',
                                            children: [
                                              jsx(Icon, { name: mKind === 'Video' ? 'play' : 'globe' }),
                                              jsx('span', { children: (p.platforms || ['Social']).slice(0, 2).join(' · ') })
                                            ]
                                          }),
                                      jsx('span', { className: 'sc-media-badge', children: mKind !== 'none' ? mKind : 'Post' })
                                    ]
                                  }),
                                  jsx('div', { className: 'sc-post-title', children: p.caption || p.title }),
                                  jsxs('div', {
                                    className: 'sc-post-foot',
                                    children: [
                                      jsx(StatusPill, { tone: STATUS_TONE[p.status] || 'slate', children: p.status }),
                                      jsxs('span', {
                                        className: 'sc-post-time',
                                        children: [jsx(Icon, { name: 'clock' }), formatTime12(p.scheduledTime)]
                                      })
                                    ]
                                  })
                                ]
                              });
                            })
                          ]
                        });
                      })
                    ]
                  })
                })
              })
            : jsx(Card, {
                children: !posts.length
                  ? jsx(EmptyState, { icon: 'calendar', title: 'No scheduled posts', text: 'Click "Add Post for Today" to schedule a post for a client.' })
                  : jsx('div', {
                      className: 'table-wrap',
                      children: jsxs('table', {
                        className: 'table table--stack',
                        children: [
                          jsx('thead', {
                            children: jsxs('tr', {
                              children: [
                                jsx('th', { children: '' }),
                                jsx('th', { children: 'Date & Time' }),
                                jsx('th', { children: 'Client' }),
                                jsx('th', { children: 'Title' }),
                                jsx('th', { children: 'Platforms' }),
                                jsx('th', { children: 'Media' }),
                                jsx('th', { children: 'Status' }),
                                jsx('th', { children: 'Actions' })
                              ]
                            })
                          }),
                          jsx('tbody', {
                            children: posts.map((p) => {
                              const firstMedia = (p.media || [])[0];
                              const mKind = getMediaKind(firstMedia);
                              return jsxs('tr', {
                                key: p._id,
                                children: [
                                  jsx('td', {
                                    children: jsx('input', {
                                      type: 'checkbox',
                                      checked: selectedIds.includes(p._id),
                                      onChange: (e) => setSelectedIds((prev) => e.target.checked ? [...prev, p._id] : prev.filter((x) => x !== p._id))
                                    })
                                  }),
                                  jsx('td', { 'data-label': 'Date & Time', children: `${p.scheduledDate} · ${formatTime12(p.scheduledTime)}` }),
                                  jsx('td', { 'data-label': 'Client', children: p.clientName }),
                                  jsx('td', { 'data-label': 'Title', children: jsx('b', { children: p.title }) }),
                                  jsx('td', { 'data-label': 'Platforms', children: (p.platforms || []).join(', ') }),
                                  jsx('td', { 'data-label': 'Media', children: mKind !== 'none' ? mKind : 'Text' }),
                                  jsx('td', { 'data-label': 'Status', children: jsx(StatusPill, { tone: STATUS_TONE[p.status] || 'slate', children: p.status }) }),
                                  jsx('td', {
                                    'data-label': 'Actions',
                                    children: jsx('button', { type: 'button', className: 'btn btn--ghost btn--sm', onClick: () => openDrawer(jsx(SocialPostDrawer, { post: p, clients, onDone: load })), children: 'Manage' })
                                  })
                                ]
                              });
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
