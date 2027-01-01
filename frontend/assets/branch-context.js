/**
 * Global Branch context & validator for Tessly CRM.
 * Fetches active branches from MongoDB (/api/hr/branches/options), syncs the selected
 * activeBranch with MongoDB (/api/settings/preferences), and notifies all modules.
 */
(function () {
  'use strict';

  var CACHE_KEY = 'tessly:activeBranch';
  var LOGO_CACHE_KEY = 'tessly:active-branch-logo';
  var OPTS_CACHE_KEY = 'tessly:branchOptionsCache:v1';
  var _inflightRefresh = null;
  var state = {
    activeBranch: 'All Branches',
    branches: [],
    branchItems: [],
    nameToId: {},
    idToName: {},
    nameToColor: {},
    nameToLogo: {},
    nameToTheme: {},
    cachedActiveLogo: '',
    defaultBranch: '',
    defaultBranchId: '',
    userBranchIds: [],
    loaded: false
  };
  var userSetThisLoad = false;
  var listeners = [];

  try {
    var saved = localStorage.getItem(CACHE_KEY);
    if (saved) state.activeBranch = saved;
    var cachedLogoObj = JSON.parse(localStorage.getItem(LOGO_CACHE_KEY) || 'null');
    if (cachedLogoObj && cachedLogoObj.branch && cachedLogoObj.branch === state.activeBranch && typeof cachedLogoObj.logo === 'string') {
      state.cachedActiveLogo = cachedLogoObj.logo;
    }
  } catch (e) {}

  var ALL_RX = /^all(\s+branches)?$/i;

  function splitList(rawBranch) {
    var items = Array.isArray(rawBranch)
      ? rawBranch
      : (typeof rawBranch === 'string'
          ? rawBranch.split(',')
          : (rawBranch == null ? [] : [String(rawBranch)]));
    var seen = {};
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var clean = String(items[i] == null ? '' : items[i]).trim().replace(/\s+/g, ' ');
      if (!clean) continue;
      if (ALL_RX.test(clean)) return ['All Branches'];
      var low = clean.toLowerCase();
      if (!seen[low]) {
        seen[low] = true;
        out.push(clean);
      }
    }
    return out;
  }

  function normalizeHexColor(raw) {
    var s = String(raw || '').trim().toLowerCase();
    return /^#[0-9a-f]{6}$/.test(s) ? s : '';
  }

  function syncBranchMaps(items) {
    var n2i = {};
    var i2n = {};
    var n2c = {};
    var n2l = {};
    var n2t = {};
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || !it.name) continue;
      var id = String(it._id || it.id || '').trim();
      var nm = String(it.name).trim();
      var col = normalizeHexColor(it.themeColor);
      var secCol = normalizeHexColor(it.secondaryColor);
      var logo = String(it.logo || '').trim();
      var themeObj = {
        primaryColor: col,
        secondaryColor: secCol,
        mode: String(it.themeMode || it.mode || '').trim(),
        type: String(it.themeType || it.type || '').trim(),
        headerFont: String(it.headerFont || '').trim(),
        paragraphFont: String(it.paragraphFont || '').trim(),
        showThemeToggle: Boolean(it.showThemeToggle)
      };
      if (col) n2c[nm.toLowerCase()] = col;
      if (logo) n2l[nm.toLowerCase()] = logo;
      if (themeObj.primaryColor || themeObj.secondaryColor || themeObj.mode || themeObj.type || themeObj.headerFont || themeObj.paragraphFont) {
        n2t[nm.toLowerCase()] = themeObj;
      }
      if (id) {
        n2i[nm.toLowerCase()] = id;
        i2n[id] = nm;
      }
    }
    state.nameToId = n2i;
    state.idToName = i2n;
    state.nameToColor = n2c;
    state.nameToLogo = n2l;
    state.nameToTheme = n2t;
  }

  function getColor(branchName) {
    var key = String(branchName || '').trim().toLowerCase();
    if (!key || ALL_RX.test(key)) return '';
    return state.nameToColor[key] || '';
  }

  function getLogo(branchName) {
    var key = String(branchName || '').trim().toLowerCase();
    if (!key || ALL_RX.test(key)) return '';
    if (state.loaded) return state.nameToLogo[key] || '';
    if (state.cachedActiveLogo && String(state.activeBranch || '').trim().toLowerCase() === key) {
      return state.cachedActiveLogo;
    }
    return state.nameToLogo[key] || '';
  }

  function syncLogoCache(branchName, logo) {
    state.cachedActiveLogo = logo || '';
    try {
      if (branchName && !ALL_RX.test(branchName) && logo && logo.length < 400000) {
        localStorage.setItem(LOGO_CACHE_KEY, JSON.stringify({ branch: branchName, logo: logo }));
      } else {
        localStorage.removeItem(LOGO_CACHE_KEY);
      }
    } catch (e) {}
  }

  function getTheme(branchName) {
    var key = String(branchName || '').trim().toLowerCase();
    if (!key || ALL_RX.test(key)) return null;
    return state.nameToTheme[key] || null;
  }

  function resolveIds(rawBranch) {
    var tokens = splitList(rawBranch);
    if (!tokens.length) return { allBranches: false, branchIds: [] };
    if (tokens.some(function (t) { return ALL_RX.test(t) || /^all$/i.test(t); })) {
      return { allBranches: true, branchIds: [] };
    }
    var ids = [];
    var seen = {};
    for (var i = 0; i < tokens.length; i++) {
      var tok = String(tokens[i] || '').trim();
      var mapped = state.idToName[tok] ? tok : (state.nameToId[tok.toLowerCase()] || '');
      if (mapped && !seen[mapped]) {
        seen[mapped] = true;
        ids.push(mapped);
      }
    }
    return { allBranches: false, branchIds: ids };
  }

  function resolveNames(rawIds) {
    var arr = Array.isArray(rawIds)
      ? rawIds
      : (typeof rawIds === 'string' ? rawIds.split(',') : []);
    var out = [];
    var seen = {};
    for (var i = 0; i < arr.length; i++) {
      var tok = String(arr[i] || '').trim();
      if (!tok) continue;
      if (ALL_RX.test(tok) || /^all$/i.test(tok)) return 'All Branches';
      var nm = state.idToName[tok] || '';
      if (nm && !seen[nm.toLowerCase()]) {
        seen[nm.toLowerCase()] = true;
        out.push(nm);
      }
    }
    return out.join(', ');
  }

  function formatList(rawBranch) {
    return splitList(rawBranch).join(', ');
  }

  function getUserBranchMeta() {
    try {
      var ub = typeof window.__userBranch === 'string' ? window.__userBranch : (sessionStorage.getItem('tessly:userBranch') || '');
      var sa = typeof window.__isSuperAdmin === 'boolean' ? window.__isSuperAdmin : (sessionStorage.getItem('tessly:isSuperAdmin') === '1');
      return { userBranch: String(ub || '').trim(), isSuperAdmin: sa };
    } catch (e) {
      return { userBranch: '', isSuperAdmin: false };
    }
  }

  function getAllowedBranches() {
    try {
      var meta = getUserBranchMeta();
      if (meta.isSuperAdmin) return ['All Branches'];
      var rawArr = null;
      if (Array.isArray(window.__allowedBranches) && window.__allowedBranches.length) {
        rawArr = window.__allowedBranches;
      } else {
        var raw = sessionStorage.getItem('tessly:allowedBranches');
        if (raw) {
          var parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length) rawArr = parsed;
        }
      }
      var hasExplicitMulti = Array.isArray(rawArr) && rawArr.length > 1 && !rawArr.some(function (b) { return ALL_RX.test(String(b || '')); });
      if (hasExplicitMulti) return rawArr;
      var loginTokens = splitList(meta.userBranch).filter(function (b) { return !ALL_RX.test(b); });
      if (loginTokens.length) {
        return loginTokens;
      }
      if (Array.isArray(rawArr) && rawArr.length) return rawArr;
    } catch (e) {}
    return ['All Branches'];
  }

  function hasAllBranchesAccess() {
    if (getUserBranchMeta().isSuperAdmin) return true;
    var allowed = getAllowedBranches();
    return !allowed.length || allowed.some(function (b) { return /^all(\s+branches)?$/i.test(String(b || '')); });
  }

  function isBranchLocked() {
    if (hasAllBranchesAccess()) return false;
    var allowed = getAllowedBranches().filter(function (b) { return b && !/^all(\s+branches)?$/i.test(String(b || '')); });
    return allowed.length === 1;
  }

  function scopedBranches(rawList) {
    var list = Array.isArray(rawList) ? rawList.slice() : [];
    if (hasAllBranchesAccess()) return list;
    var allowed = getAllowedBranches();
    var allowedLower = new Set(allowed.map(function (b) { return String(b || '').trim().toLowerCase(); }));
    var filtered = list.filter(function (b) { return allowedLower.has(String(b || '').trim().toLowerCase()); });
    return filtered.length ? filtered : allowed;
  }

  function snapshot() {
    var avail = scopedBranches(state.branches);
    var allowAll = hasAllBranchesAccess();
    var locked = !allowAll && avail.length === 1;
    var active = state.activeBranch || 'All Branches';
    if (!allowAll) {
      var availLower = new Set(avail.map(function (b) { return String(b || '').trim().toLowerCase(); }));
      if (!active || active === 'All Branches' || !availLower.has(active.toLowerCase())) {
        active = avail[0] || state.defaultBranch || '';
      }
    }
    var meta = getUserBranchMeta();
    var scopedSet = new Set(avail.map(function (b) { return String(b || '').trim().toLowerCase(); }));
    var visibleItems = (state.branchItems || []).filter(function (it) {
      return allowAll || scopedSet.has(String(it.name || '').trim().toLowerCase());
    });
    var defName = avail.includes(state.defaultBranch) ? state.defaultBranch : (avail[0] || state.defaultBranch);
    var defItem = visibleItems.find(function (it) { return it.name === defName; });
    return {
      activeBranch: active,
      branches: avail,
      branchItems: visibleItems,
      allBranches: state.branches.slice(),
      allowAll: allowAll,
      locked: locked,
      userBranch: meta.userBranch,
      userBranchIds: state.userBranchIds.slice(),
      defaultBranch: defName,
      defaultBranchId: (defItem && defItem._id) || state.defaultBranchId || '',
      activeThemeColor: getColor(active),
      activeTheme: getTheme(active),
      activeLogo: getLogo(active),
      loaded: state.loaded
    };
  }

  function emit() {
    var snap = snapshot();
    syncLogoCache(snap.activeBranch, snap.activeLogo);
    listeners.slice().forEach(function (fn) {
      try { fn(snap); } catch (e) {}
    });
    try {
      window.dispatchEvent(new CustomEvent('tessly:branch', { detail: snap }));
    } catch (e) {}
  }

  function authHeaders() {
    try {
      var tok = sessionStorage.getItem('tessly:jwt') || sessionStorage.getItem('tessly:authKey') || sessionStorage.getItem('tessly:token');
      return tok ? { Authorization: 'Bearer ' + tok } : {};
    } catch (e) {
      return {};
    }
  }

  function currentTokSig() {
    try {
      var t = sessionStorage.getItem('tessly:jwt') || sessionStorage.getItem('tessly:authKey') || sessionStorage.getItem('tessly:token') || '';
      return t ? t.slice(-16) : '';
    } catch (e) { return ''; }
  }

  function applyOptionsPayload(json) {
    state.branches = Array.isArray(json.data) ? json.data : [];
    state.branchItems = Array.isArray(json.branchItems) ? json.branchItems : [];
    syncBranchMaps(state.branchItems);
    state.defaultBranch = json.defaultBranch || state.branches[0] || '';
    state.defaultBranchId = json.defaultBranchId || (state.nameToId[String(state.defaultBranch || '').toLowerCase()] || '');
    state.userBranchIds = Array.isArray(json.userBranchIds) ? json.userBranchIds : [];
    state.loaded = true;
  }

  try {
    var sig0 = currentTokSig();
    if (sig0) {
      var rawOpts = sessionStorage.getItem(OPTS_CACHE_KEY);
      var parsedOpts = rawOpts ? JSON.parse(rawOpts) : null;
      if (parsedOpts && parsedOpts.sig === sig0 && parsedOpts.payload && Array.isArray(parsedOpts.payload.data)) {
        applyOptionsPayload(parsedOpts.payload);
      }
    }
  } catch (e) {}

  async function refresh(force) {
    if (state.loaded && !force) return snapshot();
    if (_inflightRefresh && !force) return _inflightRefresh;
    var headers = authHeaders();
    if (!headers.Authorization) return snapshot();
    _inflightRefresh = (async function () {
      try {
        var res = await fetch('/api/hr/branches/options', { cache: 'no-store', headers: headers });
        if (!res.ok) return snapshot();
        var json = await res.json();
        if (json && json.success) {
          applyOptionsPayload(json);
          try {
            var sig = currentTokSig();
            if (sig) sessionStorage.setItem(OPTS_CACHE_KEY, JSON.stringify({ sig: sig, ts: Date.now(), payload: json }));
          } catch (e) {}
          var avail = scopedBranches(state.branches);
          if (!hasAllBranchesAccess()) {
            if (!state.activeBranch || state.activeBranch === 'All Branches' || !avail.includes(state.activeBranch)) {
              state.activeBranch = avail[0] || state.defaultBranch;
              try { localStorage.setItem(CACHE_KEY, state.activeBranch); } catch (e) {}
            }
          } else if (state.activeBranch !== 'All Branches' && state.branches.length > 0 && !state.branches.includes(state.activeBranch)) {
            state.activeBranch = 'All Branches';
            try { localStorage.setItem(CACHE_KEY, state.activeBranch); } catch (e) {}
          }
          emit();
        }
      } catch (e) {}
      return snapshot();
    })();
    try {
      return await _inflightRefresh;
    } finally {
      _inflightRefresh = null;
    }
  }

  function validate(branch, opts) {
    var allowAll = !opts || opts.allowAll !== false;
    var allowMultiple = !opts || opts.allowMultiple !== false;
    var tokens = splitList(branch);
    if (!tokens.length) return allowAll ? '' : 'Please select at least one active branch';
    if (tokens.some(function (t) { return ALL_RX.test(t); })) {
      return allowAll ? '' : 'Please select a specific active branch';
    }
    if (!allowMultiple && tokens.length > 1) {
      return 'Only 1 branch can be selected';
    }
    if (state.branches.length > 0) {
      for (var i = 0; i < tokens.length; i++) {
        if (!state.branches.includes(tokens[i])) {
          return 'Selected branch "' + tokens[i] + '" is inactive or invalid';
        }
      }
    }
    return '';
  }

  function set(branch, opts) {
    var fromServer = Boolean(opts && opts.fromServer);
    if (!fromServer) userSetThisLoad = true;
    var allowAll = hasAllBranchesAccess();
    var avail = scopedBranches(state.branches);
    var lockedBr = (!allowAll && avail.length === 1) ? avail[0] : '';
    var next = lockedBr || String(branch || '').trim() || (allowAll ? 'All Branches' : (avail[0] || state.defaultBranch));
    if (!allowAll) {
      if (next === 'All Branches' || (avail.length > 0 && !avail.includes(next))) {
        next = avail[0] || state.defaultBranch;
      }
    } else if (next !== 'All Branches' && state.branches.length > 0 && !state.branches.includes(next)) {
      next = 'All Branches';
    }
    if (next === state.activeBranch) {
      if (!fromServer && window.__tlSavePreferences) {
        window.__tlSavePreferences({ activeBranch: next });
      }
      return snapshot();
    }
    state.activeBranch = next;
    try { localStorage.setItem(CACHE_KEY, next); } catch (e) {}
    if (!fromServer && window.__tlSavePreferences) {
      window.__tlSavePreferences({ activeBranch: next });
    }
    emit();
    return snapshot();
  }

  function matches(recordBranch) {
    if (!state.activeBranch || state.activeBranch === 'All Branches') return true;
    var tokens = splitList(recordBranch);
    if (!tokens.length || tokens.some(function (b) { return ALL_RX.test(b); })) return true;
    var target = state.activeBranch.toLowerCase();
    return tokens.some(function (b) { return b.toLowerCase() === target; });
  }

  function subscribe(fn) {
    listeners.push(fn);
    return function () {
      listeners = listeners.filter(function (f) { return f !== fn; });
    };
  }

  window.addEventListener('tessly:preferences-loaded', function (ev) {
    var ab = ev && ev.detail && ev.detail.activeBranch;
    if (!userSetThisLoad && ab && typeof ab === 'string' && ab !== state.activeBranch) {
      set(ab, { fromServer: true });
    }
    refresh(false);
  });

  window.addEventListener('tessly:auth-changed', function () {
    refresh(true);
  });

  var syncBranchTimer = 0;
  window.addEventListener('tessly:data-changed', function (ev) {
    var sc = ev && ev.detail && ev.detail.scope;
    if (sc && !['*', 'branches', 'hr', 'roles', 'logins', 'settings', 'preferences', 'auth'].includes(sc)) return;
    clearTimeout(syncBranchTimer);
    syncBranchTimer = setTimeout(function () { refresh(true); }, 20);
  });

  window.TesslyBranch = {
    get: function () { return snapshot().activeBranch; },
    list: function () { return snapshot().branches; },
    items: function () { return snapshot().branchItems; },
    getColor: getColor,
    getLogo: getLogo,
    getTheme: getTheme,
    activeThemeColor: function () { return snapshot().activeThemeColor; },
    activeTheme: function () { return snapshot().activeTheme; },
    activeLogo: function () { return snapshot().activeLogo; },
    allowAll: hasAllBranchesAccess,
    isLocked: isBranchLocked,
    defaultBranch: function () { return snapshot().defaultBranch; },
    defaultBranchId: function () { return snapshot().defaultBranchId; },
    resolveIds: resolveIds,
    resolveNames: resolveNames,
    snapshot: snapshot,
    set: set,
    refresh: refresh,
    validate: validate,
    matches: matches,
    splitList: splitList,
    formatList: formatList,
    subscribe: subscribe,
    queryParam: function () {
      var cur = snapshot().activeBranch;
      return cur && cur !== 'All Branches' ? cur : '';
    },
    idParam: function () {
      var cur = snapshot().activeBranch;
      if (!cur || cur === 'All Branches') return '';
      var r = resolveIds(cur);
      return r.branchIds.length ? r.branchIds.join(',') : '';
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { refresh(false); });
  } else {
    refresh(false);
  }
})();
