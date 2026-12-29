import {
  useLiveSync,
  useBranch,
  BranchSelectField,
  apiReq,
  Ft as ReactHook,
  yt as jsxRt,
  D as toast,
  t as Avatar,
  vt as Icon,
  c as EmptyState,
  h as StatusPill,
  l as Field,
  R as updateStore
} from './ui-D4_WaMI9.js';

const R = ReactHook();
const { jsx, jsxs, Fragment } = jsxRt();

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🎉', '🔥', '👏', '👀', '🚀'];
const ALL_BR_RX = /^all(\s+branches)?$/i;

function _chatDP() {
  try {
    return window.__tlDisplayPrefs || JSON.parse(localStorage.getItem('tessly:display-prefs') || 'null') || {};
  } catch { return {}; }
}

function _chatLocale(lang) {
  if (lang === 'hi') return 'hi-IN';
  if (lang === 'ta') return 'ta-IN';
  return undefined;
}

function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dp = _chatDP();
  const opts = { hour: '2-digit', minute: '2-digit' };
  if (dp.timeFormat === '24h') opts.hour12 = false;
  else if (dp.timeFormat === '12h') opts.hour12 = true;
  if (dp.timezone) opts.timeZone = dp.timezone;
  try {
    return d.toLocaleTimeString(_chatLocale(dp.language), opts);
  } catch {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

function fmtDayLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dp = _chatDP();
  const loc = _chatLocale(dp.language) || [];
  const tzOpt = dp.timezone ? { timeZone: dp.timezone } : {};
  const todayKey = new Date().toLocaleDateString('en-CA', tzOpt);
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yestKey = yestDate.toLocaleDateString('en-CA', tzOpt);
  const targetKey = d.toLocaleDateString('en-CA', tzOpt);
  if (targetKey === todayKey) return 'Today';
  if (targetKey === yestKey) return 'Yesterday';
  if (dp.dateFormat === 'YYYY-MM-DD') return targetKey;
  if (dp.dateFormat === 'DD/MM/YYYY') {
    const [y, m, dd] = targetKey.split('-');
    return `${dd}/${m}/${y}`;
  }
  if (dp.dateFormat === 'MM/DD/YYYY') {
    const [y, m, dd] = targetKey.split('-');
    return `${m}/${dd}/${y}`;
  }
  try {
    return d.toLocaleDateString(loc, { day: '2-digit', month: 'short', year: 'numeric', ...tzOpt });
  } catch {
    return d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
  }
}

function TeammateMultiSelectField({ members = [], value = [], onChange, disabled = false }) {
  const btnRef = R.useRef(null);
  const [fbOpen, setFbOpen] = R.useState(false);

  const opts = R.useMemo(() => (
    (members || [])
      .filter((m) => m && !m.isSelf && m.hasLogin !== false)
      .map((m) => ({
        value: String(m.id || m._id || ''),
        label: m.name || m.username || 'Teammate',
        meta: [m.role, m.branch && !ALL_BR_RX.test(m.branch) ? m.branch : ''].filter(Boolean).join(' · ')
      }))
      .filter((o) => o.value)
  ), [members]);

  const selectedIds = R.useMemo(
    () => (Array.isArray(value) ? value.map(String).filter(Boolean) : []),
    [value]
  );
  const selectedOpts = R.useMemo(() => {
    const byId = new Map(opts.map((o) => [o.value, o]));
    return selectedIds.map((id) => byId.get(id)).filter(Boolean);
  }, [opts, selectedIds]);

  const removeOne = (idToRemove) => {
    if (disabled) return;
    onChange(selectedIds.filter((id) => id !== String(idToRemove)));
  };

  const toggleOne = (idToToggle) => {
    if (disabled) return;
    const s = String(idToToggle);
    if (selectedIds.includes(s)) onChange(selectedIds.filter((id) => id !== s));
    else onChange([...selectedIds, s]);
  };

  const openMenu = () => {
    if (disabled) return;
    if (typeof window.__tlOpenMultiItemDropdown === 'function' && btnRef.current) {
      setFbOpen(false);
      window.__tlOpenMultiItemDropdown({
        anchor: btnRef.current,
        options: opts,
        selected: selectedIds,
        searchable: true,
        placeholder: 'Select teammates',
        searchPlaceholder: 'Search teammates…',
        emptyText: opts.length ? 'No matching teammates' : 'No teammates available',
        disabled,
        onChange: (nextIds) => onChange(nextIds)
      });
      return;
    }
    setFbOpen((o) => !o);
  };

  R.useEffect(() => {
    if (!fbOpen || disabled || !btnRef.current) return undefined;
    const anchor = btnRef.current;
    const menu = document.createElement('div');
    menu.className = 'theme-dropdown tl-branch-ms__menu tc-multi-dd__menu';
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-multiselectable', 'true');
    menu.style.position = 'fixed';
    menu.style.zIndex = '2147483000';

    const listEl = document.createElement('div');
    listEl.className = 'tl-branch-ms__list';
    const selSet = new Set(selectedIds);
    opts.forEach((opt) => {
      const on = selSet.has(opt.value);
      const row = document.createElement('div');
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', on ? 'true' : 'false');
      row.className = `theme-dropdown-item tc-multi-dd__item${on ? ' is-selected' : ''}`;
      row.style.display = 'flex';
      row.style.alignItems = 'center';
      row.style.gap = '8px';
      const wrap = document.createElement('span');
      wrap.className = 'tc-multi-dd__text-wrap';
      wrap.style.display = 'flex';
      wrap.style.alignItems = 'baseline';
      wrap.style.justifyContent = 'space-between';
      wrap.style.gap = '10px';
      wrap.style.flex = '1';
      wrap.style.minWidth = '0';
      const lbl = document.createElement('span');
      lbl.className = 'theme-dropdown-text';
      lbl.textContent = opt.label;
      wrap.appendChild(lbl);
      if (opt.meta) {
        const meta = document.createElement('small');
        meta.className = 'tc-multi-dd__meta';
        meta.style.marginLeft = 'auto';
        meta.style.paddingLeft = '8px';
        meta.textContent = opt.meta;
        wrap.appendChild(meta);
      }
      row.appendChild(wrap);
      if (on) {
        const chk = document.createElement('span');
        chk.className = 'theme-dropdown-check';
        chk.textContent = '✓';
        row.appendChild(chk);
      }
      row.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        toggleOne(opt.value);
      });
      listEl.appendChild(row);
    });
    menu.appendChild(listEl);
    document.body.appendChild(menu);

    const place = () => {
      const r = anchor.getBoundingClientRect();
      const w = Math.min(Math.max(r.width, 240), window.innerWidth - 24);
      let left = r.left;
      if (left + w > window.innerWidth - 12) left = Math.max(12, window.innerWidth - w - 12);
      const below = window.innerHeight - r.bottom - 16;
      const above = r.top - 16;
      const openBelow = below >= 180 || below >= above;
      const maxH = Math.max(140, Math.min(280, openBelow ? below : above));
      menu.style.left = `${left}px`;
      menu.style.width = `${w}px`;
      menu.style.maxHeight = `${maxH}px`;
      menu.style.top = openBelow ? `${r.bottom + 4}px` : `${Math.max(12, r.top - 4 - Math.min(maxH, menu.scrollHeight))}px`;
    };
    place();
    const onDocDown = (ev) => {
      if (!menu.contains(ev.target) && !anchor.contains(ev.target)) setFbOpen(false);
    };
    const onScroll = (ev) => {
      if (ev.target && ev.target instanceof Node && menu.contains(ev.target)) return;
      setFbOpen(false);
    };
    const onKey = (ev) => { if (ev.key === 'Escape') setFbOpen(false); };
    document.addEventListener('mousedown', onDocDown, true);
    window.addEventListener('scroll', onScroll, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('mousedown', onDocDown, true);
      window.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', place);
      menu.remove();
    };
  }, [fbOpen, disabled, opts, selectedIds]);

  const primaryOpt = selectedOpts[0] || null;
  const extraCnt = selectedOpts.length > 1 ? selectedOpts.length - 1 : 0;

  return jsxs('div', {
    className: 'tc-member-pick',
    children: [
      jsx('span', { className: 'tc-member-pick__lbl', children: 'Invite teammates' }),
      jsxs('div', {
        className: 'tl-branch-ms tc-member-dd',
        'data-member-picker': 'dropdown',
        'data-member-ids': selectedIds.join(','),
        children: [
          jsx('input', { type: 'hidden', name: 'memberIds', value: selectedIds.join(',') }),
          jsx('button', {
            ref: btnRef,
            type: 'button',
            disabled,
            'aria-haspopup': 'listbox',
            'aria-label': 'Invite teammates',
            title: selectedOpts.map((o) => (o.meta ? `${o.label} (${o.meta})` : o.label)).join(', ') || 'Select teammates…',
            className: 'select tl-branch-ms__trigger',
            onClick: openMenu,
            children: jsxs('span', {
              className: 'tl-branch-ms__chips',
              children: [
                primaryOpt
                  ? jsxs('span', {
                      className: 'tl-branch-ms__chip',
                      title: primaryOpt.label,
                      children: [
                        jsx('span', { className: 'tl-branch-ms__chip-txt', children: primaryOpt.label }),
                        !disabled && jsx('span', {
                          role: 'button',
                          tabIndex: -1,
                          'aria-label': `Remove ${primaryOpt.label}`,
                          className: 'tl-branch-ms__chip-x',
                          onMouseDown: (ev) => { ev.preventDefault(); ev.stopPropagation(); },
                          onClick: (ev) => { ev.preventDefault(); ev.stopPropagation(); removeOne(primaryOpt.value); },
                          children: '×'
                        })
                      ]
                    })
                  : jsx('span', { className: 'tl-branch-ms__ph', children: 'Select teammates…' }),
                extraCnt > 0 ? jsx('span', { className: 'tl-branch-ms__count', children: `+${extraCnt}` }) : null
              ]
            })
          })
        ]
      })
    ]
  });
}

