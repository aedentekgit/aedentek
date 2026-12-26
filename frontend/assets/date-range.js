/**
 * Global Header Date Filter for Aedentek CRM (State + Portal Picker / Mobile Bottom Sheet)
 *
 *   window.TesslyDateRange.get()                    -> full snapshot state
 *   window.TesslyDateRange.setDateFilter(payload)   -> update & persist per-tab session
 *   window.TesslyDateRange.setMonthFilter(y, m)     -> 9th-to-8th billing cycle month filter
 *   window.TesslyDateRange.setQuarterFilter(y, q)   -> 3-cycle 9th-to-8th quarter filter
 *   window.TesslyDateRange.setYearFilter(y)         -> YYYY-01-01 to YYYY-12-31
 *   window.TesslyDateRange.resetDateFilter()        -> reset to getCurrentMonthFilter()
 *   window.TesslyDateRange.clearDateFilter()        -> mode: 'all' (All Dates)
 *   window.TesslyDateRange.matchesDateFilter(raw)   -> client-side date format normalizer
 *   window.TesslyDateRange.getBillingMonthRange(y, m)
 *   window.TesslyDateRange.getCurrentBillingCycleRange(now)
 *   window.TesslyDateRange.open(anchorEl) / close() / toggle(anchorEl) / isOpen()
 *
 * Session persistence key: sessionStorage['tessly.dateFilter_v6']
 * Legacy v1..v5 & tessly.dateRange keys are purged on boot.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'tessly.dateFilter_v6';
  var LEGACY_KEYS = [
    'tessly.dateFilter_v1', 'tessly.dateFilter_v2', 'tessly.dateFilter_v3',
    'tessly.dateFilter_v4', 'tessly.dateFilter_v5', 'tessly.dateRange',
    'globalgym.dateFilter_v1', 'globalgym.dateFilter_v2', 'globalgym.dateFilter_v3',
    'globalgym.dateFilter_v4', 'globalgym.dateFilter_v5'
  ];

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MON = MONTHS.map(function (m) { return m.slice(0, 3); });
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTH_MAP = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

  // ------------------------------------------------------------------ date math helpers
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
  }
  function dmy(s) { var d = parseYmd(s); return d ? pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() : ''; }
  function fromDmy(t) {
    var m = /^\s*(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})\s*$/.exec(String(t || ''));
    if (!m) return '';
    var d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    return d.getFullYear() === Number(m[3]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[1]) ? ymd(d) : '';
  }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function todayIso() { return ymd(new Date()); }
  function clampToToday(iso) {
    if (!iso || !parseYmd(iso)) return '';
    var td = todayIso();
    return iso > td ? td : iso;
  }
  function daysBetween(a, b) {
    var pa = parseYmd(a);
    var pb = parseYmd(b);
    if (!pa || !pb) return 0;
    return Math.round((pb - pa) / 86400000) + 1;
  }

  // ------------------------------------------------------------------ 9th-to-8th Billing Cycle Rules
  function getBillingMonthRange(year, monthIndex) {
    var start = new Date(Number(year), Number(monthIndex), 9);
    var end = new Date(Number(year), Number(monthIndex) + 1, 8);
    return {
      startDate: ymd(start),
      endDate: ymd(end),
      year: start.getFullYear(),
      monthIndex: start.getMonth(),
      label: MON[start.getMonth()] + ' ' + start.getFullYear()
    };
  }

  function getCurrentBillingCycleRange(now) {
    var ref = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    var targetMonth = ref.getDate() >= 9 ? ref.getMonth() : ref.getMonth() - 1;
    return getBillingMonthRange(ref.getFullYear(), targetMonth);
  }

  function getQuarterCycleRange(year, qNum) {
    var q = Math.min(4, Math.max(1, Number(qNum) || 1));
    var startMonth = (q - 1) * 3;
    var first = getBillingMonthRange(year, startMonth);
    var last = getBillingMonthRange(year, startMonth + 2);
    return {
      startDate: first.startDate,
      endDate: last.endDate,
      year: Number(year),
      quarter: q,
      label: 'Q' + q + ' ' + Number(year)
    };
  }

  function isBillingMode(mode, filterType) {
    return ['this_month', 'last_month', 'month', 'quarter', 'year'].includes(mode) ||
      ['month', 'quarter', 'year'].includes(filterType);
  }

  // ------------------------------------------------------------------ Normalization & Metadata
  function deriveFilterType(mode, startDate, endDate, explicitType) {
    if (mode === 'all' || explicitType === 'all' || !startDate) return 'all';
    if (mode === 'quarter' || explicitType === 'quarter') return 'quarter';
    if (mode === 'year' || explicitType === 'year') return 'year';
    if (['this_month', 'last_month', 'month'].includes(mode) || explicitType === 'month') return 'month';
    if (endDate && endDate !== startDate) return 'date_range';
    if (['this_week', 'last_7_days', 'last_30_days', 'custom_range'].includes(mode)) return 'date_range';
    return 'date';
  }

  function badgeForType(filterType) {
    return {
      all: '',
      date: 'Date',
      date_range: 'Range',
      month: 'Month',
      quarter: 'Quarter',
      year: 'Year'
    }[filterType] || '';
  }

  function labelFor(modeOrType, from, to) {
    var a = parseYmd(from);
    var b = parseYmd(to || from);
    if (modeOrType === 'all' || !a) return { label: 'All Dates', badge: '' };
    var ft = deriveFilterType(modeOrType, from, to || from, modeOrType);
    if (ft === 'year') {
      return {
        label: a.getFullYear() === b.getFullYear() ? String(a.getFullYear()) : a.getFullYear() + ' – ' + b.getFullYear(),
        badge: 'Year'
      };
    }
    if (ft === 'quarter') {
      var qNum = Math.floor(a.getMonth() / 3) + 1;
      return { label: 'Q' + qNum + ' ' + a.getFullYear(), badge: 'Quarter' };
    }
    if (ft === 'month') {
      // Billing cycles anchor on startDate (the 9th): Dec 9 -> Jan 8 = Dec <Yr>
      var startAnchor = a;
      var endAnchor = b;
      // Compute logical end month from 8th-to-previous-month if ending on 8th
      var endM = b.getDate() <= 8 ? new Date(b.getFullYear(), b.getMonth() - 1, 9) : b;
      var sameYear = startAnchor.getFullYear() === endM.getFullYear();
      var singleCycle = sameYear && startAnchor.getMonth() === endM.getMonth();
      return {
        label: singleCycle
          ? MON[startAnchor.getMonth()] + ' ' + startAnchor.getFullYear()
          : sameYear
            ? MON[startAnchor.getMonth()] + ' – ' + MON[endM.getMonth()] + ' ' + startAnchor.getFullYear()
            : MON[startAnchor.getMonth()] + ' ' + startAnchor.getFullYear() + ' – ' + MON[endM.getMonth()] + ' ' + endM.getFullYear(),
        badge: 'Month'
      };
    }
    function shortDay(x, withYear) {
      return x.getDate() + ' ' + MON[x.getMonth()] + (withYear ? ' ' + x.getFullYear() : '');
    }
    if (from === (to || from)) return { label: shortDay(a, true), badge: 'Date' };
    return {
      label: a.getFullYear() === b.getFullYear() ? shortDay(a, false) + ' – ' + shortDay(b, true) : shortDay(a, true) + ' – ' + shortDay(b, true),
      badge: 'Range'
    };
  }

  function buildState(raw) {
    var mode = String((raw && (raw.mode || raw.preset)) || 'this_month').trim();
    if (mode === 'date') mode = (raw && raw.to && raw.from && raw.to !== raw.from) ? 'custom_range' : 'custom_date';

    var s = parseYmd(raw && (raw.startDate || raw.from)) ? String(raw.startDate || raw.from).trim() : '';
    var e = parseYmd(raw && (raw.endDate || raw.to)) ? String(raw.endDate || raw.to).trim() : s;
    var now = new Date();
    var td = ymd(now);

    // Recalculate dynamic modes on load / refresh
    if (mode === 'today') {
      s = td; e = td;
    } else if (mode === 'yesterday') {
      var yest = ymd(addDays(now, -1));
      s = yest; e = yest;
    } else if (mode === 'this_month') {
      var cyc = getCurrentBillingCycleRange(now);
      s = cyc.startDate; e = cyc.endDate;
    } else if (mode === 'last_month') {
      var curC = getCurrentBillingCycleRange(now);
      var prevC = getBillingMonthRange(curC.year, curC.monthIndex - 1);
      s = prevC.startDate; e = prevC.endDate;
    }

    var filterType = deriveFilterType(mode, s, e, raw && raw.filterType);

    // Upgrade any legacy -01 month range to 9th-to-8th billing cycle
    if (filterType === 'month' && s && s.slice(8, 10) === '01') {
      var ps = parseYmd(s);
      var pe = parseYmd(e || s);
      if (ps && pe) {
        var bFirst = getBillingMonthRange(ps.getFullYear(), ps.getMonth());
        var bLast = getBillingMonthRange(pe.getFullYear(), pe.getMonth());
        s = bFirst.startDate;
        e = bLast.endDate;
      }
    }

    if (mode === 'all' || filterType === 'all' || !s) {
      return {
        mode: 'all',
        preset: 'all',
        filterType: 'all',
        startDate: '',
        endDate: '',
        from: '',
        to: '',
        label: 'All Dates',
        badgeText: '',
        badge: '',
        isFiltered: false,
        selectedMonth: -1,
        selectedYear: now.getFullYear()
      };
    }

    if (!e) e = s;
    if (s > e) { var tmp = s; s = e; e = tmp; }

    // Clamp non-month / non-quarter / non-year future dates to today
    if (!isBillingMode(mode, filterType)) {
      s = clampToToday(s) || td;
      e = clampToToday(e) || td;
      if (s > e) { var sw = s; s = e; e = sw; }
      filterType = deriveFilterType(mode, s, e, filterType);
    }

    var parsedStart = parseYmd(s);
    var lblObj = labelFor(filterType === 'month' || filterType === 'quarter' || filterType === 'year' ? filterType : mode, s, e);
    var label = (raw && raw.customLabel) ? String(raw.customLabel) : lblObj.label;
    var badgeText = badgeForType(filterType);

    return {
      mode: mode,
      preset: filterType === 'date' || filterType === 'date_range' ? 'date' : filterType,
      filterType: filterType,
      startDate: s,
      endDate: e,
      from: s,
      to: e,
      label: label,
      badgeText: badgeText,
      badge: badgeText,
      isFiltered: true,
      selectedMonth: parsedStart ? parsedStart.getMonth() : -1,
      selectedYear: parsedStart ? parsedStart.getFullYear() : now.getFullYear()
    };
  }

  function getCurrentMonthFilter() {
    var cyc = getCurrentBillingCycleRange(new Date());
    return buildState({
      mode: 'this_month',
      filterType: 'month',
      startDate: cyc.startDate,
      endDate: cyc.endDate
    });
  }

  // ------------------------------------------------------------------ Per-tab sessionStorage Persistence
  function purgeLegacyKeys() {
    for (var i = 0; i < LEGACY_KEYS.length; i++) {
      try { sessionStorage.removeItem(LEGACY_KEYS[i]); } catch (e) {}
      try { localStorage.removeItem(LEGACY_KEYS[i]); } catch (e) {}
    }
  }

  function loadInitialState() {
    purgeLegacyKeys();
    try {
      var raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.mode) return buildState(parsed);
      }
    } catch (e) {}
    var def = getCurrentMonthFilter();
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: def.mode, filterType: def.filterType, startDate: def.startDate, endDate: def.endDate })); } catch (e) {}
    return def;
  }

  var state = loadInitialState();
  var listeners = [];

  function snapshot() {
    return Object.assign({}, state);
  }

  function emit() {
    var snap = snapshot();
    listeners.slice().forEach(function (fn) { try { fn(snap); } catch (e) {} });
    try { window.dispatchEvent(new CustomEvent('tessly:daterange', { detail: snap })); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent('tessly:datefilter', { detail: snap })); } catch (e) {}
  }

  function commit(rawPayload) {
    state = buildState(rawPayload);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        mode: state.mode,
        filterType: state.filterType,
        startDate: state.startDate,
        endDate: state.endDate
      }));
    } catch (e) {}
    emit();
    return snapshot();
  }

  function setDateFilter(payload) {
    if (!payload) return clearDateFilter();
    return commit(payload);
  }

  function setMonthFilter(year, monthIndex) {
    var cyc = getBillingMonthRange(year, monthIndex);
    var cur = getCurrentBillingCycleRange(new Date());
    var isCurrent = cyc.year === cur.year && cyc.monthIndex === cur.monthIndex;
    return commit({
      mode: isCurrent ? 'this_month' : 'month',
      filterType: 'month',
      startDate: cyc.startDate,
      endDate: cyc.endDate
    });
  }

  function setQuarterFilter(year, quarterNumber) {
    var qr = getQuarterCycleRange(year, quarterNumber);
    return commit({
      mode: 'quarter',
      filterType: 'quarter',
      startDate: qr.startDate,
      endDate: qr.endDate
    });
  }

  function setYearFilter(year) {
    var y = Number(year) || new Date().getFullYear();
    return commit({
      mode: 'year',
      filterType: 'year',
      startDate: y + '-01-01',
      endDate: y + '-12-31'
    });
  }

  function resetDateFilter() {
    var cyc = getCurrentBillingCycleRange(new Date());
    return commit({
      mode: 'this_month',
      filterType: 'month',
      startDate: cyc.startDate,
      endDate: cyc.endDate
    });
  }

  function clearDateFilter() {
    return commit({ mode: 'all', filterType: 'all', startDate: '', endDate: '' });
  }

  function subscribe(fn) {
    listeners.push(fn);
    return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
  }

  // ------------------------------------------------------------------ Client-side Date Normalization & Matcher
  function normalizeToIso(rawDate) {
    if (rawDate === null || rawDate === undefined || rawDate === '') return '';
    if (rawDate instanceof Date) return Number.isNaN(rawDate.getTime()) ? '' : ymd(rawDate);
    if (typeof rawDate === 'number' && Number.isFinite(rawDate)) {
      if (rawDate > 20000 && rawDate < 80000) {
        // Excel serial date (days since 1899-12-30)
        var excelMs = Math.round((rawDate - 25569) * 86400 * 1000);
        return ymd(new Date(excelMs));
      }
      var ms = rawDate < 1e12 ? rawDate * 1000 : rawDate;
      var nd = new Date(ms);
      return Number.isNaN(nd.getTime()) ? '' : ymd(nd);
    }
    var str = String(rawDate).trim();
    if (!str) return '';
    // Numeric Unix timestamp string
    if (/^\d{9,13}$/.test(str)) return normalizeToIso(Number(str));
    // YYYY-MM-DD or YYYY-MM-DDTHH...
    var isoM = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(str);
    if (isoM) {
      var d1 = new Date(Number(isoM[1]), Number(isoM[2]) - 1, Number(isoM[3]));
      if (!Number.isNaN(d1.getTime())) return ymd(d1);
    }
    // DD/MM/YYYY or DD-MM-YYYY
    var dmyM = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(str);
    if (dmyM) {
      var d2 = new Date(Number(dmyM[3]), Number(dmyM[2]) - 1, Number(dmyM[1]));
      if (!Number.isNaN(d2.getTime()) && d2.getMonth() === Number(dmyM[2]) - 1) return ymd(d2);
    }
    // DD-MMM-YYYY or DD MMM YYYY
    var mmmM = /^(\d{1,2})[\s\-]([A-Za-z]{3})[A-Za-z]*[\s\-](\d{2,4})$/.exec(str);
    if (mmmM && Object.prototype.hasOwnProperty.call(MONTH_MAP, mmmM[2].toLowerCase())) {
      var yr = Number(mmmM[3]);
      if (yr < 100) yr += 2000;
      var d3 = new Date(yr, MONTH_MAP[mmmM[2].toLowerCase()], Number(mmmM[1]));
      if (!Number.isNaN(d3.getTime())) return ymd(d3);
    }
    var parsed = new Date(str);
    return Number.isNaN(parsed.getTime()) ? '' : ymd(parsed);
  }

  function matchesDateFilter(itemDate) {
    if (!state.isFiltered || state.mode === 'all' || !state.startDate) return true;
    var iso = normalizeToIso(itemDate);
    if (!iso) return false;
    var start = state.startDate;
    var end = state.endDate || state.startDate;
    return iso >= start && iso <= end;
  }

  // ------------------------------------------------------------------ Portal Popover / Mobile Bottom Sheet UI
  var pop = null;

  function icon(name) {
    var p = {
      cal: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
      x: '<path d="M6 6l12 12M18 6L6 18"/>',
      left: '<path d="m15 6-6 6 6 6"/>',
      right: '<path d="m9 6 6 6-6 6"/>'
    }[name];
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function isOpen() { return !!pop; }
  function close(restoreFocus) {
    if (!pop) return;
    document.removeEventListener('pointerdown', pop.onDown, true);
    document.removeEventListener('keydown', pop.onKey, true);
    window.removeEventListener('resize', pop.onResize);
    window.removeEventListener('scroll', pop.onResize, true);
    if (pop.backdrop) pop.backdrop.remove();
    var triggerEl = pop.returnFocusEl;
    pop.el.remove();
    pop = null;
    if (restoreFocus && triggerEl && triggerEl.focus) {
      try { triggerEl.focus({ preventScroll: true }); } catch (e) {}
    }
    try { window.dispatchEvent(new CustomEvent('tessly:daterange-ui', { detail: { open: false } })); } catch (e) {}
  }
  function toggle(anchor) { if (pop) close(false); else open(anchor); }

  function tabFromFilterType(ft) {
    if (ft === 'all') return 'all';
    if (ft === 'month' || ft === 'quarter') return 'month';
    if (ft === 'year') return 'year';
    return 'date';
  }

  function open(anchor) {
    close(false);
    var cur = snapshot();
    var now = new Date();
    var td = ymd(now);
    var seed = parseYmd(cur.startDate) || now;
    var triggerBtn = (anchor && anchor.querySelector && anchor.querySelector('.top__range-main')) || anchor || document.activeElement;

    var st = {
      tab: cur.mode === 'all' ? 'date' : tabFromFilterType(cur.filterType),
      mode: cur.mode,
      from: cur.mode === 'all' ? '' : cur.startDate,
      to: cur.mode === 'all' ? '' : cur.endDate,
      awaitEnd: false,
      pending: false,
      viewY: seed.getFullYear(),
      viewM: seed.getMonth(),
      yearBlock: seed.getFullYear() - 10,
      lastClickKey: '',
      lastClickAt: 0
    };

    var backdrop = document.createElement('div');
    backdrop.className = 'drp-backdrop';
    backdrop.addEventListener('click', function () { close(true); });
    document.body.appendChild(backdrop);

    var el = document.createElement('div');
    el.className = 'drp';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Date filter');
    document.body.appendChild(el);

    function scopeText() {
      if (st.tab === 'all') return 'Scope: All dates — no date restriction';
      if (!st.from) {
        return st.tab === 'date'
          ? 'Pick a start and an end date'
          : st.tab === 'month'
            ? 'Pick a month (9th-to-8th Billing Cycle)'
            : 'Pick a year (double-click to apply)';
      }
      var to = st.to || st.from;
      var n = daysBetween(st.from, to);
      var span = dmy(st.from) + ' — ' + dmy(to);
      if (st.tab === 'date') return 'Selection: ' + span + ' (' + n + ' Day' + (n === 1 ? '' : 's') + ' Selected)';
      var a = parseYmd(st.from);
      var b = parseYmd(to);
      if (st.tab === 'month') {
        if (st.mode === 'quarter') {
          var qn = Math.floor(a.getMonth() / 3) + 1;
          return 'Scope: ' + span + ' · Q' + qn + ' · 9th-to-8th Cycle';
        }
        var bAnchor = b.getDate() <= 8 ? new Date(b.getFullYear(), b.getMonth() - 1, 9) : b;
        var months = (bAnchor.getFullYear() - a.getFullYear()) * 12 + bAnchor.getMonth() - a.getMonth() + 1;
        return 'Scope: ' + span + ' · ' + (months === 1 ? '9th-to-8th Cycle' : months + ' Months · 9th-to-8th Cycle');
      }
      var years = b.getFullYear() - a.getFullYear() + 1;
      return 'Scope: ' + span + ' · ' + (years === 1 ? 'Full Calendar Year' : years + ' Calendar Years');
    }

    function valid() { return st.tab === 'all' || !!st.from; }

    function render() {
      var isMobile = window.innerWidth < 640;
      el.classList.toggle('is-sheet', isMobile);
      backdrop.classList.toggle('is-on', isMobile);

      var title = st.tab === 'month' ? 'Select month' : st.tab === 'year' ? 'Select year' : 'Select date range';
      var h = '';
      h += '<div class="drp__head"><span class="drp__icon">' + icon('cal') + '</span>' +
        '<div class="drp__heads"><div class="drp__title">' + title + '</div><div class="drp__sub">Global header filter · applies across CRM modules</div></div>' +
        '<button type="button" class="drp__close" data-act="close" aria-label="Close">' + icon('x') + '</button></div>';
      h += '<div class="drp__tabs" role="tablist">' + [['all', 'All Dates'], ['date', 'By Date'], ['month', 'By Month'], ['year', 'By Year']].map(function (t) {
        return '<button type="button" role="tab" class="drp__tab' + (st.tab === t[0] ? ' is-on' : '') + '" aria-selected="' + (st.tab === t[0]) + '" data-tab="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>';

      if (st.tab === 'date') {
        h += '<div class="drp__fields"><label class="drp__field"><span>From</span><input class="drp__input" data-field="from" inputmode="numeric" placeholder="dd/mm/yyyy" value="' + dmy(st.from) + '" aria-label="From date"></label>' +
          '<i class="drp__slash">/</i>' +
          '<label class="drp__field"><span>To</span><input class="drp__input" data-field="to" inputmode="numeric" placeholder="dd/mm/yyyy" value="' + dmy(st.to) + '" aria-label="To date"></label></div>';
        h += '<div class="drp__body"><div class="drp__side"><div class="drp__cap">Presets</div>' +
          [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['last7', 'Last 7 days'], ['last30', 'Last 30 days'], ['month', 'Whole month']].map(function (p) {
            return '<button type="button" class="drp__chip' + (st.mode === p[0] ? ' is-on' : '') + '" data-preset="' + p[0] + '">' + p[1] + '</button>';
          }).join('') + '</div>';
        var atCurrentMonth = st.viewY > now.getFullYear() || (st.viewY === now.getFullYear() && st.viewM >= now.getMonth());
        h += '<div class="drp__main"><div class="drp__nav"><button type="button" class="drp__arrow" data-act="prev" aria-label="Previous month">' + icon('left') + '</button>' +
          '<div class="drp__navt"><b>' + MONTHS[st.viewM] + ' ' + st.viewY + '</b><small>Select a start and an end date</small></div>' +
          '<button type="button" class="drp__arrow" data-act="next" aria-label="Next month"' + (atCurrentMonth ? ' disabled' : '') + '>' + icon('right') + '</button></div>';
        h += '<div class="drp__dow">' + DOW.map(function (d) { return '<span>' + d + '</span>'; }).join('') + '</div><div class="drp__days">';
        var first = new Date(st.viewY, st.viewM, 1).getDay();
        var dim = new Date(st.viewY, st.viewM + 1, 0).getDate();
        for (var i = 0; i < first; i++) h += '<span class="drp__blank"></span>';
        for (var day = 1; day <= dim; day++) {
          var iso = st.viewY + '-' + pad(st.viewM + 1) + '-' + pad(day);
          if (iso > td) {
            h += '<span class="drp__day is-future" aria-hidden="true">' + day + '</span>';
            continue;
          }
          var isFrom = iso === st.from;
          var isTo = iso === (st.to || st.from) && !!st.from;
          var inside = st.from && st.to && iso > st.from && iso < st.to;
          h += '<button type="button" class="drp__day' + (isFrom || isTo ? ' is-edge' : '') + (inside ? ' is-in' : '') + (iso === td ? ' is-today' : '') + '" data-day="' + iso + '" aria-pressed="' + (isFrom || isTo) + '">' + day + '</button>';
        }
        h += '</div></div></div>';
      }

      if (st.tab === 'month') {
        var ps = parseYmd(st.from);
        var pe = parseYmd(st.to || st.from);
        var peAnchor = pe ? (pe.getDate() <= 8 ? new Date(pe.getFullYear(), pe.getMonth() - 1, 9) : pe) : null;
        h += '<div class="drp__fields"><div class="drp__field"><span>From</span><div class="drp__input drp__input--ro" data-ro="from">' + (ps ? MONTHS[ps.getMonth()] + ' ' + ps.getFullYear() : '—') + '</div></div>' +
          '<i class="drp__slash">/</i>' +
          '<div class="drp__field"><span>To</span><div class="drp__input drp__input--ro" data-ro="to">' + (peAnchor ? MONTHS[peAnchor.getMonth()] + ' ' + peAnchor.getFullYear() : '—') + '</div></div></div>';
        h += '<div class="drp__body"><div class="drp__side"><div class="drp__cap">Quick select</div>' +
          [['cur', 'Current Month'], ['prev', 'Previous Month'], ['q1', 'Q1 (Jan - Mar)'], ['q2', 'Q2 (Apr - Jun)'], ['q3', 'Q3 (Jul - Sep)'], ['q4', 'Q4 (Oct - Dec)'], ['year', 'Full Year ' + st.viewY]].map(function (p) {
            return '<button type="button" class="drp__chip" data-mshort="' + p[0] + '">' + p[1] + '</button>';
          }).join('') + '</div>';
        var curCycle = getCurrentBillingCycleRange(now);
        var rangeFirst = ps ? getBillingMonthRange(ps.getFullYear(), ps.getMonth()).startDate : '';
        var rangeLast = peAnchor ? getBillingMonthRange(peAnchor.getFullYear(), peAnchor.getMonth()).endDate : '';
        h += '<div class="drp__main"><div class="drp__nav"><button type="button" class="drp__arrow" data-act="yprev" aria-label="Previous year">' + icon('left') + '</button>' +
          '<button type="button" class="drp__navt drp__navt--btn" data-act="toyear"><b>' + st.viewY + '</b><small>Double-click a month to apply</small></button>' +
          '<button type="button" class="drp__arrow" data-act="ynext" aria-label="Next year">' + icon('right') + '</button></div><div class="drp__grid">';
        for (var m = 0; m < 12; m++) {
          var bm = getBillingMonthRange(st.viewY, m);
          var on = !!rangeFirst && bm.startDate >= rangeFirst && bm.endDate <= rangeLast;
          var edge = !!rangeFirst && (bm.startDate === rangeFirst || bm.endDate === rangeLast);
          var isCurCycle = bm.year === curCycle.year && bm.monthIndex === curCycle.monthIndex;
          h += '<button type="button" class="drp__cell' + (on ? ' is-in' : '') + (edge ? ' is-edge' : '') + (isCurCycle ? ' is-today' : '') + '" data-month="' + m + '" aria-pressed="' + !!on + '">' +
            '<b>' + MON[m].toUpperCase() + '</b><sup>Q' + (Math.floor(m / 3) + 1) + '</sup></button>';
        }
        h += '</div></div></div>';
      }

      if (st.tab === 'year') {
        h += '<div class="drp__body drp__body--year"><div class="drp__main"><div class="drp__nav"><button type="button" class="drp__arrow" data-act="bprev" aria-label="Previous years">' + icon('left') + '</button>' +
          '<div class="drp__navt"><b>' + st.yearBlock + ' – ' + (st.yearBlock + 11) + '</b><small>Double-click a year to apply</small></div>' +
          '<button type="button" class="drp__arrow" data-act="bnext" aria-label="Next years">' + icon('right') + '</button></div><div class="drp__grid">';
        var fy = st.from ? parseYmd(st.from).getFullYear() : null;
        var ty = st.to ? parseYmd(st.to).getFullYear() : fy;
        for (var y = st.yearBlock; y < st.yearBlock + 12; y++) {
          var inY = fy !== null && y >= fy && y <= ty;
          h += '<button type="button" class="drp__cell drp__cell--year' + (inY ? ' is-in' : '') + (y === fy || y === ty ? ' is-edge' : '') + (y === now.getFullYear() ? ' is-today' : '') + '" data-year="' + y + '" aria-pressed="' + inY + '"><b>' + y + '</b></button>';
        }
        h += '</div></div></div>';
      }

      h += '<div class="drp__scope" data-scope role="status">' + esc(scopeText()) + '</div>';
      var quick = st.tab === 'date' ? '<button type="button" class="drp__quick" data-act="selmonth">Select ' + MON[st.viewM] + '</button><button type="button" class="drp__quick" data-act="today">Today</button>'
        : st.tab === 'month' ? '<button type="button" class="drp__quick" data-act="selmonthcycle">Select ' + MON[st.viewM] + '</button><button type="button" class="drp__quick" data-act="thismonth">This month</button>'
          : st.tab === 'year' ? '<button type="button" class="drp__quick" data-act="thisyear">This year</button>' : '';
      h += '<div class="drp__foot"><button type="button" class="drp__clear" data-act="clear">Clear</button><span class="drp__spacer"></span>' + quick +
        '<button type="button" class="drp__apply" data-act="apply"' + (valid() ? '' : ' disabled') + '>Apply</button></div>';
      el.innerHTML = h;
      position();
    }

    function position() {
      var isMobile = window.innerWidth < 640;
      if (isMobile) {
        el.style.top = '';
        el.style.left = '';
        el.style.maxHeight = '86dvh';
        return;
      }
      var r = anchor ? anchor.getBoundingClientRect() : { right: window.innerWidth - 16, bottom: 64 };
      var w = el.offsetWidth;
      el.style.top = Math.round(r.bottom + 10) + 'px';
      el.style.left = Math.max(10, Math.min(window.innerWidth - w - 10, Math.round(r.right - w))) + 'px';
      el.style.maxHeight = Math.max(320, window.innerHeight - r.bottom - 22) + 'px';
    }

    function setStaged(from, to, modeOverride, pending) {
      st.from = from;
      st.to = to;
      if (modeOverride) st.mode = modeOverride;
      st.pending = !!pending;
    }

    function apply() {
      if (!valid()) return;
      var m = st.mode;
      if (st.tab === 'month') {
        m = st.mode === 'quarter' ? 'quarter' : (st.mode === 'year' ? 'year' : 'month');
      } else if (st.tab === 'year') {
        m = 'year';
      } else if (st.tab === 'date') {
        if (!['today', 'yesterday', 'this_week', 'last_7_days', 'last_30_days'].includes(m)) {
          m = (st.to && st.to !== st.from) ? 'custom_range' : 'custom_date';
        }
      }
      setDateFilter({
        mode: m,
        filterType: st.tab === 'date' ? ((st.to && st.to !== st.from) ? 'date_range' : 'date') : (m === 'quarter' ? 'quarter' : st.tab),
        startDate: st.from,
        endDate: st.to || st.from
      });
      close(true);
    }

    el.addEventListener('click', function (ev) {
      var t = ev.target.closest('button');
      if (!t || !el.contains(t) || t.disabled) return;
      if (t.dataset.tab) {
        var nextTab = t.dataset.tab;
        if (nextTab === 'all') {
          clearDateFilter();
          close(true);
          return;
        }
        st.tab = nextTab;
        st.pending = false;
        render();
        return;
      }
      if (t.dataset.day) {
        var d = clampToToday(t.dataset.day);
        if (!st.awaitEnd || !st.from) { st.from = d; st.to = ''; st.awaitEnd = true; st.mode = 'custom_date'; }
        else if (d < st.from) { st.from = d; st.to = ''; st.mode = 'custom_date'; }
        else { st.to = d; st.awaitEnd = false; st.mode = d === st.from ? 'custom_date' : 'custom_range'; }
        render();
        return;
      }
      if (t.dataset.preset) {
        var n = new Date();
        var tt = ymd(n);
        var curCyc = getCurrentBillingCycleRange(n);
        var viewCyc = getBillingMonthRange(st.viewY, st.viewM);
        var map = {
          today: { s: tt, e: tt, m: 'today' },
          yesterday: { s: ymd(addDays(n, -1)), e: ymd(addDays(n, -1)), m: 'yesterday' },
          week: { s: ymd(addDays(n, -((n.getDay() + 6) % 7))), e: tt, m: 'this_week' },
          last7: { s: ymd(addDays(n, -6)), e: tt, m: 'last_7_days' },
          last30: { s: ymd(addDays(n, -29)), e: tt, m: 'last_30_days' },
          month: { s: curCyc.startDate, e: clampToToday(viewCyc.endDate) || tt, m: 'custom_range' }
        }[t.dataset.preset];
        if (t.dataset.preset === 'month') {
          map.s = curCyc.startDate;
          map.e = clampToToday(curCyc.endDate) || tt;
        }
        st.from = map.s;
        st.to = map.e;
        st.mode = map.m;
        st.awaitEnd = false;
        var f = parseYmd(st.from);
        if (f) { st.viewY = f.getFullYear(); st.viewM = f.getMonth(); }
        render();
        return;
      }
      if (t.dataset.month !== undefined) {
        var mm = Number(t.dataset.month);
        var clickStamp = Date.now();
        var clickKey = 'M:' + st.viewY + '-' + mm;
        if (st.lastClickKey === clickKey && clickStamp - st.lastClickAt <= 350) {
          setMonthFilter(st.viewY, mm);
          close(true);
          return;
        }
        st.lastClickKey = clickKey;
        st.lastClickAt = clickStamp;

        var bm = getBillingMonthRange(st.viewY, mm);
        if (st.pending && st.from) {
          var s = bm.startDate;
          var e2 = bm.endDate;
          var a = s < st.from ? s : st.from;
          var b = e2 > (st.to || st.from) ? e2 : (st.to || st.from);
          if (s < st.from) { a = s; b = st.to || st.from; }
          setStaged(a, b, 'month', false);
        } else {
          setStaged(bm.startDate, bm.endDate, 'month', true);
        }
        render();
        return;
      }
      if (t.dataset.year) {
        var yy = Number(t.dataset.year);
        var clickStampY = Date.now();
        var clickKeyY = 'Y:' + yy;
        if (st.lastClickKey === clickKeyY && clickStampY - st.lastClickAt <= 350) {
          setYearFilter(yy);
          close(true);
          return;
        }
        st.lastClickKey = clickKeyY;
        st.lastClickAt = clickStampY;

        if (st.pending && st.from) {
          var fy2 = parseYmd(st.from).getFullYear();
          var lo = Math.min(fy2, yy);
          var hi = Math.max(fy2, yy);
          setStaged(lo + '-01-01', hi + '-12-31', 'year', false);
        } else {
          setStaged(yy + '-01-01', yy + '-12-31', 'year', true);
        }
        render();
        return;
      }
      if (t.dataset.mshort) {
        var k = t.dataset.mshort;
        var y = st.viewY;
        var cc = getCurrentBillingCycleRange(new Date());
        if (k === 'cur') {
          setStaged(cc.startDate, cc.endDate, 'this_month', false);
          st.viewY = cc.year;
        } else if (k === 'prev') {
          var pm = getBillingMonthRange(cc.year, cc.monthIndex - 1);
          setStaged(pm.startDate, pm.endDate, 'last_month', false);
          st.viewY = pm.year;
        } else if (k === 'year') {
          setStaged(y + '-01-01', y + '-12-31', 'year', false);
        } else {
          var qIdx = { q1: 1, q2: 2, q3: 3, q4: 4 }[k] || 1;
          var qr = getQuarterCycleRange(y, qIdx);
          setStaged(qr.startDate, qr.endDate, 'quarter', false);
        }
        render();
        return;
      }
      switch (t.dataset.act) {
        case 'close': close(true); break;
        case 'apply': apply(); break;
        case 'clear': clearDateFilter(); close(true); break;
        case 'prev': st.viewM -= 1; if (st.viewM < 0) { st.viewM = 11; st.viewY -= 1; } render(); break;
        case 'next':
          if (st.viewY < now.getFullYear() || (st.viewY === now.getFullYear() && st.viewM < now.getMonth())) {
            st.viewM += 1;
            if (st.viewM > 11) { st.viewM = 0; st.viewY += 1; }
          }
          render();
          break;
        case 'yprev': st.viewY -= 1; render(); break;
        case 'ynext': st.viewY += 1; render(); break;
        case 'toyear': st.tab = 'year'; st.yearBlock = st.viewY - 10; st.pending = false; render(); break;
        case 'bprev': st.yearBlock -= 12; render(); break;
        case 'bnext': st.yearBlock += 12; render(); break;
        case 'selmonth': {
          var sm = getBillingMonthRange(st.viewY, st.viewM);
          var cappedEnd = clampToToday(sm.endDate) || td;
          var sVal = sm.startDate > td ? td : sm.startDate;
          setStaged(sVal, cappedEnd < sVal ? sVal : cappedEnd, 'custom_range', false);
          st.awaitEnd = false;
          render();
          break;
        }
        case 'selmonthcycle': {
          var cm = getBillingMonthRange(st.viewY, st.viewM);
          setStaged(cm.startDate, cm.endDate, 'month', false);
          render();
          break;
        }
        case 'today': {
          st.from = td; st.to = td; st.mode = 'today'; st.awaitEnd = false;
          st.viewY = now.getFullYear(); st.viewM = now.getMonth();
          render();
          break;
        }
        case 'thismonth': {
          var curM = getCurrentBillingCycleRange(new Date());
          setStaged(curM.startDate, curM.endDate, 'this_month', false);
          st.viewY = curM.year;
          render();
          break;
        }
        case 'thisyear': {
          var ty2 = new Date().getFullYear();
          setStaged(ty2 + '-01-01', ty2 + '-12-31', 'year', false);
          st.yearBlock = ty2 - 10;
          render();
          break;
        }
        default: break;
      }
    });

    el.addEventListener('change', function (ev) {
      var inp = ev.target.closest('input[data-field]');
      if (!inp) return;
      var v = fromDmy(inp.value);
      if (!inp.value.trim()) v = '';
      if (inp.value.trim() && !v) { inp.classList.add('is-bad'); return; }
      inp.classList.remove('is-bad');
      if (v) v = clampToToday(v);
      if (inp.dataset.field === 'from') st.from = v; else st.to = v;
      if (st.from && st.to && st.from > st.to) { var sw = st.from; st.from = st.to; st.to = sw; }
      st.mode = (st.from && st.to && st.from !== st.to) ? 'custom_range' : 'custom_date';
      var base = parseYmd(st.from || st.to);
      if (base) { st.viewY = base.getFullYear(); st.viewM = base.getMonth(); }
      render();
    });

    pop = {
      el: el,
      backdrop: backdrop,
      returnFocusEl: triggerBtn,
      onDown: function (ev) {
        if (el.contains(ev.target)) return;
        if (anchor && anchor.contains && anchor.contains(ev.target)) return;
        if (ev.target.closest && ev.target.closest('.top__range')) return;
        close(false);
      },
      onKey: function (ev) {
        if (ev.key === 'Escape') { ev.preventDefault(); close(true); return; }
        if (ev.key === 'Enter' && el.contains(ev.target) && ev.target.tagName !== 'BUTTON') {
          ev.preventDefault();
          if (ev.target.matches('input[data-field]')) ev.target.dispatchEvent(new Event('change', { bubbles: true }));
          else apply();
        }
      },
      onResize: function () { position(); }
    };
    setTimeout(function () {
      if (!pop) return;
      document.addEventListener('pointerdown', pop.onDown, true);
      document.addEventListener('keydown', pop.onKey, true);
    }, 0);
    window.addEventListener('resize', pop.onResize);
    window.addEventListener('scroll', pop.onResize, true);
    render();
    try { window.dispatchEvent(new CustomEvent('tessly:daterange-ui', { detail: { open: true } })); } catch (e) {}
  }

  window.TesslyDateRange = {
    get: snapshot,
    set: setDateFilter,
    setDateFilter: setDateFilter,
    setMonthFilter: setMonthFilter,
    setQuarterFilter: setQuarterFilter,
    setYearFilter: setYearFilter,
    resetDateFilter: resetDateFilter,
    clearDateFilter: clearDateFilter,
    getBillingMonthRange: getBillingMonthRange,
    getCurrentBillingCycleRange: getCurrentBillingCycleRange,
    matchesDateFilter: matchesDateFilter,
    subscribe: subscribe,
    open: open,
    close: close,
    toggle: toggle,
    isOpen: isOpen,
    _label: labelFor,
    _normalizeToIso: normalizeToIso
  };
})();
