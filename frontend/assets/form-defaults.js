/**
 * Global form defaults for Tessly CRM.
 *
 *  1. Branch lock — a branch-restricted login (role limited to specific branches)
 *     sees its own branch pre-selected in every branch dropdown (forms, filters,
 *     the top-bar switcher). With exactly one allowed branch the control is locked
 *     (disabled) so it can never be changed; with several allowed branches the
 *     active branch is pre-selected and the choice is limited to the allowed ones.
 *     The API enforces the same rule (canUserWriteBranch), this is the UI half.
 *
 *  2. Status default — any "Status" dropdown that offers Active and starts empty
 *     ("Select…") is pre-selected to Active when a new record form opens.
 *
 * Works for every page without touching each bundle: it watches the DOM for
 * <select> elements and fills them in through the native setter + a bubbling
 * `change` event so React's controlled state follows.
 */
(function () {
  'use strict';
  if (window.__tlFormDefaults) return;
  window.__tlFormDefaults = true;

  var ALL_RX = /^all(\s+branches)?$/i;
  var PLACEHOLDER_RX = /^select\s+branch/i;

  function TB() { return window.TesslyBranch || null; }

  function userBranchLocked() {
    try {
      if (sessionStorage.getItem('tessly:isSuperAdmin') === '1' || window.__isSuperAdmin === true) return '';
      var ub = String(window.__userBranch || sessionStorage.getItem('tessly:userBranch') || '').trim();
      var raw = sessionStorage.getItem('tessly:allowedBranches');
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          var nonAll = arr.filter(function (b) { return b && !ALL_RX.test(String(b)); });
          if (nonAll.length === 1) return nonAll[0];
          if (nonAll.length > 1) return ''; // multi-branch role
        }
      }
      if (ub && !ALL_RX.test(ub)) return ub;
    } catch (e) {}
    return '';
  }

  /** Name of the single branch this login is locked to, or '' when not locked. */
  function lockedBranch() {
    var tb = TB();
    if (tb) {
      if (tb.allowAll()) return '';
      var snap = tb.snapshot();
      var list = (snap.branches || []).filter(function (b) { return b && !ALL_RX.test(String(b)); });
      if (list.length === 1) return list[0];
      if (list.length > 1) return '';
    }
    return userBranchLocked();
  }

  /** Branch to pre-select for restricted logins that may pick between several branches. */
  function restrictedDefault() {
    var tb = TB();
    if (!tb || tb.allowAll()) return '';
    var snap = tb.snapshot();
    var a = snap.activeBranch;
    return a && !ALL_RX.test(String(a)) ? a : (snap.branches && snap.branches[0]) || '';
  }

  function optionValues(sel) {
    return Array.prototype.map.call(sel.options, function (o) { return String(o.value); });
  }

  function isBranchSelect(sel) {
    var tb = TB();
    var vals = optionValues(sel);
    var texts = Array.prototype.map.call(sel.options, function (o) { return String(o.text || '').trim(); });
    if (texts.some(function (t) { return PLACEHOLDER_RX.test(t); })) return true;
    var known = tb ? (tb.snapshot().allBranches || []).map(String) : [];
    var named = vals.filter(function (v) { return v && !ALL_RX.test(v); });
    if (!named.length) return false;
    return named.every(function (v) { return known.indexOf(v) !== -1; });
  }

  function setNative(sel, value) {
    var desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    desc.set.call(sel, value);
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function lockSelect(sel, branch) {
    var vals = optionValues(sel);
    if (vals.indexOf(branch) === -1) return;
    // Strip all other options if not already trimmed so user sees only their branch
    if (sel.options.length > 1) {
      Array.prototype.slice.call(sel.options).forEach(function (opt) {
        if (String(opt.value) !== branch) opt.remove();
      });
    }
    if (sel.value !== branch) setNative(sel, branch);
    if (!sel.disabled) sel.disabled = true;
    sel.setAttribute('aria-disabled', 'true');
    sel.title = 'Locked to your login branch: ' + branch;
    sel.dataset.branchLocked = '1';
  }

  function defaultSelect(sel, branch) {
    if (sel.dataset.branchDefaulted || sel.value) return;
    if (optionValues(sel).indexOf(branch) === -1) return;
    sel.dataset.branchDefaulted = '1';
    setNative(sel, branch);
  }

  function isStatusSelect(sel) {
    var vals = optionValues(sel);
    if (vals.indexOf('') === -1 || vals.indexOf('Active') === -1) return false;
    if (vals.indexOf('All') !== -1 || vals.indexOf('all') !== -1) return false; // a filter, not a form field
    return vals.length >= 3; // placeholder + Active + at least one other state
  }

  function processSelect(sel) {
    if (!sel || sel.tagName !== 'SELECT') return;
    var locked = lockedBranch();
    var multi = locked ? '' : restrictedDefault();
    if ((locked || multi) && isBranchSelect(sel)) {
      if (locked) lockSelect(sel, locked); else defaultSelect(sel, multi);
      return;
    }
    if (!sel.dataset.statusDefaulted && !sel.value && isStatusSelect(sel)) {
      sel.dataset.statusDefaulted = '1';
      setNative(sel, 'Active');
    }
  }

  function scan(root) {
    var list = (root || document).querySelectorAll ? (root || document).querySelectorAll('select') : [];
    Array.prototype.forEach.call(list, processSelect);
    if (root && root.tagName === 'SELECT') processSelect(root);
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    (window.requestAnimationFrame || setTimeout)(function () { pending = false; scan(document); });
  }

  function start() {
    if (!document.body) { document.addEventListener('DOMContentLoaded', start); return; }
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
    // React resets controlled values without DOM mutations (e.g. a form cleared after save).
    setInterval(function () { scan(document); }, 500);
    window.addEventListener('tessly:branch', schedule);
    scan(document);
  }
  start();
})();