function dayKey(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function isImageUrl(url, ct) {
  return String(ct || '').startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(String(url || ''));
}

function renderMessageText(text) {
  const str = String(text || '');
  if (!str) return null;
  const parts = str.split(/(@[A-Za-z0-9_.-]+(?:\s+[A-Za-z0-9_.-]+)?)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('@') && part.length > 1) {
      return jsx('span', { className: 'tc-mention', children: part }, `m-${idx}`);
    }
    return jsx(Fragment, { children: part }, `t-${idx}`);
  });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export default function TeamChatPage() {
  const { activeBranch } = useBranch();
  const branchParam = activeBranch && !ALL_BR_RX.test(activeBranch) ? activeBranch : '';

  const [me, setMe] = R.useState({ id: '', name: 'User', role: 'Staff', branch: 'All Branches' });
  const [channels, setChannels] = R.useState([]);
  const [members, setMembers] = R.useState([]);
  const [activeId, setActiveId] = R.useState('');
  const [messages, setMessages] = R.useState([]);
  const [loadingList, setLoadingList] = R.useState(true);
  const [loadingMsgs, setLoadingMsgs] = R.useState(false);

  const [railQuery, setRailQuery] = R.useState('');
  const [railFilter, setRailFilter] = R.useState('all');
  const [msgSearch, setMsgSearch] = R.useState('');
  const [composerText, setComposerText] = R.useState('');
  const [attachments, setAttachments] = R.useState([]);
  const [uploading, setUploading] = R.useState(false);
  const [sending, setSending] = R.useState(false);
  const [replyTo, setReplyTo] = R.useState(null);
  const [editingMsg, setEditingMsg] = R.useState(null);

  const [showEmojiPicker, setShowEmojiPicker] = R.useState(false);
  const [mentionFilter, setMentionFilter] = R.useState(null);
  const [mentionIdx, setMentionIdx] = R.useState(0);
  const [showJumpBottom, setShowJumpBottom] = R.useState(false);
  const [mobileView, setMobileView] = R.useState('list');

  const [channelModal, setChannelModal] = R.useState(null);
  const [dmModalOpen, setDmModalOpen] = R.useState(false);
  const [infoModalOpen, setInfoModalOpen] = R.useState(false);
  const [editTopicText, setEditTopicText] = R.useState('');
  const [savingChannel, setSavingChannel] = R.useState(false);

  const feedRef = R.useRef(null);
  const composerRef = R.useRef(null);
  const fileInputRef = R.useRef(null);
  const activeIdRef = R.useRef('');
  activeIdRef.current = activeId;

  R.useLayoutEffect(() => {
    window.__pageTitle = 'Team Chat';
    window.dispatchEvent(new CustomEvent('tessly:pagetitle', { detail: 'Team Chat' }));
    return () => {
      if (window.__pageTitle === 'Team Chat') {
        window.__pageTitle = '';
        window.dispatchEvent(new CustomEvent('tessly:pagetitle', { detail: '' }));
      }
    };
  }, []);

  const syncUnreadStore = R.useCallback((list) => {
    const total = (list || []).reduce((acc, c) => acc + (Number(c.unreadCount) || 0), 0);
    try {
      updateStore((st) => {
        st.teamChatUnread = total;
      });
    } catch {}
  }, []);

  const loadBootstrap = R.useCallback(async (keepActive = true) => {
    try {
      const qs = branchParam ? `?branch=${encodeURIComponent(branchParam)}` : '';
      const res = await apiReq(`/api/team-chat/bootstrap${qs}`);
      const d = res?.data || {};
      if (d.me) setMe(d.me);
      const list = Array.isArray(d.channels) ? d.channels : [];
      setChannels(list);
      setMembers(Array.isArray(d.members) ? d.members : []);
      syncUnreadStore(list);

      setActiveId((prev) => {
        if (keepActive && prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id || '';
      });
    } catch (err) {
      toast(err?.message || 'Failed to load Team Chat', { icon: 'x' });
    } finally {
      setLoadingList(false);
    }
  }, [branchParam, syncUnreadStore]);

  const loadMessages = R.useCallback(async (cid, q = '', shouldScrollBottom = false) => {
    if (!cid) {
      setMessages([]);
      return;
    }
    setLoadingMsgs(true);
    try {
      const params = new URLSearchParams();
      if (q && q.trim()) params.set('q', q.trim());
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await apiReq(`/api/team-chat/channels/${encodeURIComponent(cid)}/messages${qs}`);
      const rows = Array.isArray(res?.data) ? res.data : [];
      setMessages(rows);
      setChannels((prev) => {
        const next = prev.map((c) => (c.id === cid ? { ...c, unreadCount: 0 } : c));
        syncUnreadStore(next);
        return next;
      });
      if (shouldScrollBottom) {
        requestAnimationFrame(() => {
          const el = feedRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        });
      }
    } catch (err) {
      toast(err?.message || 'Failed to load messages', { icon: 'x' });
    } finally {
      setLoadingMsgs(false);
    }
  }, [syncUnreadStore]);

  R.useEffect(() => {
    loadBootstrap(true);
  }, [loadBootstrap]);

  R.useEffect(() => {
    if (activeId) {
      loadMessages(activeId, msgSearch, true);
    } else {
      setMessages([]);
    }
  }, [activeId, msgSearch, loadMessages]);

  useLiveSync(() => {
    loadBootstrap(true);
    if (activeIdRef.current) {
      loadMessages(activeIdRef.current, msgSearch, false);
    }
  }, ['team-chat', 'auth', 'logins', 'branches']);

  const activeChannel = R.useMemo(
    () => channels.find((c) => c.id === activeId) || null,
    [channels, activeId]
  );

  const filteredChannels = R.useMemo(() => {
    if (railFilter === 'direct') return [];
    const q = railQuery.trim().toLowerCase();
    return channels.filter((c) => (
      c.type !== 'dm'
      && (railFilter !== 'unread' || (c.unreadCount || 0) > 0)
      && (!q || c.name.toLowerCase().includes(q) || (c.topic || '').toLowerCase().includes(q))
    ));
  }, [channels, railQuery, railFilter]);

  const filteredDms = R.useMemo(() => {
    if (railFilter === 'channels') return [];
    const q = railQuery.trim().toLowerCase();
    return channels.filter((c) => (
      c.type === 'dm'
      && (railFilter !== 'unread' || (c.unreadCount || 0) > 0)
      && (!q || c.name.toLowerCase().includes(q) || (c.peer?.role || '').toLowerCase().includes(q))
    ));
  }, [channels, railQuery, railFilter]);

  const filteredTeammates = R.useMemo(() => {
    const q = railQuery.trim().toLowerCase();
    if (railFilter === 'channels' || railFilter === 'unread') return [];
    if (railFilter === 'all' && !q) return [];
    const dmPeerIds = new Set(filteredDms.map((d) => d.peer?.id).filter(Boolean).map(String));
    return (members || []).filter((m) => (
      m
      && !m.isSelf
      && !dmPeerIds.has(String(m.id))
      && (!q || String(m.name || '').toLowerCase().includes(q) || String(m.role || '').toLowerCase().includes(q) || String(m.branch || '').toLowerCase().includes(q))
    ));
  }, [members, filteredDms, railQuery, railFilter]);

  const mentionCandidates = R.useMemo(() => {
    if (mentionFilter === null) return [];
    const q = mentionFilter.toLowerCase();
    return members
      .filter((m) => !q || m.name.toLowerCase().includes(q) || (m.username || '').toLowerCase().includes(q))
      .slice(0, 6);
  }, [members, mentionFilter]);

  const selectConversation = (cid) => {
    setActiveId(cid);
    setMsgSearch('');
    setReplyTo(null);
    setEditingMsg(null);
    setMobileView('chat');
  };

  const handleOpenDm = async (targetUserId) => {
    try {
      const res = await apiReq('/api/team-chat/dm', {
        method: 'POST',
        body: JSON.stringify({ targetUserId })
      });
      const dm = res?.data;
      if (!dm) return;
      setChannels((prev) => {
        const exists = prev.some((c) => c.id === dm.id);
        return exists ? prev.map((c) => (c.id === dm.id ? dm : c)) : [dm, ...prev];
      });
      setDmModalOpen(false);
      selectConversation(dm.id);
    } catch (err) {
      toast(err?.message || 'Unable to start direct message', { icon: 'x' });
    }
  };

  const handleCreateChannel = async (ev) => {
    ev.preventDefault();
    if (!channelModal || savingChannel) return;
    const name = String(channelModal.name || '').trim().replace(/^#+/, '');
    if (name.length < 2) {
      toast('Channel name must be at least 2 characters', { icon: 'x' });
      return;
    }
    setSavingChannel(true);
    try {
      const res = await apiReq('/api/team-chat/channels', {
        method: 'POST',
        body: JSON.stringify({
          name,
          type: channelModal.type || 'channel',
          topic: channelModal.topic || '',
          branch: channelModal.branch || 'All Branches',
          memberIds: channelModal.memberIds || []
        })
      });
      const created = res?.data;
      setChannelModal(null);
      if (created) {
        setChannels((prev) => [created, ...prev]);
        selectConversation(created.id);
        toast(`Created #${created.name}`, { icon: 'check' });
      }
    } catch (err) {
      toast(err?.message || 'Failed to create channel', { icon: 'x' });
    } finally {
      setSavingChannel(false);
    }
  };

  const handleSaveTopic = async (ev) => {
    ev.preventDefault();
    if (!activeChannel) return;
    try {
      const res = await apiReq(`/api/team-chat/channels/${encodeURIComponent(activeChannel.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ topic: editTopicText })
      });
      if (res?.data) {
        setChannels((prev) => prev.map((c) => (c.id === activeChannel.id ? res.data : c)));
        toast('Channel updated', { icon: 'check' });
      }
      setInfoModalOpen(false);
    } catch (err) {
      toast(err?.message || 'Failed to update channel', { icon: 'x' });
    }
  };

  const handleDeleteChannel = async () => {
    if (!activeChannel || activeChannel.isDefault) return;
    const ok = window.themedConfirm
      ? await window.themedConfirm(`Delete channel #${activeChannel.name} and all its messages?`)
      : window.confirm(`Delete #${activeChannel.name}?`);
    if (!ok) return;
    try {
      await apiReq(`/api/team-chat/channels/${encodeURIComponent(activeChannel.id)}`, { method: 'DELETE' });
      setInfoModalOpen(false);
      toast(`Deleted #${activeChannel.name}`, { icon: 'check' });
      await loadBootstrap(false);
    } catch (err) {
      toast(err?.message || 'Failed to delete channel', { icon: 'x' });
    }
  };

  const handleUploadFiles = async (ev) => {
    const files = Array.from(ev.target.files || []);
    ev.target.value = '';
    if (!files.length) return;
    setUploading(true);
    try {
      const uploaded = [];
      for (const file of files.slice(0, 5)) {
        const b64 = await fileToBase64(file);
        const res = await apiReq('/api/uploads', {
          method: 'POST',
          body: JSON.stringify({
            filename: file.name,
            contentType: file.type || 'application/octet-stream',
            data: b64
          })
        });
        if (res?.url) {
          uploaded.push({
            name: file.name,
            url: res.url,
            contentType: res.contentType || file.type || '',
            size: file.size || 0
          });
        }
      }
      if (uploaded.length) setAttachments((prev) => [...prev, ...uploaded].slice(0, 5));
    } catch (err) {
      toast(err?.message || 'File upload failed', { icon: 'x' });
    } finally {
      setUploading(false);
    }
  };

  const applyMention = (member) => {
    const val = composerText;
    const atPos = val.lastIndexOf('@');
    if (atPos >= 0) {
      const prefix = val.slice(0, atPos);
      setComposerText(`${prefix}@${member.name} `);
    } else {
      setComposerText(`${val}@${member.name} `);
    }
    setMentionFilter(null);
    setMentionIdx(0);
    composerRef.current?.focus();
  };

  const handleComposerChange = (ev) => {
    const val = ev.target.value;
    setComposerText(val);
    const match = /(?:^|\s)@([A-Za-z0-9_.\s]{0,20})$/.exec(val);
    if (match) {
      setMentionFilter(match[1].trim());
      setMentionIdx(0);
    } else {
      setMentionFilter(null);
    }
  };

  const handleSend = async (ev) => {
    if (ev) ev.preventDefault();
    if (!activeChannel || sending || uploading) return;
    const trimmed = composerText.trim();
    if (!trimmed && !attachments.length) return;

    setSending(true);
    try {
      if (editingMsg) {
        const res = await apiReq(`/api/team-chat/messages/${encodeURIComponent(editingMsg.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ text: trimmed })
        });
        if (res?.data) {
          setMessages((prev) => prev.map((m) => (m.id === editingMsg.id ? res.data : m)));
        }
        setEditingMsg(null);
        setComposerText('');
      } else {
        const res = await apiReq(`/api/team-chat/channels/${encodeURIComponent(activeChannel.id)}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            text: trimmed,
            attachments,
            replyToId: replyTo?.id || ''
          })
        });
        if (res?.data) {
          setMessages((prev) => [...prev, res.data]);
          const preview = res.data.text || (attachments[0]?.name ? `📎 ${attachments[0].name}` : '');
          setChannels((prev) =>
            prev.map((c) =>
              c.id === activeChannel.id
                ? { ...c, lastMessageText: preview, lastMessageBy: me.name, lastMessageAt: res.data.createdAt, unreadCount: 0 }
                : c
            )
          );
        }
        setComposerText('');
        setAttachments([]);
        setReplyTo(null);
        setMentionFilter(null);
        requestAnimationFrame(() => {
          const el = feedRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        });
      }
    } catch (err) {
      toast(err?.message || 'Failed to send message', { icon: 'x' });
    } finally {
      setSending(false);
    }
  };

  const handleComposerKeyDown = (ev) => {
    if (mentionFilter !== null && mentionCandidates.length > 0) {
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        setMentionIdx((i) => (i + 1) % mentionCandidates.length);
        return;
      }
      if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        setMentionIdx((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
        return;
      }
      if (ev.key === 'Enter' || ev.key === 'Tab') {
        ev.preventDefault();
        applyMention(mentionCandidates[mentionIdx] || mentionCandidates[0]);
        return;
      }
      if (ev.key === 'Escape') {
        setMentionFilter(null);
        return;
      }
    }
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      if (ev.isComposing || ev.keyCode === 229) return;
      handleSend();
    }
  };

  const handleReact = async (msgId, emoji) => {
    try {
      const res = await apiReq(`/api/team-chat/messages/${encodeURIComponent(msgId)}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji })
      });
      if (res?.data) {
        setMessages((prev) => prev.map((m) => (m.id === msgId ? res.data : m)));
      }
    } catch (err) {
      toast(err?.message || 'Failed to react', { icon: 'x' });
    }
  };

  const handleDeleteMessage = async (msg) => {
    const ok = window.themedConfirm
      ? await window.themedConfirm('Delete this message from the conversation?')
      : window.confirm('Delete this message?');
    if (!ok) return;
    try {
      await apiReq(`/api/team-chat/messages/${encodeURIComponent(msg.id)}`, { method: 'DELETE' });
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    } catch (err) {
      toast(err?.message || 'Failed to delete message', { icon: 'x' });
    }
  };

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpBottom(distFromBottom > 120);
  };

  let lastDay = '';

  return jsxs('div', {
    className: `page tc-page${mobileView === 'chat' ? ' tc--open' : ''}`,
    children: [
      jsxs('div', {
        className: 'tc-grid',
        children: [
          jsxs('aside', {
            className: 'card card--flush tc-rail',
            'aria-label': 'Team Chat channels and direct messages',
            children: [
              jsxs('div', {
                className: 'tc-rail__head',
                children: [
                  jsxs('div', {
                    className: 'tc-rail__title-row',
                    children: [
                      jsxs('div', {
                        className: 'tc-rail__brand',
                        children: [
                          jsx('h2', { className: 'tc-rail__title', children: 'Workspace' }),
                          jsx('span', { className: 'tc-rail__pill', children: `${channels.length}` })
                        ]
                      }),
                      jsx('button', {
                        type: 'button',
                        className: 'btn btn--primary btn--sm tc-new-ch-btn',
                        title: 'Create channel',
                        onClick: () => setChannelModal({ name: '', type: 'channel', topic: '', branch: '', memberIds: [] }),
                        children: '+ Channel'
                      })
                    ]
                  }),
                  jsxs('search', {
                    className: 'tc-rail__search',
                    children: [
                      jsx(Icon, { name: 'search' }),
                      jsx('input', {
                        type: 'search',
                        className: 'tc-rail__input',
                        value: railQuery,
                        onChange: (e) => setRailQuery(e.target.value),
                        placeholder: 'Search channels & people…',
                        'aria-label': 'Search channels and people'
                      }),
                      railQuery
                        ? jsx('button', {
                            type: 'button',
                            className: 'tc-rail__clear',
                            'aria-label': 'Clear search filter',
                            onClick: () => setRailQuery(''),
                            children: jsx(Icon, { name: 'x' })
                          })
                        : null
                    ]
                  }),
                  jsx('div', {
                    className: 'tc-filters',
                    role: 'group',
                    'aria-label': 'Filter conversations',
                    children: [
                      ['all', 'All'],
                      ['unread', 'Unread'],
                      ['channels', 'Channels'],
                      ['direct', 'Direct']
                    ].map(([fk, fl]) =>
                      jsx('button', {
                        type: 'button',
                        className: `chip${railFilter === fk ? ' is-on' : ''}`,
                        'aria-pressed': railFilter === fk,
                        onClick: () => setRailFilter(fk),
                        children: fl
                      }, fk)
                    )
                  })
                ]
              }),
              jsxs('div', {
                className: 'tc-rail__scroll',
                children: [
                  railFilter === 'unread' && !filteredChannels.length && !filteredDms.length
                    ? jsx(EmptyState, {
                        icon: 'inbox',
                        title: railQuery ? `Nothing matches “${railQuery}”` : 'No unread messages',
                        text: 'You’re all caught up.'
                      })
                    : null,
                  railFilter === 'all' && railQuery.trim() && !filteredChannels.length && !filteredDms.length && !filteredTeammates.length
                    ? jsx(EmptyState, {
                        icon: 'inbox',
                        title: `Nothing matches “${railQuery}”`,
                        text: 'Try another filter.'
                      })
                    : null,
                  (railFilter === 'all' || railFilter === 'channels' || (railFilter === 'unread' && filteredChannels.length > 0))
                    ? jsxs('div', {
                        className: 'tc-group',
                        children: [
                          jsxs('div', {
                            className: 'tc-group__head',
                            children: [
                              jsxs('span', {
                                className: 'tc-group__label',
                                children: ['Channels', jsx('span', { className: 'tc-group__count', children: filteredChannels.length })]
                              })
                            ]
                          }),
                          loadingList
                            ? jsx('div', { className: 'tc-empty-hint', children: 'Loading channels…' })
                            : !filteredChannels.length
                              ? jsx('div', { className: 'tc-empty-hint', children: 'No channels match' })
                              : jsx('ul', {
                                  className: 'tc-list',
                                  children: filteredChannels.map((ch) =>
                                    jsx('li', {
                                      children: jsxs('button', {
                                        type: 'button',
                                        className: `tc-item${ch.id === activeId ? ' is-on' : ''}${ch.unreadCount > 0 ? ' is-unread' : ''}`,
                                        'data-channel-slug': ch.slug,
                                        'aria-current': ch.id === activeId ? 'true' : undefined,
                                        onClick: () => selectConversation(ch.id),
                                        children: [
                                          jsx('span', {
                                            className: 'tc-item__glyph',
                                            children: ch.type === 'private' ? jsx(Icon, { name: 'lock' }) : jsx('span', { children: '#' })
                                          }),
                                          jsxs('span', {
                                            className: 'tc-item__main',
                                            children: [
                                              jsxs('span', {
                                                className: 'tc-item__top',
                                                children: [
                                                  jsx('b', { className: 'ellipsis', children: ch.name }),
                                                  ch.branch && !ALL_BR_RX.test(ch.branch)
                                                    ? jsx('small', { className: 'tc-item__br', children: ch.branch })
                                                    : null
                                                ]
                                              }),
                                              ch.lastMessageText
                                                ? jsx('small', { className: 'tc-item__prev ellipsis', children: `${ch.lastMessageBy ? `${ch.lastMessageBy}: ` : ''}${ch.lastMessageText}` })
                                                : jsx('small', { className: 'tc-item__prev ellipsis', children: ch.topic || 'Start a team thread' })
                                            ]
                                          }),
                                          ch.unreadCount > 0 ? jsx('span', { className: 'badge tc-unread', children: ch.unreadCount }) : null
                                        ]
                                      })
                                    }, ch.id)
                                  )
                                })
                        ]
                      })
                    : null,
                  (railFilter === 'all' || railFilter === 'direct' || (railFilter === 'unread' && filteredDms.length > 0))
                    ? jsxs('div', {
                        className: 'tc-group',
                        children: [
                          jsxs('div', {
                            className: 'tc-group__head',
                            children: [
                              jsxs('span', {
                                className: 'tc-group__label',
                                children: ['Direct Messages', jsx('span', { className: 'tc-group__count', children: filteredDms.length })]
                              })
                            ]
                          }),
                          filteredDms.length > 0
                            ? jsx('ul', {
                                className: 'tc-list',
                                children: filteredDms.map((dm) =>
                                  jsx('li', {
                                    children: jsxs('button', {
                                      type: 'button',
                                      className: `tc-item${dm.id === activeId ? ' is-on' : ''}${dm.unreadCount > 0 ? ' is-unread' : ''}`,
                                      'data-dm-id': dm.id,
                                      'aria-current': dm.id === activeId ? 'true' : undefined,
                                      onClick: () => selectConversation(dm.id),
                                      children: [
                                        jsx(Avatar, { name: dm.name, size: 32, status: 'online' }),
                                        jsxs('span', {
                                          className: 'tc-item__main',
                                          children: [
                                            jsxs('span', {
                                              className: 'tc-item__top',
                                              children: [
                                                jsx('b', { className: 'ellipsis', children: dm.name }),
                                                dm.peer?.role
                                                  ? jsx('small', { className: 'tc-item__role', children: dm.peer.role })
                                                  : null
                                              ]
                                            }),
                                            jsx('small', { className: 'tc-item__prev ellipsis', children: dm.lastMessageText || 'Direct message' })
                                          ]
                                        }),
                                        dm.unreadCount > 0 ? jsx('span', { className: 'badge tc-unread', children: dm.unreadCount }) : null
                                      ]
                                    })
                                  }, dm.id)
                                )
                              })
                            : jsx('div', {
                                className: 'tc-empty-hint',
                                children: 'No active DMs yet — click + to chat 1-on-1.'
                              })
                        ]
                      })
                    : null,
                  filteredTeammates.length > 0
                    ? jsxs('div', {
                        className: 'tc-group',
                        children: [
                          jsxs('div', {
                            className: 'tc-group__head',
                            children: [
                              jsxs('span', {
                                className: 'tc-group__label',
                                children: ['Employees', jsx('span', { className: 'tc-group__count', children: filteredTeammates.length })]
                              })
                            ]
                          }),
                          jsx('ul', {
                            className: 'tc-list',
                            children: filteredTeammates.map((m) => {
                              const canChat = m.hasLogin !== false;
                              return jsx('li', {
                                children: jsxs('button', {
                                  type: 'button',
                                  className: `tc-item${canChat ? '' : ' is-no-login'}`,
                                  disabled: !canChat,
                                  title: canChat ? `Message ${m.name}` : 'No portal login yet — set Login password in Employees to chat',
                                  onClick: () => { if (canChat) handleOpenDm(m.id); },
                                  children: [
                                    jsx(Avatar, { name: m.name, size: 32, status: canChat ? 'online' : 'offline' }),
                                    jsxs('span', {
                                      className: 'tc-item__main',
                                      children: [
                                        jsxs('span', {
                                          className: 'tc-item__top',
                                          children: [
                                            jsx('b', { className: 'ellipsis', children: m.name }),
                                            canChat
                                              ? jsx('small', { className: 'tc-item__role', children: m.role })
                                              : jsx('small', { className: 'tc-dm-row__badge', children: 'No login' })
                                          ]
                                        }),
                                        jsx('small', { className: 'tc-item__prev ellipsis', children: `${m.role} · ${m.branch}` })
                                      ]
                                    })
                                  ]
                                })
                              }, m.id);
                            })
                          })
                        ]
                      })
                    : null
                ]
              }),
              jsxs('div', {
                className: 'tc-rail__foot',
                children: [
                  jsxs('span', {
                    className: 'tc-rail__presence',
                    children: [
                      jsx('i', { className: 'tc-rail__dot', 'aria-hidden': 'true' }),
                      `${members.length} teammate${members.length === 1 ? '' : 's'}`
                    ]
                  }),
                  jsx('button', {
                    type: 'button',
                    className: 'btn btn--ghost btn--sm tc-rail__dm-btn',
                    onClick: () => setDmModalOpen(true),
                    children: '+ Message'
                  })
                ]
              })
            ]
          }),
          activeChannel
            ? jsxs('section', {
                className: 'card card--flush tc-main',
                'aria-label': `Conversation ${activeChannel.name}`,
                children: [
                  jsxs('header', {
                    className: 'tc-head',
                    children: [
                      jsx('button', {
                        type: 'button',
                        className: 'ibtn ibtn--sm ibtn--bare tc-back',
                        'aria-label': 'Back to conversations',
                        onClick: () => setMobileView('list'),
                        children: jsx(Icon, { name: 'arrow-l' })
                      }),
                      activeChannel.type === 'dm'
                        ? jsx(Avatar, { name: activeChannel.name, size: 36, status: 'online' })
                        : jsx('span', {
                            className: 'tc-head__badge',
                            children: activeChannel.type === 'private' ? jsx(Icon, { name: 'lock' }) : '#'
                          }),
                      jsxs('div', {
                        className: 'tc-head__info',
                        children: [
                          jsxs('div', {
                            className: 'tc-head__title',
                            children: [
                              jsx('h2', { children: activeChannel.type === 'dm' ? activeChannel.name : `#${activeChannel.name}` }),
                              activeChannel.type !== 'dm'
                                ? jsx(StatusPill, { kind: activeChannel.branch && !ALL_BR_RX.test(activeChannel.branch) ? 'cobalt' : 'slate', children: activeChannel.branch || 'All Branches' })
                                : jsx(StatusPill, { kind: 'slate', children: activeChannel.peer?.role || 'Teammate' })
                            ]
                          }),
                          jsx('p', {
                            className: 'tc-head__sub ellipsis',
                            children: activeChannel.type === 'dm'
                              ? `${activeChannel.peer?.branch || 'Team member'}`
                              : (activeChannel.topic || 'Internal team channel')
                          })
                        ]
                      }),
                      jsxs('div', {
                        className: 'tc-head__tools',
                        children: [
                          jsxs('div', {
                            className: 'tc-msg-search',
                            children: [
                              jsx(Icon, { name: 'search' }),
                              jsx('input', {
                                type: 'search',
                                value: msgSearch,
                                onChange: (e) => setMsgSearch(e.target.value),
                                placeholder: 'Search messages…',
                                'aria-label': 'Search messages in channel'
                              })
                            ]
                          }),
                          activeChannel.type !== 'dm'
                            ? jsx('button', {
                                type: 'button',
                                className: 'btn btn--sm btn--ghost tc-info-btn',
                                onClick: () => {
                                  setEditTopicText(activeChannel.topic || '');
                                  setInfoModalOpen(true);
                                },
                                children: 'Settings'
                              })
                            : null
                        ]
                      })
                    ]
                  }),
                  jsxs('div', {
                    className: 'tc-feed-wrap',
                    children: [
                      jsxs('div', {
                        className: 'tc-msgs',
                        ref: feedRef,
                        onScroll: handleFeedScroll,
                        'aria-live': 'polite',
                        children: [
                          loadingMsgs && !messages.length
                            ? jsx('p', { className: 'tc-center-note', children: 'Loading messages…' })
                            : !messages.length
                              ? jsx(EmptyState, {
                                  icon: 'chat',
                                  title: msgSearch ? `No messages matching "${msgSearch}"` : `Welcome to ${activeChannel.type === 'dm' ? activeChannel.name : `#${activeChannel.name}`}`,
                                  text: msgSearch ? 'Clear the search filter to see the full thread.' : 'Send a message, @mention a teammate, or share a file to start collaborating.'
                                })
                              : messages.map((m) => {
                                  const dk = dayKey(m.createdAt);
                                  const showDay = dk !== lastDay;
                                  lastDay = dk;
                                  const isMine = String(m.senderId) === String(me.id);
                                  return jsxs(Fragment, {
                                    children: [
                                      showDay
                                        ? jsx('div', { className: 'tc-day', children: jsx('span', { children: fmtDayLabel(m.createdAt) }) }, `d-${dk}`)
                                        : null,
                                      jsxs('article', {
                                        className: `tc-msg${isMine ? ' is-mine' : ''}`,
                                        'data-msg-id': m.id,
                                        children: [
                                          jsx(Avatar, { name: m.senderName, size: 34 }),
                                          jsxs('div', {
                                            className: 'tc-msg__body',
                                            children: [
                                              jsxs('div', {
                                                className: 'tc-msg__meta',
                                                children: [
                                                  jsx('strong', { children: m.senderName }),
                                                  m.senderRole ? jsx('span', { className: 'tc-msg__role', children: m.senderRole }) : null,
                                                  jsx('time', { children: fmtTime(m.createdAt) }),
                                                  m.editedAt ? jsx('span', { className: 'tc-msg__edited', children: '(edited)' }) : null
                                                ]
                                              }),
                                              m.replyTo
                                                ? jsxs('div', {
                                                    className: 'tc-quote',
                                                    children: [
                                                      jsx('strong', { children: m.replyTo.senderName }),
                                                      jsx('span', { children: m.replyTo.text })
                                                    ]
                                                  })
                                                : null,
                                              m.text
                                                ? jsx('p', { className: 'tc-msg__text', children: renderMessageText(m.text) })
                                                : null,
                                              m.attachments && m.attachments.length > 0
                                                ? jsx('div', {
                                                    className: 'tc-atts',
                                                    children: m.attachments.map((att, ai) =>
                                                      isImageUrl(att.url, att.contentType)
                                                        ? jsx('a', {
                                                            href: att.url,
                                                            target: '_blank',
                                                            rel: 'noreferrer',
                                                            className: 'tc-att-img',
                                                            children: jsx('img', { src: att.url, alt: att.name })
                                                          }, ai)
                                                        : jsxs('a', {
                                                            href: att.url,
                                                            target: '_blank',
                                                            rel: 'noreferrer',
                                                            className: 'tc-att-file',
                                                            children: [jsx('span', { children: '📎' }), jsx('span', { children: att.name })]
                                                          }, ai)
                                                    )
                                                  })
                                                : null,
                                              m.reactions && m.reactions.length > 0
                                                ? jsx('div', {
                                                    className: 'tc-reacts',
                                                    children: m.reactions.map((rc) => {
                                                      const active = (rc.userIds || []).includes(me.id);
                                                      return jsxs('button', {
                                                        type: 'button',
                                                        className: `tc-react-pill${active ? ' is-me' : ''}`,
                                                        onClick: () => handleReact(m.id, rc.emoji),
                                                        children: [jsx('span', { children: rc.emoji }), jsx('b', { children: (rc.userIds || []).length })]
                                                      }, rc.emoji);
                                                    })
                                                  })
                                                : null
                                            ]
                                          }),
                                          jsxs('div', {
                                            className: 'tc-msg__actions',
                                            children: [
                                              QUICK_EMOJIS.slice(0, 4).map((em) =>
                                                jsx('button', {
                                                  type: 'button',
                                                  className: 'tc-act-btn',
                                                  title: `React ${em}`,
                                                  onClick: () => handleReact(m.id, em),
                                                  children: em
                                                }, em)
                                              ),
                                              jsx('button', {
                                                type: 'button',
                                                className: 'tc-act-btn',
                                                title: 'Reply',
                                                onClick: () => {
                                                  setReplyTo({ id: m.id, senderName: m.senderName, text: m.text || 'Attachment' });
                                                  composerRef.current?.focus();
                                                },
                                                children: '↩'
                                              }),
                                              isMine
                                                ? jsx('button', {
                                                    type: 'button',
                                                    className: 'tc-act-btn',
                                                    title: 'Edit message',
                                                    onClick: () => {
                                                      setEditingMsg(m);
                                                      setComposerText(m.text || '');
                                                      composerRef.current?.focus();
                                                    },
                                                    children: '✎'
                                                  })
                                                : null,
                                              (isMine || me.role === 'Admin')
                                                ? jsx('button', {
                                                    type: 'button',
                                                    className: 'tc-act-btn is-del',
                                                    title: 'Delete message',
                                                    onClick: () => handleDeleteMessage(m),
                                                    children: '×'
                                                  })
                                                : null
                                            ]
                                          })
                                        ]
                                      }, m.id)
                                    ]
                                  }, m.id);
                                })
                        ]
                      }),
                      showJumpBottom
                        ? jsx('button', {
                            type: 'button',
                            className: 'tc-jump-btn',
                            onClick: () => {
                              const el = feedRef.current;
                              if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
                            },
                            children: '↓ Jump to latest'
                          })
                        : null
                    ]
                  }),
                  jsxs('form', {
                    className: 'tc-compose',
                    onSubmit: handleSend,
                    children: [
                      replyTo
                        ? jsxs('div', {
                            className: 'tc-banner',
                            children: [
                              jsxs('span', { children: ['Replying to ', jsx('b', { children: replyTo.senderName }), `: ${replyTo.text}`] }),
                              jsx('button', { type: 'button', className: 'tc-banner__x', onClick: () => setReplyTo(null), children: '×' })
                            ]
                          })
                        : null,
                      editingMsg
                        ? jsxs('div', {
                            className: 'tc-banner',
                            children: [
                              jsx('span', { children: 'Editing your message' }),
                              jsx('button', {
                                type: 'button',
                                className: 'tc-banner__x',
                                onClick: () => {
                                  setEditingMsg(null);
                                  setComposerText('');
                                },
                                children: 'Cancel'
                              })
                            ]
                          })
                        : null,
                      attachments.length > 0
                        ? jsx('div', {
                            className: 'tc-draft-atts',
                            children: attachments.map((att, idx) =>
                              jsxs('span', {
                                className: 'tc-draft-chip',
                                children: [
                                  `📎 ${att.name}`,
                                  jsx('button', {
                                    type: 'button',
                                    className: 'tc-banner__x',
                                    onClick: () => setAttachments((p) => p.filter((_, i) => i !== idx)),
                                    children: '×'
                                  })
                                ]
                              }, idx)
                            )
                          })
                        : null,
                      mentionFilter !== null && mentionCandidates.length > 0
                        ? jsx('div', {
                            className: 'tc-mention-pop',
                            role: 'listbox',
                            children: mentionCandidates.map((m, idx) =>
                              jsxs('button', {
                                type: 'button',
                                className: `tc-mention-opt${idx === mentionIdx ? ' is-on' : ''}`,
                                onClick: () => applyMention(m),
                                children: [
                                  jsx(Avatar, { name: m.name, size: 22 }),
                                  jsx('b', { children: m.name }),
                                  jsx('small', { children: m.role })
                                ]
                              }, m.id)
                            )
                          })
                        : null,
                      showEmojiPicker
                        ? jsx('div', {
                            className: 'tc-emoji-bar',
                            children: QUICK_EMOJIS.map((em) =>
                              jsx('button', {
                                type: 'button',
                                className: 'tc-emoji-opt',
                                onClick: () => {
                                  setComposerText((p) => `${p}${em}`);
                                  setShowEmojiPicker(false);
                                  composerRef.current?.focus();
                                },
                                children: em
                              }, em)
                            )
                          })
                        : null,
                      jsxs('div', {
                        className: 'tc-compose__row',
                        children: [
                          jsx('input', {
                            type: 'file',
                            ref: fileInputRef,
                            multiple: true,
                            hidden: true,
                            onChange: handleUploadFiles
                          }),
                          jsx('button', {
                            type: 'button',
                            className: 'tc-tool-btn',
                            title: 'Attach file',
                            'aria-label': 'Attach file',
                            disabled: uploading || Boolean(editingMsg),
                            onClick: () => fileInputRef.current?.click(),
                            children: uploading ? '…' : '📎'
                          }),
                          jsx('button', {
                            type: 'button',
                            className: 'tc-tool-btn',
                            title: 'Insert emoji',
                            'aria-label': 'Insert emoji',
                            onClick: () => setShowEmojiPicker((s) => !s),
                            children: '😊'
                          }),
                          jsx('textarea', {
                            ref: composerRef,
                            className: 'textarea tc-compose__input',
                            rows: 2,
                            value: composerText,
                            onChange: handleComposerChange,
                            onKeyDown: handleComposerKeyDown,
                            placeholder: `Message ${activeChannel.type === 'dm' ? activeChannel.name : `#${activeChannel.name}`} (@ to mention, Enter to send)…`,
                            'aria-label': 'Team Chat message'
                          }),
                          jsxs('button', {
                            type: 'submit',
                            className: 'btn btn--primary tc-send-btn',
                            disabled: sending || uploading || (!composerText.trim() && !attachments.length),
                            children: [
                              jsx(Icon, { name: 'send' }),
                              jsx('span', { children: editingMsg ? 'Save' : 'Send' })
                            ]
                          })
                        ]
                      })
                    ]
                  })
                ]
              })
            : jsx('section', {
                className: 'card tc-main tc-main--empty',
                children: jsx(EmptyState, {
                  icon: 'chat',
                  title: 'Select a channel or teammate',
                  text: 'Pick a channel on the left or start a 1-on-1 direct message.'
                })
              })
        ]
      }),
      channelModal
        ? jsx('div', {
            className: 'scrim tc-scrim',
            onClick: (e) => {
              if (e.target === e.currentTarget) setChannelModal(null);
            },
            children: jsxs('div', {
              className: 'modal tc-modal',
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': 'Create channel',
              children: [
                jsxs('div', {
                  className: 'modal__head',
                  children: [
                    jsx('h3', { className: 'modal__title', children: 'Create Channel' }),
                    jsx('button', { type: 'button', className: 'ibtn ibtn--sm modal__x', 'aria-label': 'Close', onClick: () => setChannelModal(null), children: '×' })
                  ]
                }),
                jsxs('form', {
                  id: 'tc-channel-form',
                  onSubmit: handleCreateChannel,
                  children: [
                    jsxs('div', {
                      className: 'modal__body',
                      children: [
                        jsxs('div', {
                          className: 'form-grid',
                          children: [
                            jsx(Field, {
                              label: 'Channel Name *',
                              children: jsx('input', {
                                className: 'input',
                                name: 'channelName',
                                required: true,
                                placeholder: 'e.g. sales-updates',
                                value: channelModal.name,
                                onChange: (e) => setChannelModal((p) => ({ ...p, name: e.target.value }))
                              })
                            }),
                            jsx(Field, {
                              label: 'Visibility',
                              children: jsxs('select', {
                                className: 'select',
                                value: channelModal.type,
                                onChange: (e) => setChannelModal((p) => ({ ...p, type: e.target.value })),
                                children: [
                                  jsx('option', { value: 'channel', children: 'Public Channel' }),
                                  jsx('option', { value: 'private', children: 'Private Group' })
                                ]
                              })
                            }),
                            jsx(BranchSelectField, {
                              label: 'Branch',
                              allowAll: true,
                              value: channelModal.branch,
                              onChange: (e) => setChannelModal((p) => ({ ...p, branch: e && e.target ? e.target.value : e }))
                            }),
                            jsx(Field, {
                              label: 'Topic / Purpose',
                              children: jsx('input', {
                                className: 'input',
                                placeholder: 'What is this channel about?',
                                value: channelModal.topic,
                                onChange: (e) => setChannelModal((p) => ({ ...p, topic: e.target.value }))
                              })
                            })
                          ]
                        }),
                        channelModal.type === 'private'
                          ? jsx(TeammateMultiSelectField, {
                              members,
                              value: channelModal.memberIds || [],
                              onChange: (nextIds) => setChannelModal((p) => ({ ...p, memberIds: nextIds }))
                            })
                          : null
                      ]
                    }),
                    jsxs('div', {
                      className: 'modal__foot',
                      children: [
                        jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setChannelModal(null), children: 'Cancel' }),
                        jsx('button', { type: 'submit', className: 'btn btn--primary', disabled: savingChannel, children: savingChannel ? 'Creating…' : 'Create Channel' })
                      ]
                    })
                  ]
                })
              ]
            })
          })
        : null,
      dmModalOpen
        ? jsx('div', {
            className: 'scrim tc-scrim',
            onClick: (e) => {
              if (e.target === e.currentTarget) setDmModalOpen(false);
            },
            children: jsxs('div', {
              className: 'modal tc-modal',
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': 'Start Direct Message',
              children: [
                jsxs('div', {
                  className: 'modal__head',
                  children: [
                    jsx('h3', { className: 'modal__title', children: 'Start Direct Message' }),
                    jsx('button', { type: 'button', className: 'ibtn ibtn--sm modal__x', 'aria-label': 'Close', onClick: () => setDmModalOpen(false), children: '×' })
                  ]
                }),
                jsx('div', {
                  className: 'modal__body',
                  children: jsx('div', {
                    className: 'tc-dm-picker',
                    children: members
                      .filter((m) => !m.isSelf)
                      .map((m) => {
                        const canChat = m.hasLogin !== false;
                        return jsxs('button', {
                          type: 'button',
                          className: `tc-dm-row${canChat ? '' : ' is-no-login'}`,
                          'data-dm-user-id': m.id,
                          disabled: !canChat,
                          title: canChat ? `Message ${m.name}` : 'No portal login yet — set Login password in Employees to chat',
                          onClick: () => { if (canChat) handleOpenDm(m.id); },
                          children: [
                            jsx(Avatar, { name: m.name, size: 34, status: canChat ? 'online' : 'offline' }),
                            jsxs('span', {
                              className: 'tc-dm-row__info',
                              children: [
                                jsx('b', { children: m.name }),
                                jsx('small', { children: `${m.role} · ${m.branch}` })
                              ]
                            }),
                            canChat
                              ? jsx('span', { className: 'tc-dm-row__cta', children: 'Message →' })
                              : jsx('span', { className: 'tc-dm-row__badge', children: 'No login' })
                          ]
                        }, m.id);
                      })
                  })
                })
              ]
            })
          })
        : null,
      infoModalOpen && activeChannel
        ? jsx('div', {
            className: 'scrim tc-scrim',
            onClick: (e) => {
              if (e.target === e.currentTarget) setInfoModalOpen(false);
            },
            children: jsxs('div', {
              className: 'modal tc-modal',
              role: 'dialog',
              'aria-modal': 'true',
              'aria-label': 'Channel Settings',
              children: [
                jsxs('div', {
                  className: 'modal__head',
                  children: [
                    jsx('h3', { className: 'modal__title', children: `#${activeChannel.name}` }),
                    jsx('button', { type: 'button', className: 'ibtn ibtn--sm modal__x', 'aria-label': 'Close', onClick: () => setInfoModalOpen(false), children: '×' })
                  ]
                }),
                jsxs('form', {
                  onSubmit: handleSaveTopic,
                  children: [
                    jsxs('div', {
                      className: 'modal__body',
                      children: [
                        jsx(Field, {
                          label: 'Topic',
                          children: jsx('input', {
                            className: 'input',
                            value: editTopicText,
                            onChange: (e) => setEditTopicText(e.target.value),
                            placeholder: 'Channel purpose or notes'
                          })
                        }),
                        jsxs('div', {
                          className: 'tc-info-meta',
                          children: [
                            jsxs('span', { children: ['Branch scope: ', jsx('b', { children: activeChannel.branch || 'All Branches' })] }),
                            jsxs('span', { children: ['Type: ', jsx('b', { children: activeChannel.type === 'private' ? 'Private Group' : 'Public Channel' })] })
                          ]
                        })
                      ]
                    }),
                    jsxs('div', {
                      className: 'modal__foot',
                      children: [
                        !activeChannel.isDefault
                          ? jsx('button', { type: 'button', className: 'btn btn--ghost tc-del-ch-btn', onClick: handleDeleteChannel, children: 'Delete Channel' })
                          : jsx('span', {}),
                        jsxs('div', {
                          style: { display: 'flex', gap: 8 },
                          children: [
                            jsx('button', { type: 'button', className: 'btn btn--ghost', onClick: () => setInfoModalOpen(false), children: 'Close' }),
                            jsx('button', { type: 'submit', className: 'btn btn--primary', children: 'Save Topic' })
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
