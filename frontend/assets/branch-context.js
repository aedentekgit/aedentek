/**
 * Global Branch context & validator for Tessly CRM.
 * Fetches active branches from MongoDB (/api/hr/branches/options), syncs the selected
 * activeBranch with MongoDB (/api/settings/preferences), and notifies all modules.
 */
(function () {
  'use strict';

  var CACHE_KEY = 'tessly:activeBranch';
  var state = {
    activeBranch: 'All Branches',
    branches: [],
    defaultBranch: '',
    loaded: false
  };
  var userSetThisLoad = false;
  var listeners = [];

  try {
    var saved = localStorage.getItem(CACHE_KEY);
    if (saved) state.activeBranch = saved;
  } catch (e) {}

  function getAllowedBranches() {
    try {
      if (Array.isArray(window.__allowedBranches) && window.__allowedBranches.length) {
        return window.__allowedBranches;
      }
      var raw = sessionStorage.getItem('tessly:allowedBranches');
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch (e) {}
    return ['All Branches'];
  }

  function hasAllBranchesAccess() {
    var allowed = getAllowedBranches();
    return !allowed.length || allowed.some(function (b) { return /^all(\s+branches)?$/i.test(String(b || '')); });
  }

  function scopedBranches(rawList) {
    var list = Array.isArray(rawList) ? rawList.slice() : [];
    if (hasAllBranchesAccess()) return list;
    var allowedLower = new Set(getAllowedBranches().map(function (b) { return String(b || '').trim().toLowerCase(); }));
    var filtered = list.filter(function (b) { return allowedLower.has(String(b || '').trim().toLowerCase()); });
    return filtered.length ? filtered : getAllowedBranches();
  }

  function snapshot() {
    var avail = scopedBranches(state.branches);
    var allowAll = hasAllBranchesAccess();
    var active = state.activeBranch || 'All Branches';
    if (!allowAll) {
      var availLower = new Set(avail.map(function (b) { return String(b || '').trim().toLowerCase(); }));
      if (!active || active === 'All Branches' || !availLower.has(active.toLowerCase())) {
        active = avail[0] || state.defaultBranch || '';
      }
    }
    return {
      activeBranch: active,
      branches: avail,
      allBranches: state.branches.slice(),
      allowAll: allowAll,
      defaultBranch: avail.includes(state.defaultBranch) ? state.defaultBranch : (avail[0] || state.defaultBranch),
      loaded: state.loaded
    };
  }

  function emit() {
    var snap = snapshot();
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

  async function refresh(force) {
    if (state.loaded && !force) return snapshot();
    var headers = authHeaders();
    if (!headers.Authorization) return snapshot();
    try {
      var res = await fetch('/api/hr/branches/options', { headers: headers });
      if (!res.ok) return snapshot();
      var json = await res.json();
      if (json && json.success) {
        state.branches = Array.isArray(json.data) ? json.data : [];
        state.defaultBranch = json.defaultBranch || state.branches[0] || '';
        state.loaded = true;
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
  }

  function validate(branch, opts) {
    var allowAll = !opts || opts.allowAll !== false;
    var val = String(branch || '').trim();
    if (!val) return allowAll ? '' : 'Please select an active branch';
    if (val === 'All Branches') {
      return allowAll ? '' : 'Please select a specific active branch';
    }
    if (state.branches.length > 0 && !state.branches.includes(val)) {
      return 'Selected branch "' + val + '" is inactive or invalid';
    }
    return '';
  }

  function set(branch, opts) {
    var fromServer = Boolean(opts && opts.fromServer);
    if (!fromServer) userSetThisLoad = true;
    var allowAll = hasAllBranchesAccess();
    var avail = scopedBranches(state.branches);
    var next = String(branch || '').trim() || (allowAll ? 'All Branches' : (avail[0] || state.defaultBranch));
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
    var b = String(recordBranch || '').trim();
    if (!b || b === 'All Branches') return true;
    return b.toLowerCase() === state.activeBranch.toLowerCase();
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
    syncBranchTimer = setTimeout(function () { refresh(true); }, 120);
  });

  window.TesslyBranch = {
    get: function () { return snapshot().activeBranch; },
    list: function () { return snapshot().branches; },
    allowAll: hasAllBranchesAccess,
    defaultBranch: function () { return snapshot().defaultBranch; },
    snapshot: snapshot,
    set: set,
    refresh: refresh,
    validate: validate,
    matches: matches,
    subscribe: subscribe,
    queryParam: function () {
      var cur = snapshot().activeBranch;
      return cur && cur !== 'All Branches' ? cur : '';
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { refresh(false); });
  } else {
    refresh(false);
  }
})();
