// Responsive helpers (pairs with assets/responsive.css).
// Presentation only: it adds data-* attributes and shrinks oversized numbers. It never changes
// text, data, event handlers or React-owned classes, so app logic and workflows are untouched.
//
//  1. Data tables → labelled cards on phones: copies each column header onto its cells as
//     data-label so CSS can show "Amount ........ ₹1,80,000" inside a card per row.
//  2. Wide tables on tablet/desktop: flags the scroll box with data-scroll-x / -start / -end so
//     CSS can draw an edge fade hinting that more columns are reachable sideways.
//  3. KPI figures: steps the font size down until the figure fits its tile on one line, instead of
//     breaking a number across lines ("₹48,225.5 | 8").
(function () {
  if (typeof window === 'undefined' || window.__responsiveHelpers) return;
  window.__responsiveHelpers = true;

  var CARD_TABLES = '.table-wrap > table';
  // Big single-line figures that shrink to fit their tile (see responsive.css).
  var FIT_FIGURES = '.kpi__value, .inex-sum__value, .cf-tile__value, .dd-hero__value, .dl-col__total, .dl-fc__big, .fi-leader__fig, .ou-sum__fig, .td-rev__fig';

  function headerLabels(table) {
    var row = table.tHead && table.tHead.rows[table.tHead.rows.length - 1];
    if (!row) return null;
    var labels = [];
    for (var i = 0; i < row.cells.length; i++) {
      var th = row.cells[i];
      var text = (th.getAttribute('aria-label') || th.textContent || '').replace(/\s+/g, ' ').trim();
      var span = th.colSpan || 1;
      for (var k = 0; k < span; k++) labels.push(text);
    }
    return labels;
  }

  function isActionCell(td) {
    // A cell whose only content is icon buttons / small action buttons (edit, delete, view…).
    var ctrls = td.querySelectorAll('button, a.ibtn, a.btn, [role="button"]');
    if (!ctrls.length) return false;
    var rest = td.textContent || '';
    for (var i = 0; i < ctrls.length; i++) rest = rest.replace(ctrls[i].textContent || '', '');
    return rest.trim() === '';
  }

  function labelTable(table) {
    var labels = headerLabels(table);
    if (!labels || labels.length < 2) return;
    var bodies = table.tBodies;
    var hasDataRows = false;
    for (var b0 = 0; b0 < bodies.length; b0++) {
      var rows0 = bodies[b0].rows;
      for (var r0 = 0; r0 < rows0.length; r0++) {
        var cells0 = rows0[r0].cells;
        if (cells0.length === 1 && ((cells0[0].colSpan || 1) > 1 || cells0[0].querySelector('.empty') || cells0[0].classList.contains('cd-empty-td'))) {
          continue;
        }
        if (rows0[r0].classList.contains('cd-empty-row')) continue;
        hasDataRows = true;
        break;
      }
      if (hasDataRows) break;
    }
    var targetMode = (hasDataRows && labels.length >= 3) ? 'cards' : 'empty';
    if (table.getAttribute('data-rt') !== targetMode) table.setAttribute('data-rt', targetMode);
    for (var b = 0; b < bodies.length; b++) {
      var rows = bodies[b].rows;
      for (var r = 0; r < rows.length; r++) {
        var col = 0;
        var cells = rows[r].cells;
        for (var c = 0; c < cells.length; c++) {
          var td = cells[c];
          var span = td.colSpan || 1;
          if (span > 1 || cells.length === 1) {
            if (!td.hasAttribute('data-rt-full')) td.setAttribute('data-rt-full', '');
          } else {
            var label = labels[col] || '';
            if (td.getAttribute('data-label') !== label) td.setAttribute('data-label', label);
            if (isActionCell(td)) { if (!td.hasAttribute('data-rt-actions')) td.setAttribute('data-rt-actions', ''); }
            else if (td.hasAttribute('data-rt-actions')) td.removeAttribute('data-rt-actions');
          }
          col += span;
        }
      }
    }
  }

  function flagScroll(wrap) {
    var over = wrap.scrollWidth > wrap.clientWidth + 2;
    toggle(wrap, 'data-scroll-x', over);
    toggle(wrap, 'data-scroll-start', over && wrap.scrollLeft > 2);
    toggle(wrap, 'data-scroll-end', over && wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth - 2);
    if (over && !wrap.hasAttribute('tabindex')) wrap.setAttribute('tabindex', '0');
    if (over && !wrap.hasAttribute('role')) wrap.setAttribute('role', 'region');
    if (over && !wrap.__rtScroll) {
      wrap.__rtScroll = true;
      wrap.addEventListener('scroll', function () { flagScroll(wrap); }, { passive: true });
    }
  }

  function toggle(el, attr, on) {
    if (on && !el.hasAttribute(attr)) el.setAttribute(attr, '');
    else if (!on && el.hasAttribute(attr)) el.removeAttribute(attr);
  }

  // Shrink a KPI figure (1px steps, floor 15px) until it fits on one line.
  function fitValue(el) {
    if (!el.isConnected || !el.clientWidth) return;
    if (el.style.fontSize) el.style.removeProperty('font-size');
    var base = parseFloat(getComputedStyle(el).fontSize) || 16;
    var size = base;
    var guard = 0;
    while (el.scrollWidth > el.clientWidth + 1 && size > 15 && guard++ < 24) {
      size -= 1;
      el.style.setProperty('font-size', size + 'px', 'important'); // theme sets it with !important
    }
  }

  var pending = 0;
  function sweep() {
    pending = 0;
    document.querySelectorAll(CARD_TABLES).forEach(labelTable);
    document.querySelectorAll('.table-wrap').forEach(flagScroll);
    document.querySelectorAll(FIT_FIGURES).forEach(fitValue);
    document.querySelectorAll('.top .top__page').forEach(function (t) {
      toggle(t, 'data-overflowing', t.scrollWidth > t.clientWidth + 1);
    });
  }
  function schedule() { if (!pending) pending = setTimeout(sweep, 120); }
  window.__responsiveSweep = sweep; // lets the responsive audit settle layout synchronously

  new MutationObserver(function (muts) {
    if (window.__tlHasRelevantMutation && !window.__tlHasRelevantMutation(muts)) return;
    for (var i = 0; i < muts.length; i++) {
      var t = muts[i].target;
      var el = t.nodeType === 1 ? t : t.parentElement;
      // Ignore our own attribute writes and pure animation ticks elsewhere.
      if (muts[i].type === 'attributes') continue;
      if (el && (el.closest('table, .kpi, .table-wrap, .page, main') || muts[i].addedNodes.length)) { schedule(); return; }
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  window.addEventListener('resize', schedule);

  // A centred modal is positioned by its open animation (inline transform -50%/-50%). If it was
  // opened as a phone bottom sheet and the window then widens past the phone breakpoint (rotating
  // a tablet), that inline transform no longer matches the layout: drop it so the stylesheet's
  // own centring applies.
  var wasPhone = window.innerWidth <= 760;
  window.addEventListener('resize', function () {
    var phone = window.innerWidth <= 760;
    if (phone === wasPhone) return;
    wasPhone = phone;
    document.querySelectorAll('.modal').forEach(function (m) {
      m.style.removeProperty('transform');
      m.style.removeProperty('translate');
    });
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule); else schedule();
})();

// ---------------------------------------------------------------------------------------------
// Phone / tablet "More" sheet (≤ 1024px).
// The footer tab bar's More button used to slide in the full desktop sidebar. On phones and
// tablets it now opens a menu sheet that rises from the tab bar, styled with the same dark
// sidebar palette. Sections come from the app's own nav model (window.__tesslyNav, exposed by
// the main bundle) and are filtered with the same role check the sidebar uses, so every role
// sees exactly the pages it can open. Navigation goes through the app router (pushState).
// ---------------------------------------------------------------------------------------------
(function () {
  if (typeof window === 'undefined' || window.__moreSheet) return;
  window.__moreSheet = true;
  var MAX_W = 1024;
  var FOOTER_IDS = { today: 1, inbox: 1 }; // already one tap away in the tab bar
  var sheet = null, scrim = null, openGroup = null;

  function role() {
    var n = window.__tesslyNav;
    try { return n.getUserRole(window.__currentUser || null); } catch (e) { return null; }
  }
  function allowed(page, sub) {
    var n = window.__tesslyNav;
    try { return n.isRouteAllowed(page, sub, role()); } catch (e) { return true; }
  }
  // Same filtering as the sidebar (index bundle: side__nav render).
  function model() {
    var n = window.__tesslyNav;
    if (!n) return [];
    return n.groups.map(function (g) {
      var items = (g.items || []).filter(function (x) {
        if (x.hidden || FOOTER_IDS[x.id]) return false;
        if (x.id === 'clients') return allowed('clients', null) || allowed('projects', null);
        return allowed(x.id, null);
      }).map(function (item) {
        if (!item.subs) return item;
        var subs = item.subs.filter(function (sub) {
          var sp = item.id, sa = sub.id;
          if (sub.href) { var pts = sub.href.replace(/^\//, '').split('/'); sp = pts[0]; sa = pts[1] || ''; }
          return allowed(sp, sa);
        });
        return Object.assign({}, item, { subs: subs });
      });
      return { label: g.label, items: items };
    }).filter(function (g) { return g.items.length; });
  }

  // Reuse the exact icon the sidebar renders for this item (it stays in the DOM, just hidden).
  function iconFor(item) {
    var a = document.querySelector('.side .nav__item[data-tip="' + item.label.replace(/"/g, '\\"') + '"] svg');
    return a ? a.cloneNode(true).outerHTML : '';
  }
  // Small line icons for sheet sub-links. Keyed "parent/sub" first, then by sub id; unknown → dot.
  var P = {
    userPlus: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M18 8v6M15 11h6"/>',
    building: '<path d="M4.5 20.5v-15A1.5 1.5 0 0 1 6 4h7a1.5 1.5 0 0 1 1.5 1.5v15M14.5 9.5H18a1.5 1.5 0 0 1 1.5 1.5v9.5M3 20.5h18M8 8h3M8 11.5h3M8 15h3"/>',
    folder: '<path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
    columns: '<rect x="3.5" y="4" width="5" height="16" rx="1.5"/><rect x="10.5" y="4" width="5" height="10" rx="1.5"/><rect x="17.5" y="4" width="3" height="6" rx="1.2"/>',
    trend: '<path d="M3.5 17 9 11.5l4 4 7.5-7.5M15 8h5.5v5.5"/>',
    flow: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h6.5"/>',
    template: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M4 9h16M10 9v11.5"/>',
    receipt: '<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3"/>',
    megaphone: '<path d="M4 10v4a1 1 0 0 0 1 1h3l7 4V5L8 9H5a1 1 0 0 0-1 1zM18.5 9.5a3.5 3.5 0 0 1 0 5"/>',
    percent: '<path d="M18 6 6 18"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
    bank: '<path d="M3.5 9.5 12 4.5l8.5 5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3.5 20h17"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    arrowIn: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15"/>',
    arrowOut: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 19.5h15"/>',
    swap: '<path d="M7 4 3.5 7.5 7 11M3.5 7.5H17M17 13l3.5 3.5L17 20M20.5 16.5H7"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
    note: '<path d="M6 3.5h8.5L19 8v12.5H6zM14 3.5V8h5M9 13h6M9 16.5h4"/>',
    box: '<path d="M12 3.5 20 8v8l-8 4.5L4 16V8zM4 8l8 4.5L20 8M12 12.5v8"/>',
    sliders: '<path d="M5 6h9M18 6h1M5 12h3M12 12h7M5 18h11M20 18h-1"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    chart: '<path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.3 2.9-6 6.5-6s6.5 2.7 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.3c2 .8 3.5 2.9 3.5 5.7"/>',
    mail: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m4 6.5 8 6 8-6"/>',
    check: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    plane: '<path d="M21 4 3 11l7 2.5L12.5 21z M10 13.5 21 4"/>',
    wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3M4 7.5V17a2 2 0 0 0 2 2h14V8H6.5A2.5 2.5 0 0 1 4 7.5z"/><circle cx="16" cy="13.5" r="1.2"/>',
    coins: '<ellipse cx="10" cy="7" rx="6" ry="2.5"/><path d="M4 7v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V7M4 11v4c0 1.4 2.7 2.5 6 2.5 1 0 2-.1 2.8-.3M18 12.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8z"/>',
    pen: '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16zM13.5 6.5l4 4"/>',
    payslip: '<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
    tag: '<path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8L20.5 11.5 12.5 19.5z"/><circle cx="8" cy="8" r="1.4"/>',
    layers: '<path d="M4 7.5 12 4l8 3.5-8 3.5zM4 12l8 3.5 8-3.5M4 16.5 12 20l8-3.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    shield: '<path d="M12 3.5 19.5 6v6c0 4.5-3.2 7.6-7.5 8.5-4.3-.9-7.5-4-7.5-8.5V6z"/><path d="m9 12 2 2 4-4"/>',
    dot: '<circle cx="12" cy="12" r="2.2"/>'
  };
  var SUB_ICON = {
    'clients/new': 'userPlus', 'clients/companies': 'building', 'clients/projects': 'folder',
    'deals/board': 'columns', 'deals/forecast': 'trend',
    'outreach/sequences': 'flow', 'outreach/templates': 'template',
    'finance/invoices': 'receipt', 'finance/propagations': 'megaphone', 'finance/commissions': 'percent',
    'finance/settings': 'bank', 'finance/templates': 'template',
    'accounts/dashboard': 'grid', 'accounts/sales': 'arrowIn', 'accounts/expenses': 'arrowOut',
    'accounts/inward-expenses': 'swap', 'accounts/emi': 'calendar', 'accounts/credit-notes': 'note',
    'accounts/assets': 'box', 'accounts/adjustment-entry': 'sliders', 'accounts/profit-loss': 'trend', 'accounts/reports': 'chart',
    'hr/staff': 'users', 'hr/offer-letters': 'mail', 'hr/attendance': 'check', 'hr/daily-reports': 'pen', 'hr/leave': 'plane',
    'tasks': 'check', 'social-calendar': 'calendar', 'reports': 'box', 'audit-log': 'shield',
    'hr/salary': 'wallet', 'hr/advances': 'coins', 'hr/adjustments': 'pen', 'hr/payroll': 'payslip',
    'masters/service-types': 'tag', 'masters/project-stages': 'layers', 'masters/expense-categories': 'arrowOut',
    'masters/asset-categories': 'box', 'masters/leave-types': 'plane', 'masters/branches': 'building',
    'masters/shifts': 'clock', 'masters/roles': 'shield', 'masters/offer-letter-templates': 'template'
  };
  function subIcon(parent, sub) {
    var k = SUB_ICON[parent + '/' + sub.id] || SUB_ICON[sub.id] || 'dot';
    return '<svg class="msheet__sub-ico" viewBox="0 0 24 24" aria-hidden="true">' + P[k] + '</svg>';
  }

  // Same logo the sidebar shows (mark + name), so the mobile/tablet sheet stays on-brand.
  function brandHtml() {
    var src = document.querySelector('.side .brand');
    var b = src ? src.cloneNode(true) : null;
    if (b) {
      b.classList.add('msheet__brand');
      b.removeAttribute('data-tip');
      // Drop GSAP inline transform/opacity only; keep explicit image sizing styles intact.
      [b].concat([].slice.call(b.querySelectorAll('[style]'))).forEach(function (n) {
        if (n.tagName === 'IMG') return;
        n.style.opacity = '';
        n.style.transform = '';
        if (!n.getAttribute('style')) n.removeAttribute('style');
      });
      var img = b.querySelector('.brand__mark img, img');
      if (img) {
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.maxWidth = '100%';
        img.style.maxHeight = '100%';
        img.style.objectFit = 'contain';
        img.style.display = 'block';
      }
      return b.outerHTML;
    }
    return '<a class="brand msheet__brand" href="/today" aria-label="Tessly — Dashboard">' +
      '<span class="brand__mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 7.5 12 4l8 3.5-8 3.5z"/><path d="M4 12l8 3.5 8-3.5"/><path d="M4 16.5 12 20l8-3.5"/></svg></span>' +
      '<span class="brand__name"><b>tessly</b></span></a>';
  }
  function hrefFor(item) {
    try { return window.__tesslyNav.href(item); } catch (e) { return '/' + item.id; }
  }
  function isActive(href) {
    var p = location.pathname;
    return p === href || (href.split('/').length === 2 && p.indexOf(href + '/') === 0);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function render() {
    var groups = model();
    var html = '<div class="msheet__grip" aria-hidden="true"></div>' +
      '<header class="msheet__head">' + brandHtml() + '<button type="button" class="msheet__close" aria-label="Close menu">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>' +
      '<div class="msheet__body">';
    groups.forEach(function (g) {
      html += '<section class="msheet__group"><h3 class="msheet__label">' + esc(g.label) + '</h3><div class="msheet__grid">';
      g.items.forEach(function (item) {
        var subs = item.subs && item.subs.length ? item.subs : null;
        var href = hrefFor(item);
        var anyActive = subs ? subs.some(function (s) { return isActive(s.href || '/' + item.id + '/' + s.id); }) : isActive(href);
        var open = openGroup === item.id;
        html += '<div class="msheet__item' + (anyActive ? ' is-active' : '') + (open ? ' is-open' : '') + '" data-id="' + esc(item.id) + '">' +
          (subs
            ? '<button type="button" class="msheet__link" aria-expanded="' + open + '" data-toggle="' + esc(item.id) + '">'
            : '<a class="msheet__link" href="' + esc(href) + '">') +
          '<span class="msheet__ico">' + iconFor(item) + '</span><span class="msheet__txt">' + esc(item.label) + '</span>' +
          (subs ? '<svg class="msheet__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>' : '</a>');
        if (subs) {
          html += '<div class="msheet__subs" ' + (open ? '' : 'hidden') + '>';
          subs.forEach(function (s) {
            var sh = s.href || '/' + item.id + '/' + s.id;
            html += '<a class="msheet__sub' + (isActive(sh) ? ' is-active' : '') + '" href="' + esc(sh) + '">' + subIcon(item.id, s) + '<span>' + esc(s.label) + '</span></a>';
          });
          html += '</div>';
        }
        html += '</div>';
      });
      html += '</div></section>';
    });
    html += '</div>';
    sheet.innerHTML = html;
  }

  function build() {
    scrim = document.createElement('div');
    scrim.className = 'msheet-scrim';
    sheet = document.createElement('nav');
    sheet.className = 'msheet';
    sheet.id = 'more-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Menu');
    document.body.appendChild(scrim);
    document.body.appendChild(sheet);
    scrim.addEventListener('click', close);
    sheet.addEventListener('click', function (e) {
      var t = e.target.closest('[data-toggle], a, .msheet__close');
      if (!t) return;
      if (t.classList.contains('msheet__close')) { close(); return; }
      if (t.hasAttribute('data-toggle')) {
        var id = t.getAttribute('data-toggle');
        openGroup = openGroup === id ? null : id;
        render();
        var it = sheet.querySelector('.msheet__item[data-id="' + id + '"]');
        if (it && openGroup) it.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return;
      }
      if (t.tagName === 'A') {
        e.preventDefault();
        var href = t.getAttribute('href');
        close();
        if (location.pathname !== href) {
          history.pushState(null, '', href);
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
      }
    });
  }

  function moreButton() { return document.querySelector('.tabbar > button.tabbar__item'); }

  function open() {
    if (!sheet) build();
    // open the section that contains the current page
    openGroup = null;
    model().forEach(function (g) { g.items.forEach(function (it) {
      if (it.subs && it.subs.some(function (s) { return isActive(s.href || '/' + it.id + '/' + s.id); })) openGroup = it.id;
    }); });
    render();
    document.documentElement.classList.add('msheet-open');
    var b = moreButton(); if (b) b.setAttribute('aria-expanded', 'true');
    var act = sheet.querySelector('.msheet__item.is-active');
    if (act) act.scrollIntoView({ block: 'center' });
    setTimeout(function () { var c = sheet.querySelector('.msheet__close'); if (c) c.focus({ preventScroll: true }); }, 30);
  }
  function close() {
    document.documentElement.classList.remove('msheet-open');
    var b = moreButton(); if (b) { b.setAttribute('aria-expanded', 'false'); }
  }
  function isOpen() { return document.documentElement.classList.contains('msheet-open'); }

  // Capture phase on window runs before React's handler, so on phones/tablets the More
  // button opens this sheet and never the sidebar drawer.
  window.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.tabbar > button.tabbar__item');
    if (!b || window.innerWidth > MAX_W) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (isOpen()) close(); else open();
  }, true);
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen()) close(); });
  window.addEventListener('resize', function () { if (window.innerWidth > MAX_W && isOpen()) close(); });
  window.addEventListener('popstate', function () { if (isOpen()) close(); });
})();

// ---------------------------------------------------------------------------------------------
// Template previews (Invoice → Templates, Masters → Offer Letter Templates): the A4 sheet is
// designed at 794px. When the preview stage is narrower (phones / small tablets), render the sheet
// at its true width and zoom it down to fit — a faithful page thumbnail instead of a squeezed,
// clipped layout. Wide stages are left untouched.
// ---------------------------------------------------------------------------------------------
(function () {
  if (typeof window === 'undefined' || window.__sheetFit) return;
  window.__sheetFit = true;
  var SHEET_W = 794;
  var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function (entries) {
    entries.forEach(function (e) { fit(e.target); });
  }) : null;
  var seen = new WeakSet();

  function fit(stage) {
    var cs = getComputedStyle(stage);
    var avail = stage.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    if (avail > 0 && avail < SHEET_W) {
      stage.style.setProperty('--sheet-scale', String(Math.floor((avail / SHEET_W) * 1000) / 1000));
      stage.setAttribute('data-sheet-fit', '');
    } else {
      stage.style.removeProperty('--sheet-scale');
      stage.removeAttribute('data-sheet-fit');
    }
  }
  function scan() {
    document.querySelectorAll('.tmpl-preview__stage').forEach(function (stage) {
      if (!seen.has(stage)) { seen.add(stage); if (ro) ro.observe(stage); }
      fit(stage);
    });
  }
  var queued = false;
  new MutationObserver(function (muts) {
    if (window.__tlHasRelevantMutation && !window.__tlHasRelevantMutation(muts)) return;
    if (queued) return; queued = true;
    requestAnimationFrame(function () { queued = false; scan(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('resize', scan);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
})();

/* Deal board fits the screen: the stage columns take exactly the height left
   below the header and toolbar, so the whole board shows without scrolling the
   page (cards scroll inside each column). Layout-only. */
(function () {
  function docTop(el) { var y = 0; while (el) { y += el.offsetTop; el = el.offsetParent; } return y; }
  function fit() {
    var board = document.querySelector('.dl-board');
    if (!board) return;
    var top = docTop(board);
    // everything the page puts below the board (its own padding, the page
    // bottom padding that clears the phone tab bar, margins…)
    // only count the app's own layout up to (and including) .main — elements
    // that browser extensions inject into <body> must not shrink the board
    var below = 0, el = board, stop = board.closest('.main');
    stop = stop ? stop.parentElement : document.documentElement;
    while (el && el !== stop) {
      var cs = getComputedStyle(el);
      if (el !== board) below += (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
      below += parseFloat(cs.marginBottom) || 0;
      for (var sib = el.nextElementSibling; sib; sib = sib.nextElementSibling) {
        var ss = getComputedStyle(sib);
        if (ss.position === 'absolute' || ss.position === 'fixed' || ss.position === 'sticky' || ss.display === 'none' || ss.visibility === 'hidden') continue;
        below += sib.offsetHeight + (parseFloat(ss.marginTop) || 0) + (parseFloat(ss.marginBottom) || 0);
      }
      el = el.parentElement;
    }
    // board chrome around the columns: its padding plus the horizontal scrollbar
    var col = board.querySelector('.dl-col');
    var chrome = col ? board.offsetHeight - col.offsetHeight : 0;
    var avail = Math.floor(window.innerHeight - top - chrome - Math.max(below, 16)) - 1; // -1: sub-pixel rounding
    var v = Math.max(360, avail) + 'px';
    if (board.style.getPropertyValue('--dl-avail') !== v) board.style.setProperty('--dl-avail', v);
  }
  var queued = false;
  function schedule(muts) {
    if (Array.isArray(muts) && window.__tlHasRelevantMutation && !window.__tlHasRelevantMutation(muts)) return;
    if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; fit(); });
  }
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('resize', schedule);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule); else schedule();
})();

/* Deal board safety net: a card is dimmed (opacity .3) while it is dragged.
   If a drag is cancelled, dropped on its own column or undone mid-animation
   that dim could stick. Once no card is being dragged, clear any leftover dim. */
(function () {
  var t = 0;
  function heal() {
    clearTimeout(t);
    t = setTimeout(function () {
      if (document.querySelector('.dl-card--lifted')) { heal(); return; }
      document.querySelectorAll('.dl-board .dl-card').forEach(function (c) {
        var op = parseFloat(c.style.opacity);
        if (!isNaN(op) && op < 1) c.style.removeProperty('opacity');
        if (c.style.visibility === 'hidden' && !document.querySelector('.dl-card--flying')) c.style.removeProperty('visibility');
      });
    }, 900);
  }
  ['pointerup', 'pointercancel'].forEach(function (ev) { window.addEventListener(ev, function () { if (document.querySelector('.dl-board')) heal(); }, true); });
  ['tessly:deal-moved', 'tessly:deal-move-pre'].forEach(function (ev) { window.addEventListener(ev, heal); });
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('.toast, [class*="toast"]') && document.querySelector('.dl-board')) heal(); }, true);
})();

// ---------------------------------------------------------------------------------------------
// No zoom. The viewport meta (maximum-scale=1, user-scalable=no) covers Android and stops iOS
// zooming into focused inputs; iOS Safari ignores user-scalable for pinch, so block its gesture
// events and multi-touch moves here. On desktop, block Ctrl/⌘ + wheel (also trackpad pinch) and
// Ctrl/⌘ + / − / 0. Scrolling and in-page panning keep working.
// ---------------------------------------------------------------------------------------------
(function () {
  if (typeof window === 'undefined' || window.__noZoom) return;
  window.__noZoom = true;
  var stop = function (e) { e.preventDefault(); };
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (t) {
    document.addEventListener(t, stop, { passive: false });
  });
  document.addEventListener('touchmove', function (e) {
    if ((e.touches && e.touches.length > 1) || (typeof e.scale === 'number' && e.scale !== 1)) e.preventDefault();
  }, { passive: false });
  window.addEventListener('wheel', function (e) {
    if (e.ctrlKey || e.metaKey) e.preventDefault();
  }, { passive: false });
  window.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    var k = e.key;
    if (k === '+' || k === '=' || k === '-' || k === '_' || k === '0' || e.code === 'NumpadAdd' || e.code === 'NumpadSubtract' || e.code === 'Numpad0') {
      e.preventDefault();
    }
  });
})();
