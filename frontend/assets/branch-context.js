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
    defaultBranch: 'Bandra',
    loaded: false
  };
  var userSetThisLoad = false;
  var listeners = [];

  try {
    var saved = localStorage.getItem(CACHE_KEY);
    if (saved) state.activeBranch = saved;
  } catch (e) {}

  function snapshot() {
    return {
      activeBranch: state.activeBranch,
      branches: state.branches.slice(),
      defaultBranch: state.defaultBranch,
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
        state.defaultBranch = json.defaultBranch || state.branches[0] || 'Bandra';
        state.loaded = true;
        if (state.activeBranch !== 'All Branches' && state.branches.length > 0 && !state.branches.includes(state.activeBranch)) {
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
    var next = String(branch || '').trim() || 'All Branches';
    if (next !== 'All Branches' && state.branches.length > 0 && !state.branches.includes(next)) {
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

  window.TesslyBranch = {
    get: function () { return state.activeBranch; },
    list: function () { return state.branches.slice(); },
    defaultBranch: function () { return state.defaultBranch; },
    snapshot: snapshot,
    set: set,
    refresh: refresh,
    validate: validate,
    matches: matches,
    subscribe: subscribe,
    queryParam: function () {
      return state.activeBranch && state.activeBranch !== 'All Branches' ? state.activeBranch : '';
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { refresh(false); });
  } else {
    refresh(false);
  }
})();
