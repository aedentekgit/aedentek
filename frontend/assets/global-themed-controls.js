/**
 * Global Themed Controls Engine for Tessly CRM
 * 1. Theme-based dropdowns positioned strictly below the value only
 * 2. Theme-based monthly calendar picker
 * 3. Complete removal of up/down spin buttons on number inputs
 * 4. Strict numeric validation on number inputs (digits & decimals only)
 */

(function () {
  'use strict';

  // State
  let activeDropdown = null;
  let activeCalendar = null;

  const OVERLAY_SEL = '.tl-tbl-popover, .theme-dropdown, .theme-calendar, .tl-combo-input, .tl-dialog-scrim, .toasts, .toast';
  function isOverlayEl(node) {
    if (!node || node.nodeType !== 1) return false;
    return Boolean((node.matches && node.matches(OVERLAY_SEL)) || (node.closest && node.closest(OVERLAY_SEL)));
  }
  function hasRelevantDomMutation(muts) {
    if (!muts || !muts.length) return true;
    for (let i = 0; i < muts.length; i++) {
      const m = muts[i];
      if (m.type === 'attributes') continue;
      const t = m.target && (m.target.nodeType === 1 ? m.target : m.target.parentElement);
      if (isOverlayEl(t)) continue;
      if (m.type === 'childList') {
        let nonOverlay = false;
        for (let a = 0; a < m.addedNodes.length; a++) {
          if (!isOverlayEl(m.addedNodes[a])) { nonOverlay = true; break; }
        }
        if (!nonOverlay && !m.addedNodes.length) {
          for (let r = 0; r < m.removedNodes.length; r++) {
            if (!isOverlayEl(m.removedNodes[r])) { nonOverlay = true; break; }
          }
        }
        if (!nonOverlay && (m.addedNodes.length || m.removedNodes.length)) continue;
      }
      return true;
    }
    return false;
  }
  window.__tlHasRelevantMutation = hasRelevantDomMutation;

  function closeAll() {
    if (activeDropdown) {
      if (activeDropdown._cleanupCombo) activeDropdown._cleanupCombo();
      if (activeDropdown._cleanupScroll) activeDropdown._cleanupScroll();
      if (activeDropdown._cleanupKey) activeDropdown._cleanupKey();
      activeDropdown.remove();
      activeDropdown = null;
    }
    if (activeCalendar) {
      if (activeCalendar._cleanupScroll) activeCalendar._cleanupScroll();
      activeCalendar.remove();
      activeCalendar = null;
    }
  }

  function attachScrollDismiss(popupEl, anchorEl, onSettle) {
    if (!popupEl || !anchorEl) return () => {};
    popupEl.style.overscrollBehavior = 'contain';
    const initRect = anchorEl.getBoundingClientRect();
    const initVw = window.innerWidth;
    let anchorTop = initRect.top;
    let anchorLeft = initRect.left;
    let rafCheck = 0;
    let sawScroll = false;

    const checkMoved = () => {
      if (!popupEl.isConnected) return false;
      if (!anchorEl.isConnected) { closeAll(); return true; }
      const cur = anchorEl.getBoundingClientRect();
      if (Math.abs(cur.top - anchorTop) >= 2 || Math.abs(cur.left - anchorLeft) >= 2) {
        closeAll();
        return true;
      }
      return false;
    };

    const isAncestorScroll = (target) => {
      if (!target) return false;
      if (target === document || target === document.documentElement || target === document.body) return true;
      return target instanceof Node && target.contains(anchorEl);
    };

    const onScroll = (ev) => {
      if (ev.target && ev.target instanceof Node && popupEl.contains(ev.target)) return;
      if (!isAncestorScroll(ev.target)) return;
      sawScroll = true;
      checkMoved();
    };
    const onWheel = (ev) => {
      if (ev.target && ev.target instanceof Node && popupEl.contains(ev.target)) return;
      sawScroll = true;
      cancelAnimationFrame(rafCheck);
      rafCheck = requestAnimationFrame(checkMoved);
    };
    const onResize = () => {
      // Virtual keyboard open/close changes viewport height without changing width:
      // keep active combobox open and reposition rather than dismissing mid-typing.
      if (Math.abs(window.innerWidth - initVw) > 2) {
        closeAll();
        return;
      }
      if (!popupEl.isConnected || !anchorEl.isConnected) {
        closeAll();
        return;
      }
      const cur = anchorEl.getBoundingClientRect();
      anchorTop = cur.top;
      anchorLeft = cur.left;
      if (typeof onSettle === 'function') onSettle();
    };
    // If a drawer/modal is still finishing a CSS entrance slide (with no scroll),
    // re-place smoothly as it settles instead of falsely dismissing the open menu.
    const resyncIfSettling = () => {
      if (sawScroll || (activeDropdown !== popupEl && activeCalendar !== popupEl) || !popupEl.isConnected) return;
      if (!anchorEl.isConnected) { closeAll(); return; }
      const cur = anchorEl.getBoundingClientRect();
      anchorTop = cur.top;
      anchorLeft = cur.left;
      if (typeof onSettle === 'function') onSettle();
    };
    const settleTimers = [60, 150, 280].map((ms) => setTimeout(resyncIfSettling, ms));
    const slideAncestor = anchorEl.closest ? anchorEl.closest('.drawer, .modal, [role="dialog"]') : null;
    if (slideAncestor) slideAncestor.addEventListener('transitionend', resyncIfSettling);

    window.addEventListener('scroll', onScroll, true);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('wheel', onWheel, { capture: true, passive: true });
    window.addEventListener('resize', onResize);

    return () => {
      settleTimers.forEach(clearTimeout);
      if (slideAncestor) slideAncestor.removeEventListener('transitionend', resyncIfSettling);
      cancelAnimationFrame(rafCheck);
      window.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('resize', onResize);
    };
  }

  // --- 0. GLOBAL SELECT PLACEHOLDER ---
  // A native <select> with an empty value always DISPLAYS its first option as
  // if it were the default. For every unselected single-select that has no
  // empty-value option of its own, we add a leading "Select…" item so the
  // closed control and the themed dropdown both make "nothing chosen" visible
  // instead of silently pre-selecting the first entry.
  //
  // Guards keep this surgical:
  //   - multiple / size>1 / disabled selects are untouched
  //   - selects that already own an empty-value option are untouched
  //   - selects with a real selection (incl. explicit defaults like "All")
  //     keep their value and are NOT modified
  //   - React re-renders that strip the option are healed by the observer
  // Read the value React actually holds for a controlled select. When no
  // matching option exists the DOM falls back to the first option, so the DOM
  // `value` alone cannot tell "nothing selected" from "first option picked".
  function reactControlledValue(sel) {
    const key = Object.keys(sel).find((k) => k.startsWith('__reactProps$'));
    if (key && sel[key] && sel[key].value !== undefined) return sel[key].value;
    return null; // not React-controlled -> fall back to the DOM value
  }
  function ensureSelectPlaceholders(root) {
    (root || document).querySelectorAll('select').forEach((sel) => {
      if (sel.disabled || sel.hasAttribute('multiple') || sel.size > 1) return;
      if (sel.getAttribute('data-tl-ph') === 'skip') return;
      const opts = sel.options;
      for (let i = 0; i < opts.length; i++) if (!opts[i].value) return; // own placeholder already
      const controlled = reactControlledValue(sel);
      const effValue = controlled !== null ? controlled : sel.value;
      if (effValue !== '') return; // real default or user selection -> leave alone
      const ph = document.createElement('option');
      ph.value = '';
      ph.textContent = 'Select\u2026';
      ph.dataset.tlPh = '1';
      sel.insertBefore(ph, sel.firstChild);
      sel.selectedIndex = 0; // make "Select…" the live displayed value immediately
    });
  }
  let phQueued = false;
  function queuePlaceholders(muts) {
    if (muts && !hasRelevantDomMutation(muts)) return;
    if (phQueued) return;
    phQueued = true;
    requestAnimationFrame(() => { phQueued = false; ensureSelectPlaceholders(document); });
  }
  new MutationObserver(queuePlaceholders).observe(document.documentElement, { childList: true, subtree: true });
  queuePlaceholders();

  // --- 1. THEME-BASED DROPDOWN BELOW VALUE ONLY ---
  /**
   * Align and size a portal dropdown strictly against its visual trigger element.
   * Compact icon-only triggers (< 56px wide, e.g. mobile branch button) expand to a
   * readable minimum width; all normal controls match the trigger input's exact width.
   */
  function placeDropdownMenu(dropdown, anchorEl, fallbackRect, opts = {}) {
    const GAP = 4, MARGIN = 12;
    const minH = opts.minH || 120;
    const maxMenuH = opts.maxMenuH || 0;
    const iconMinW = opts.iconMinW || 180;
    const cur = (anchorEl && anchorEl.isConnected) ? anchorEl.getBoundingClientRect() : fallbackRect;
    const vw = window.innerWidth;
    const w = cur.width < 56
      ? Math.min(Math.max(cur.width, iconMinW), vw - 24)
      : Math.min(cur.width, vw - 24);
    let leftPx = cur.left;
    if (leftPx + w > vw - MARGIN) leftPx = Math.max(MARGIN, vw - w - MARGIN);

    dropdown.style.maxHeight = 'none';
    dropdown.style.left = `${Math.round(leftPx)}px`;
    dropdown.style.width = `${w}px`;
    dropdown.style.minWidth = `${w}px`;
    dropdown.style.maxWidth = `${w}px`;

    const rawNatural = dropdown.scrollHeight + (dropdown.offsetHeight - dropdown.clientHeight);
    const natural = maxMenuH > 0 ? Math.min(maxMenuH, rawNatural) : rawNatural;
    const below = window.innerHeight - cur.bottom - GAP - MARGIN;
    const above = cur.top - GAP - MARGIN;
    let h, topPx;
    if (opts.preferDownThreshold) {
      if (below >= opts.preferDownThreshold || below >= above) {
        h = Math.max(minH, Math.min(natural, below));
        topPx = cur.bottom + GAP;
      } else {
        h = Math.max(minH, Math.min(natural, above));
        topPx = cur.top - GAP - h;
      }
      dropdown.style.maxHeight = `${Math.ceil(h)}px`;
      dropdown.style.overflow = 'hidden';
    } else {
      if (natural <= below) { h = natural; topPx = cur.bottom + GAP; }
      else if (above > below) { h = Math.max(minH, Math.min(natural, above)); topPx = cur.top - GAP - h; }
      else { h = Math.max(minH, below); topPx = cur.bottom + GAP; }
      dropdown.style.maxHeight = `${Math.ceil(h)}px`;
      dropdown.style.overflowY = natural > Math.ceil(h) ? 'auto' : 'hidden';
      dropdown.style.overflowX = 'hidden';
    }
    dropdown.style.top = `${Math.max(MARGIN, Math.floor(topPx))}px`;
  }

  function getControlLabel(el, fallback) {
    if (!el) return fallback || 'Select option';
    const aria = el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title'));
    if (aria) return aria;
    if (el.id) {
      const lbl = document.querySelector(`label[for="${CSS && CSS.escape ? CSS.escape(el.id) : el.id}"]`);
      if (lbl && lbl.textContent) return lbl.textContent.trim();
    }
    const field = el.closest && el.closest('.field, .fg, label');
    const lblEl = field ? (field.tagName === 'LABEL' ? field : field.querySelector('label, .lbl, .field__label')) : null;
    if (lblEl && lblEl.textContent) return lblEl.textContent.replace(/\*/g, '').trim();
    return fallback || 'Select option';
  }

  /**
   * Mount a single-border inline combobox text input directly over an eligible
   * dropdown trigger (>= 56px wide) so users type-to-filter inside the field
   * itself without an extra search bar inside the dropdown menu.
   */
  function createInlineComboInput(anchorEl, opts = {}) {
    if (!anchorEl || !anchorEl.isConnected) return null;
    const rect = anchorEl.getBoundingClientRect();
    const cs = window.getComputedStyle(anchorEl);
    if (rect.width < 56 || rect.height < 20 || cs.visibility === 'hidden' || cs.opacity === '0') {
      return null;
    }

    const combo = document.createElement('input');
    combo.type = 'text';
    combo.className = 'tl-combo-input' + (opts.hasSelection ? ' has-value' : '');
    combo.setAttribute('role', 'combobox');
    combo.setAttribute('aria-expanded', 'true');
    combo.setAttribute('aria-autocomplete', 'list');
    if (opts.ariaControls) combo.setAttribute('aria-controls', opts.ariaControls);
    if (opts.ariaLabel) combo.setAttribute('aria-label', opts.ariaLabel);
    combo.setAttribute('autocomplete', 'off');
    combo.setAttribute('autocorrect', 'off');
    combo.setAttribute('autocapitalize', 'none');
    combo.setAttribute('spellcheck', 'false');
    combo.placeholder = opts.initialLabel || 'Type to search…';
    if (opts.initialQuery) combo.value = opts.initialQuery;

    const syncPosition = () => {
      if (!combo.isConnected || !anchorEl.isConnected) return;
      const r = anchorEl.getBoundingClientRect();
      const style = window.getComputedStyle(anchorEl);
      const radius = style.borderRadius && style.borderRadius !== '0px' ? style.borderRadius : '10px';
      const padL = parseFloat(style.paddingLeft) || 12;
      combo.style.top = `${r.top}px`;
      combo.style.left = `${r.left}px`;
      combo.style.width = `${r.width}px`;
      combo.style.height = `${r.height}px`;
      combo.style.borderRadius = radius;
      combo.style.paddingLeft = `${Math.max(10, Math.min(padL, 14))}px`;
      combo.style.fontFamily = style.fontFamily || 'inherit';
      const numFs = parseFloat(style.fontSize) || 13.5;
      const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      combo.style.fontSize = isCoarse ? `${Math.max(16, numFs)}px` : `${numFs}px`;
      combo.style.fontWeight = style.fontWeight || '500';
      combo.style.lineHeight = `${Math.max(18, Math.round(r.height - 2))}px`;
    };

    syncPosition();
    document.body.appendChild(combo);
    combo.style.zIndex = '2147483001';
    focusWithoutScroll(combo);
    if (combo.value) {
      try { combo.setSelectionRange(combo.value.length, combo.value.length); } catch {}
    }

    combo.addEventListener('pointerdown', (ev) => {
      const r = combo.getBoundingClientRect();
      if (r.right - ev.clientX <= 28) {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof opts.onChevronToggle === 'function') opts.onChevronToggle();
        return;
      }
      ev.stopPropagation();
    });
    combo.addEventListener('click', (ev) => ev.stopPropagation());
    combo.addEventListener('input', () => {
      if (typeof opts.onInput === 'function') opts.onInput(combo.value);
    });

    requestAnimationFrame(() => {
      if (!combo.isConnected) return;
      syncPosition();
    });

    return {
      input: combo,
      syncPosition,
      cleanup() {
        if (combo.isConnected) combo.remove();
      },
      focusAnchor() {
        const target = opts.focusEl || anchorEl;
        if (target && target.isConnected) focusWithoutScroll(target);
      },
      setLabel(label, hasSel) {
        combo.placeholder = label || 'Type to search…';
        combo.classList.toggle('has-value', Boolean(hasSel));
      }
    };
  }

  function openThemedSelect(select, initialQuery = '') {
    closeAll();
    const anchorEl = (select.closest && select.closest('.top__branch')) || select;
    const rect = anchorEl.getBoundingClientRect();
    const dropdown = document.createElement('div');
    dropdown.id = 'tl-active-dropdown';
    dropdown.className = 'theme-dropdown';
    dropdown.setAttribute('role', 'listbox');
    dropdown._anchor = anchorEl;
    dropdown.style.position = 'fixed';
    dropdown.style.zIndex = '2147483000';

    const wInit = rect.width < 56
      ? Math.min(Math.max(rect.width, 180), window.innerWidth - 24)
      : Math.min(rect.width, window.innerWidth - 24);
    let left = rect.left;
    if (left + wInit > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - wInit - 12);
    }

    dropdown.style.top = `${rect.bottom + 4}px`;
    dropdown.style.left = `${Math.round(left)}px`;
    dropdown.style.width = `${wInit}px`;
    dropdown.style.minWidth = `${wInit}px`;
    dropdown.style.maxWidth = `${wInit}px`;

    const rawOptions = Array.from(select.options || [])
      .filter((opt) => !(opt.disabled && !opt.value))
      .map((opt) => ({
        value: opt.value,
        label: opt.textContent || opt.label || '',
        disabled: Boolean(opt.disabled),
        isPlaceholder: !opt.value && !opt.disabled
      }));

    const selectedOpt = rawOptions.find((o) => o.value === select.value);
    const hasSelection = Boolean(selectedOpt && !selectedOpt.isPlaceholder);
    const currentLabel = selectedOpt ? selectedOpt.label : 'Select…';
    let searchTerm = String(initialQuery || '').trim().toLowerCase();
    let focusedIndex = -1;

    function highlightItem(items, index) {
      items.forEach((it, i) => {
        it.classList.toggle('is-focused', i === index);
        if (i === index) it.scrollIntoView({ block: 'nearest' });
      });
    }

    function renderItems() {
      const filtered = searchTerm
        ? rawOptions.filter((o) => !o.isPlaceholder && o.label.toLowerCase().includes(searchTerm))
        : rawOptions;

      if (focusedIndex < 0) {
        const selIdx = filtered.findIndex((o) => o.value === select.value);
        focusedIndex = selIdx >= 0 ? selIdx : 0;
      } else if (focusedIndex >= filtered.length) {
        focusedIndex = Math.max(0, filtered.length - 1);
      }

      dropdown.innerHTML = '';
      if (!filtered.length) {
        const empty = document.createElement('div');
        empty.className = 'theme-dropdown-item is-placeholder';
        empty.textContent = 'No matching options';
        dropdown.appendChild(empty);
        return;
      }

      filtered.forEach((opt, idx) => {
        const isSel = opt.value === select.value;
        const item = document.createElement('div');
        item.className = 'theme-dropdown-item'
          + (isSel ? ' is-selected' : '')
          + (opt.isPlaceholder ? ' is-placeholder' : '')
          + (idx === focusedIndex ? ' is-focused' : '');
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', isSel ? 'true' : 'false');
        item.setAttribute('data-value', opt.value);
        if (opt.disabled) item.setAttribute('aria-disabled', 'true');
        item.setAttribute('tabindex', '-1');

        const textSpan = document.createElement('span');
        textSpan.className = 'theme-dropdown-text';
        textSpan.textContent = opt.label;
        item.appendChild(textSpan);

        if (isSel && !opt.isPlaceholder) {
          const checkIcon = document.createElement('span');
          checkIcon.className = 'theme-dropdown-check';
          checkIcon.innerHTML = `<svg class="ico" viewBox="0 0 24 24" style="width:15px;height:15px;stroke-width:2.5;"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
          item.appendChild(checkIcon);
        }

        item.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (opt.disabled) return;
          selectOption(select, opt.value);
          if (combo) combo.focusAnchor();
          closeAll();
        });

        dropdown.appendChild(item);
      });
    }

    let combo = null;
    function place() {
      placeDropdownMenu(dropdown, anchorEl, rect, { minH: 120, iconMinW: 180 });
      if (combo) combo.syncPosition();
    }

    renderItems();
    document.body.appendChild(dropdown);
    activeDropdown = dropdown;

    combo = createInlineComboInput(anchorEl, {
      focusEl: select,
      initialLabel: currentLabel,
      hasSelection,
      ariaLabel: getControlLabel(select, currentLabel),
      ariaControls: dropdown.id,
      initialQuery,
      onInput: (val) => {
        searchTerm = String(val || '').trim().toLowerCase();
        focusedIndex = 0;
        renderItems();
        place();
      },
      onChevronToggle: () => {
        if (combo) combo.focusAnchor();
        closeAll();
      }
    });
    dropdown._cleanupCombo = () => { if (combo) combo.cleanup(); };

    place();
    requestAnimationFrame(() => { if (activeDropdown === dropdown) place(); });
    dropdown._cleanupScroll = attachScrollDismiss(dropdown, anchorEl, place);

    // Scroll selected item inside the panel without scrolling outer containers
    const selectedItem = dropdown.querySelector('.is-selected');
    if (selectedItem && dropdown.scrollHeight > dropdown.clientHeight) {
      dropdown.scrollTop = Math.max(0, selectedItem.offsetTop - Math.floor((dropdown.clientHeight - selectedItem.offsetHeight) / 2));
    }

    // Keyboard navigation
    function handleKeyDown(ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        if (combo) combo.focusAnchor();
        closeAll();
        return;
      }
      if (ev.key === 'Tab') {
        if (combo) combo.focusAnchor();
        closeAll();
        return;
      }

      const inCombo = combo && document.activeElement === combo.input;
      const items = Array.from(dropdown.querySelectorAll('.theme-dropdown-item[data-value]'));
      if (!items.length) return;

      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        focusedIndex = (focusedIndex + 1) % items.length;
        highlightItem(items, focusedIndex);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        focusedIndex = (focusedIndex - 1 + items.length) % items.length;
        highlightItem(items, focusedIndex);
      } else if (ev.key === 'Enter' || (!inCombo && ev.key === ' ')) {
        ev.preventDefault();
        if (items[focusedIndex]) {
          const val = items[focusedIndex].getAttribute('data-value');
          selectOption(select, val);
          if (combo) combo.focusAnchor();
          closeAll();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown, { once: false, capture: true });
    dropdown._cleanupKey = () => document.removeEventListener('keydown', handleKeyDown, { capture: true });
  }

  function selectOption(select, value) {
    if (select.value === value) return;
    const proto = Object.getPrototypeOf(select);
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) {
      desc.set.call(select, value);
    } else {
      select.value = value;
    }
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function resolveTargetSelect(target) {
    if (!target || !target.closest) return null;
    if (target.closest('.theme-dropdown')) return null;
    const direct = target.closest('select');
    if (direct) return direct;
    const lbl = target.closest('label');
    if (!lbl || target.closest('input, textarea, button, a')) return null;
    const ctrl = lbl.control || (lbl.htmlFor ? document.getElementById(lbl.htmlFor) : null) || lbl.querySelector('select');
    return ctrl && ctrl.tagName === 'SELECT' ? ctrl : null;
  }

  function isEligibleSelect(sel) {
    return Boolean(sel && !sel.disabled && !sel.hasAttribute('multiple') && !(sel.size > 1));
  }

  function focusWithoutScroll(el) {
    try { el.focus({ preventScroll: true }); } catch { el.focus(); }
  }

  let skipNextClickOpen = false;

  // Intercept pointerdown/mousedown/mouseup/click on native <select> AND its <label> title
  document.addEventListener('pointerdown', (ev) => {
    if (
      ev.target && ev.target.closest && (
        ev.target.closest('.theme-dropdown') ||
        ev.target.closest('.theme-calendar') ||
        ev.target.closest('.tl-combo-input') ||
        ev.target.closest('.tl-branch-ms__trigger') ||
        ev.target.closest('.tc-multi-dd__trigger')
      )
    ) return;
    const sel = resolveTargetSelect(ev.target);
    if (isEligibleSelect(sel)) {
      ev.preventDefault();
      ev.stopPropagation();
      const anchorEl = (sel.closest && sel.closest('.top__branch')) || sel;
      if (activeDropdown && activeDropdown._anchor === anchorEl) {
        skipNextClickOpen = true;
        focusWithoutScroll(sel);
        closeAll();
        return;
      }
      skipNextClickOpen = false;
      focusWithoutScroll(sel);
      openThemedSelect(sel);
    } else if (!isDateInput(ev.target) && !isMonth(ev.target)) {
      closeAll();
    }
  }, true);

  ['mousedown', 'mouseup', 'click'].forEach((type) => {
    document.addEventListener(type, (ev) => {
      const sel = resolveTargetSelect(ev.target);
      if (isEligibleSelect(sel)) {
        ev.preventDefault();
        if (type === 'click') {
          ev.stopPropagation();
          if (skipNextClickOpen) {
            skipNextClickOpen = false;
            return;
          }
          focusWithoutScroll(sel);
          if (!activeDropdown) openThemedSelect(sel);
        }
      }
    }, true);
  });

  document.addEventListener('keydown', (ev) => {
    if (activeDropdown) return;
    const sel = ev.target && ev.target.tagName === 'SELECT' ? ev.target : null;
    if (!isEligibleSelect(sel)) return;
    const isOpenKey = ev.key === ' ' || ev.key === 'Enter' || ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'F4' || (ev.altKey && ev.key === 'ArrowDown');
    const isTypeChar = ev.key && ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
    if (isOpenKey || isTypeChar) {
      ev.preventDefault();
      ev.stopPropagation();
      openThemedSelect(sel, isTypeChar ? ev.key : '');
    }
  }, true);

  try {
    if (typeof HTMLSelectElement !== 'undefined' && HTMLSelectElement.prototype && HTMLSelectElement.prototype.showPicker) {
      const nativeSelectShow = HTMLSelectElement.prototype.showPicker;
      HTMLSelectElement.prototype.showPicker = function () {
        if (isEligibleSelect(this)) { openThemedSelect(this); return undefined; }
        return nativeSelectShow.apply(this, arguments);
      };
    }
  } catch (e) { /* ignore */ }

  // Multi-branch dropdown menu rendered in the shared theme-dropdown portal
  window.__tlOpenMultiBranchDropdown = function openMultiBranchDropdown({
    anchor,
    options = [],
    selected = '',
    allowAll = false,
    multiple = true,
    disabled = false,
    onChange
  }) {
    if (!anchor || disabled) return false;
    if (activeDropdown && activeDropdown._anchor === anchor) {
      closeAll();
      return false;
    }
    closeAll();

    const ALL_RX = /^all(\s+branches)?$/i;
    const isMulti = multiple !== false;
    const parseList = (raw) => {
      if (window.TesslyBranch && typeof window.TesslyBranch.splitList === 'function') {
        return window.TesslyBranch.splitList(raw);
      }
      return String(raw || '').split(',').map((s) => s.trim()).filter(Boolean);
    };

    let current = parseList(selected);
    if (!isMulti && current.length > 1) current = current.slice(0, 1);
    const rect = anchor.getBoundingClientRect();
    const dropdown = document.createElement('div');
    dropdown.className = 'theme-dropdown tl-branch-ms__menu';
    dropdown.setAttribute('role', 'listbox');
    dropdown.setAttribute('aria-multiselectable', isMulti ? 'true' : 'false');
    dropdown._anchor = anchor;
    dropdown.style.position = 'fixed';
    dropdown.style.zIndex = '2147483000';

    const minWidth = rect.width < 56
      ? Math.min(Math.max(rect.width, 180), window.innerWidth - 24)
      : Math.min(rect.width, window.innerWidth - 24);
    let left = rect.left;
    if (left + minWidth > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - minWidth - 12);
    }
    dropdown.style.top = `${rect.bottom + 4}px`;
    dropdown.style.left = `${Math.round(left)}px`;
    dropdown.style.width = `${minWidth}px`;
    dropdown.style.minWidth = `${minWidth}px`;
    dropdown.style.maxWidth = `${minWidth}px`;

    const allOpts = allowAll ? ['All Branches', ...options.filter((b) => !ALL_RX.test(b))] : options.filter((b) => !ALL_RX.test(b));
    let searchTerm = '';
    let focusedIndex = 0;

    const getBranchLabel = () => {
      if (current.length) return current.join(', ');
      return allowAll ? 'All Branches' : 'Select branch';
    };

    const isItemSelected = (optName) => {
      if (ALL_RX.test(optName)) return current.some((c) => ALL_RX.test(c));
      if (current.some((c) => ALL_RX.test(c))) return false;
      return current.some((c) => c.toLowerCase() === String(optName).toLowerCase());
    };

    const toggleOpt = (optName) => {
      if (!isMulti) {
        current = ALL_RX.test(optName) ? ['All Branches'] : [optName];
        if (typeof onChange === 'function') {
          onChange(current[0] || '');
        }
        if (combo) combo.focusAnchor();
        closeAll();
        return;
      }
      if (ALL_RX.test(optName)) {
        current = ['All Branches'];
      } else {
        const clean = current.filter((c) => !ALL_RX.test(c));
        const idx = clean.findIndex((c) => c.toLowerCase() === String(optName).toLowerCase());
        if (idx >= 0) clean.splice(idx, 1);
        else clean.push(optName);
        current = clean;
      }
      renderItems();
      if (combo) combo.setLabel(getBranchLabel(), current.length > 0);
      if (typeof onChange === 'function') {
        onChange(current.join(', '));
      }
    };

    const hint = document.createElement('div');
    hint.className = 'tl-branch-ms__hint';
    dropdown.appendChild(hint);

    const listWrap = document.createElement('div');
    listWrap.className = 'tl-branch-ms__list';
    dropdown.appendChild(listWrap);

    let combo = null;
    function place() {
      placeDropdownMenu(dropdown, anchor, rect, { minH: 140, maxMenuH: 276, preferDownThreshold: 180, iconMinW: 180 });
      if (combo) combo.syncPosition();
    }

    function renderItems() {
      const isAll = current.some((c) => ALL_RX.test(c));
      const specific = isAll ? [] : current;
      const selCount = specific.length;

      hint.innerHTML = '';
      const hintTxt = document.createElement('span');
      hintTxt.textContent = isAll
        ? 'All branches active'
        : (!isMulti ? 'Select 1 branch' : (selCount ? `${selCount} selected` : 'Select branches'));
      hint.appendChild(hintTxt);

      if (selCount > 0) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'tl-branch-ms__clear-btn';
        clearBtn.textContent = 'Clear';
        clearBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          current = [];
          renderItems();
          if (combo) combo.setLabel(getBranchLabel(), false);
          place();
          if (typeof onChange === 'function') onChange('');
          requestAnimationFrame(() => { if (activeDropdown === dropdown) place(); });
        });
        hint.appendChild(clearBtn);
      }

      const visibleOpts = searchTerm
        ? allOpts.filter((b) => String(b).toLowerCase().includes(searchTerm))
        : allOpts;
      if (focusedIndex >= visibleOpts.length) focusedIndex = Math.max(0, visibleOpts.length - 1);

      listWrap.innerHTML = '';
      if (!visibleOpts.length) {
        const empty = document.createElement('div');
        empty.className = 'theme-dropdown-item is-placeholder';
        empty.textContent = allOpts.length ? 'No matching branches' : 'No active branches available';
        listWrap.appendChild(empty);
        return;
      }

      visibleOpts.forEach((optName, idx) => {
        const active = isItemSelected(optName);
        const item = document.createElement('div');
        item.className = 'theme-dropdown-item' + (active ? ' is-selected' : '') + (idx === focusedIndex ? ' is-focused' : '');
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', active ? 'true' : 'false');
        item.setAttribute('data-value', optName);
        item.setAttribute('tabindex', '-1');

        const textSpan = document.createElement('span');
        textSpan.className = 'theme-dropdown-text';
        textSpan.textContent = optName;
        item.appendChild(textSpan);

        if (active) {
          const checkIcon = document.createElement('span');
          checkIcon.className = 'theme-dropdown-check';
          checkIcon.innerHTML = `<svg class="ico" viewBox="0 0 24 24" style="width:15px;height:15px;stroke-width:2.5;"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
          item.appendChild(checkIcon);
        }

        item.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          focusedIndex = idx;
          toggleOpt(optName);
          place();
          requestAnimationFrame(() => { if (activeDropdown === dropdown) place(); });
        });
        listWrap.appendChild(item);
      });
    }

    dropdown.id = 'tl-active-dropdown';
    renderItems();
    document.body.appendChild(dropdown);
    activeDropdown = dropdown;
    combo = createInlineComboInput(anchor, {
      focusEl: anchor,
      initialLabel: getBranchLabel(),
      hasSelection: current.length > 0,
      ariaLabel: getControlLabel(anchor, 'Branch'),
      ariaControls: dropdown.id,
      isMulti,
      onInput: (val) => {
        searchTerm = String(val || '').trim().toLowerCase();
        focusedIndex = 0;
        renderItems();
        place();
      },
      onChevronToggle: () => {
        if (combo) combo.focusAnchor();
        closeAll();
      }
    });
    dropdown._cleanupCombo = () => { if (combo) combo.cleanup(); };
    place();
    requestAnimationFrame(() => { if (activeDropdown === dropdown) place(); });
    dropdown._cleanupScroll = attachScrollDismiss(dropdown, anchor, place);

    function handleKeyDown(ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        if (combo) combo.focusAnchor();
        closeAll();
        return;
      }
      if (ev.key === 'Tab') {
        if (combo) combo.focusAnchor();
        closeAll();
        return;
      }
      const inCombo = combo && document.activeElement === combo.input;
      const items = Array.from(listWrap.querySelectorAll('.theme-dropdown-item[data-value]'));
      if (!items.length) return;
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        focusedIndex = (focusedIndex + 1) % items.length;
        renderItems();
        items[focusedIndex]?.scrollIntoView({ block: 'nearest' });
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        focusedIndex = (focusedIndex - 1 + items.length) % items.length;
        renderItems();
        items[focusedIndex]?.scrollIntoView({ block: 'nearest' });
      } else if (ev.key === 'Enter' || (!inCombo && ev.key === ' ')) {
        ev.preventDefault();
        const val = items[focusedIndex]?.getAttribute('data-value');
        if (val) toggleOpt(val);
      }
    }
    document.addEventListener('keydown', handleKeyDown, { capture: true });
    dropdown._cleanupKey = () => document.removeEventListener('keydown', handleKeyDown, { capture: true });
    return true;
  };

  window.__tlCloseDropdown = closeAll;

  /**
   * Viewport-aware searchable multi-select dropdown portal rendered in .theme-dropdown.
   * Used for Teammate / arbitrary ID+label pickers cleanly inside modals without overflow clipping.
   */
  window.__tlOpenMultiItemDropdown = function openMultiItemDropdown({
    anchor,
    options = [],
    selected = [],
    searchable = true,
    placeholder = 'Select items',
    searchPlaceholder = 'Search…',
    emptyText = 'No matching items',
    disabled = false,
    onChange
  }) {
    if (!anchor || disabled) return false;
    if (activeDropdown && activeDropdown._anchor === anchor) {
      closeAll();
      return false;
    }
    closeAll();

    let current = Array.isArray(selected) ? selected.map(String).filter(Boolean) : [];
    const rect = anchor.getBoundingClientRect();
    const dropdown = document.createElement('div');
    dropdown.className = 'theme-dropdown tl-branch-ms__menu tc-multi-dd__menu';
    dropdown.setAttribute('role', 'listbox');
    dropdown.setAttribute('aria-multiselectable', 'true');
    dropdown._anchor = anchor;
    dropdown.style.position = 'fixed';
    dropdown.style.zIndex = '2147483000';

    const hint = document.createElement('div');
    hint.className = 'tl-branch-ms__hint';
    dropdown.appendChild(hint);

    dropdown.id = 'tl-active-dropdown';
    let searchTerm = '';
    let searchInput = null;
    let combo = null;

    const getMultiLabel = () => {
      if (!current.length) return placeholder;
      const labels = current
        .map((id) => options.find((o) => String(o.value) === id)?.label)
        .filter(Boolean);
      return labels.length ? labels.join(', ') : `${current.length} selected`;
    };

    const listWrap = document.createElement('div');
    listWrap.className = 'tl-branch-ms__list';
    dropdown.appendChild(listWrap);

    let focusedIndex = 0;

    function place() {
      placeDropdownMenu(dropdown, anchor, rect, { minH: 150, maxMenuH: 300, preferDownThreshold: 180, iconMinW: 180 });
      if (combo) combo.syncPosition();
    }

    function toggleVal(val) {
      const sVal = String(val);
      const idx = current.indexOf(sVal);
      if (idx >= 0) current.splice(idx, 1);
      else current.push(sVal);
      renderItems();
      if (combo) combo.setLabel(getMultiLabel(), current.length > 0);
      if (typeof onChange === 'function') onChange(current.slice());
    }

    function renderItems() {
      const selSet = new Set(current);
      hint.innerHTML = '';
      const hintTxt = document.createElement('span');
      hintTxt.textContent = current.length ? `${current.length} selected` : placeholder;
      hint.appendChild(hintTxt);

      if (current.length > 0) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'tl-branch-ms__clear-btn';
        clearBtn.textContent = 'Clear';
        clearBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          current = [];
          renderItems();
          if (combo) combo.setLabel(getMultiLabel(), false);
          place();
          if (typeof onChange === 'function') onChange([]);
          requestAnimationFrame(() => { if (activeDropdown === dropdown) place(); });
        });
        hint.appendChild(clearBtn);
      }

      const filtered = searchTerm
        ? options.filter((o) =>
            String(o.label || '').toLowerCase().includes(searchTerm) ||
            String(o.meta || '').toLowerCase().includes(searchTerm)
          )
        : options;
      if (focusedIndex >= filtered.length) focusedIndex = Math.max(0, filtered.length - 1);

      listWrap.innerHTML = '';
      if (!filtered.length) {
        const empty = document.createElement('div');
        empty.className = 'theme-dropdown-item is-placeholder';
        empty.textContent = emptyText;
        listWrap.appendChild(empty);
        return;
      }

      filtered.forEach((opt, idx) => {
        const active = selSet.has(String(opt.value));
        const item = document.createElement('div');
        item.className = 'theme-dropdown-item tc-multi-dd__item' + (active ? ' is-selected' : '') + (idx === focusedIndex ? ' is-focused' : '');
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', active ? 'true' : 'false');
        item.setAttribute('data-value', String(opt.value));
        item.setAttribute('tabindex', '-1');

        const textWrap = document.createElement('span');
        textWrap.className = 'tc-multi-dd__text-wrap';
        textWrap.style.display = 'flex';
        textWrap.style.alignItems = 'baseline';
        textWrap.style.justifyContent = 'space-between';
        textWrap.style.gap = '10px';
        textWrap.style.flex = '1';
        textWrap.style.minWidth = '0';
        const lblSpan = document.createElement('span');
        lblSpan.className = 'theme-dropdown-text';
        lblSpan.textContent = opt.label || '';
        textWrap.appendChild(lblSpan);
        if (opt.meta) {
          const metaSpan = document.createElement('small');
          metaSpan.className = 'tc-multi-dd__meta';
          metaSpan.style.marginLeft = 'auto';
          metaSpan.style.paddingLeft = '8px';
          metaSpan.textContent = opt.meta;
          textWrap.appendChild(metaSpan);
        }
        item.appendChild(textWrap);

        if (active) {
          const checkIcon = document.createElement('span');
          checkIcon.className = 'theme-dropdown-check';
          checkIcon.innerHTML = `<svg class="ico" viewBox="0 0 24 24" style="width:15px;height:15px;stroke-width:2.5;"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
          item.appendChild(checkIcon);
        }

        item.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          focusedIndex = idx;
          toggleVal(opt.value);
          place();
          requestAnimationFrame(() => { if (activeDropdown === dropdown) place(); });
        });
        listWrap.appendChild(item);
      });
    }

    renderItems();
    document.body.appendChild(dropdown);
    activeDropdown = dropdown;

    if (searchable) {
      combo = createInlineComboInput(anchor, {
        focusEl: anchor,
        initialLabel: getMultiLabel(),
        hasSelection: current.length > 0,
        ariaLabel: searchPlaceholder || getControlLabel(anchor, placeholder),
        ariaControls: dropdown.id,
        isMulti: true,
        onInput: (val) => {
          searchTerm = String(val || '').trim().toLowerCase();
          focusedIndex = 0;
          renderItems();
          place();
        },
        onChevronToggle: () => {
          if (combo) combo.focusAnchor();
          closeAll();
        }
      });
      dropdown._cleanupCombo = () => { if (combo) combo.cleanup(); };
    }

    if (searchable && !combo && options.length > 0) {
      const searchWrap = document.createElement('div');
      searchWrap.className = 'tc-multi-dd__search-wrap';
      searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.className = 'input tc-multi-dd__search';
      searchInput.placeholder = searchPlaceholder;
      searchInput.setAttribute('aria-label', searchPlaceholder);
      searchInput.setAttribute('autocorrect', 'off');
      searchInput.setAttribute('autocapitalize', 'none');
      searchInput.setAttribute('spellcheck', 'false');
      searchInput.addEventListener('click', (ev) => ev.stopPropagation());
      searchInput.addEventListener('input', () => {
        searchTerm = searchInput.value.trim().toLowerCase();
        focusedIndex = 0;
        renderItems();
        place();
      });
      searchWrap.appendChild(searchInput);
      dropdown.insertBefore(searchWrap, listWrap);
    }

    place();
    if (searchInput) {
      requestAnimationFrame(() => {
        try { searchInput.focus({ preventScroll: true }); } catch {}
      });
    }
    requestAnimationFrame(() => { if (activeDropdown === dropdown) place(); });
    dropdown._cleanupScroll = attachScrollDismiss(dropdown, anchor, place);

    function handleKeyDown(ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        if (combo) combo.focusAnchor();
        closeAll();
        return;
      }
      if (ev.key === 'Tab') {
        if (combo) combo.focusAnchor();
        closeAll();
        return;
      }
      const inSearch = (combo && document.activeElement === combo.input) || (searchInput && document.activeElement === searchInput);
      if (inSearch && ev.key === ' ') return;
      const items = Array.from(listWrap.querySelectorAll('.theme-dropdown-item[data-value]'));
      if (!items.length) return;
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        focusedIndex = (focusedIndex + 1) % items.length;
        renderItems();
        items[focusedIndex]?.scrollIntoView({ block: 'nearest' });
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        focusedIndex = (focusedIndex - 1 + items.length) % items.length;
        renderItems();
        items[focusedIndex]?.scrollIntoView({ block: 'nearest' });
      } else if (ev.key === 'Enter' || (!inSearch && ev.key === ' ')) {
        ev.preventDefault();
        const val = items[focusedIndex]?.getAttribute('data-value');
        if (val) toggleVal(val);
      }
    }
    document.addEventListener('keydown', handleKeyDown, { capture: true });
    dropdown._cleanupKey = () => document.removeEventListener('keydown', handleKeyDown, { capture: true });
    return true;
  };

  // Scroll closing for select dropdowns is handled per-instance in openThemedSelect via onScrollClose.


  // --- 2. THEME-BASED MONTHLY CALENDAR PICKER ---
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function openMonthlyCalendar(input) {
    closeAll();
    const rect = input.getBoundingClientRect();
    const cal = document.createElement('div');
    cal.className = 'theme-calendar';

    let curDate = new Date();
    if (input.value) {
      const match = input.value.match(/(\d{4})[-/](\d{1,2})/);
      if (match) {
        curDate = new Date(parseInt(match[1]), parseInt(match[2]) - 1, 1);
      }
    }
    let viewYear = curDate.getFullYear();
    let selYear = curDate.getFullYear();
    let selMonth = curDate.getMonth();

    function renderCal() {
      cal.innerHTML = `
        <div class="theme-calendar-head">
          <button type="button" class="theme-cal-btn cal-prev" aria-label="Previous Year">
            <svg class="ico" viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>
          <span class="theme-cal-year">${viewYear}</span>
          <button type="button" class="theme-cal-btn cal-next" aria-label="Next Year">
            <svg class="ico" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </button>
        </div>
        <div class="theme-calendar-grid">
          ${MONTHS.map((m, idx) => {
            const isSel = (viewYear === selYear && idx === selMonth);
            const isNow = (viewYear === new Date().getFullYear() && idx === new Date().getMonth());
            return `
              <button type="button" class="theme-cal-month ${isSel ? 'is-selected' : ''} ${isNow ? 'is-now' : ''}" data-month="${idx}">
                ${m}
              </button>
            `;
          }).join('')}
        </div>
        <div class="theme-calendar-foot">
          <button type="button" class="theme-cal-today">Current Month</button>
        </div>
      `;

      // Year prev/next
      cal.querySelector('.cal-prev').onclick = (e) => { e.stopPropagation(); viewYear--; renderCal(); };
      cal.querySelector('.cal-next').onclick = (e) => { e.stopPropagation(); viewYear++; renderCal(); };
      cal.querySelector('.theme-cal-today').onclick = (e) => {
        e.stopPropagation();
        const now = new Date();
        pickMonth(now.getFullYear(), now.getMonth());
      };

      // Month click
      cal.querySelectorAll('.theme-cal-month').forEach(btn => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const m = parseInt(btn.getAttribute('data-month'));
          pickMonth(viewYear, m);
        };
      });
    }

    function pickMonth(year, monthIdx) {
      const monthStr = String(monthIdx + 1).padStart(2, '0');
      const val = `${year}-${monthStr}`;
      
      const proto = Object.getPrototypeOf(input);
      const desc = Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && desc.set) {
        desc.set.call(input, val);
      } else {
        input.value = val;
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      closeAll();
    }

    renderCal();

    // Position strictly below input
    const top = rect.bottom + 4;
    const width = 240;
    let left = rect.left;
    if (left + width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - width - 12);
    }

    cal.style.position = 'fixed';
    cal.style.zIndex = '2147483000';
    cal.style.top = `${top}px`;
    cal.style.left = `${left}px`;
    cal.style.width = `${width}px`;

    document.body.appendChild(cal);
    activeCalendar = cal;
    cal._cleanupScroll = attachScrollDismiss(cal, input);
  }

  // Intercept month/calendar input clicks
  document.addEventListener('pointerdown', (ev) => {
    const input = ev.target && ev.target.closest ? ev.target.closest('input[type="month"], input.month-picker, input[data-calendar="month"]') : null;
    if (input && !input.disabled && !input.readOnly) {
      ev.preventDefault();
      ev.stopPropagation();
      focusWithoutScroll(input);
      openMonthlyCalendar(input);
    }
  }, true);


  // Never let the browser's own (old) month popup open on top of the themed one:
  // block every other way of opening it (click on the picker icon, keyboard, showPicker()).
  const MONTH_SEL = 'input[type="month"], input.month-picker, input[data-calendar="month"]';
  const isMonth = (t) => t && t.closest && t.closest(MONTH_SEL);
  const DATE_SEL = 'input[type="date"], input[data-calendar="date"]';
  const isDateInput = (t) => t && t.closest && t.closest(DATE_SEL);
  ['mousedown', 'mouseup', 'click'].forEach((type) => {
    document.addEventListener(type, (ev) => {
      const input = isMonth(ev.target);
      if (input && !input.disabled && !input.readOnly) {
        ev.preventDefault();
        if (type === 'click') { ev.stopPropagation(); focusWithoutScroll(input); if (!activeCalendar) openMonthlyCalendar(input); }
      }
    }, true);
  });
  document.addEventListener('keydown', (ev) => {
    const input = isMonth(ev.target);
    if (!input || input.disabled || input.readOnly) return;
    if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'F4' || (ev.altKey && ev.key === 'ArrowDown')) {
      ev.preventDefault();
      openMonthlyCalendar(input);
    }
  }, true);
  try {
    const nativeShow = HTMLInputElement.prototype.showPicker;
    if (nativeShow) {
      HTMLInputElement.prototype.showPicker = function () {
        if (this.type === 'month') { openMonthlyCalendar(this); return undefined; }
        if (this.type === 'date') { openDateCalendar(this); return undefined; }
        return nativeShow.apply(this, arguments);
      };
    }
  } catch (e) { /* ignore */ }

  // --- 2b. THEME-BASED DAY CALENDAR FOR input[type=date] ---
  const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const pad2 = (n) => String(n).padStart(2, '0');
  const toISO = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;

  function openDateCalendar(input) {
    closeAll();
    const rect = input.getBoundingClientRect();
    const cal = document.createElement('div');
    cal.className = 'theme-calendar theme-calendar--days';
    const now = new Date();
    let sel = null;
    const m = (input.value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) sel = { y: +m[1], m: +m[2] - 1, d: +m[3] };
    let vy = sel ? sel.y : now.getFullYear();
    let vm = sel ? sel.m : now.getMonth();
    const min = input.min || '', max = input.max || '';

    function commit(val) {
      const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      desc.set.call(input, val);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      closeAll();
    }

    function render() {
      const first = new Date(vy, vm, 1).getDay();
      const dim = new Date(vy, vm + 1, 0).getDate();
      let cells = '';
      for (let i = 0; i < first; i++) cells += '<span class="tc-blank"></span>';
      for (let d = 1; d <= dim; d++) {
        const iso = toISO(vy, vm, d);
        const isSel = sel && sel.y === vy && sel.m === vm && sel.d === d;
        const isNow = now.getFullYear() === vy && now.getMonth() === vm && now.getDate() === d;
        const off = (min && iso < min) || (max && iso > max);
        cells += `<button type="button" class="tc-day${isSel ? ' is-selected' : ''}${isNow ? ' is-now' : ''}" data-d="${d}"${off ? ' disabled' : ''}>${d}</button>`;
      }
      cal.innerHTML = `
        <div class="theme-calendar-head">
          <button type="button" class="theme-cal-btn cal-prev" aria-label="Previous month"><svg class="ico" viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"></polyline></svg></button>
          <span class="theme-cal-year">${MONTH_NAMES[vm]} ${vy}</span>
          <button type="button" class="theme-cal-btn cal-next" aria-label="Next month"><svg class="ico" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg></button>
        </div>
        <div class="tc-week">${['S','M','T','W','T','F','S'].map((x) => `<span>${x}</span>`).join('')}</div>
        <div class="tc-days">${cells}</div>
        <div class="theme-calendar-foot tc-foot"><button type="button" class="theme-cal-today tc-clear">Clear</button><button type="button" class="theme-cal-today tc-today">Today</button></div>`;
      cal.querySelector('.cal-prev').onclick = (e) => { e.stopPropagation(); vm--; if (vm < 0) { vm = 11; vy--; } render(); };
      cal.querySelector('.cal-next').onclick = (e) => { e.stopPropagation(); vm++; if (vm > 11) { vm = 0; vy++; } render(); };
      cal.querySelector('.tc-today').onclick = (e) => { e.stopPropagation(); commit(toISO(now.getFullYear(), now.getMonth(), now.getDate())); };
      cal.querySelector('.tc-clear').onclick = (e) => { e.stopPropagation(); commit(''); };
      cal.querySelectorAll('.tc-day').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); commit(toISO(vy, vm, +b.dataset.d)); }; });
    }
    render();

    const width = 280;
    let left = rect.left;
    if (left + width > window.innerWidth - 12) left = Math.max(12, window.innerWidth - width - 12);
    cal.style.position = 'fixed';
    cal.style.zIndex = '2147483000';
    cal.style.left = `${left}px`;
    cal.style.width = `${width}px`;
    cal.style.top = `${rect.bottom + 4}px`;
    document.body.appendChild(cal);
    activeCalendar = cal;
    // keep fully visible: flip above when it would run off the bottom
    const h = cal.offsetHeight;
    if (rect.bottom + 4 + h > window.innerHeight - 12 && rect.top - 4 - h > 12) cal.style.top = `${rect.top - 4 - h}px`;
    else if (rect.bottom + 4 + h > window.innerHeight - 12) cal.style.top = `${Math.max(12, window.innerHeight - h - 12)}px`;
    cal._cleanupScroll = attachScrollDismiss(cal, input);
  }

  // Date picker event interception (DATE_SEL / isDateInput defined above)

  document.addEventListener('pointerdown', (ev) => {
    const input = isDateInput(ev.target);
    if (input && !input.disabled && !input.readOnly) {
      ev.preventDefault();
      ev.stopPropagation();
      focusWithoutScroll(input);
      openDateCalendar(input);
    }
  }, true);
  ['mousedown', 'mouseup', 'click'].forEach((type) => {
    document.addEventListener(type, (ev) => {
      const input = isDateInput(ev.target);
      if (input && !input.disabled && !input.readOnly) {
        ev.preventDefault();
        if (type === 'click') {
          ev.stopPropagation();
          focusWithoutScroll(input);
          if (!activeCalendar) openDateCalendar(input);
        }
      }
    }, true);
  });
  // block the native picker from keyboard / programmatic opening too
  document.addEventListener('keydown', (ev) => {
    const input = ev.target && ev.target.matches && ev.target.matches(DATE_SEL) ? ev.target : null;
    if (!input || input.disabled || input.readOnly) return;
    if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'F4' || (ev.altKey && ev.key === 'ArrowDown')) {
      ev.preventDefault();
      openDateCalendar(input);
    }
  }, true);

  // --- 3. STRICT NUMBER INPUT VALIDATION (ONLY NUMERIC DIGITS ALLOWED) ---
  function isNumberInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    const type = (el.getAttribute('type') || '').toLowerCase();
    const mode = (el.getAttribute('inputmode') || '').toLowerCase();
    const name = (el.getAttribute('name') || '').toLowerCase();
    const cls = (el.className || '').toLowerCase();

    if (type === 'number') return true;
    if (mode === 'numeric' || mode === 'decimal') return true;
    if (el.hasAttribute('data-type') && el.getAttribute('data-type') === 'number') return true;
    if (cls.includes('num') || cls.includes('amount') || cls.includes('price') || cls.includes('qty')) return true;
    if (/^(amount|price|qty|quantity|salary|rate|cost|discount|paid|total|hsn|phone|accountno|gst_rate|tax)$/i.test(name)) return true;

    return false;
  }

  // Block non-numeric keystrokes
  document.addEventListener('keydown', (ev) => {
    const input = ev.target;
    if (!isNumberInput(input)) return;

    // Allow control/nav keys
    const allowedKeys = [
      'Backspace', 'Delete', 'Tab', 'Escape', 'Enter',
      'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
      'Home', 'End'
    ];
    if (allowedKeys.includes(ev.key)) return;

    // Allow Ctrl / Cmd combinations (Copy, Paste, Cut, Select All, Undo)
    if (ev.ctrlKey || ev.metaKey) return;

    // Digits 0-9
    if (/^[0-9]$/.test(ev.key)) return;

    // Single decimal point '.' (if not already present and not disabled)
    if (ev.key === '.' && !input.value.includes('.')) {
      return;
    }

    // Explicitly block all letters (including 'e', 'E'), '+', '-', and symbols
    ev.preventDefault();
  }, true);

  // Sanitize on paste
  document.addEventListener('paste', (ev) => {
    const input = ev.target;
    if (!isNumberInput(input)) return;

    ev.preventDefault();
    const text = (ev.clipboardData || window.clipboardData).getData('text');
    // Strip everything except digits and first decimal point
    let clean = text.replace(/[^0-9.]/g, '');
    const firstDot = clean.indexOf('.');
    if (firstDot !== -1) {
      clean = clean.slice(0, firstDot + 1) + clean.slice(firstDot + 1).replace(/\./g, '');
    }

    // Insert sanitized text
    const start = input.selectionStart || 0;
    const end = input.selectionEnd || 0;
    const current = input.value || '';
    const updated = current.slice(0, start) + clean + current.slice(end);

    const proto = Object.getPrototypeOf(input);
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) {
      desc.set.call(input, updated);
    } else {
      input.value = updated;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, true);

  // Failsafe on input event
  document.addEventListener('input', (ev) => {
    const input = ev.target;
    if (!isNumberInput(input)) return;

    const original = input.value;
    if (/[^0-9.]/.test(original)) {
      let clean = original.replace(/[^0-9.]/g, '');
      const firstDot = clean.indexOf('.');
      if (firstDot !== -1) {
        clean = clean.slice(0, firstDot + 1) + clean.slice(firstDot + 1).replace(/\./g, '');
      }
      if (clean !== original) {
        input.value = clean;
      }
    }
  }, true);

  // ---------------------------------------------------------------------
  // Global logo / seal / image upload: any text input whose field label
  // mentions logo, seal, signature or QR gets an "Upload" button that
  // stores the chosen image as a data URL (React-compatible).
  // ---------------------------------------------------------------------
  const IMG_LABEL = /(logo|seal|signature stamp|\bqr\b|favicon|avatar|photo)/i;
  function setReactValue(input, value) {
    const proto = Object.getPrototypeOf(input);
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(input, value); else input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function enhanceUpload(input) {
    if (input.dataset.uploadReady || input.type === 'file' || input.tagName !== 'INPUT') return;
    if (input.type && !['text', 'url', ''].includes(input.type)) return;
    const field = input.closest('label.field, .field');
    if (!field) return;
    const labelEl = field.querySelector(':scope > span');
    const text = ((labelEl && labelEl.textContent) || '') + ' ' + (input.placeholder || '');
    if (!IMG_LABEL.test(text)) return;
    input.dataset.uploadReady = '1';
    field.classList.add('has-upload');
    input.classList.add('has-upload__input');
    input.setAttribute('tabindex', '-1');
    input.setAttribute('aria-hidden', 'true');

    // Unified horizontal upload + preview control (no raw URL or base64 text shown).
    const box = document.createElement('div');
    box.className = 'tl-upload__tile is-empty';

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'tl-upload__thumb';
    const preview = document.createElement('img');
    preview.className = 'tl-upload__prev';
    preview.alt = 'Uploaded image preview';
    const placeholderIco = document.createElement('span');
    placeholderIco.className = 'tl-upload__ph';
    placeholderIco.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>';
    thumbWrap.appendChild(placeholderIco);
    thumbWrap.appendChild(preview);

    const sizeHint = /seal|signature/i.test(text)
      ? 'PNG, JPG, SVG, WebP · Max 2 MB (300×120 px)'
      : /favicon/i.test(text)
      ? 'PNG, SVG, ICO · Max 2 MB (64×64 px)'
      : /\bqr\b/i.test(text)
      ? 'PNG, JPG, SVG, WebP · Max 2 MB (300×300 px)'
      : /logo/i.test(text)
      ? 'PNG, JPG, SVG, WebP · Max 2 MB (240×80 px)'
      : 'PNG, JPG, SVG, WebP · Max 2 MB';

    const meta = document.createElement('div');
    meta.className = 'tl-upload__meta';
    meta.innerHTML = '<b>No image uploaded</b><span>' + sizeHint + '</span>';

    const actions = document.createElement('div');
    actions.className = 'tl-upload__actions';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tl-upload__btn';
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = 'image/png,image/jpeg,image/svg+xml,image/webp';
    file.style.display = 'none';
    btn.addEventListener('click', () => {
      if (input.disabled || input.closest('fieldset:disabled')) return;
      file.click();
    });

    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'tl-upload__rm';
    rm.setAttribute('aria-label', 'Remove image');
    rm.setAttribute('title', 'Remove image');
    rm.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
    rm.addEventListener('click', () => {
      if (input.disabled || input.closest('fieldset:disabled')) return;
      setReactValue(input, '');
      syncPreview();
    });

    file.addEventListener('change', () => {
      const f = file.files && file.files[0];
      if (!f) return;
      if (f.size > 2 * 1024 * 1024) { alert('Please choose an image under 2 MB.'); return; }
      const reader = new FileReader();
      reader.onload = () => { setReactValue(input, String(reader.result)); syncPreview(); };
      reader.readAsDataURL(f);
      file.value = '';
    });

    actions.appendChild(btn);
    actions.appendChild(rm);
    actions.appendChild(file);
    box.appendChild(thumbWrap);
    box.appendChild(meta);
    box.appendChild(actions);
    input.insertAdjacentElement('afterend', box);

    const setBtnLabel = (txt) => {
      btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg><span>' + txt + '</span>';
    };

    const syncPreview = () => {
      const v = input.value || '';
      const hasImg = /^(data:image|https?:|\/)/.test(v);
      const isDisabled = Boolean(input.disabled || input.closest('fieldset:disabled'));
      box.classList.toggle('is-empty', !hasImg);
      box.classList.toggle('is-disabled', isDisabled);
      if (hasImg) {
        if (preview.src !== v) preview.src = v;
        preview.style.display = 'block';
        placeholderIco.style.display = 'none';
        const kb = v.startsWith('data:') ? Math.max(1, Math.round(v.length * 0.75 / 1024)) + ' KB uploaded · Max 2 MB' : 'Image uploaded · Max 2 MB';
        meta.querySelector('b').textContent = 'Image added';
        meta.querySelector('span').textContent = kb;
        setBtnLabel('Replace');
        rm.style.display = isDisabled ? 'none' : 'inline-grid';
      } else {
        preview.removeAttribute('src');
        preview.style.display = 'none';
        placeholderIco.style.display = 'inline-grid';
        meta.querySelector('b').textContent = 'No image uploaded';
        meta.querySelector('span').textContent = sizeHint;
        setBtnLabel('Upload');
        rm.style.display = 'none';
      }
      btn.style.display = isDisabled ? 'none' : 'inline-flex';
    };

    input.addEventListener('input', syncPreview);
    syncPreview();
    setInterval(syncPreview, 1500);
  }
  let uploadsQueued = false;
  function scanUploads(root) {
    (root || document).querySelectorAll('label.field input, .field input').forEach(enhanceUpload);
  }
  function queueScanUploads(muts) {
    if (muts && !hasRelevantDomMutation(muts)) return;
    if (uploadsQueued) return;
    uploadsQueued = true;
    requestAnimationFrame(() => { uploadsQueued = false; scanUploads(); });
  }
  new MutationObserver(queueScanUploads).observe(document.documentElement, { childList: true, subtree: true });
  scanUploads();

  // ---------------------------------------------------------------------
  // Global themed dialogs: replaces the browser's native confirm()/alert()
  //   await window.themedConfirm('Delete this?')  -> true / false
  //   window.alert('message')                      -> themed notice dialog
  // ---------------------------------------------------------------------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function openDialog({ title, text, ok = 'OK', cancel = 'Cancel', danger = false, showCancel = true }) {
    return new Promise(resolve => {
      const prevFocus = document.activeElement;
      const scrim = document.createElement('div');
      scrim.className = 'tl-dialog-scrim';
      scrim.innerHTML =
        '<div class="tl-dialog" role="alertdialog" aria-modal="true">' +
          '<div class="tl-dialog__ico' + (danger ? ' is-danger' : '') + '">' +
            '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
              (danger ? '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>'
                      : '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>') +
            '</svg></div>' +
          '<div class="tl-dialog__body"><b>' + esc(title) + '</b>' + (text ? '<p>' + esc(text) + '</p>' : '') + '</div>' +
          '<div class="tl-dialog__actions">' +
            (showCancel ? '<button type="button" class="tl-dialog__btn" data-act="cancel">' + esc(cancel) + '</button>' : '') +
            '<button type="button" class="tl-dialog__btn tl-dialog__btn--primary' + (danger ? ' is-danger' : '') + '" data-act="ok">' + esc(ok) + '</button>' +
          '</div></div>';
      const done = (v) => {
        document.removeEventListener('keydown', onKey, true);
        scrim.classList.add('is-out');
        setTimeout(() => scrim.remove(), 140);
        if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) {}
        resolve(v);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
        if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); }
      };
      scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) done(false); });
      scrim.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => done(b.dataset.act === 'ok')));
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(scrim);
      const okBtn = scrim.querySelector('[data-act="ok"]');
      if (okBtn) okBtn.focus();
    });
  }
  window.themedConfirm = (message, opts) => {
    const m = String(message || 'Are you sure?');
    const danger = /delete|remove|reset|erase|discard/i.test(m);
    return openDialog(Object.assign({ title: danger ? 'Please confirm' : 'Confirm', text: m, ok: danger ? 'Yes, continue' : 'OK', danger }, opts || {}));
  };
  window.themedAlert = (message, opts) =>
    openDialog(Object.assign({ title: 'Notice', text: String(message || ''), ok: 'Got it', showCancel: false }, opts || {}));
  // Native alert() -> themed notice (non-blocking). Native confirm()/prompt() cannot be
  // made synchronous, so call sites use `await window.themedConfirm(...)` instead.
  window.alert = (m) => { window.themedAlert(m); };

  // ---------------------------------------------------------------------
  // Global table action cells: every control inside an "Action(s)" column
  // becomes a round, icon-only, colour-coded button (view / edit / delete ...).
  // Only classes + title are added; React-owned children are not rewritten.
  // ---------------------------------------------------------------------
  function actKind(el) {
    const s = ((el.textContent || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.className || '')).toLowerCase();
    if (/set as default|make default|set default/.test(s)) return 'star';
    if (/delete|remove|trash|archive|revoke|cancel invoice/.test(s)) return 'delete';
    if (/edit|update|modify|pencil|rename/.test(s)) return 'edit';
    if (/download|pdf|export|print/.test(s)) return 'download';
    if (/send|share|mail|dispatch|resend|remind/.test(s)) return 'send';
    if (/view|open|visit|preview|details|eye|arrow-up-right|show|see/.test(s)) return 'view';
    return 'view';
  }
  function labelFor(el, kind) {
    const txt = (el.textContent || '').trim();
    return el.getAttribute('title') || el.getAttribute('aria-label') || txt || ({ delete: 'Delete', edit: 'Edit', download: 'Download', send: 'Send', view: 'View', star: 'Set as default' }[kind]);
  }
  // ---------------------------------------------------------------------
  // GLOBAL ACTION-ICON CHIPS: apply the same round, colour-coded chip
  // (view/edit/delete/download/send/star) to icon action controls ANYWHERE
  // outside table "Actions" columns — nav/section toolbars, card tools,
  // popups/drawers, page headers. Only classes + title/aria are touched;
  // React-owned children are not rewritten. Text-labeled CTAs, close/menu
  // toggles, theme/nav chrome, switches and form submits are all skipped.
  // ---------------------------------------------------------------------
  // Helper to strictly identify calendar & view-tab elements so tab switchers / calendar tiles are never collapsed into chips
  function isCalendarElement(el) {
    if (!el) return false;
    if (el.getAttribute && el.getAttribute('role') === 'tab') return true;
    const cls = typeof el.className === 'string' ? el.className : (el.className?.baseVal || '');
    if (/(^|\s)(ca-|sc-)/.test(cls)) return true;
    if (el.closest && el.closest('.ca-wrap, .ca-grid, .ca-cell, .ca-month, .ca-day, .ca-ag, .ca-row, .ca-list, [class*="ca-"], .sc-cal-grid, .sc-controls-card, .sc-client-card, [role="tablist"]')) return true;
    return false;
  }

  const CHIP_SKIP = /(^|\s)(side__close|side__theme|side__collapse|top__bell|top__sidebar-toggle|top__branch-x|top__range-main|top__range-x|top__range-chev|tl-chev|me-btn|nav__chev|nav__item|ibtn--close|switch|tabbar__|side-goal|form-save-row|tl-cancel|lb-card__open|lb-cont|lb-mark|dl-owner|dl-chip|dl-clear|dl-col__add|ol-print-btn|acct-pdf-export-btn|rl-perm-bulk-btn|rl-branch-pill|rl-status-toggle|rl-branch-dd__trigger|rl-branch-dd__opt|tl-branch-ms__trigger|tl-branch-ms__chip-x|tl-branch-ms__clear-btn|pr-eye-btn|pr-change-pw-btn|tl-deploy-toast__close|tl-deploy-toast__btn|sp-faq__q|sp-topic|ca-\S*|sc-\S*)(\s|$)/;
  function globalActKind(el) {
    if (el.classList.contains('lb-card__open') || el.classList.contains('lb-cont') || el.classList.contains('dl-owner')) return null;
    if (isCalendarElement(el)) return null;
    const rawText = (el.textContent || '').trim();
    if (/^(cancel|close|dismiss|back|abort|discard|reset)$/i.test(rawText)) return null;
    const s = ((el.getAttribute('title') || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.className || '') + ' ' + rawText).toLowerCase()
      .slice(0, 80);
    if (/\b(set as default|make default|set default)\b/.test(s)) return 'star';
    if (/\b(delete|remove|trash|archive|revoke|cancel\s+invoice)\b/.test(s)) return 'delete';
    if (/\b(edit|update|modify|pencil|rename)\b/.test(s)) return 'edit';
    if (/\b(download|pdf|export|print)\b/.test(s)) return 'download';
    if (/\b(send|share|mail|dispatch|resend|remind)\b/.test(s)) return 'send';
    if (/\b(view|preview|details|eye|arrow-up-right|show|see|360|open)\b/.test(s)) return 'view';
    return null; // not a recognised action icon -> leave untouched
  }
  function enhanceActionButtons() {
    // Strip any erroneously applied tl-act classes from calendar elements (.ca-chip, .ca-cell, .ca-more, etc.)
    document.querySelectorAll('.ca-chip, .ca-cell, .ca-more, .ca-month, .ca-grid, .ca-row, [class*="ca-"], .ca-wrap button, .ca-grid button, .ca-cell button, .ca-day button, .ca-ag button').forEach(el => {
      if (el.dataset.tlAct || el.classList.contains('tl-act')) {
        delete el.dataset.tlAct;
        el.classList.remove('tl-act', 'tl-act--delete', 'tl-act--edit', 'tl-act--view', 'tl-act--download', 'tl-act--send', 'tl-act--star', 'tl-act--text');
      }
    });

    document.querySelectorAll('button, a.ibtn, a.btn').forEach(el => {
      if (el.closest && el.closest('.tl-deploy-toast')) return;
      if (isCalendarElement(el)) {
        if (el.dataset.tlAct || el.classList.contains('tl-act')) {
          delete el.dataset.tlAct;
          el.classList.remove('tl-act', 'tl-act--delete', 'tl-act--edit', 'tl-act--view', 'tl-act--download', 'tl-act--send', 'tl-act--star', 'tl-act--text');
        }
        return;
      }
      if (el.classList.contains('lb-card__open') || el.classList.contains('lb-cont') || el.classList.contains('tl-upload__rm') || el.classList.contains('tl-upload__btn')) {
        if (el.dataset.tlAct) {
          delete el.dataset.tlAct;
          el.classList.remove('tl-act', 'tl-act--delete', 'tl-act--edit', 'tl-act--view', 'tl-act--download', 'tl-act--send', 'tl-act--star', 'tl-act--text');
          if (el.getAttribute('title')) el.removeAttribute('title');
        }
        return;
      }
      const txt = (el.textContent || '').trim();
      if (/^(cancel|close|dismiss|back|abort|discard|reset)$/i.test(txt) || el.classList.contains('tl-cancel') || el.dataset.tlCancel) {
        if (el.dataset.tlAct) {
          delete el.dataset.tlAct;
          el.classList.remove('tl-act', 'tl-act--delete', 'tl-act--edit', 'tl-act--view', 'tl-act--download', 'tl-act--send', 'tl-act--star', 'tl-act--text');
          if (el.getAttribute('title') === 'Delete') el.removeAttribute('title');
          if (el.getAttribute('aria-label') === 'Delete') el.removeAttribute('aria-label');
        }
        return;
      }
      if (el.closest('.theme-dropdown, .tl-branch-ms, .tc-page, .top, .drp, .pager, .tl-tbl-bar, .tl-tbl-popover, .tl-tbl-empty-note, thead')) {
        if (el.dataset.tlAct || el.classList.contains('tl-act')) {
          delete el.dataset.tlAct;
          el.classList.remove('tl-act', 'tl-act--delete', 'tl-act--edit', 'tl-act--view', 'tl-act--download', 'tl-act--send', 'tl-act--star', 'tl-act--text');
        }
        return;
      }
      if (el.dataset.tlAct) return;                                  // already a table chip
      if (el.closest('.glv3-page, .tl-dialog, .menu, .finder, .tl-stage, .vault-input-group, .ib-conv__head, .sp-faq, .sp-topics, .sp-hero, .ca-wrap, .ca-grid, .ca-cell, .ca-month, .ca-day, .ca-ag, [class*="ca-"]')) {
        if (el.dataset.tlAct || el.classList.contains('tl-act')) {
          delete el.dataset.tlAct;
          el.classList.remove('tl-act', 'tl-act--delete', 'tl-act--edit', 'tl-act--view', 'tl-act--download', 'tl-act--send', 'tl-act--star', 'tl-act--text');
        }
        return;
      }
      if (CHIP_SKIP.test(' ' + (el.className || '') + ' ')) return;
      if (el.closest('.side__foot, .tabbar')) return;
      if (el.getAttribute('role') === 'switch') return;
      if (el.type === 'submit') return;                              // never re-skin form submits
      if (el.classList.contains('btn--primary')) return;             // keep primary CTAs
      const kind = globalActKind(el);
      if (!kind) return;                                              // only view/edit/delete/download/send/star
      const hasIcon = !!el.querySelector('svg, .ico');
      // Chip action controls that carry an icon (icon-only OR icon + label);
      // skip text-only long labels (real CTAs like "Save profile").
      if (!hasIcon && txt.length > 16) return;
      const label = labelFor(el, kind);
      el.dataset.tlAct = kind;
      el.classList.add('tl-act', 'tl-act--' + kind);
      if (!el.getAttribute('title')) el.setAttribute('title', label);
      if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', label);
      if (txt) el.classList.add('tl-act--text');
    });
  }
  function enhanceActionTables() {
    document.querySelectorAll('table').forEach(table => {
      const ths = table.querySelectorAll('thead th');
      let idx = -1;
      ths.forEach((th, i) => { if (/^\s*actions?\s*$/i.test(th.textContent || '')) idx = i; });
      if (idx < 0) return;
      // Never re-style form / line-item tables (rows with inputs) — e.g. the
      // invoice line-items editor. Only read-only list tables get action chips.
      if (table.querySelector('tbody input, tbody select, tbody textarea')) return;
      ths[idx].classList.add('tl-act-th');
      table.querySelectorAll('tbody tr').forEach(tr => {
        const cell = tr.children[idx];
        if (!cell) return;
        if (cell.querySelector('input, select, textarea')) return;
        cell.classList.add('tl-act-cell');
        cell.querySelectorAll('button, a.btn, a.ibtn, a[href]').forEach(el => {
          if (el.dataset.tlAct) return;
          if (el.closest('.tl-dialog, .menu')) return;
          const kind = actKind(el);
          const label = labelFor(el, kind);
          el.dataset.tlAct = kind;
          el.classList.add('tl-act', 'tl-act--' + kind);
          if (!el.getAttribute('title')) el.setAttribute('title', label);
          if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', label);
          if ((el.textContent || '').trim()) el.classList.add('tl-act--text');
        });
      });
    });
  }
  // Every "Cancel" button gets the same shape as the primary submit button (outlined secondary variant).
  function enhanceCancelButtons() {
    document.querySelectorAll('button:not([data-tl-cancel])').forEach((b) => {
      if (b.closest('.tl-act-cell')) return;
      if (isCalendarElement(b)) return;
      if (/^\s*cancel\s*$/i.test(b.textContent || '')) { b.dataset.tlCancel = '1'; b.classList.add('tl-cancel'); }
    });
  }
  let actEnhanceQueued = false;
  function queueActionEnhance(muts) {
    if (muts && !hasRelevantDomMutation(muts)) return;
    if (actEnhanceQueued) return;
    actEnhanceQueued = true;
    requestAnimationFrame(() => {
      actEnhanceQueued = false;
      enhanceCancelButtons();
      enhanceActionTables();
      enhanceActionButtons();
    });
  }
  new MutationObserver(queueActionEnhance).observe(document.documentElement, { childList: true, subtree: true });
  enhanceCancelButtons();
  enhanceActionTables();
  enhanceActionButtons();

  // ---------------------------------------------------------------------
  // Global table "Branch / Branches" columns -> overlapped circular code stack
  // ([AE][BA][+3] or blue [ALL]), preserving React-owned nodes untouched.
  // ---------------------------------------------------------------------
  const toBranchShortCode = (text) => {
    const clean = String(text || '').trim().replace(/[^a-zA-Z0-9\s]/g, ' ');
    const parts = clean.split(/\s+/).filter(Boolean);
    if (!parts.length) return 'BR';
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  };
  let _branchObsLock = false;
  function enhanceBranchTables() {
    if (_branchObsLock) return;
    _branchObsLock = true;
    try {
      const path = (typeof window !== 'undefined' && window.location && window.location.pathname) || '';
      if (/\/hr\/branches(\/|$)|\/branches(\/|$)/i.test(path)) return;
      document.querySelectorAll('table').forEach((table) => {
        if (table.closest('.rl-page')) return; // Roles & Access renders CircleBadgeStack natively
        if (table.querySelector('tbody input, tbody select, tbody textarea')) return;
        const ths = table.querySelectorAll('thead th');
        const colIndices = [];
        ths.forEach((th, i) => {
          const hTxt = (th.textContent || '').trim();
          if (/^(office\s+)?branch(es)?(\s+scope)?$/i.test(hTxt)) {
            colIndices.push(i);
            th.classList.add('tl-branch-th');
          }
        });
        if (!colIndices.length) return;
        table.querySelectorAll('tbody tr').forEach((tr) => {
          colIndices.forEach((idx) => {
            const cell = tr.children[idx];
            if (!cell) return;
            if (cell.classList.contains('cd-empty-td') || cell.colSpan > 1) return;
            if (cell.querySelector('.rl-circle-stack:not(.tl-branch-circles), .hr-entity-cell, .avatar, img, input, select, textarea, button, a')) return;
            let raw = '';
            cell.childNodes.forEach((n) => {
              if (n.nodeType === 1 && n.classList && n.classList.contains('tl-branch-circles')) return;
              raw += n.textContent || '';
            });
            raw = raw.replace(/\s+/g, ' ').trim();
            if (!raw || raw === '—' || raw === '-' || /^n\/?a$/i.test(raw) || /^no\s+/i.test(raw)) {
              const oldStack = cell.querySelector(':scope > .tl-branch-circles');
              if (oldStack) oldStack.remove();
              cell.classList.remove('tl-branch-td', 'rl-circle-cell');
              delete cell.dataset.tlBrRaw;
              return;
            }
            const tokens = (window.TesslyBranch && typeof window.TesslyBranch.splitList === 'function')
              ? window.TesslyBranch.splitList(raw)
              : raw.split(',').map((s) => s.trim()).filter(Boolean);
            if (!tokens.length) return;

            const isAll = tokens.some((t) => /^all(\s+branches)?$/i.test(t));
            const canonical = isAll ? 'All Branches' : tokens.join(', ');
            const visible = tokens.length > 3 ? tokens.slice(0, 2) : tokens;
            const getBrColor = (name) => (window.TesslyBranch && typeof window.TesslyBranch.getColor === 'function')
              ? window.TesslyBranch.getColor(name)
              : '';
            const existingStack = cell.querySelector(':scope > .tl-branch-circles');
            const colorSig = isAll ? 'ALL' : visible.map((bName) => getBrColor(bName)).join('|');
            if (cell.dataset.tlBrRaw === raw && cell.dataset.tlBrColor === colorSig && existingStack) return;

            cell.dataset.tlBrRaw = raw;
            cell.dataset.tlBrColor = colorSig;
            cell.classList.add('tl-branch-td', 'rl-circle-cell');

            const stack = existingStack || document.createElement('div');
            stack.className = 'rl-circle-stack tl-branch-circles';
            stack.setAttribute('data-circle-kind', 'branches');
            stack.setAttribute('data-branch-raw', canonical);
            stack.setAttribute('title', canonical);
            stack.innerHTML = '';

            if (isAll) {
              const c = document.createElement('span');
              c.className = 'rl-circle rl-circle--all';
              c.setAttribute('title', 'All Branches');
              c.textContent = 'ALL';
              stack.appendChild(c);
            } else {
              const extra = tokens.length > 3 ? tokens.length - 2 : 0;
              visible.forEach((bName) => {
                const c = document.createElement('span');
                c.className = 'rl-circle rl-circle--item';
                c.setAttribute('title', bName);
                const brCol = getBrColor(bName);
                if (/^#[0-9a-f]{6}$/i.test(brCol)) {
                  const num = parseInt(brCol.slice(1), 16);
                  const dR = Math.max(0, (num >> 16) - 28);
                  const dG = Math.max(0, ((num >> 8) & 0xff) - 28);
                  const dB = Math.max(0, (num & 0xff) - 28);
                  const darkCol = '#' + (0x1000000 + dR * 0x10000 + dG * 0x100 + dB).toString(16).slice(1);
                  c.style.background = 'linear-gradient(135deg, ' + brCol + ', ' + darkCol + ')';
                  const yiq = (((num >> 16) * 299) + (((num >> 8) & 0xff) * 587) + ((num & 0xff) * 114)) / 1000;
                  c.style.color = yiq >= 150 ? '#111827' : '#ffffff';
                }
                c.textContent = toBranchShortCode(bName);
                stack.appendChild(c);
              });
              if (extra > 0) {
                const m = document.createElement('span');
                m.className = 'rl-circle rl-circle--item rl-circle--more';
                m.setAttribute('title', canonical);
                m.textContent = `+${extra}`;
                stack.appendChild(m);
              }
            }
            if (!existingStack) cell.appendChild(stack);
          });
        });
      });
    } finally {
      _branchObsLock = false;
    }
  }
  function enhanceTableCellWrapping() {
    document.querySelectorAll('table').forEach((table) => {
      if (table.matches('.inv-sheet, .inv-lines, .acct-view-table table') || table.closest('.inv-sheet, .printable-invoice-sheet, [data-spec-sheet], .spec-sheet, .tmpl-preview, .inv-editor__sheet, #printable-invoice-doc, .acct-lines, .acct-view-table')) {
        if (table.hasAttribute('data-tl-multiwrap')) table.removeAttribute('data-tl-multiwrap');
        return;
      }
      if (table.querySelector('tbody input, tbody select, tbody textarea')) {
        if (table.hasAttribute('data-tl-multiwrap')) table.removeAttribute('data-tl-multiwrap');
        return;
      }
      if (table.getAttribute('data-tl-multiwrap') !== '1') table.setAttribute('data-tl-multiwrap', '1');
      const ths = table.querySelectorAll('thead th');
      let snoIdx = -1;
      ths.forEach((th, i) => {
        const lbl = (th.getAttribute('data-tl-label') || th.textContent || '').replace(/\s+/g, ' ').trim();
        if (/^(s\.?\s*no|s\s*no|sr\.?\s*no|#)$/i.test(lbl)) snoIdx = i;
      });
      table.querySelectorAll('tbody tr').forEach((tr) => {
        const cells = tr.cells;
        for (let i = 0; i < cells.length; i++) {
          const td = cells[i];
          if (!td) continue;
          if (td.colSpan > 1 || td.classList.contains('cd-empty-td')) {
            if (td.hasAttribute('data-tl-cell')) td.removeAttribute('data-tl-cell');
            continue;
          }
          if (i === snoIdx || td.classList.contains('col-sno')) {
            if (td.getAttribute('data-tl-cell') !== 'sno') td.setAttribute('data-tl-cell', 'sno');
            if (!td.hasAttribute('data-tl-sno')) td.setAttribute('data-tl-sno', '1');
            continue;
          }
          if (td.classList.contains('tl-branch-td') || td.classList.contains('rl-circle-cell')) {
            if (td.getAttribute('data-tl-cell') !== 'branch') td.setAttribute('data-tl-cell', 'branch');
            continue;
          }
          if (td.classList.contains('tl-act-cell') || td.classList.contains('acct-actions-cell') || td.classList.contains('hr-actions-cell') || td.querySelector('button, .acct-row-actions, .hr-row-actions, .action-btn')) {
            if (td.getAttribute('data-tl-cell') !== 'actions') td.setAttribute('data-tl-cell', 'actions');
            td.removeAttribute('data-tl-atomic');
            continue;
          }
          const txt = (td.textContent || '').replace(/\s+/g, ' ').trim();
          const hasMultiLineSub = Boolean(td.querySelector('.li__main small, .sub'));
          const isAtomic = !hasMultiLineSub && (!txt || (txt.length <= 24 && (
            /^[+\-−]?\s*(?:₹|Rs\.?|\$|€|£|AED|SAR|SGD|AUD|CAD|NZD|CHF|MYR|RM|Rp|THB|৳|฿|¥)?\s*[\d,]+(?:\.\d+)?$/i.test(txt) ||
            /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}(?:,?\s+\d{2,4})?$/i.test(txt) ||
            /^\d{4}-\d{2}-\d{2}$/.test(txt) ||
            /^\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}$/.test(txt) ||
            /^[A-Z]{1,6}-\d+(?:-\d+)?$/.test(txt) ||
            /^\+?\d[\d\s\-()]{6,16}\d$/.test(txt) ||
            txt === '—' || txt === '-'
          )));
          if (isAtomic) {
            if (td.getAttribute('data-tl-cell') !== 'atomic') td.setAttribute('data-tl-cell', 'atomic');
            if (td.getAttribute('data-tl-atomic') !== '1') td.setAttribute('data-tl-atomic', '1');
            if (td.hasAttribute('data-tl-wrap')) td.removeAttribute('data-tl-wrap');
          } else {
            if (td.hasAttribute('data-tl-atomic')) td.removeAttribute('data-tl-atomic');
            const kind = (txt.length > 22 || hasMultiLineSub) ? 'wrap' : 'normal';
            if (td.getAttribute('data-tl-cell') !== kind) td.setAttribute('data-tl-cell', kind);
            if (kind === 'wrap') {
              if (td.getAttribute('data-tl-wrap') !== '1') td.setAttribute('data-tl-wrap', '1');
            } else if (td.hasAttribute('data-tl-wrap')) {
              td.removeAttribute('data-tl-wrap');
            }
          }
        }
      });
    });
  }

  let branchEnhanceQueued = false;
  new MutationObserver((muts) => {
    if (!hasRelevantDomMutation(muts)) return;
    const relevant = muts.some((m) => {
      const t = m.target;
      if (t && t.nodeType === 1 && t.closest && t.closest('.tl-branch-circles')) return false;
      if (t && t.nodeType === 3 && t.parentElement && t.parentElement.closest('.tl-branch-circles')) return false;
      return true;
    });
    if (!relevant || branchEnhanceQueued) return;
    branchEnhanceQueued = true;
    requestAnimationFrame(() => { branchEnhanceQueued = false; enhanceBranchTables(); enhanceTableCellWrapping(); });
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  enhanceBranchTables();
  enhanceTableCellWrapping();

  window.addEventListener('tessly:branch', function () {
    enhanceBranchTables();
  });

  // ---------------------------------------------------------------------
  // Global country -> currency symbol. Choosing a country in
  // Settings > Platform Identity stores it (localStorage 'tl:country') and every
  // amount on every page (₹ / $ / € ...) is shown with that country's symbol.
  // ---------------------------------------------------------------------
  const COUNTRIES = {
    IN: ['India', 'INR', '₹'], US: ['United States', 'USD', '$'], GB: ['United Kingdom', 'GBP', '£'],
    AE: ['United Arab Emirates', 'AED', 'AED '], SA: ['Saudi Arabia', 'SAR', 'SAR '], SG: ['Singapore', 'SGD', 'S$'],
    AU: ['Australia', 'AUD', 'A$'], CA: ['Canada', 'CAD', 'C$'], NZ: ['New Zealand', 'NZD', 'NZ$'],
    DE: ['Germany', 'EUR', '€'], FR: ['France', 'EUR', '€'], IT: ['Italy', 'EUR', '€'], ES: ['Spain', 'EUR', '€'], NL: ['Netherlands', 'EUR', '€'],
    JP: ['Japan', 'JPY', '¥'], CN: ['China', 'CNY', '¥'], CH: ['Switzerland', 'CHF', 'CHF '], ZA: ['South Africa', 'ZAR', 'R'],
    LK: ['Sri Lanka', 'LKR', 'Rs. '], NP: ['Nepal', 'NPR', 'Rs. '], BD: ['Bangladesh', 'BDT', '৳'], MY: ['Malaysia', 'MYR', 'RM '],
    ID: ['Indonesia', 'IDR', 'Rp '], TH: ['Thailand', 'THB', '฿']
  };
  window.TL_COUNTRIES = COUNTRIES;
  const SYMS = ['NZ$', 'S$', 'A$', 'C$', 'CHF', 'AED', 'SAR', 'Rs.', 'Rs', 'RM', 'Rp', '₹', '€', '£', '¥', '৳', '฿', '$'];
  const SYM_RE = new RegExp('(?<![A-Za-z$])(' + SYMS.map(s => s.replace(/[$.]/g, '\\$&')).join('|') + ')(\\s?)(?=\\d)', 'g');
  function currentCountry() { try { return localStorage.getItem('tl:country') || 'IN'; } catch (e) { return 'IN'; } }
  function applyCurrency(root) {
    const code = currentCountry();
    const info = COUNTRIES[code];
    if (!info) return;
    const sym = info[2].trim();
    const walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || /^(SCRIPT|STYLE|TEXTAREA|INPUT|OPTION|CODE)$/.test(p.tagName)) return NodeFilter.FILTER_REJECT;
        return /[\d]/.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(n => {
      const v = n.nodeValue;
      const out = v.replace(SYM_RE, (m, s, sp) => (s === sym ? m : sym + (sym.length > 1 && /[A-Za-z.]$/.test(sym) ? ' ' : sp)));
      if (out !== v) n.nodeValue = out;
    });
  }
  function syncDisplayPrefs(g, sender, social) {
    if (!g || typeof g !== 'object') return;
    var country = String(g.country || '').trim().toUpperCase();
    var currency = String(g.currency || '').trim();
    var timeFormat = String(g.timeFormat || '').trim();
    var dateFormat = String(g.dateFormat || '').trim();
    var timezone = String(g.timezone || '').trim();
    var language = String(g.language || '').trim();
    var disp = { country: country, currency: currency, timeFormat: timeFormat, dateFormat: dateFormat, timezone: timezone, language: language };
    try { localStorage.setItem('tessly:display-prefs', JSON.stringify(disp)); } catch (e) {}
    try { window.__tlDisplayPrefs = disp; } catch (e) {}
    if (country && COUNTRIES[country]) {
      try { localStorage.setItem('tl:country', country); } catch (e) {}
      try { globalThis.__tsCurrency = COUNTRIES[country][2].trim(); } catch (e) {}
    }
    if (language) {
      try { document.documentElement.lang = language; } catch (e) {}
    }
    try {
      var prevBrand = JSON.parse(localStorage.getItem('tessly:brand-config') || 'null') || {};
      var nextBrand = Object.assign({}, prevBrand, {
        siteName: String(g.siteName || prevBrand.siteName || '').trim(),
        companyName: String((sender && sender.companyName) || prevBrand.companyName || '').trim(),
        companyTagline: String((sender && sender.companyTagline) || prevBrand.companyTagline || '').trim(),
        logo: String(g.logo || (sender && sender.companyLogo) || prevBrand.logo || '').trim(),
        currency: currency || prevBrand.currency || '',
        country: country || prevBrand.country || '',
        timeFormat: timeFormat,
        dateFormat: dateFormat,
        timezone: timezone,
        language: language,
        siteEmail: String(g.siteEmail || '').trim(),
        sitePhone: String(g.sitePhone || '').trim(),
        showContactForm: Boolean(g.showContactForm),
        androidAppUrl: String(g.androidAppUrl || '').trim(),
        iosAppUrl: String(g.iosAppUrl || '').trim(),
        macAppUrl: String(g.macAppUrl || '').trim(),
        windowsAppUrl: String(g.windowsAppUrl || '').trim(),
        social: social && typeof social === 'object' ? social : (prevBrand.social || {})
      });
      localStorage.setItem('tessly:brand-config', JSON.stringify(nextBrand));
      window.__tesslyBranding = nextBrand;
      window.dispatchEvent(new CustomEvent('tessly:branding-updated', { detail: nextBrand }));
    } catch (e) {}
    try { applyCurrency(document.body); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent('tessly:display-prefs-changed', { detail: disp })); } catch (e) {}
  }

  window.__tlApplyCurrency = () => { try { applyCurrency(document.body); } catch (e) {} };
  window.__tlSyncDisplayPrefs = syncDisplayPrefs;
  window.tlSetCountry = (code) => {
    try { localStorage.setItem('tl:country', code); } catch (e) {}
    try { if (COUNTRIES[code]) globalThis.__tsCurrency = COUNTRIES[code][2].trim(); } catch (e) {}
    applyCurrency(document.body);
    window.dispatchEvent(new CustomEvent('tl:country', { detail: code }));
    if (window.__tlSavePreferences) window.__tlSavePreferences({ country: code });
  };
  // Runs synchronously in the mutation microtask (before the browser paints), so the
  // old symbol is never visible - no flash of static values on load or navigation.
  let curApplying = false;
  const curObserver = new MutationObserver((muts) => {
    if (curApplying || !hasRelevantDomMutation(muts)) return;
    curApplying = true;
    try {
      const targets = new Set();
      for (let i = 0; i < muts.length; i++) {
        const m = muts[i];
        if (m.type === 'characterData') {
          const p = m.target && m.target.parentElement;
          if (p && !isOverlayEl(p)) targets.add(p);
        } else if (m.type === 'childList') {
          for (let a = 0; a < m.addedNodes.length; a++) {
            const n = m.addedNodes[a];
            if (!isOverlayEl(n)) targets.add(n.nodeType === 1 ? n : m.target);
          }
        }
      }
      if (!targets.size) return;
      if (targets.size > 24) applyCurrency(document.body);
      else targets.forEach((node) => { if (node && node.isConnected) applyCurrency(node); });
    } finally { curObserver.takeRecords(); curApplying = false; }
  });
  curObserver.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  applyCurrency(document.body);

  // ---------------------------------------------------------------------
  // Global 10-row list scroll cap + fixed sticky table header helper.
  // Keeps page layout static and scrolls inside .table-wrap whenever >10 rows exist.
  // ---------------------------------------------------------------------
  window.__tlApplyTableRowLimit = function applyTableRowLimit(table) {
    if (!table || !table.tHead || !table.tBodies || !table.tBodies.length) return;
    var wrap = table.closest('.table-wrap');
    if (!wrap) return;

    var skip = (
      table.hasAttribute('data-tl-no-rowlimit') ||
      getComputedStyle(table.tHead).display === 'none' ||
      table.matches('.printable-invoice-sheet, .inv-sheet, .inv-lines') ||
      Boolean(table.closest('.printable-invoice-sheet, #printable-accounts-doc, .acct-pdf-sheet, .spec-sheet, .ol-doc, .ol-preview-pane, .inv-sheet, .inv-preview-card, .acct-lines, .ivb-table-wrap, .acct-view-table'))
    );
    if (skip) {
      wrap.style.maxHeight = '';
      wrap.style.overflowY = '';
      wrap.removeAttribute('data-row-limit');
      return;
    }

    if (!wrap.hasAttribute('tabindex')) wrap.setAttribute('tabindex', '0');
    if (!wrap.hasAttribute('role')) wrap.setAttribute('role', 'region');
    if (!wrap.hasAttribute('aria-label') && !wrap.hasAttribute('aria-labelledby')) {
      var card = wrap.closest('.card');
      var ttlEl = card ? card.querySelector('.card__title, .card__head h2, .card__head h3') : null;
      var lbl = ttlEl ? String(ttlEl.textContent || '').trim() : 'Data table';
      if (lbl) wrap.setAttribute('aria-label', lbl);
    }

    var tbody = table.tBodies[0];
    var visibleRows = [];
    for (var i = 0; i < tbody.rows.length; i++) {
      var tr = tbody.rows[i];
      if (tr.hasAttribute('data-tl-row-hide') || tr.classList.contains('cd-empty-row')) continue;
      if (getComputedStyle(tr).display === 'none') continue;
      visibleRows.push(tr);
    }

    var MAX_VISIBLE_ROWS = 10;
    if (visibleRows.length <= MAX_VISIBLE_ROWS) {
      wrap.style.maxHeight = '';
      wrap.style.overflowY = '';
      wrap.removeAttribute('data-row-limit');
      return;
    }

    var headH = table.tHead.getBoundingClientRect().height || 42;
    var footH = table.tFoot ? table.tFoot.getBoundingClientRect().height : 0;
    var rowsH = 0;
    for (var r = 0; r < MAX_VISIBLE_ROWS; r++) {
      rowsH += visibleRows[r].getBoundingClientRect().height || 48;
    }
    var targetMax = Math.ceil(headH + rowsH + footH + 2);
    wrap.setAttribute('data-row-limit', '10');
    wrap.style.maxHeight = targetMax + 'px';
    wrap.style.overflowY = 'auto';
  };

  // ---------------------------------------------------------------------
  // GLOBAL AUTO-REFRESH & NAVIGATION SHIELD
  // Prevents unintended page reloads from form submissions, hash links,
  // relative hrefs, Vite full-reloads, and rapid consecutive reloads.
  // ---------------------------------------------------------------------

  // 1. Intercept native unhandled form submissions
  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (!form || form.getAttribute('target') === '_blank') return;
    const action = form.getAttribute('action');
    if (!action || action === '#' || action.startsWith('/') || action.startsWith(window.location.origin)) {
      e.preventDefault();
      form.dispatchEvent(new CustomEvent('tessly:form-submit', { bubbles: true, cancelable: true }));
    }
  }, true);

  // 2. Global anchor click interceptor for seamless SPA navigation
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a');
    if (!link || link.target === '_blank' || link.hasAttribute('download')) return;
    const href = link.getAttribute('href');
    if (!href) return;
    if (href === '#' || href === 'javascript:void(0)' || href === 'javascript:;') {
      e.preventDefault();
      return;
    }
    // Keep sidebar scroll anchored to the clicked link before any SPA navigation runs,
    // and let React's own click handler toggle already-active sidebar dropdowns without navigating.
    const sideNav = link.closest('.side__nav');
    if (sideNav) {
      window.__sideAnchor = {
        el: link,
        top: link.getBoundingClientRect().top - sideNav.getBoundingClientRect().top,
        at: Date.now()
      };
      if (link.matches('.nav__item.is-active[aria-expanded]')) {
        e.preventDefault();
        return;
      }
    }
    let target = href;
    if (target.startsWith(window.location.origin)) {
      target = target.slice(window.location.origin.length);
    }
    if (target.startsWith('#/')) {
      target = target.replace(/^#/, '');
    }
    if (target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/assets/')) {
      e.preventDefault();
      if (window.__navigate) {
        window.__navigate(target);
      } else if (window.history && window.history.pushState) {
        window.history.pushState(null, '', target);
        window.dispatchEvent(new Event('popstate'));
      }
    }
  }, true);

  // 3. Vite development full-reload diagnostics for non-code files
  if (typeof window !== 'undefined') {
    const isIgnoredReloadPath = (p) => /test-reports|\/test\/|dist|\.png|\.jpg|\.json|\.md|\.svg/i.test(String(p || ''));
    window.addEventListener('vite:beforeFullReload', (e) => {
      const p = e.detail?.path || '';
      if (isIgnoredReloadPath(p)) {
        e.preventDefault();
        console.log('[Tessly Shield] Suppressed unwanted full-reload for background file:', p);
      }
    });
    try {
      if (import.meta && import.meta.hot) {
        import.meta.hot.on('vite:beforeFullReload', (payload) => {
          const p = payload?.path || '';
          if (isIgnoredReloadPath(p)) {
            console.log('[Tessly Shield] Background file triggered Vite reload:', p);
          }
        });
      }
    } catch {}
  }

  console.log('[Tessly] Global Themed Controls & Auto-Refresh Shield initialized.');
})();


/* Page-title entrance animation for EVERY page header.
   Pages that already run the shared entrance (GSAP sets an inline transform on the letters) are left alone;
   all others get the same letter-rise (translateY 115% + 6deg -> 0, 0.8s, 20ms stagger, power4.out). */
(function () {
  if (window.__titleAnimInstalled) return;
  window.__titleAnimInstalled = true;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var seen = new WeakSet();
  function run(h) {
    if (seen.has(h)) return;
    seen.add(h);
    var chars = h.querySelectorAll('.ch');
    if (!chars.length || reduce) return;
    if (chars[0].style.transform) return; // already animated by the page itself
    chars.forEach(function (c, i) {
      try {
        c.animate(
          [{ transform: 'translateY(115%) rotate(6deg)' }, { transform: 'translateY(0) rotate(0deg)' }],
          { duration: 800, delay: i * 20, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' }
        );
      } catch (e) { /* ignore */ }
    });
  }
  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches && root.matches('.top .ttl, .phead .ttl')) run(root);
    var found = root.querySelectorAll ? root.querySelectorAll('.top .ttl, .phead .ttl') : [];
    for (var i = 0; i < found.length; i++) run(found[i]);
  }
  new MutationObserver(function (list) {
    for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].addedNodes.length; j++) scan(list[i].addedNodes[j]);
  }).observe(document.documentElement, { childList: true, subtree: true });
  scan(document.body);
})();

/* ====================================================================
   GLOBAL THEME COLOR & TYPOGRAPHY ENGINE (EXCEPT SIDEBAR)
   - Synchronizes #7627c4 (primary) and #4d33b6 (secondary) theme colors
   - Applies heading and paragraph font families across all sections
   - Strictly isolates the sidebar (.side) to retain its dark slate & citron design
   ==================================================================== */
(function () {
  'use strict';

  var DEFAULT_PRIMARY = '#7627c4';
  var DEFAULT_SECONDARY = '#4d33b6';
  var DEFAULT_HEADER_FONT = 'Plus Jakarta Sans';
  var DEFAULT_PARAGRAPH_FONT = 'Inter';

  function normHex(v, fallback) {
    var m = /^#?([0-9a-fA-F]{6})$/.exec(String(v || '').trim());
    return m ? '#' + m[1].toLowerCase() : fallback;
  }

  // Pick a readable text colour for content painted on a given background:
  // white when the background is dark, near-black when it's light.
  function contrastOn(hex, fallback) {
    var m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || '').trim());
    if (!m) return fallback;
    var n = parseInt(m[1], 16);
    var R = (n >> 16) / 255, G = ((n >> 8) & 0xFF) / 255, B = (n & 0xFF) / 255;
    // relative luminance (sRGB)
    function lin(c){ return c <= 0.03928 ? c/12.92 : Math.pow((c+0.055)/1.055, 2.4); }
    var L = 0.2126*lin(R) + 0.7152*lin(G) + 0.0722*lin(B);
    return L > 0.45 ? '#141a26' : '#ffffff';
  }

  function adjustBrightness(hex, percent) {
    var num = parseInt(hex.replace('#', ''), 16);
    var amt = Math.round(2.55 * percent);
    var R = (num >> 16) + amt;
    var G = (num >> 8 & 0x00FF) + amt;
    var B = (num & 0x0000FF) + amt;
    return '#' + (0x1000000 + (R < 255 ? (R < 0 ? 0 : R) : 255) * 0x10000 +
      (G < 255 ? (G < 0 ? 0 : G) : 255) * 0x100 +
      (B < 255 ? (B < 0 ? 0 : B) : 255)
    ).toString(16).slice(1);
  }

  var _baseThemeCfg = null;
  var _applyingTheme = false;
  function readBaseThemeCfg() {
    if (_baseThemeCfg) return _baseThemeCfg;
    try {
      var b = JSON.parse(localStorage.getItem('tessly:base-theme-config') || 'null');
      if (b && typeof b === 'object') { _baseThemeCfg = b; return b; }
      var legacy = JSON.parse(localStorage.getItem('tessly:theme-config') || 'null');
      if (legacy && typeof legacy === 'object') { _baseThemeCfg = legacy; return legacy; }
    } catch (e) {}
    return { primaryColor: DEFAULT_PRIMARY, secondaryColor: DEFAULT_SECONDARY, headerFont: DEFAULT_HEADER_FONT, paragraphFont: DEFAULT_PARAGRAPH_FONT };
  }

  function resolveActiveBranchTheme() {
    try {
      if (window.TesslyBranch && typeof window.TesslyBranch.activeTheme === 'function') {
        var t = window.TesslyBranch.activeTheme();
        if (t && typeof t === 'object') return t;
      }
      if (window.TesslyBranch && typeof window.TesslyBranch.activeThemeColor === 'function') {
        var col = window.TesslyBranch.activeThemeColor();
        if (col && /^#[0-9a-f]{6}$/i.test(col)) return { primaryColor: col.toLowerCase() };
      }
    } catch (e) {}
    return null;
  }

  function resolveUserDefaultDarkMode() {
    try {
      var raw = JSON.parse(localStorage.getItem('tessly:theme') || '"light"');
      if (raw === 'system') return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      return raw === 'dark';
    } catch (e) {
      return document.documentElement.dataset.theme === 'dark';
    }
  }

  function applyGlobalTheme(cfg, opts) {
    if (_applyingTheme) return;
    _applyingTheme = true;
    try {
      var fromBranch = Boolean(opts && opts.fromBranch);
      if (!fromBranch && cfg && typeof cfg === 'object' && Object.keys(cfg).length) {
        _baseThemeCfg = Object.assign({}, readBaseThemeCfg(), cfg);
        try { localStorage.setItem('tessly:base-theme-config', JSON.stringify(_baseThemeCfg)); } catch (e) {}
      }
      var base = readBaseThemeCfg();
      var merged = Object.assign({}, base, cfg || {});
      var br = resolveActiveBranchTheme();
      var brMode = (br && br.mode) || '';
      var brType = (br && br.type) || '';

      // Apply Theme Mode / Type override if branch specifies one; otherwise respect base workspace/user mode
      var targetDark = resolveUserDefaultDarkMode();
      if (brType === 'Dark' || brMode === 'Night') targetDark = true;
      else if (brType === 'Lite' || brMode === 'Day') targetDark = false;
      else if (brMode === 'Auto') targetDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      else if (!br) {
        // When on All Branches or branch without mode/type override, preserve manual theme toggle state
        var savedPref = null;
        try { savedPref = JSON.parse(localStorage.getItem('tessly:theme') || 'null'); } catch (e) {}
        if (!savedPref && merged.type === 'Dark') targetDark = true;
        else if (!savedPref && merged.mode === 'Night') targetDark = true;
      }
      var nextDataTheme = targetDark ? 'dark' : 'light';
      if (document.documentElement.dataset.theme !== nextDataTheme) {
        document.documentElement.dataset.theme = nextDataTheme;
      }

      var isDark = document.documentElement.dataset.theme === 'dark';
      var basePrimary = normHex(merged.primaryColor, DEFAULT_PRIMARY);
      var baseSecondary = normHex(merged.secondaryColor, DEFAULT_SECONDARY);
      var branchCol = (br && /^#[0-9a-f]{6}$/i.test(br.primaryColor || '')) ? br.primaryColor.toLowerCase() : '';
      var branchSec = (br && /^#[0-9a-f]{6}$/i.test(br.secondaryColor || '')) ? br.secondaryColor.toLowerCase() : '';
      var pCol = branchCol || basePrimary;
      var sCol = branchSec || (branchCol ? adjustBrightness(branchCol, -18) : baseSecondary);
      var hFont = ((br && br.headerFont) || merged.headerFont || '').trim() || DEFAULT_HEADER_FONT;
      var pFont = ((br && br.paragraphFont) || merged.paragraphFont || '').trim() || DEFAULT_PARAGRAPH_FONT;

      var style = document.documentElement.style;

      if (isDark) {
        var darkPrimary = branchCol ? adjustBrightness(branchCol, 55) : '#b88bf8';
        var darkInk = branchCol ? adjustBrightness(branchCol, 95) : '#e9d5ff';
        var darkSec = branchSec ? adjustBrightness(branchSec, 45) : (branchCol ? adjustBrightness(branchCol, 35) : '#9076fa');
        style.setProperty('--primary', darkPrimary);
        style.setProperty('--primary-ink', darkInk);
        style.setProperty('--on-primary', '#150928');
        style.setProperty('--secondary', darkSec);
        style.setProperty('--secondary-ink', '#dcd2fe');
        style.setProperty('--primary-contrast', contrastOn(darkPrimary, '#150928'));
      } else {
        style.setProperty('--primary', pCol);
        style.setProperty('--primary-ink', adjustBrightness(pCol, -25));
        style.setProperty('--on-primary', '#ffffff');
        style.setProperty('--secondary', sCol);
        style.setProperty('--secondary-ink', adjustBrightness(sCol, -25));
        style.setProperty('--primary-contrast', contrastOn(pCol, '#ffffff'));
      }

      style.setProperty('--font-heading', "'" + hFont + "', 'Plus Jakarta Sans', 'Outfit', 'Urbanist', -apple-system, sans-serif");
      style.setProperty('--font-paragraph', "'" + pFont + "', 'Inter', 'Plus Jakarta Sans', 'Urbanist', -apple-system, sans-serif");
      style.setProperty('--font', 'var(--font-paragraph)');

      // Ensure sidebar styles stay untouched
      style.setProperty('--side', '#121417');
      style.setProperty('--side-text', '#f1f3ee');
      style.setProperty('--side-accent', '#cfe3a6');

      try {
        localStorage.setItem('tessly:theme-config', JSON.stringify({
          primaryColor: pCol,
          secondaryColor: sCol,
          headerFont: hFont,
          paragraphFont: pFont,
          mode: brMode || merged.mode || '',
          type: brType || merged.type || ''
        }));
      } catch (e) {}

      window.dispatchEvent(new CustomEvent('tessly:theme-applied', {
        detail: { primary: pCol, secondary: sCol, branchColor: branchCol, headerFont: hFont, paragraphFont: pFont, isDark: isDark }
      }));
    } finally {
      _applyingTheme = false;
    }
  }

  var _defaultFavicons = null;
  function captureDefaultFavicons() {
    if (_defaultFavicons) return _defaultFavicons;
    var nodes = Array.from(document.head.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"]'));
    _defaultFavicons = nodes.map(function (el) {
      return {
        rel: el.getAttribute('rel') || 'icon',
        type: el.getAttribute('type') || '',
        sizes: el.getAttribute('sizes') || '',
        href: el.getAttribute('href') || '/icons/tessly-icon.svg'
      };
    });
    if (!_defaultFavicons.length) {
      _defaultFavicons = [{ rel: 'icon', type: 'image/svg+xml', sizes: '', href: '/icons/tessly-icon.svg' }];
    }
    return _defaultFavicons;
  }

  function resolveActiveLogoHref() {
    try {
      var p = location.pathname || '';
      if (!/^\/(login|signin)\b/i.test(p) && window.TesslyBranch && typeof window.TesslyBranch.activeLogo === 'function') {
        var bLogo = String(window.TesslyBranch.activeLogo() || '').trim();
        if (bLogo) return bLogo;
      }
    } catch (e) {}
    try {
      var bc = JSON.parse(localStorage.getItem('tessly:brand-config') || 'null');
      if (bc && bc.logo) return String(bc.logo).trim();
    } catch (e) {}
    return '';
  }

  function syncDynamicFavicon() {
    try {
      if (!document.head) return;
      var defaults = captureDefaultFavicons();
      var logoHref = resolveActiveLogoHref();
      var existing = document.head.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"]');
      for (var i = 0; i < existing.length; i++) existing[i].remove();

      if (logoHref) {
        var link = document.createElement('link');
        link.rel = 'icon';
        link.id = 'tessly-dynamic-favicon';
        if (logoHref.indexOf('data:image/svg+xml') === 0) link.type = 'image/svg+xml';
        else if (logoHref.indexOf('data:image/png') === 0) link.type = 'image/png';
        else if (logoHref.indexOf('data:image/webp') === 0) link.type = 'image/webp';
        else if (logoHref.indexOf('data:image/jpeg') === 0 || logoHref.indexOf('data:image/jpg') === 0) link.type = 'image/jpeg';
        link.href = logoHref;
        document.head.appendChild(link);
      } else {
        for (var j = 0; j < defaults.length; j++) {
          var d = defaults[j];
          var defLink = document.createElement('link');
          defLink.rel = d.rel;
          if (d.type) defLink.type = d.type;
          if (d.sizes) defLink.sizes = d.sizes;
          defLink.href = d.href;
          document.head.appendChild(defLink);
        }
      }
    } catch (e) {}
  }

  window.__tlApplyTheme = applyGlobalTheme;
  window.__tlSyncFavicon = syncDynamicFavicon;
  window.addEventListener('tessly:branch', function () {
    applyGlobalTheme(readBaseThemeCfg(), { fromBranch: true });
    syncDynamicFavicon();
  });
  window.addEventListener('tessly:branding-updated', function () {
    syncDynamicFavicon();
  });
  window.addEventListener('tessly:auth-changed', function () {
    syncDynamicFavicon();
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncDynamicFavicon);
  } else {
    syncDynamicFavicon();
  }

  // ---------------------------------------------------------------------
  // GLOBAL TABLE-HEADER THEME
  // Every table column header uses the theme PRIMARY colour as its
  // background and an auto-contrast text colour (white on dark primary,
  // near-black on light primary). A padded `:root` selector + !important
  // out-specifies any per-page header rule, and the <style> is appended at
  // the end of <body> (per-page CSS lives in <head>, before it) so it wins
  // source order too. It reads live CSS vars, so it follows the theme.
  //
  // EXCLUSION: Document templates, quotation/invoice sheets, preview stages
  // and printable sheets must strictly use their own template palette
  // (vis.thBg / template colour swatches), NEVER the CRM theme colour.
  // ---------------------------------------------------------------------
  var R5 = ':root:root:root:root:root ';
  var NOT_TMPL = ':not([data-spec-sheet] *):not(.spec-sheet *):not([data-spec-items] *):not([data-spec-items]):not(.tmpl-preview *):not(.inv-editor__sheet *):not(#printable-invoice-doc *)';
  var TH_CSS =
    R5 + 'th' + NOT_TMPL + ',' +
    R5 + 'thead th' + NOT_TMPL + ',' +
    R5 + '.table th' + NOT_TMPL + ',' +
    R5 + '.ivb-table th' + NOT_TMPL + '{' +
    'background: var(--primary) !important;' +
    'color: var(--primary-contrast, var(--on-primary, #ffffff)) !important;' +
    'border-bottom-color: transparent !important;' +
    '}' +
    R5 + 'th' + NOT_TMPL + ' .ico,' +
    R5 + 'thead th' + NOT_TMPL + ' .ico{' +
    'color: var(--primary-contrast, var(--on-primary, #ffffff));' +
    '}' +
    R5 + 'thead th' + NOT_TMPL + ' button.hr-sort,' +
    R5 + 'thead th' + NOT_TMPL + ' button.hr-sort:hover,' +
    R5 + 'thead th' + NOT_TMPL + ' button.hr-sort.is-on,' +
    R5 + 'thead th' + NOT_TMPL + ' button.th-sort,' +
    R5 + 'thead th' + NOT_TMPL + ' button.th-sort:hover,' +
    R5 + 'thead th' + NOT_TMPL + ' button.th-sort.is-on{' +
    'color: var(--primary-contrast, var(--on-primary, #ffffff)) !important;' +
    'text-transform: inherit !important;' +
    'letter-spacing: inherit !important;' +
    'background: transparent !important;' +
    '}';

  // ---------------------------------------------------------------------
  // GLOBAL CARD LEFT-ACCENT BORDER (theme colour)
  // Cards use a plain 1px border on the left (the purple accent strip
  // was removed globally).
  // ---------------------------------------------------------------------
  var CARD_CSS =
    R5 + '.card:not(.lb-card):not(.lb-continue){' +
    'border-left:1px solid var(--line) !important;' +
    '}' +
    R5 + '.lb-card, ' + R5 + '.lb-continue{' +
    'border-left:1px solid var(--line) !important;' +
    '}';

  // ---------------------------------------------------------------------
  // GLOBAL TABULAR SEARCH-LEFT LAYOUT
  // 1. In every card header that carries a search control in its right-hand
  //    tool cluster (tabular masters like Project Stages / Service Types /
  //    Leave history), the search field is lifted to the LEFT of the header
  //    row, next to the card title — filters/actions stay on the right.
  // 2. The visible placeholder text of every tabular search field is removed
  //    (rendered transparent) so the field shows only its icon.
  // The reparenting is DOM-level and is re-healed by a MutationObserver, so
  // React re-renders that rebuild the header never undo the layout.
  // ---------------------------------------------------------------------
  var SL_CSS =
    R5 + 'header.card__head.is-search-left{' +
    'justify-content:flex-start !important;' +
    '} ' +
    R5 + 'header.card__head.is-search-left > .card__tools{' +
    'margin-left:auto !important;' +
    '} ' +
    R5 + 'header.card__head.is-search-left > .tl-search-left-field,' +
    R5 + '.tl-search-left-field{' +
    'flex:0 1 380px !important; width:380px !important; max-width:380px !important; min-width:280px !important;' +
    '} ' +
    R5 + '@media (max-width:760px){' +
    R5 + 'header.card__head.is-search-left > .tl-search-left-field, .tl-search-left-field{width:100% !important; max-width:100% !important; min-width:0 !important; flex:1 1 100% !important;}' +
    '} ' +
    R5 + '.card__head input::placeholder,' +
    R5 + '.card__tools input::placeholder,' +
    R5 + '.page:not(.lb) .toolbar input::placeholder,' +
    R5 + '.page:not(.lb) .toolbar__search input::placeholder{' +
    'color:transparent !important;' +
    '}';

  function injectSearchLeftLayout() {
    if (document.getElementById('tl-search-left')) return;
    var st = document.createElement('style');
    st.id = 'tl-search-left';
    st.textContent = SL_CSS;
    (document.body || document.documentElement).appendChild(st);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectSearchLeftLayout);
  } else {
    injectSearchLeftLayout();
  }

  function findSearchField(scope) {
    var s = scope.querySelector('.toolbar__search');
    if (s) return s;
    s = scope.querySelector('input[type="search"]');
    if (s) return s;
    var inps = scope.querySelectorAll('input');
    for (var i = 0; i < inps.length; i++) {
      var ph = inps[i].getAttribute('placeholder') || '';
      var id = inps[i].getAttribute('id') || '';
      if (/search/i.test(ph) || /search/i.test(id)) return inps[i];
    }
    return null;
  }

  function healSearchLeft() {
    var heads = document.querySelectorAll('header.card__head');
    for (var i = 0; i < heads.length; i++) {
      var head = heads[i];
      var lifted = head.querySelector('.tl-search-left-field');
      if (head.classList.contains('is-search-left') && lifted && lifted.parentNode === head && head.firstChild === lifted) continue;
      if (lifted) { head.classList.remove('is-search-left'); lifted.classList.remove('tl-search-left-field'); }
      var tools = head.querySelector('.card__tools');
      if (!tools) continue;
      var s = findSearchField(tools);
      if (!s) continue;
      // If s is a bare input, wrap it into a .toolbar__search with SVG search icon
      if (s.tagName === 'INPUT') {
        var wrap = document.createElement('label');
        wrap.className = 'toolbar__search tl-search-left-field';
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'ico');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.innerHTML = '<circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2" fill="none"></circle><path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>';
        s.style.width = '';
        s.style.height = '';
        s.type = 'search';
        s.parentNode.insertBefore(wrap, s);
        wrap.appendChild(svg);
        wrap.appendChild(s);
        s = wrap;
      }
      // Lift the search field to the very left of the header row.
      head.insertBefore(s, head.firstChild);
      s.classList.add('tl-search-left-field');
      head.classList.add('is-search-left');
    }
  }

  (function observeSearchLeft() {
    function run() {
      healSearchLeft();
    }
    var queued = false;
    var obs = new MutationObserver(function (muts) {
      var relevant = false;
      for (var i = 0; i < muts.length; i++) {
        var ns = muts[i].addedNodes;
        for (var j = 0; j < ns.length; j++) {
          var n = ns[j];
          if (n.nodeType !== 1) continue;
          if (n.classList && (n.classList.contains('card__head') || n.classList.contains('card__tools'))) { relevant = true; break; }
          if (n.querySelector && n.querySelector('.card__head, .card__tools')) { relevant = true; break; }
        }
        if (relevant) break;
      }
      if (!relevant || queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; run(); });
    });
    function start() {
      run();
      obs.observe(document.body, { childList: true, subtree: true });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  })();

  function injectTableHeaderTheme() {
    if (document.getElementById('tl-th-theme')) return;
    var st = document.createElement('style');
    st.id = 'tl-th-theme';
    st.textContent = TH_CSS;
    (document.body || document.documentElement).appendChild(st);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectTableHeaderTheme);
  } else {
    injectTableHeaderTheme();
  }

  function injectCardAccentBorder() {
    if (document.getElementById('tl-card-accent')) return;
    var st = document.createElement('style');
    st.id = 'tl-card-accent';
    st.textContent = CARD_CSS;
    (document.body || document.documentElement).appendChild(st);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectCardAccentBorder);
  } else {
    injectCardAccentBorder();
  }

  // ---------------------------------------------------------------------
  // GLOBAL FLUID ZOOM IN / OUT & RESPONSIVE LAYOUT ENGINE
  // Eliminates dead centering gaps on zoom out / wide screens,
  // locks sidebar at left edge, and guarantees fluid full-width response.
  // ---------------------------------------------------------------------
  var FLUID_ZOOM_CSS =
    ':root{--app-max:100% !important;}' +
    '.app{max-width:100% !important;width:100% !important;margin:0 !important;}' +
    '.side{left:var(--side-x, 14px) !important;}' +
    '@media (min-width: 761px){' +
    'html .main, .main{padding-left:calc(var(--side-w, 248px) + var(--side-x, 14px) + var(--gutter, 16px)) !important;padding-right:var(--gutter, 16px) !important;width:100% !important;box-sizing:border-box !important;}' +
    'html.rail-on .main, .rail-on .main{padding-left:calc(var(--rail-w, 84px) + var(--side-x, 14px) + var(--gutter, 16px)) !important;padding-right:var(--gutter, 16px) !important;width:100% !important;box-sizing:border-box !important;}' +
    '}' +
    '@media (max-width: 760px){' +
    'html .main, .main{padding-left:var(--gutter, 12px) !important;padding-right:var(--gutter, 12px) !important;width:100% !important;box-sizing:border-box !important;}' +
    '}';

  function injectFluidZoomEngine() {
    if (document.getElementById('tl-fluid-zoom')) return;
    var st = document.createElement('style');
    st.id = 'tl-fluid-zoom';
    st.textContent = FLUID_ZOOM_CSS;
    (document.body || document.documentElement).appendChild(st);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectFluidZoomEngine);
  } else {
    injectFluidZoomEngine();
  }

  // Initialize from cache or defaults immediately
  try {
    var cached = JSON.parse(localStorage.getItem('tessly:theme-config') || 'null');
    if (cached) applyGlobalTheme(cached);
    else applyGlobalTheme({ primaryColor: DEFAULT_PRIMARY, secondaryColor: DEFAULT_SECONDARY, headerFont: DEFAULT_HEADER_FONT, paragraphFont: DEFAULT_PARAGRAPH_FONT });
  } catch (e) {
    applyGlobalTheme({});
  }

// Synchronize live with backend /api/settings (theme + UI preferences persisted in MongoDB)
  window.__tlPreferences = window.__tlPreferences || {};
  window.__tlSavePreferences = async function savePreferences(patch) {
    if (!patch || typeof patch !== 'object') return null;
    window.__tlPreferences = Object.assign({}, window.__tlPreferences, patch);
    try {
      if (patch.country) localStorage.setItem('tl:country', patch.country);
      if (patch.activeBranch) localStorage.setItem('tessly:activeBranch', patch.activeBranch);
      if (patch.themeMode) localStorage.setItem('tessly:theme', JSON.stringify(patch.themeMode));
      if (patch.formMode) localStorage.setItem('tessly:formMode', patch.formMode);
      if (patch.templateDefault) localStorage.setItem('tessly:templateDefault', JSON.stringify(patch.templateDefault));
      if (patch.templateColors) localStorage.setItem('tessly:templateColors', JSON.stringify(patch.templateColors));
      if (patch.offerLetterTemplateColors) localStorage.setItem('tessly:offerLetterTemplateColors', JSON.stringify(patch.offerLetterTemplateColors));
    } catch (e) {}
    try {
      var tok = sessionStorage.getItem('tessly:jwt') || localStorage.getItem('tessly:jwt');
      if (!tok) return null;
      var res = await fetch('/api/settings/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      if (!res.ok) return null;
      var json = await res.json();
      if (json && json.data) {
        window.__tlPreferences = json.data;
        return json.data;
      }
    } catch (e) {}
    return null;
  };

  async function syncTheme() {
    try {
      // Settings require a signed-in session; skip on the login screen (avoids a 401).
      var tok = null;
      try { tok = sessionStorage.getItem('tessly:jwt') || localStorage.getItem('tessly:jwt'); } catch (e) {}
      if (!tok) return;
      var res = await fetch('/api/settings');
      if (res.ok) {
        var data = await res.json();
        if (data && data.data) {
          if (data.data.theme) applyGlobalTheme(data.data.theme);
          if (data.data.general) syncDisplayPrefs(data.data.general, data.data.invoiceSender, data.data.social);
        }
      }
      var pRes = await fetch('/api/settings/preferences');
      var prefs = null;
      if (pRes.ok) {
        var pJson = await pRes.json();
        prefs = pJson && pJson.data;
      }
      if (prefs && typeof prefs === 'object') {
        window.__tlPreferences = prefs;
        try {
          if (prefs.country) localStorage.setItem('tl:country', prefs.country);
          if (prefs.activeBranch) localStorage.setItem('tessly:activeBranch', prefs.activeBranch);
          if (prefs.themeMode) localStorage.setItem('tessly:theme', JSON.stringify(prefs.themeMode));
          if (prefs.formMode) localStorage.setItem('tessly:formMode', prefs.formMode);
          localStorage.removeItem('tessly.dateRange');
          if (prefs.templateDefault) localStorage.setItem('tessly:templateDefault', JSON.stringify(prefs.templateDefault));
          if (prefs.templateColors) localStorage.setItem('tessly:templateColors', JSON.stringify(prefs.templateColors));
          if (prefs.offerLetterTemplateColors) localStorage.setItem('tessly:offerLetterTemplateColors', JSON.stringify(prefs.offerLetterTemplateColors));
        } catch (e) {}
        try { applyCurrency(document.body); } catch (e) {}
        window.dispatchEvent(new CustomEvent('tessly:preferences-loaded', { detail: prefs }));
      }
    } catch (err) {
      // offline fallback
    }
  }

  window.__tlSyncTheme = syncTheme;
  var _tlSyncTimer = 0;
  window.addEventListener('tessly:data-changed', function (ev) {
    var sc = ev && ev.detail && ev.detail.scope;
    if (sc && !['*', 'settings', 'preferences', 'theme'].includes(sc)) return;
    if (ev && ev.detail && ev.detail.source === 'mutation' && ev.detail.path === '/api/settings/preferences') return;
    clearTimeout(_tlSyncTimer);
    _tlSyncTimer = setTimeout(syncTheme, 20);
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncTheme);
  } else {
    syncTheme();
  }

  // Observe theme mode toggle (light/dark)
  var observer = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      if (mutations[i].attributeName === 'data-theme') {
        try {
          applyGlobalTheme(readBaseThemeCfg(), { fromBranch: true });
        } catch (_) {}
      }
    }
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();


/* ========================================================================== */
/* MOBILE APP RUNTIME ENGINE (PHONE & TABLET INTERACTIONS)                     */
/* ========================================================================== */
(function initMobileAppEngine() {
  if (typeof window === 'undefined') return;

  // 1. Delegate Top Header Hamburger Menu button to open mobile drawer
  document.addEventListener('click', function (e) {
    var toggle = e.target.closest('.top__sidebar-toggle');
    if (toggle && window.innerWidth <= 768) {
      e.preventDefault();
      e.stopPropagation();
      var moreBtn = document.querySelector('.tabbar button[aria-controls="sidebar"], .tabbar button');
      if (moreBtn) {
        moreBtn.click();
      } else {
        var app = document.querySelector('.app');
        var side = document.querySelector('.side');
        if (app && side) {
          app.classList.toggle('mobile-drawer-open');
        }
      }
    }
  }, true);

  // 2. Auto-close mobile drawer when any link inside .side is tapped
  document.addEventListener('click', function (e) {
    if (window.innerWidth <= 768) {
      var link = e.target.closest('.side a, .side .nav__item');
      if (link) {
        var scrim = document.querySelector('.side-scrim, .scrim.side-scrim');
        if (scrim) {
          scrim.click();
        } else {
          var app = document.querySelector('.app');
          if (app) app.classList.remove('mobile-drawer-open');
        }
      }
    }
  });

  // 3. Inject mobile bottom sheet handles if missing
  function injectSheetHandles() {
    if (window.innerWidth > 768) return;
    var sheets = document.querySelectorAll('.drawer:not([data-has-handle]), .ol-modal-dialog:not([data-has-handle])');
    sheets.forEach(function (sheet) {
      sheet.setAttribute('data-has-handle', 'true');
      var head = sheet.querySelector('.drawer__head, .tl-dialog-head');
      if (head && !head.querySelector('.mobile-sheet-handle')) {
        var handle = document.createElement('div');
        handle.className = 'mobile-sheet-handle';
        handle.setAttribute('aria-hidden', 'true');
        head.insertAdjacentElement('afterbegin', handle);
      }
    });
  }

  var sheetObserver = new MutationObserver(injectSheetHandles);
  if (document.body) {
    sheetObserver.observe(document.body, { childList: true, subtree: true });
  }
})();


/* ========================================================================== */
/* GLOBAL TABLE COLUMN VISIBILITY PICKER & PER-COLUMN FILTER ENGINE           */
/* - Safe alongside React 18: never removes/moves React-owned <th>/<td>/<tr>  */
/* - Persists hidden columns per route+table in localStorage                  */
/* - Works across Desktop, Tablet, and Mobile card view (data-rt="cards")     */
/* ========================================================================== */
(function initGlobalTableColumnEngine() {
  if (typeof window === 'undefined' || window.__tlTableColEngine) return;
  window.__tlTableColEngine = true;

  var stateMap = new WeakMap();
  var barRegistry = new Set();
  var activePopover = null; // { kind: 'cols', table, colIdx, anchorEl, el, cleanup }

  var COLS_SVG =
    '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
      '<rect x="2" y="2.5" width="3.2" height="11" rx="0.9" stroke="currentColor" stroke-width="1.35"/>' +
      '<rect x="6.4" y="2.5" width="3.2" height="11" rx="0.9" stroke="currentColor" stroke-width="1.35"/>' +
      '<rect x="10.8" y="2.5" width="3.2" height="11" rx="0.9" stroke="currentColor" stroke-width="1.35"/>' +
    '</svg>';

  var X_SVG =
    '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
      '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    '</svg>';

  function normSpaces(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  function normKey(s) {
    return normSpaces(s).toLowerCase();
  }

  function stripBullet(s) {
    return normSpaces(s).replace(/^[•●▪]\s*/, '');
  }

  function cellText(td) {
    if (!td) return '';
    var txt = normSpaces(td.textContent || '');
    if (!txt) {
      var img = td.querySelector('img[alt]');
      if (img && img.alt) txt = normSpaces(img.alt);
    }
    return stripBullet(txt) || '—';
  }

  function isSkippedTable(table) {
    if (!table || !table.tHead || !table.tHead.rows || !table.tHead.rows.length) return true;
    if (table.hasAttribute('data-tl-no-colfilter')) return true;
    if (table.matches('.inv-sheet, .inv-lines')) return true;
    if (table.closest('.inv-sheet, .ol-preview-pane, .inv-preview-card')) return true;
    var row = table.tHead.rows[table.tHead.rows.length - 1];
    if (!row || !row.cells || row.cells.length < 3) return true;
    return false;
  }

  function getColsMeta(table) {
    var row = table.tHead.rows[table.tHead.rows.length - 1];
    var cols = [];
    var colCursor = 0;
    for (var i = 0; i < row.cells.length; i++) {
      var th = row.cells[i];
      var span = th.colSpan || 1;
      var saved = th.getAttribute('data-tl-label');
      var raw = saved || th.getAttribute('aria-label') || th.textContent || '';
      var label = normSpaces(raw);
      if (!saved && label) th.setAttribute('data-tl-label', label);
      if (label && !th.getAttribute('aria-label')) th.setAttribute('aria-label', label);
      var key = normKey(label);
      var isIndex = key === '' || /^(s\.?\s*no|s\s*no|sr\.?\s*no|#)$/i.test(label);
      var isAction = /^(actions?|action)$/i.test(label);
      var isLogo = /^(logo|photo|avatar|icon)$/i.test(label);
      cols.push({
        idx: colCursor,
        th: th,
        span: span,
        label: label || ('Column ' + (colCursor + 1)),
        key: key || ('col_' + colCursor),
        toggleable: span === 1 && !isIndex && !isAction && Boolean(label),
        filterable: span === 1 && !isIndex && !isAction && !isLogo && Boolean(label)
      });
      colCursor += span;
    }
    return cols;
  }

  function getStorageKey(cols) {
    var path = (location.pathname || '/').replace(/\/+$/, '') || '/';
    var sig = cols.map(function (c) { return c.key; }).join('|');
    return 'tessly:tblCols:' + path + ':' + sig;
  }

  function loadHiddenSet(storageKey, cols) {
    var set = new Set();
    try {
      var raw = localStorage.getItem(storageKey);
      if (!raw) return set;
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return set;
      var validKeys = new Set(cols.filter(function (c) { return c.toggleable; }).map(function (c) { return c.key; }));
      arr.forEach(function (k) {
        if (validKeys.has(k)) set.add(k);
      });
      // Safety: never allow hiding all toggleable columns
      var toggleableCount = validKeys.size;
      if (toggleableCount > 0 && set.size >= toggleableCount) {
        var firstKeep = Array.from(validKeys)[0];
        set.delete(firstKeep);
      }
    } catch {}
    return set;
  }

  function saveHiddenSet(storageKey, set) {
    try {
      if (!set.size) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify(Array.from(set)));
    } catch {}
  }

  function isEmptyDataRow(tr) {
    if (!tr || !tr.cells || !tr.cells.length) return true;
    if (tr.classList.contains('cd-empty-row')) return true;
    if (tr.cells.length === 1) {
      var td = tr.cells[0];
      if ((td.colSpan || 1) > 1 || td.querySelector('.empty') || td.classList.contains('cd-empty-td')) return true;
    }
    return false;
  }

  function getDataRows(table) {
    var out = [];
    var bodies = table.tBodies || [];
    for (var b = 0; b < bodies.length; b++) {
      var rows = bodies[b].rows;
      for (var r = 0; r < rows.length; r++) {
        if (!isEmptyDataRow(rows[r])) out.push(rows[r]);
      }
    }
    return out;
  }

  function getCellAtCol(tr, targetCol) {
    var col = 0;
    for (var c = 0; c < tr.cells.length; c++) {
      var td = tr.cells[c];
      var span = td.colSpan || 1;
      if (col === targetCol && span === 1) return td;
      col += span;
    }
    return null;
  }

  function getDistinctValues(table, colIdx) {
    var rows = getDataRows(table);
    var counts = new Map();
    for (var i = 0; i < rows.length; i++) {
      var td = getCellAtCol(rows[i], colIdx);
      if (!td) continue;
      var val = cellText(td);
      counts.set(val, (counts.get(val) || 0) + 1);
    }
    return Array.from(counts.entries()).sort(function (a, b) {
      return a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: 'base' });
    });
  }

  function ensureTableState(table) {
    var st = stateMap.get(table);
    var cols = getColsMeta(table);
    var sKey = getStorageKey(cols);
    if (!st || st.storageKey !== sKey || st.cols.length !== cols.length) {
      st = {
        table: table,
        storageKey: sKey,
        cols: cols,
        hidden: loadHiddenSet(sKey, cols),
        filters: st ? st.filters : new Map(), // colKey -> { query: string, selected: Set<string>|null }
        barEl: st ? st.barEl : null,
        emptyEl: st ? st.emptyEl : null,
        colBtnEl: st ? st.colBtnEl : null,
        inlineCtlsEl: st ? st.inlineCtlsEl : null,
        fltBtnEl: st ? st.fltBtnEl : null
      };
      stateMap.set(table, st);
    } else {
      st.cols = cols;
    }
    return st;
  }

  function removeHeaderFilterButtons(table) {
    var btns = table.querySelectorAll('.tl-th-flt-btn');
    for (var i = 0; i < btns.length; i++) {
      var th = btns[i].parentElement;
      if (th) th.classList.remove('tl-th-has-flt');
      btns[i].parentNode.removeChild(btns[i]);
    }
  }

  function applyVisibilityAndFilters(table) {
    var st = ensureTableState(table);
    table.setAttribute('data-tl-enhanced', '1');
    if (st.filters && st.filters.size) st.filters.clear();
    removeHeaderFilterButtons(table);

    // 1) Column hide state on <thead>, <tfoot>, <tbody>
    var hiddenIdxSet = new Set();
    for (var i = 0; i < st.cols.length; i++) {
      var c = st.cols[i];
      var hideCol = c.toggleable && st.hidden.has(c.key);
      if (hideCol) hiddenIdxSet.add(c.idx);
      if (hideCol) c.th.setAttribute('data-tl-col-hide', '1');
      else c.th.removeAttribute('data-tl-col-hide');
    }

    var allSections = Array.from(table.tBodies || []);
    if (table.tFoot) allSections.push(table.tFoot);
    for (var s = 0; s < allSections.length; s++) {
      var rows = allSections[s].rows;
      for (var r = 0; r < rows.length; r++) {
        var colCursor = 0;
        var cells = rows[r].cells;
        for (var k = 0; k < cells.length; k++) {
          var td = cells[k];
          var span = td.colSpan || 1;
          if (span === 1) {
            if (hiddenIdxSet.has(colCursor)) td.setAttribute('data-tl-col-hide', '1');
            else td.removeAttribute('data-tl-col-hide');
          } else {
            td.removeAttribute('data-tl-col-hide');
          }
          colCursor += span;
        }
      }
    }

    // 2) Row filtering on <tbody> data rows
    var dataRows = getDataRows(table);
    var activeFilterEntries = [];
    for (var j = 0; j < st.cols.length; j++) {
      var cm = st.cols[j];
      var fSpec = st.filters.get(cm.key);
      if (fSpec && ((fSpec.query && fSpec.query.trim()) || fSpec.selected)) {
        activeFilterEntries.push({ col: cm, spec: fSpec });
      }
    }

    var shownCount = 0;
    for (var d = 0; d < dataRows.length; d++) {
      var tr = dataRows[d];
      var pass = true;
      for (var f = 0; f < activeFilterEntries.length; f++) {
        var entry = activeFilterEntries[f];
        var cell = getCellAtCol(tr, entry.col.idx);
        var val = cell ? cellText(cell) : '—';
        if (entry.spec.query && entry.spec.query.trim()) {
          if (val.toLowerCase().indexOf(entry.spec.query.trim().toLowerCase()) === -1) {
            pass = false;
            break;
          }
        }
        if (entry.spec.selected && !entry.spec.selected.has(val)) {
          pass = false;
          break;
        }
      }
      if (pass) {
        tr.removeAttribute('data-tl-row-hide');
        shownCount++;
      } else {
        tr.setAttribute('data-tl-row-hide', '1');
      }
    }

    syncTableBar(table, st, dataRows.length, shownCount, activeFilterEntries);
    syncEmptyFilterNote(table, st, dataRows.length, shownCount, activeFilterEntries.length > 0);
    if (typeof window.__tlApplyTableRowLimit === 'function') window.__tlApplyTableRowLimit(table);
    if (typeof window.__responsiveSweep === 'function' && !st._sweepQueued) {
      st._sweepQueued = true;
      requestAnimationFrame(function () {
        st._sweepQueued = false;
        if (typeof window.__responsiveSweep === 'function') window.__responsiveSweep();
      });
    }
  }

  function findToolbarDock(table) {
    var wrap = table.closest('.table-wrap');
    if (!wrap) return null;
    var card = wrap.closest('.card') || wrap.parentElement;
    if (!card) return null;
    // Only dock into a card toolbar/head when this table belongs to it (first/main table in card)
    var tablesInCard = card.querySelectorAll('.table-wrap > table');
    if (tablesInCard.length > 1) return null;
    var tb = card.querySelector('.toolbar, .ol-toolbar');
    if (tb && getComputedStyle(tb).display !== 'none') return tb;
    var head = card.querySelector('header.card__head');
    if (head && getComputedStyle(head).display !== 'none') {
      var tools = head.querySelector('.card__tools');
      if (tools && getComputedStyle(tools).display !== 'none') return tools;
      return head;
    }
    return null;
  }

  function ensureTableControls(table, st) {
    var wrap = table.closest('.table-wrap');
    if (!wrap || !wrap.parentNode) return null;

    var dock = findToolbarDock(table);

    if (!st.colBtnEl) {
      var colBtn = document.createElement('button');
      colBtn.type = 'button';
      colBtn.className = 'tl-tbl-btn tl-tbl-btn--icon';
      colBtn.setAttribute('data-tl-columns-btn', '1');
      colBtn.setAttribute('aria-haspopup', 'true');
      colBtn.setAttribute('aria-label', 'Show / Hide Columns');
      colBtn.setAttribute('title', 'Show / Hide Columns');
      colBtn.innerHTML = COLS_SVG;
      var lastColPointerAt = 0;
      var toggleColsPopover = function () {
        if (activePopover && activePopover.kind === 'cols' && activePopover.table === table) {
          closePopover();
          return;
        }
        openColumnsPopover(table, colBtn);
      };
      colBtn.addEventListener('pointerdown', function (ev) {
        if (ev.button !== 0 && ev.pointerType !== 'touch') return;
        lastColPointerAt = Date.now();
        ev.preventDefault();
        ev.stopPropagation();
        toggleColsPopover();
      });
      colBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (Date.now() - lastColPointerAt < 400) return;
        toggleColsPopover();
      });

      st.colBtnEl = colBtn;
    }

    if (st.fltBtnEl && st.fltBtnEl.parentNode) st.fltBtnEl.parentNode.removeChild(st.fltBtnEl);
    st.fltBtnEl = null;

    if (!st.inlineCtlsEl) {
      var ctls = document.createElement('span');
      ctls.className = 'tl-tbl-inline-ctls';
      ctls.setAttribute('data-tl-inline-ctls', '1');
      ctls._tlTable = table;
      barRegistry.add(ctls);
      st.inlineCtlsEl = ctls;
    }

    if (!st.barEl || !st.barEl.isConnected || st.barEl.nextElementSibling !== wrap) {
      if (st.barEl && st.barEl.parentNode) st.barEl.parentNode.removeChild(st.barEl);
      Array.from(wrap.parentNode.children || []).forEach(function (child) {
        if (child !== wrap && child.matches && child.matches('.tl-tbl-bar') && child._tlTable === table) {
          wrap.parentNode.removeChild(child);
        }
      });
      var bar = document.createElement('div');
      bar.className = 'tl-tbl-bar';
      bar.setAttribute('data-tl-colbar', '1');
      bar._tlTable = table;
      var left = document.createElement('div');
      left.className = 'tl-tbl-bar__left';
      var right = document.createElement('div');
      right.className = 'tl-tbl-bar__right';
      bar.appendChild(left);
      bar.appendChild(right);
      bar._leftEl = left;
      bar._rightEl = right;
      barRegistry.add(bar);
      wrap.parentNode.insertBefore(bar, wrap);
      st.barEl = bar;
    }

    if (dock) {
      Array.from(st.inlineCtlsEl.children).forEach(function (ch) {
        if (ch !== st.colBtnEl) st.inlineCtlsEl.removeChild(ch);
      });
      if (st.colBtnEl.parentNode !== st.inlineCtlsEl) st.inlineCtlsEl.appendChild(st.colBtnEl);
      if (st.inlineCtlsEl.parentNode !== dock) {
        var anchorCta = dock.querySelector('.btn--primary');
        if (anchorCta && anchorCta.parentNode === dock) {
          dock.insertBefore(st.inlineCtlsEl, anchorCta);
        } else {
          dock.appendChild(st.inlineCtlsEl);
        }
      }
    } else {
      if (st.inlineCtlsEl.parentNode) st.inlineCtlsEl.parentNode.removeChild(st.inlineCtlsEl);
      Array.from(st.barEl._rightEl.children).forEach(function (ch) {
        if (ch !== st.colBtnEl) st.barEl._rightEl.removeChild(ch);
      });
      if (st.colBtnEl.parentNode !== st.barEl._rightEl) st.barEl._rightEl.appendChild(st.colBtnEl);
    }

    return { docked: Boolean(dock), bar: st.barEl };
  }

  function syncTableBar(table, st, totalRows, shownRows, activeFilterEntries) {
    var ctls = ensureTableControls(table, st);
    if (!ctls) return;
    var bar = ctls.bar;

    var toggleable = st.cols.filter(function (c) { return c.toggleable; });
    var visibleCount = toggleable.filter(function (c) { return !st.hidden.has(c.key); }).length;
    var hiddenCount = st.hidden.size;

    var left = bar._leftEl;
    var sigParts = activeFilterEntries.map(function (entry) {
      var selKey = entry.spec.selected ? Array.from(entry.spec.selected).sort().join('\u0001') : '*';
      return entry.col.key + ':' + (entry.spec.query || '') + ':' + selKey;
    });
    var nextLeftSig = totalRows + '|' + shownRows + '|' + sigParts.join('|');
    if (st._lastLeftSig !== nextLeftSig) {
      st._lastLeftSig = nextLeftSig;
      left.innerHTML = '';

      if (activeFilterEntries.length) {
        var stat = document.createElement('span');
        stat.className = 'tl-tbl-bar__stat';
        stat.textContent = 'Filtered: ' + shownRows + ' of ' + totalRows;
        left.appendChild(stat);

        activeFilterEntries.forEach(function (entry) {
          var chip = document.createElement('span');
          chip.className = 'tl-tbl-chip';
          var desc = '';
          if (entry.spec.query && entry.spec.query.trim()) desc = '"' + entry.spec.query.trim() + '"';
          if (entry.spec.selected) {
            var selArr = Array.from(entry.spec.selected);
            var selLabel = selArr.length <= 2 ? selArr.join(', ') : (selArr.length + ' selected');
            desc = desc ? (desc + ' + ' + selLabel) : selLabel;
          }
          var lbl = document.createElement('span');
          lbl.textContent = entry.col.label + ': ' + desc;
          var rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'tl-tbl-chip__rm';
          rm.setAttribute('aria-label', 'Remove ' + entry.col.label + ' filter');
          rm.innerHTML = X_SVG;
          rm.addEventListener('click', function () {
            st.filters.delete(entry.col.key);
            applyVisibilityAndFilters(table);
          });
          chip.appendChild(lbl);
          chip.appendChild(rm);
          left.appendChild(chip);
        });

        var clrAll = document.createElement('button');
        clrAll.type = 'button';
        clrAll.className = 'tl-tbl-clr';
        clrAll.textContent = 'Clear filters';
        clrAll.addEventListener('click', function () {
          st.filters.clear();
          closePopover();
          applyVisibilityAndFilters(table);
        });
        left.appendChild(clrAll);
      }
    }

    // Hide the secondary bar completely when inline controls fit on a single top line
    bar.style.display = ctls.docked ? 'none' : '';
    bar._rightEl.style.display = ctls.docked ? 'none' : '';

    var colBtn = st.colBtnEl;
    var colTip = 'Show / Hide Columns (' + visibleCount + '/' + toggleable.length + ')';
    colBtn.classList.toggle('is-accent', hiddenCount > 0);
    colBtn.setAttribute('aria-label', colTip);
    colBtn.setAttribute('title', colTip);
    if (colBtn.innerHTML !== COLS_SVG) colBtn.innerHTML = COLS_SVG;
  }

  function syncEmptyFilterNote(table, st, totalRows, shownRows, hasActiveFilter) {
    var wrap = table.closest('.table-wrap');
    var shouldShow = hasActiveFilter && totalRows > 0 && shownRows === 0;
    if (!shouldShow) {
      if (st.emptyEl && st.emptyEl.parentNode) st.emptyEl.parentNode.removeChild(st.emptyEl);
      st.emptyEl = null;
      return;
    }
    if (!wrap || !wrap.parentNode) return;
    if (!st.emptyEl || !st.emptyEl.isConnected) {
      var note = document.createElement('div');
      note.className = 'tl-tbl-empty-note';
      note.setAttribute('data-tl-empty-note', '1');
      note._tlTable = table;
      barRegistry.add(note);
      note.innerHTML = '<span>No matching rows match the active column filter(s).</span>';
      var clr = document.createElement('button');
      clr.type = 'button';
      clr.className = 'tl-tbl-clr';
      clr.textContent = 'Reset filters';
      clr.addEventListener('click', function () {
        st.filters.clear();
        applyVisibilityAndFilters(table);
      });
      note.appendChild(clr);
      wrap.parentNode.insertBefore(note, wrap.nextSibling);
      st.emptyEl = note;
    }
  }

  function closePopover() {
    if (!activePopover) return;
    try { activePopover.cleanup(); } catch {}
    if (activePopover.el && activePopover.el.parentNode) {
      activePopover.el.parentNode.removeChild(activePopover.el);
    }
    activePopover = null;
  }

  function positionPopover(popEl, anchorEl) {
    var aRect = anchorEl.getBoundingClientRect();
    var pRect = popEl.getBoundingClientRect();
    var w = pRect.width || 248;
    var h = pRect.height || 260;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var spaceBelow = vh - aRect.bottom - 10;
    var openUp = spaceBelow < h && aRect.top > h + 10;
    var top = openUp ? (aRect.top - h - 6) : (aRect.bottom + 6);
    top = Math.max(8, Math.min(top, vh - h - 8));
    var left = aRect.left;
    if (left + w > vw - 8 && aRect.right - w >= 8) {
      left = aRect.right - w;
    }
    left = Math.max(8, Math.min(left, vw - w - 8));
    popEl.style.top = Math.round(top) + 'px';
    popEl.style.left = Math.round(left) + 'px';
  }

  function mountPopover(kind, table, colKey, anchorEl, buildContent) {
    closePopover();
    var pop = document.createElement('div');
    pop.className = 'tl-tbl-popover';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('data-tl-popover', kind);
    buildContent(pop);
    document.body.appendChild(pop);
    positionPopover(pop, anchorEl);

    var onDocDown = function (e) {
      if (pop.contains(e.target)) return;
      if (anchorEl && anchorEl.contains(e.target)) return;
      closePopover();
    };
    var onKey = function (e) {
      if (e.key === 'Escape') {
        closePopover();
        if (anchorEl && anchorEl.focus) anchorEl.focus();
      }
    };
    var onReposition = function () {
      if (!anchorEl || !anchorEl.isConnected) { closePopover(); return; }
      positionPopover(pop, anchorEl);
    };

    document.addEventListener('pointerdown', onDocDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);

    activePopover = {
      kind: kind,
      table: table,
      colKey: colKey,
      anchorEl: anchorEl,
      el: pop,
      cleanup: function () {
        document.removeEventListener('pointerdown', onDocDown);
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('resize', onReposition);
        window.removeEventListener('scroll', onReposition, true);
      }
    };
  }

  function openColumnsPopover(table, anchorEl) {
    var st = ensureTableState(table);
    mountPopover('cols', table, '', anchorEl, function (pop) {
      var head = document.createElement('div');
      head.className = 'tl-tbl-pop__head';
      head.innerHTML = '<span>Show / Hide Columns</span>';
      var resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'tl-tbl-pop__link';
      resetBtn.textContent = 'Reset all';
      resetBtn.disabled = st.hidden.size === 0;
      resetBtn.addEventListener('click', function () {
        st.hidden.clear();
        saveHiddenSet(st.storageKey, st.hidden);
        applyVisibilityAndFilters(table);
        openColumnsPopover(table, anchorEl);
      });
      head.appendChild(resetBtn);
      pop.appendChild(head);

      var list = document.createElement('div');
      list.className = 'tl-tbl-pop__list';
      var toggleable = st.cols.filter(function (c) { return c.toggleable; });
      var frag = document.createDocumentFragment();

      toggleable.forEach(function (col) {
        var row = document.createElement('label');
        row.className = 'tl-tbl-pop__item';
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !st.hidden.has(col.key);
        cb.setAttribute('data-tl-col-toggle', col.key);
        cb.addEventListener('change', function () {
          if (cb.checked) {
            st.hidden.delete(col.key);
          } else {
            // Keep at least 1 data column visible
            if (toggleable.length - st.hidden.size <= 1) {
              cb.checked = true;
              return;
            }
            st.hidden.add(col.key);
          }
          saveHiddenSet(st.storageKey, st.hidden);
          applyVisibilityAndFilters(table);
          resetBtn.disabled = st.hidden.size === 0;
          visCountEl.textContent = (toggleable.length - st.hidden.size) + ' of ' + toggleable.length + ' visible';
        });
        var txt = document.createElement('span');
        txt.className = 'tl-tbl-pop__valtxt';
        txt.textContent = col.label;
        row.appendChild(cb);
        row.appendChild(txt);
        frag.appendChild(row);
      });

      list.appendChild(frag);
      pop.appendChild(list);

      var foot = document.createElement('div');
      foot.className = 'tl-tbl-pop__foot';
      var visCountEl = document.createElement('span');
      visCountEl.className = 'tl-tbl-pop__meta';
      visCountEl.textContent = (toggleable.length - st.hidden.size) + ' of ' + toggleable.length + ' visible';
      var doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'tl-tbl-pop__done';
      doneBtn.textContent = 'Done';
      doneBtn.addEventListener('click', closePopover);
      foot.appendChild(visCountEl);
      foot.appendChild(doneBtn);
      pop.appendChild(foot);
    });
  }

  function cleanupOrphans() {
    barRegistry.forEach(function (node) {
      if (!node.isConnected || !node._tlTable || !node._tlTable.isConnected) {
        if (node.parentNode) node.parentNode.removeChild(node);
        barRegistry.delete(node);
      }
    });
    if (activePopover && (!activePopover.table || !activePopover.table.isConnected)) {
      closePopover();
    }
  }

  var pendingRaf = 0;
  function sweepTables() {
    pendingRaf = 0;
    cleanupOrphans();
    var tables = document.querySelectorAll('.table-wrap > table');
    for (var i = 0; i < tables.length; i++) {
      var tbl = tables[i];
      if (typeof window.__tlApplyTableRowLimit === 'function') window.__tlApplyTableRowLimit(tbl);
      if (isSkippedTable(tbl)) continue;
      applyVisibilityAndFilters(tbl);
      if (typeof window.__tlApplyTableRowLimit === 'function') window.__tlApplyTableRowLimit(tbl);
    }
  }

  function scheduleSweep() {
    if (pendingRaf) return;
    pendingRaf = requestAnimationFrame(sweepTables);
  }

  var obs = new MutationObserver(function (muts) {
    if (window.__tlHasRelevantMutation && !window.__tlHasRelevantMutation(muts)) return;
    for (var i = 0; i < muts.length; i++) {
      var m = muts[i];
      if (m.type === 'attributes') continue;
      var tgt = m.target && (m.target.nodeType === 1 ? m.target : m.target.parentElement);
      if (tgt && tgt.closest && tgt.closest('.tl-tbl-popover, .tl-tbl-bar, .tl-tbl-empty-note')) continue;
      scheduleSweep();
      return;
    }
  });

  function start() {
    sweepTables();
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', scheduleSweep, { passive: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  window.__tlSweepTableCols = sweepTables;
})();

/* ========================================================================== */
/* DEPLOYMENT REFRESH TOAST & CLEAR-CACHE WORKFLOW                            */
/* Detects newly deployed builds, renders bottom-right Update Deployed toast, */
/* supports 15-min snooze, clears browser caches & reloads preserving auth.   */
/* ========================================================================== */
(function initDeploymentUpdateToast() {
  if (typeof window === 'undefined' || window.__tlBuildGuard) return;
  window.__tlBuildGuard = true;

  var ACK_STORAGE_KEY = 'tessly_acknowledged_build_time';
  var BASELINE_SESSION_KEY = 'tessly_initial_baseline_build_time';
  var DISMISS_UNTIL_KEY = 'tessly_deploy_dismissed_until';
  var CHUNK_RELOAD_KEY = 'tessly_last_chunk_reload';
  var LEGACY_ACK_KEY = 'gg_acknowledged_build_time';
  var LEGACY_DISMISS_KEY = 'gg_deploy_dismissed_until';
  var LEGACY_CHUNK_KEY = 'gg_last_chunk_reload';

  var SNOOZE_MS = 15 * 60 * 1000;
  var POLL_INTERVAL_MS = 60 * 1000;
  var INITIAL_DELAY_MS = 3000;
  var MIN_CHECK_GAP_MS = 4000;

  var PRESERVED_AUTH_KEYS = [
    'tessly:jwt',
    'tessly:authKey',
    'tessly:token',
    'tessly:tokenExp',
    'tessly:me',
    'tessly:user',
    'tessly:role',
    'tessly:rbac',
    'tessly:allowedPages',
    'tessly:allowedBranches',
    'tessly:userBranch',
    'tessly:isSuperAdmin',
    'tessly:branch',
    'tessly:theme',
    'tessly:rail',
    'tessly:display-prefs',
    'tessly:brand-config',
    'tessly:rememberedIdent',
    'tessly:rememberPref',
    'tl:country'
  ];

  var lastCheckAt = 0;
  var checking = false;
  var pendingBuildTime = 0;
  var pendingVersion = '';

  function readMetaBuildTime() {
    var metaTime = document.querySelector('meta[name="app-build-time"]');
    var raw = metaTime ? Number(metaTime.getAttribute('content') || 0) : 0;
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }

  function readMetaBuildVersion() {
    var metaVer = document.querySelector('meta[name="app-build"]');
    return metaVer ? String(metaVer.getAttribute('content') || '').trim() : '';
  }

  function safeGet(storage, key) {
    try { return storage.getItem(key); } catch (_) { return null; }
  }

  function safeSet(storage, key, val) {
    try { storage.setItem(key, String(val)); } catch (_) {}
  }

  function safeRemove(storage, key) {
    try { storage.removeItem(key); } catch (_) {}
  }

  function getDismissedUntil() {
    var raw = safeGet(sessionStorage, DISMISS_UNTIL_KEY) || safeGet(sessionStorage, LEGACY_DISMISS_KEY) || '0';
    var n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  function isSnoozed() {
    return Date.now() < getDismissedUntil();
  }

  function getAcknowledgedBuildTime() {
    var ack = Number(safeGet(localStorage, ACK_STORAGE_KEY) || safeGet(localStorage, LEGACY_ACK_KEY) || 0);
    if (Number.isFinite(ack) && ack > 0) return ack;
    var base = Number(safeGet(sessionStorage, BASELINE_SESSION_KEY) || 0);
    if (Number.isFinite(base) && base > 0) return base;
    var metaTs = readMetaBuildTime();
    if (metaTs > 0) {
      safeSet(sessionStorage, BASELINE_SESSION_KEY, metaTs);
      return metaTs;
    }
    return 0;
  }

  function resolveVersionUrl(path) {
    var baseUrl = (typeof window.__TL_API_BASE === 'string' && window.__TL_API_BASE) ? window.__TL_API_BASE.replace(/\/$/, '') : '';
    var sep = path.indexOf('?') === -1 ? '?' : '&';
    return (baseUrl && path.indexOf('/api/') === 0 ? baseUrl + path : path) + sep + '_t=' + Date.now();
  }

  function fetchVersionPayload() {
    var primary = resolveVersionUrl('/version.json');
    var fallback = resolveVersionUrl('/api/version');
    return fetch(primary, { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .catch(function () {
        return fetch(fallback, { cache: 'no-store', credentials: 'same-origin' })
          .then(function (r) { return r.ok ? r.json() : null; });
      });
  }

  function removeToastElement() {
    var el = document.querySelector('.tl-deploy-toast');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function dismissToast() {
    var until = Date.now() + SNOOZE_MS;
    safeSet(sessionStorage, DISMISS_UNTIL_KEY, until);
    safeSet(sessionStorage, LEGACY_DISMISS_KEY, until);
    removeToastElement();
  }

  function snapshotAuthStorage() {
    var snapLocal = {};
    var snapSession = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) continue;
        if (PRESERVED_AUTH_KEYS.indexOf(k) !== -1 || k.indexOf('tessly:') === 0 || k.indexOf('tl:') === 0) {
          snapLocal[k] = localStorage.getItem(k);
        }
      }
    } catch (_) {}
    try {
      for (var j = 0; j < sessionStorage.length; j++) {
        var sk = sessionStorage.key(j);
        if (!sk) continue;
        if (PRESERVED_AUTH_KEYS.indexOf(sk) !== -1 || sk.indexOf('tessly:') === 0 || sk.indexOf('tl:') === 0) {
          snapSession[sk] = sessionStorage.getItem(sk);
        }
      }
    } catch (_) {}
    return { local: snapLocal, session: snapSession };
  }

  function restoreAuthStorage(snap) {
    if (!snap) return;
    try {
      Object.keys(snap.local || {}).forEach(function (k) {
        if (snap.local[k] !== null && snap.local[k] !== undefined) {
          localStorage.setItem(k, snap.local[k]);
        }
      });
    } catch (_) {}
    try {
      Object.keys(snap.session || {}).forEach(function (k) {
        if (snap.session[k] !== null && snap.session[k] !== undefined) {
          sessionStorage.setItem(k, snap.session[k]);
        }
      });
    } catch (_) {}
  }

  function clearCachesAndReload(explicitBuildTime) {
    var ackTime = Number(explicitBuildTime || pendingBuildTime || Date.now());
    if (!Number.isFinite(ackTime) || ackTime <= 0) ackTime = Date.now();

    // 1. Acknowledge the new build so toast does not reappear after reload
    safeSet(localStorage, ACK_STORAGE_KEY, ackTime);
    safeSet(localStorage, LEGACY_ACK_KEY, ackTime);
    safeSet(sessionStorage, BASELINE_SESSION_KEY, ackTime);
    safeRemove(sessionStorage, DISMISS_UNTIL_KEY);
    safeRemove(sessionStorage, LEGACY_DISMISS_KEY);

    // Snapshot auth keys before touching transient session/cache keys
    var authSnap = snapshotAuthStorage();

    // 2. Clear transient chunk-reload guards
    safeRemove(sessionStorage, CHUNK_RELOAD_KEY);
    safeRemove(sessionStorage, LEGACY_CHUNK_KEY);

    // 3. Purge CacheStorage entries
    var cachePromise = Promise.resolve();
    if (window.caches && typeof window.caches.keys === 'function') {
      cachePromise = window.caches.keys()
        .then(function (keys) {
          return Promise.all(keys.map(function (key) {
            return window.caches.delete(key).catch(function () { return false; });
          }));
        })
        .catch(function () {});
    }

    // 4. Update or unregister Service Workers
    var swPromise = Promise.resolve();
    if (navigator.serviceWorker && typeof navigator.serviceWorker.getRegistrations === 'function') {
      swPromise = navigator.serviceWorker.getRegistrations()
        .then(function (regs) {
          return Promise.all(regs.map(function (reg) {
            return reg.update().catch(function () {
              return reg.unregister().catch(function () { return false; });
            });
          }));
        })
        .catch(function () {});
    }

    return Promise.all([cachePromise, swPromise]).then(function () {
      // 5. Ensure auth & workspace keys are strictly preserved
      restoreAuthStorage(authSnap);
      safeSet(localStorage, ACK_STORAGE_KEY, ackTime);
      safeSet(localStorage, LEGACY_ACK_KEY, ackTime);
      safeSet(sessionStorage, BASELINE_SESSION_KEY, ackTime);

      // 6. Reload with cache-busting ?_v=<timestamp>
      var nextUrl;
      try {
        var u = new URL(window.location.href);
        u.searchParams.set('_v', String(Date.now()));
        nextUrl = u.toString();
      } catch (_) {
        var base = window.location.href.split('#')[0];
        var hash = window.location.hash || '';
        base = base.replace(/([?&])_v=\d+(&?)/g, function (_m, p1, p2) {
          return p2 ? p1 : '';
        }).replace(/[?&]$/, '');
        var sep = base.indexOf('?') === -1 ? '?' : '&';
        nextUrl = base + sep + '_v=' + Date.now() + hash;
      }
      window.location.replace(nextUrl);
    });
  }

  function showToast(remoteBuildTime, remoteVersion) {
    if (isSnoozed()) return;
    pendingBuildTime = Number(remoteBuildTime || Date.now());
    pendingVersion = String(remoteVersion || '');

    var existing = document.querySelector('.tl-deploy-toast');
    if (existing) {
      existing.setAttribute('data-build-time', String(pendingBuildTime));
      return;
    }

    var toast = document.createElement('div');
    toast.className = 'tl-deploy-toast';
    toast.setAttribute('role', 'alert');
    toast.setAttribute('aria-live', 'polite');
    toast.setAttribute('data-build-time', String(pendingBuildTime));
    if (pendingVersion) toast.setAttribute('data-build-version', pendingVersion);

    toast.innerHTML =
      '<div class="tl-deploy-toast__head">' +
        '<div class="tl-deploy-toast__ico" aria-hidden="true">' +
          '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path>' +
            '<path d="M3 3v5h5"></path>' +
            '<path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"></path>' +
            '<path d="M16 16h5v5"></path>' +
          '</svg>' +
        '</div>' +
        '<div class="tl-deploy-toast__txt">' +
          '<div class="tl-deploy-toast__title">Update Deployed</div>' +
          '<div class="tl-deploy-toast__sub">A newer version of Aedentek CRM is live. Refresh &amp; clear browser caches to load the latest changes without logging out.</div>' +
        '</div>' +
        '<button type="button" class="tl-deploy-toast__close" aria-label="Dismiss alert" title="Later">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' +
        '</button>' +
      '</div>' +
      '<div class="tl-deploy-toast__acts">' +
        '<button type="button" class="tl-deploy-toast__btn tl-deploy-toast__btn--ghost tl-deploy-toast__btn--later">Later</button>' +
        '<button type="button" class="tl-deploy-toast__btn tl-deploy-toast__btn--primary tl-deploy-toast__btn--refresh">Refresh &amp; Clear Cache</button>' +
      '</div>';

    var refreshBtn = toast.querySelector('.tl-deploy-toast__btn--refresh');
    var laterBtn = toast.querySelector('.tl-deploy-toast__btn--later');
    var closeBtn = toast.querySelector('.tl-deploy-toast__close');

    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () {
        refreshBtn.disabled = true;
        refreshBtn.textContent = 'Refreshing...';
        clearCachesAndReload(pendingBuildTime);
      });
    }
    if (laterBtn) laterBtn.addEventListener('click', dismissToast);
    if (closeBtn) closeBtn.addEventListener('click', dismissToast);

    (document.body || document.documentElement).appendChild(toast);
  }

  function handleVersionPayload(data) {
    if (!data) return;
    var remoteTime = Number(data.buildTime || 0);
    var remoteVersion = String(data.version || data.buildVersion || '').trim();
    if (!Number.isFinite(remoteTime) || remoteTime <= 0) return;

    var baseline = getAcknowledgedBuildTime();
    if (!baseline) {
      // First load in this browser without acknowledged/meta baseline: establish session baseline silently
      safeSet(sessionStorage, BASELINE_SESSION_KEY, remoteTime);
      var metaVer = readMetaBuildVersion();
      if (metaVer && remoteVersion && metaVer !== remoteVersion) {
        showToast(remoteTime, remoteVersion);
      }
      return;
    }

    if (remoteTime > baseline) {
      showToast(remoteTime, remoteVersion);
    }
  }

  function checkForDeploymentUpdate(force) {
    if (isSnoozed()) return Promise.resolve(false);
    var now = Date.now();
    if (!force && (checking || now - lastCheckAt < MIN_CHECK_GAP_MS)) {
      return Promise.resolve(false);
    }
    checking = true;
    lastCheckAt = now;
    return fetchVersionPayload()
      .then(function (data) {
        handleVersionPayload(data);
        return Boolean(data && Number(data.buildTime || 0) > getAcknowledgedBuildTime());
      })
      .catch(function () { return false; })
      .finally(function () { checking = false; });
  }

  // Trigger 1: Initial load after 3s
  setTimeout(function () { checkForDeploymentUpdate(false); }, INITIAL_DELAY_MS);

  // Trigger 2: Periodic polling every 60s
  setInterval(function () { checkForDeploymentUpdate(false); }, POLL_INTERVAL_MS);

  // Trigger 3: Window focus / tab visibility change
  window.addEventListener('focus', function () { checkForDeploymentUpdate(false); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') checkForDeploymentUpdate(false);
  });

  // Trigger 4: Custom browser events
  function onDeploymentEvent(ev) {
    var detail = (ev && ev.detail) || {};
    if (detail.updateAvailable === false) return;
    var remoteTime = Number(detail.remoteBuildTime || detail.buildTime || Date.now());
    var remoteVer = String(detail.version || detail.buildVersion || '');
    if (detail.force) {
      safeRemove(sessionStorage, DISMISS_UNTIL_KEY);
      safeRemove(sessionStorage, LEGACY_DISMISS_KEY);
    }
    if (!isSnoozed()) {
      showToast(remoteTime, remoteVer);
    }
  }
  window.addEventListener('aedentek:deployment-detected', onDeploymentEvent);
  window.addEventListener('gym:deployment-detected', onDeploymentEvent);

  // Trigger 5: Realtime SSE liveSync events for system_deployment / deployment
  window.addEventListener('tessly:data-changed', function (ev) {
    var detail = (ev && ev.detail) || {};
    var scope = String(detail.scope || detail.resource || '').toLowerCase();
    if (scope === 'system_deployment' || scope === 'deployment') {
      checkForDeploymentUpdate(true);
    }
  });

  window.__tlDeploymentUpdate = {
    check: function () { return checkForDeploymentUpdate(true); },
    dismiss: dismissToast,
    show: function (ts, ver) { showToast(ts || Date.now(), ver || ''); },
    clearCachesAndReload: clearCachesAndReload,
    getState: function () {
      return {
        acknowledgedBuildTime: getAcknowledgedBuildTime(),
        dismissedUntil: getDismissedUntil(),
        snoozed: isSnoozed(),
        pendingBuildTime: pendingBuildTime,
        toastVisible: Boolean(document.querySelector('.tl-deploy-toast'))
      };
    }
  };
})();

/* ========================================================================== */
/* HEADER REALTIME LIVE SYNC STATUS INDICATOR (LIVE / SYNCING / OFFLINE)      */
/* ========================================================================== */
(function initRealtimeStatusBadge() {
  if (typeof window === 'undefined' || window.__tlLivePillInit) return;
  window.__tlLivePillInit = true;

  var LABEL_MAP = {
    connected: 'LIVE',
    connecting: 'SYNCING',
    disconnected: 'OFFLINE'
  };
  var TITLE_MAP = {
    connected: 'Real-time Live Sync connected — updates appear automatically without page refresh',
    connecting: 'Connecting to Real-time Live Sync stream…',
    disconnected: 'Real-time Live Sync offline — attempting automatic reconnect'
  };

  function currentStatus() {
    try {
      if (window.__tesslySync && typeof window.__tesslySync.getStatus === 'function') {
        return window.__tesslySync.getStatus() || 'connecting';
      }
    } catch (_) {}
    return 'connecting';
  }

  function applyStatus(el, st) {
    if (!el) return;
    var status = LABEL_MAP[st] ? st : 'connecting';
    el.setAttribute('data-status', status);
    el.setAttribute('title', TITLE_MAP[status]);
    el.setAttribute('aria-label', 'Live Sync status: ' + LABEL_MAP[status]);
    var lbl = el.querySelector('.tl-live-pill__label');
    if (lbl) lbl.textContent = LABEL_MAP[status];
  }

  function ensureBadge() {
    if (location.pathname.startsWith('/login') || location.pathname.startsWith('/signin')) {
      var stray = document.querySelector('.tl-live-pill');
      if (stray && stray.parentNode) stray.parentNode.removeChild(stray);
      return;
    }
    var bell = document.querySelector('.top .top__bell');
    if (!bell || !bell.parentNode) return;
    var badge = bell.parentNode.querySelector('.tl-live-pill');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'tl-live-pill';
      badge.setAttribute('role', 'status');
      badge.setAttribute('aria-live', 'polite');
      badge.innerHTML =
        '<span class="tl-live-pill__dot" aria-hidden="true"></span>' +
        '<span class="tl-live-pill__label">SYNCING</span>';
      bell.parentNode.insertBefore(badge, bell);
    }
    applyStatus(badge, currentStatus());
  }

  window.addEventListener('tessly:realtime-status', function (ev) {
    var status = ev && ev.detail && ev.detail.status ? ev.detail.status : currentStatus();
    ensureBadge();
    applyStatus(document.querySelector('.tl-live-pill'), status);
  });

  if (window.__tesslySync && typeof window.__tesslySync.onStatus === 'function') {
    window.__tesslySync.onStatus(function (status) {
      ensureBadge();
      applyStatus(document.querySelector('.tl-live-pill'), status);
    });
  }

  var mountTimer = 0;
  var mo = new MutationObserver(function () {
    clearTimeout(mountTimer);
    mountTimer = setTimeout(ensureBadge, 60);
  });
  if (document.body || document.documentElement) {
    mo.observe(document.body || document.documentElement, { childList: true, subtree: true });
  }
  setTimeout(ensureBadge, 150);
})();
