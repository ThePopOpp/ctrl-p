// Vision Art Chart builder: shared controls (React + htm, no build step).
//
//   Icon          the builder's line icons
//   BrandSelect   the brand select field: a button trigger with a chevron and a
//                 popover listbox (search for long lists, type-ahead, the current
//                 option ticked, full keyboard support, ARIA listbox roles),
//                 styled for light and dark mode. Replaces every native <select>.
//   Menu          a menu button (Download, More)
//   Segmented     a radio group drawn as segmented buttons (arrow keys move)
//   Switch        an on/off switch
//   SliderField   a labelled slider with an exact number box
//   ColorField    a color swatch + hex box
//   Tour          the guided tour's coach marks (same pattern as the Wall Studio
//                 tour: components/wall-studio/editor/tour.tsx + lib/wall-studio/tour.ts)
(function () {
  'use strict';
  var React = window.React, ReactDOM = window.ReactDOM;
  var useState = React.useState, useEffect = React.useEffect, useLayoutEffect = React.useLayoutEffect, useRef = React.useRef, useMemo = React.useMemo;
  var html = window.htm.bind(React.createElement);
  var seq = 0;
  function useUid(prefix) {
    var r = useRef(null);
    if (r.current === null) { seq += 1; r.current = (prefix || 'vac') + '-' + seq; }
    return r.current;
  }
  function cx() { return Array.prototype.filter.call(arguments, Boolean).join(' '); }

  // ── Icons (24 × 24 line icons) ──────────────────────────────────────────────
  var ICONS = {
    x: 'M6 6L18 18M18 6L6 18',
    undo: 'M9 14L4 9L9 4M4 9H15A5 5 0 0 1 15 19H11',
    redo: 'M15 14L20 9L15 4M20 9H9A5 5 0 0 0 9 19H13',
    reset: 'M3 12A9 9 0 1 0 6 5.3M3 4V9H8',
    download: 'M12 3V15M12 15L7 10M12 15L17 10M4 21H20',
    help: 'M12 22A10 10 0 1 0 12 2A10 10 0 0 0 12 22ZM9.1 9A3 3 0 0 1 14.9 10C14.9 12 12 13 12 13M12 17H12.01',
    save: 'M5 3H16L21 8V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3ZM7 3V8H15V3M7 21V14H17V21',
    cart: 'M6 6H21L19 14H8L6 6ZM6 6L5 3H2M9 20H9.01M18 20H18.01',
    chevron: 'M6 9L12 15L18 9',
    check: 'M20 6L9 17L4 12',
    search: 'M11 19A8 8 0 1 0 11 3A8 8 0 0 0 11 19ZM21 21L16.7 16.7',
    lock: 'M6 11H18V21H6V11ZM8 11V7A4 4 0 0 1 16 7V11',
    unlock: 'M6 11H18V21H6V11ZM8 11V7A4 4 0 0 1 15.7 5.5',
    grip: 'M9 5H9.01M9 12H9.01M9 19H9.01M15 5H15.01M15 12H15.01M15 19H15.01',
    up: 'M12 19V5M5 12L12 5L19 12',
    down: 'M12 5V19M19 12L12 19L5 12',
    plus: 'M12 5V19M5 12H19',
    trash: 'M4 7H20M9 7V4H15V7M6 7L7 20H17L18 7',
    shuffle: 'M16 3H21V8M4 20L21 3M21 16V21H16M15 15L21 21M4 4L9 9',
    sort: 'M4 6H14M4 12H10M4 18H7M17 6V18M17 18L14 15M17 18L20 15',
    sun: 'M12 17A5 5 0 1 0 12 7A5 5 0 0 0 12 17ZM12 1V3M12 21V23M4.2 4.2L5.6 5.6M18.4 18.4L19.8 19.8M1 12H3M21 12H23M4.2 19.8L5.6 18.4M18.4 5.6L19.8 4.2',
    moon: 'M20.95 12.95A9 9 0 1 1 11.05 3.05A7 7 0 0 0 20.95 12.95Z',
    more: 'M5 12H5.01M12 12H12.01M19 12H19.01',
    print: 'M6 9V3H18V9M6 18H4A2 2 0 0 1 2 16V11A2 2 0 0 1 4 9H20A2 2 0 0 1 22 11V16A2 2 0 0 1 20 18H18M6 14H18V21H6V14Z',
    rows: 'M4 5H20M6 10H18M8 15H16M10 20H14',
    type: 'M4 7V4H20V7M9 20H15M12 4V20',
    palette: 'M12 22A10 10 0 1 1 22 12C22 14 20 15 18 15H16A2 2 0 0 0 15 18C15 20 14 22 12 22ZM7.5 11.5H7.51M10.5 7.5H10.51M15.5 7.5H15.51',
    stamp: 'M4 17H20V21H4V17ZM9 17V13H15V17M12 13V9M12 9A3 3 0 1 0 12 3A3 3 0 0 0 12 9Z',
    file: 'M14 3H6A2 2 0 0 0 4 5V19A2 2 0 0 0 6 21H18A2 2 0 0 0 20 19V9L14 3ZM14 3V9H20M12 18V12M9 15L12 18L15 15',
    guides: 'M4 3V21M20 3V21M12 3V6M12 10V14M12 18V21',
    room: 'M3 21V9L12 3L21 9V21M3 21H21M8 21V16H16V21',
    frame: 'M4 4H20V20H4V4ZM8 8H16V16H8V8Z',
    zoomIn: 'M11 19A8 8 0 1 0 11 3A8 8 0 0 0 11 19ZM21 21L16.7 16.7M11 8V14M8 11H14',
    zoomOut: 'M11 19A8 8 0 1 0 11 3A8 8 0 0 0 11 19ZM21 21L16.7 16.7M8 11H14',
    link: 'M10 14A5 5 0 0 0 17.5 14.5L20.5 11.5A5 5 0 0 0 13.5 4.5L12 6M14 10A5 5 0 0 0 6.5 9.5L3.5 12.5A5 5 0 0 0 10.5 19.5L12 18',
    sparkles: 'M12 3L13.5 8.5L19 10L13.5 11.5L12 17L10.5 11.5L5 10L10.5 8.5L12 3ZM19 15L19.8 17.2L22 18L19.8 18.8L19 21L18.2 18.8L16 18L18.2 17.2L19 15Z',
    info: 'M12 22A10 10 0 1 0 12 2A10 10 0 0 0 12 22ZM12 16V12M12 8H12.01',
    alert: 'M12 9V13M12 17H12.01M10.3 3.9L1.8 18A2 2 0 0 0 3.5 21H20.5A2 2 0 0 0 22.2 18L13.7 3.9A2 2 0 0 0 10.3 3.9Z',
    alignLeft: 'M4 3V21M8 7H18M8 12H14M8 17H20',
    alignCenter: 'M12 3V6M12 18V21M6 9H18M8 12H16M5 15H19',
    alignRight: 'M20 3V21M6 7H16M10 12H16M4 17H16',
    alignJustify: 'M3 3V21M21 3V21M6 7H18M6 12H18M6 17H18',
    alignFit: 'M3 3V21M21 3V21M6 8H18V10H6ZM7 15H17'
  };
  function Icon(props) {
    var d = ICONS[props.name] || '';
    return html`<svg className=${cx('vac-ico', props.className)} viewBox="0 0 24 24" width=${props.size || 16} height=${props.size || 16} aria-hidden="true" focusable="false"><path d=${d} /></svg>`;
  }

  // ── Popover positioning ─────────────────────────────────────────────────────
  function popPosition(trigger, minW, wantH) {
    var r = trigger.getBoundingClientRect();
    var vw = window.innerWidth, vh = window.innerHeight, gap = 4, margin = 8;
    var w = Math.min(Math.max(r.width, minW || 0), vw - margin * 2);
    var left = Math.max(margin, Math.min(r.left, vw - w - margin));
    var below = vh - r.bottom - gap - margin, above = r.top - gap - margin;
    var up = below < Math.min(wantH, 220) && above > below;
    var maxH = Math.max(120, Math.min(wantH, up ? above : below));
    return up ? { left: left, bottom: vh - r.top + gap, width: w, maxH: maxH, up: true } : { left: left, top: r.bottom + gap, width: w, maxH: maxH, up: false };
  }
  function usePopoverTracking(open, triggerRef, update) {
    useEffect(function () {
      if (!open) return;
      function onMove() { update(); }
      window.addEventListener('resize', onMove);
      window.addEventListener('scroll', onMove, true);
      return function () { window.removeEventListener('resize', onMove); window.removeEventListener('scroll', onMove, true); };
    }, [open]);
  }
  function useOutside(open, refs, onOut) {
    useEffect(function () {
      if (!open) return;
      function down(e) {
        for (var i = 0; i < refs.length; i++) if (refs[i].current && refs[i].current.contains(e.target)) return;
        onOut();
      }
      document.addEventListener('pointerdown', down, true);
      return function () { document.removeEventListener('pointerdown', down, true); };
    }, [open]);
  }
  function printable(e) { return e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey; }

  // ── BrandSelect ─────────────────────────────────────────────────────────────
  /**
   * props: value, options [{ value, label, hint?, disabled?, group?, style?, keywords? }],
   * onChange(value), id?, ariaLabel?, labelId?, searchable?, placeholder?, size? ('sm'),
   * className?, tour? (data-tour), disabled?, searchPlaceholder?
   */
  function BrandSelect(props) {
    var uid = useUid('vac-sel');
    var options = props.options || [];
    var searchable = props.searchable != null ? props.searchable : options.length > 12;
    var s1 = useState(false), open = s1[0], setOpen = s1[1];
    var s2 = useState(''), q = s2[0], setQ = s2[1];
    var s3 = useState(-1), act = s3[0], setAct = s3[1];
    var s4 = useState(null), pos = s4[0], setPos = s4[1];
    var triggerRef = useRef(null), popRef = useRef(null), listRef = useRef(null), searchRef = useRef(null);
    var typed = useRef({ buf: '', t: 0 });
    var listId = uid + '-list', valueId = uid + '-value';
    var current = null;
    for (var i = 0; i < options.length; i++) if (options[i].value === props.value) current = options[i];

    function filterBy(text) {
      var needle = String(text || '').trim().toLowerCase();
      return !needle ? options : options.filter(function (o) {
        return (String(o.label) + ' ' + String(o.value) + ' ' + (o.keywords || '') + ' ' + (o.hint || '')).toLowerCase().indexOf(needle) >= 0;
      });
    }
    var shown = filterBy(q);

    function place() { if (triggerRef.current) setPos(popPosition(triggerRef.current, props.minWidth || 0, 340)); }
    usePopoverTracking(open, triggerRef, place);
    useOutside(open, [triggerRef, popRef], function () { close(false); });

    function firstEnabled(list, from, dir) {
      if (!list.length) return -1;
      var idx = from;
      for (var n = 0; n < list.length; n++) {
        if (idx < 0) idx = list.length - 1;
        if (idx >= list.length) idx = 0;
        if (!list[idx].disabled) return idx;
        idx += dir;
      }
      return -1;
    }
    function openList(startAt) {
      if (props.disabled) return;
      place();
      setQ('');
      var sel = options.indexOf(current);
      setAct(startAt != null ? startAt : sel >= 0 ? sel : firstEnabled(options, 0, 1));
      setOpen(true);
    }
    function close(refocus) {
      setOpen(false);
      setQ('');
      if (refocus && triggerRef.current) triggerRef.current.focus({ preventScroll: true });
    }
    function commit(o) {
      if (!o || o.disabled) return;
      if (o.value !== props.value) props.onChange(o.value);
      close(true);
    }
    function typeahead(ch, list, from) {
      var now = Date.now(), t = typed.current;
      t.buf = now - t.t > 600 ? ch : t.buf + ch;
      t.t = now;
      var buf = t.buf.toLowerCase();
      var same = buf.split('').every(function (c) { return c === buf[0]; });
      var start = same && buf.length > 1 ? from + 1 : from;
      for (var n = 0; n < list.length; n++) {
        var idx = (Math.max(0, start) + n) % list.length;
        var lbl = String(list[idx].label).toLowerCase();
        if (!list[idx].disabled && (lbl.indexOf(same ? buf[0] : buf) === 0 || (same && buf.length > 1 && lbl.indexOf(buf) === 0))) return idx;
      }
      return -1;
    }

    // Focus the search box (or the list) as soon as it opens.
    useLayoutEffect(function () {
      if (!open) return;
      if (searchable && searchRef.current) searchRef.current.focus({ preventScroll: true });
      else if (listRef.current) listRef.current.focus({ preventScroll: true });
    }, [open, !!pos]);
    // Keep the active option in view.
    useEffect(function () {
      if (!open || act < 0) return;
      var el = document.getElementById(uid + '-o-' + act);
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }, [open, act, q]);
    // A new search: the first match becomes the active option.
    function search(text) {
      setQ(text);
      var list = filterBy(text);
      var sel = list.indexOf(current);
      setAct(String(text).trim() ? firstEnabled(list, 0, 1) : sel >= 0 ? sel : firstEnabled(list, 0, 1));
    }

    function onTriggerKey(e) {
      if (props.disabled) return;
      if (open && searchable && printable(e)) {
        // Typed before focus reached the search box: keep the letters.
        e.preventDefault();
        search(q + e.key);
        if (searchRef.current) searchRef.current.focus({ preventScroll: true });
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        var sel = options.indexOf(current);
        if (e.key === 'ArrowUp' && !e.altKey) openList(sel >= 0 ? firstEnabled(options, sel - 1, -1) : firstEnabled(options, options.length - 1, -1));
        else if (e.key === 'ArrowDown' && !e.altKey && sel >= 0) openList(firstEnabled(options, sel + 1, 1));
        else openList();
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        openList(e.key === 'Home' ? firstEnabled(options, 0, 1) : firstEnabled(options, options.length - 1, -1));
      } else if (printable(e) && e.key !== ' ') {
        e.preventDefault();
        if (searchable) { openList(); search(e.key); }
        else { var idx = typeahead(e.key, options, Math.max(0, options.indexOf(current))); openList(idx >= 0 ? idx : undefined); }
      }
    }
    function onListKey(e) {
      var list = shown;
      var inSearch = e.target === searchRef.current;
      if (e.key === 'ArrowDown') { e.preventDefault(); setAct(firstEnabled(list, act + 1, 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setAct(firstEnabled(list, act - 1, -1)); }
      else if ((e.key === 'Home' || e.key === 'End') && (!inSearch || !q)) { e.preventDefault(); setAct(e.key === 'Home' ? firstEnabled(list, 0, 1) : firstEnabled(list, list.length - 1, -1)); }
      else if (e.key === 'PageDown') { e.preventDefault(); setAct(firstEnabled(list, Math.min(list.length - 1, act + 8), -1)); }
      else if (e.key === 'PageUp') { e.preventDefault(); setAct(firstEnabled(list, Math.max(0, act - 8), 1)); }
      else if (e.key === 'Enter') { e.preventDefault(); commit(list[act]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === 'Tab') { close(false); }
      else if (!inSearch && printable(e)) {
        if (e.key === ' ') { e.preventDefault(); commit(list[act]); return; }
        var idx = typeahead(e.key, list, Math.max(0, act));
        if (idx >= 0) setAct(idx);
      }
    }

    if (open && (act < 0 || !shown[act] || shown[act].disabled) && shown.length) {
      var fixed = firstEnabled(shown, Math.max(0, Math.min(act, shown.length - 1)), 1);
      if (fixed !== act) act = fixed;
    }
    var activeId = open && act >= 0 && shown[act] ? uid + '-o-' + act : undefined;
    var label = current ? current.label : (props.placeholder || 'Choose…');
    var lastGroup = null;
    var items = [];
    shown.forEach(function (o, idx) {
      if (o.group && o.group !== lastGroup) {
        lastGroup = o.group;
        items.push(html`<div key=${'g-' + o.group} className="vac-sel-group" role="presentation">${o.group}</div>`);
      }
      var on = o.value === props.value;
      items.push(html`
        <div key=${'o-' + String(o.value)} id=${uid + '-o-' + idx} role="option" aria-selected=${on ? 'true' : 'false'} aria-disabled=${o.disabled ? 'true' : undefined}
          className=${cx('vac-sel-opt', idx === act && 'active', on && 'selected', o.disabled && 'disabled')}
          onPointerMove=${function () { if (!o.disabled && act !== idx) setAct(idx); }}
          onClick=${function () { commit(o); }}>
          <span className="vac-sel-check">${on ? html`<${Icon} name="check" size=${14} />` : null}</span>
          <span className="vac-sel-label" style=${o.style}>${o.label}</span>
          ${o.hint ? html`<span className="vac-sel-hint">${o.hint}</span>` : null}
        </div>`);
    });

    var pop = open && pos ? ReactDOM.createPortal(html`
      <div ref=${popRef} className=${cx('vac-sel-pop', pos.up && 'up')} onKeyDown=${onListKey}
        style=${{ left: pos.left + 'px', top: pos.top != null ? pos.top + 'px' : undefined, bottom: pos.bottom != null ? pos.bottom + 'px' : undefined, width: pos.width + 'px', maxHeight: pos.maxH + 'px' }}>
        ${searchable ? html`
          <div className="vac-sel-search">
            <${Icon} name="search" size=${14} />
            <input ref=${searchRef} type="text" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls=${listId}
              aria-activedescendant=${activeId} aria-label=${'Search ' + (props.ariaLabel || 'options')} placeholder=${props.searchPlaceholder || 'Type to search…'}
              value=${q} onChange=${function (e) { search(e.target.value); }} autoComplete="off" spellCheck="false" />
          </div>` : null}
        <div ref=${listRef} id=${listId} role="listbox" tabIndex="-1" className="vac-sel-list"
          aria-labelledby=${props.labelId || undefined} aria-label=${props.labelId ? undefined : props.ariaLabel}
          aria-activedescendant=${searchable ? undefined : activeId}>
          ${items.length ? items : html`<div className="vac-sel-empty" role="presentation">No matches for “${q}”</div>`}
        </div>
      </div>`, document.body) : null;

    return html`
      <div className=${cx('vac-sel', props.size === 'sm' && 'sm', props.className)} data-tour=${props.tour}>
        <button ref=${triggerRef} type="button" id=${props.id} className=${cx('vac-sel-trigger', open && 'open')} disabled=${props.disabled}
          aria-haspopup="listbox" aria-expanded=${open ? 'true' : 'false'} aria-controls=${open ? listId : undefined}
          aria-labelledby=${props.labelId ? props.labelId + ' ' + valueId : undefined} aria-label=${props.labelId ? undefined : (props.ariaLabel ? props.ariaLabel + ': ' + label : undefined)}
          onClick=${function () { if (open) close(false); else openList(); }} onKeyDown=${onTriggerKey}>
          <span id=${valueId} className=${cx('vac-sel-value', !current && 'placeholder')} style=${current && current.style}>${label}</span>
          ${current && current.hint && props.showHint ? html`<span className="vac-sel-hint">${current.hint}</span>` : null}
          <${Icon} name="chevron" className="vac-sel-chev" size=${16} />
        </button>
        ${pop}
      </div>`;
  }

  // ── Menu ────────────────────────────────────────────────────────────────────
  /** props: label (node), ariaLabel, items [{ key, label, icon?, hint?, onSelect, disabled?, separator? }], className, align ('start'|'end'), tour */
  function Menu(props) {
    var uid = useUid('vac-menu');
    var s1 = useState(false), open = s1[0], setOpen = s1[1];
    var s2 = useState(null), pos = s2[0], setPos = s2[1];
    var triggerRef = useRef(null), popRef = useRef(null);
    var items = props.items.filter(function (i) { return !i.hidden; });
    function place() {
      if (!triggerRef.current) return;
      var p = popPosition(triggerRef.current, props.width || 210, 360);
      if (props.align === 'end') {
        var r = triggerRef.current.getBoundingClientRect();
        p.left = Math.max(8, Math.min(r.right - p.width, window.innerWidth - p.width - 8));
      }
      setPos(p);
    }
    usePopoverTracking(open, triggerRef, place);
    useOutside(open, [triggerRef, popRef], function () { setOpen(false); });
    function focusItem(idx) {
      var els = popRef.current ? popRef.current.querySelectorAll('[role="menuitem"]:not([disabled])') : [];
      if (!els.length) return;
      var n = (idx + els.length) % els.length;
      els[n].focus();
    }
    useEffect(function () { if (open) { var t = setTimeout(function () { focusItem(0); }, 0); return function () { clearTimeout(t); }; } }, [open]);
    function close(refocus) { setOpen(false); if (refocus && triggerRef.current) triggerRef.current.focus({ preventScroll: true }); }
    function onKey(e) {
      var els = Array.prototype.slice.call(popRef.current.querySelectorAll('[role="menuitem"]:not([disabled])'));
      var cur = els.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); focusItem(cur + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); focusItem(cur - 1); }
      else if (e.key === 'Home') { e.preventDefault(); focusItem(0); }
      else if (e.key === 'End') { e.preventDefault(); focusItem(els.length - 1); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === 'Tab') { close(false); }
    }
    var pop = open && pos ? ReactDOM.createPortal(html`
      <div ref=${popRef} id=${uid} role="menu" aria-label=${props.ariaLabel} className="vac-menu-pop" onKeyDown=${onKey}
        style=${{ left: pos.left + 'px', top: pos.top != null ? pos.top + 'px' : undefined, bottom: pos.bottom != null ? pos.bottom + 'px' : undefined, width: pos.width + 'px' }}>
        ${items.map(function (it) {
          if (it.separator) return html`<div key=${it.key} className="vac-menu-sep" role="separator"></div>`;
          if (it.heading) return html`<div key=${it.key} className="vac-menu-head" role="presentation">${it.label}</div>`;
          return html`<button key=${it.key} type="button" role="menuitem" className="vac-menu-item" disabled=${it.disabled}
            onClick=${function () { close(true); it.onSelect(); }}>
            ${it.icon ? html`<${Icon} name=${it.icon} size=${16} />` : null}
            <span className="vac-menu-label">${it.label}${it.hint ? html`<small>${it.hint}</small>` : null}</span>
          </button>`;
        })}
      </div>`, document.body) : null;
    return html`
      <${React.Fragment}>
        <button ref=${triggerRef} type="button" className=${props.className} aria-haspopup="menu" aria-expanded=${open ? 'true' : 'false'}
          aria-controls=${open ? uid : undefined} aria-label=${props.ariaLabel} title=${props.title} data-tour=${props.tour}
          onClick=${function () { if (open) setOpen(false); else { place(); setOpen(true); } }}
          onKeyDown=${function (e) { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); place(); setOpen(true); } }}>
          ${props.label}
        </button>
        ${pop}
      <//>`;
  }

  // ── Segmented ───────────────────────────────────────────────────────────────
  /** props: value, options [{ value, label, icon?, title? }], onChange, ariaLabel, tour, iconOnly */
  function Segmented(props) {
    var refs = useRef([]);
    var opts = props.options;
    var idx = -1;
    for (var i = 0; i < opts.length; i++) if (opts[i].value === props.value) idx = i;
    function move(e, cur) {
      var d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      var n = (cur + d + opts.length) % opts.length;
      props.onChange(opts[n].value);
      if (refs.current[n]) refs.current[n].focus();
    }
    return html`
      <div className=${cx('vac-tabs', props.className)} role="radiogroup" aria-label=${props.ariaLabel} data-tour=${props.tour}>
        ${opts.map(function (o, n) {
          var on = n === idx;
          return html`<button key=${String(o.value)} ref=${function (el) { refs.current[n] = el; }} type="button" role="radio" aria-checked=${on ? 'true' : 'false'}
            tabIndex=${on || (idx < 0 && n === 0) ? 0 : -1} title=${o.title || (props.iconOnly ? o.label : undefined)} aria-label=${props.iconOnly ? o.label : undefined}
            className=${cx('vac-tab', on && 'active')} onClick=${function () { props.onChange(o.value); }} onKeyDown=${function (e) { move(e, n); }}>
            ${o.icon ? html`<${Icon} name=${o.icon} size=${15} />` : null}${props.iconOnly ? null : html`<span>${o.label}</span>`}
          </button>`;
        })}
      </div>`;
  }

  // ── Switch ──────────────────────────────────────────────────────────────────
  function Switch(props) {
    var uid = useUid('vac-sw');
    return html`
      <div className=${cx('vac-switch-row', props.className)}>
        <span id=${uid} className="vac-switch-label">${props.label}${props.hint ? html`<small>${props.hint}</small>` : null}</span>
        <button type="button" role="switch" aria-checked=${props.checked ? 'true' : 'false'} aria-labelledby=${uid} disabled=${props.disabled}
          className=${cx('vac-switch', props.checked && 'on')} onClick=${function () { props.onChange(!props.checked); }}><span></span></button>
      </div>`;
  }

  // ── SliderField ─────────────────────────────────────────────────────────────
  /** props: label, value, min, max, step, unit, onChange(n), disabled, hint, onActive (called while adjusting), right (node) */
  function SliderField(props) {
    var uid = useUid('vac-sl');
    var s = useState(null), draft = s[0], setDraft = s[1];
    var step = props.step || 1;
    var v = Number(props.value);
    function commit(raw) {
      var n = Number(raw);
      if (!isFinite(n)) return;
      n = Math.max(props.min, Math.min(props.max, n));
      props.onChange(Math.round(n / step) * step === n ? n : Math.round(n * 1000) / 1000);
    }
    var shown = draft != null ? draft : String(Math.round(v * 100) / 100);
    return html`
      <div className=${cx('vac-field vac-slider-field', props.disabled && 'disabled')}>
        <div className="vac-slider-head">
          <label className="vac-label" htmlFor=${uid}>${props.label}</label>
          ${props.right || null}
        </div>
        <div className="vac-slider-row">
          <input id=${uid} type="range" className="vac-slider" min=${props.min} max=${props.max} step=${step} value=${isFinite(v) ? v : props.min}
            disabled=${props.disabled} aria-valuetext=${shown + (props.unit || '')}
            onInput=${function (e) { if (props.onActive) props.onActive(); commit(e.target.value); }}
            onChange=${function (e) { commit(e.target.value); }} />
          <span className="vac-num">
            <input type="text" inputMode="decimal" aria-label=${props.label + (props.unit ? ' (' + props.unit.trim() + ')' : '')} value=${shown} disabled=${props.disabled}
              onFocus=${function () { setDraft(String(Math.round(v * 100) / 100)); }}
              onChange=${function (e) { setDraft(e.target.value); var n = Number(e.target.value); if (e.target.value !== '' && isFinite(n) && n >= props.min && n <= props.max) { if (props.onActive) props.onActive(); props.onChange(n); } }}
              onBlur=${function () { if (draft != null) commit(draft); setDraft(null); }}
              onKeyDown=${function (e) {
                if (e.key === 'Enter') { commit(e.target.value); setDraft(null); e.target.blur(); }
                else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); var n = v + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1); commit(n); setDraft(String(Math.round(Math.max(props.min, Math.min(props.max, n)) * 100) / 100)); }
              }} />
            ${props.unit ? html`<i>${props.unit}</i>` : null}
          </span>
        </div>
        ${props.hint ? html`<div className="vac-muted">${props.hint}</div>` : null}
      </div>`;
  }

  // ── ColorField ──────────────────────────────────────────────────────────────
  function ColorField(props) {
    var s = useState(null), draft = s[0], setDraft = s[1];
    var valid = /^#[0-9a-f]{6}$/i;
    function commit(v) {
      var t = String(v).trim();
      if (!/^#/.test(t)) t = '#' + t;
      if (/^#[0-9a-f]{3}$/i.test(t)) t = '#' + t.slice(1).split('').map(function (c) { return c + c; }).join('');
      if (valid.test(t)) props.onChange(t.toLowerCase());
    }
    return html`
      <div className=${cx('vac-color', props.disabled && 'disabled')}>
        <span className="vac-color-swatch" style=${{ background: props.value }}>
          <input type="color" aria-label=${props.label} value=${valid.test(props.value) ? props.value : '#000000'} disabled=${props.disabled}
            onInput=${function (e) { props.onChange(e.target.value); }} onChange=${function (e) { props.onChange(e.target.value); }} />
        </span>
        <input className="vac-input" aria-label=${props.label + ' hex code'} value=${draft != null ? draft : props.value} disabled=${props.disabled} spellCheck="false"
          onFocus=${function () { setDraft(props.value); }}
          onChange=${function (e) { setDraft(e.target.value); if (valid.test(e.target.value.trim())) commit(e.target.value); }}
          onBlur=${function () { if (draft != null) commit(draft); setDraft(null); }}
          onKeyDown=${function (e) { if (e.key === 'Enter') { commit(e.target.value); e.target.blur(); } }} />
      </div>`;
  }

  // ── Tour ────────────────────────────────────────────────────────────────────
  // Placement rules from lib/wall-studio/tour.ts.
  var TOUR_KEY = 'ctrlp-vac-tour-v1';
  function shouldAutoStart() {
    try { return !window.localStorage.getItem(TOUR_KEY); } catch (e) { return false; }
  }
  function saveTourOutcome(how, optOut) {
    var outcome = optOut ? 'optout' : how === 'finish' ? 'done' : null;
    if (!outcome) return;
    try { window.localStorage.setItem(TOUR_KEY, outcome); } catch (e) {}
  }
  function unionRect(rects) {
    var live = rects.filter(function (r) { return r && r.w > 0 && r.h > 0; });
    if (!live.length) return null;
    var x0 = Math.min.apply(null, live.map(function (r) { return r.x; }));
    var y0 = Math.min.apply(null, live.map(function (r) { return r.y; }));
    var x1 = Math.max.apply(null, live.map(function (r) { return r.x + r.w; }));
    var y1 = Math.max.apply(null, live.map(function (r) { return r.y + r.h; }));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function spotlightRect(t, vp, pad) {
    pad = pad == null ? 6 : pad;
    var x0 = Math.max(2, t.x - pad), y0 = Math.max(2, t.y - pad);
    var x1 = Math.min(vp.w - 2, t.x + t.w + pad), y1 = Math.min(vp.h - 2, t.y + t.h + pad);
    return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
  }
  var SHEET_BELOW = 640;
  function placeCard(target, card, vp, gap, margin) {
    gap = gap || 12; margin = margin || 12;
    if (!target) return vp.w < SHEET_BELOW ? { mode: 'sheet', edge: 'bottom' } : { mode: 'center' };
    var away = { mode: 'sheet', edge: target.y + target.h / 2 > vp.h / 2 ? 'top' : 'bottom' };
    if (vp.w < SHEET_BELOW) return away;
    function clampX(x) { return Math.max(margin, Math.min(vp.w - card.w - margin, x)); }
    function clampY(y) { return Math.max(margin, Math.min(vp.h - card.h - margin, y)); }
    var cxp = target.x + target.w / 2 - card.w / 2, cyp = target.y + target.h / 2 - card.h / 2;
    var below = target.y + target.h + gap, above = target.y - gap - card.h;
    var right = target.x + target.w + gap, left = target.x - gap - card.w;
    var fitsW = card.w + margin * 2 <= vp.w, fitsH = card.h + margin * 2 <= vp.h;
    if (fitsH && right + card.w + margin <= vp.w) return { mode: 'float', side: 'right', x: right, y: clampY(cyp) };
    if (fitsW && below + card.h + margin <= vp.h) return { mode: 'float', side: 'bottom', x: clampX(cxp), y: below };
    if (fitsW && above >= margin) return { mode: 'float', side: 'top', x: clampX(cxp), y: above };
    if (fitsH && left >= margin) return { mode: 'float', side: 'left', x: left, y: clampY(cyp) };
    return away;
  }
  function visibleRect(el, vp) {
    if (el.closest('[inert]') || el.closest('[aria-hidden="true"]')) return null;
    var r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    if (r.right <= 0 || r.bottom <= 0 || r.left >= vp.w || r.top >= vp.h) return null;
    var cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.opacity === '0') return null;
    // Clip to the scrolling panel it sits in, so a half-scrolled control isn't lit over the bar.
    var x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom;
    var p = el.parentElement;
    while (p && p !== document.body) {
      var ps = getComputedStyle(p);
      if (/(auto|scroll|hidden)/.test(ps.overflowY)) {
        var pr = p.getBoundingClientRect();
        x0 = Math.max(x0, pr.left); y0 = Math.max(y0, pr.top); x1 = Math.min(x1, pr.right); y1 = Math.min(y1, pr.bottom);
      }
      p = p.parentElement;
    }
    if (x1 - x0 < 1 || y1 - y0 < 1) return null;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function findTarget(step, vp) {
    for (var i = 0; i < step.targets.length; i++) {
      var els = [];
      try { els = Array.prototype.slice.call(document.querySelectorAll(step.targets[i])); } catch (e) { continue; }
      var rect = unionRect(els.map(function (el) { return visibleRect(el, vp); }));
      if (rect) return rect;
    }
    return null;
  }
  /** Scroll the step's first target into its panel's view (phones, long panels). */
  function revealTarget(step) {
    for (var i = 0; i < step.targets.length; i++) {
      var el = null;
      try { el = document.querySelector(step.targets[i]); } catch (e) { continue; }
      if (el && el.getClientRects().length) { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return; }
    }
  }
  function holePath(r, rad) {
    var k = Math.min(rad || 10, r.w / 2, r.h / 2), x = r.x, y = r.y, w = r.w, h = r.h;
    return 'M' + (x + k) + ' ' + y + 'H' + (x + w - k) + 'A' + k + ' ' + k + ' 0 0 1 ' + (x + w) + ' ' + (y + k) + 'V' + (y + h - k) + 'A' + k + ' ' + k + ' 0 0 1 ' + (x + w - k) + ' ' + (y + h) +
      'H' + (x + k) + 'A' + k + ' ' + k + ' 0 0 1 ' + x + ' ' + (y + h - k) + 'V' + (y + k) + 'A' + k + ' ' + k + ' 0 0 1 ' + (x + k) + ' ' + y + 'Z';
  }
  function same(a, b) {
    return a === b || (!!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5);
  }
  var CARD_W = 340;

  /** props: steps, index, onNext, onBack, onClose(how, optOut) */
  function Tour(props) {
    var uid = useUid('vac-tour');
    var steps = props.steps, index = props.index;
    var step = steps[Math.min(index, steps.length - 1)];
    var last = index >= steps.length - 1;
    var s1 = useState(false), optOut = s1[0], setOptOut = s1[1];
    var s2 = useState({ w: 0, h: 0 }), vp = s2[0], setVp = s2[1];
    var s3 = useState(null), target = s3[0], setTarget = s3[1];
    var s4 = useState({ w: CARD_W, h: 220 }), card = s4[0], setCard = s4[1];
    var cardRef = useRef(null), nextRef = useRef(null);

    useEffect(function () {
      if (!step) return;
      var raf = 0, prev = null, pv = { w: 0, h: 0 };
      var t0 = setTimeout(function () { revealTarget(step); }, 60);
      function tick() {
        var v = { w: window.innerWidth, h: window.innerHeight };
        if (v.w !== pv.w || v.h !== pv.h) { pv = v; setVp(v); }
        var r = findTarget(step, v);
        if (!same(r, prev)) { prev = r; setTarget(r); }
        raf = requestAnimationFrame(tick);
      }
      tick();
      return function () { cancelAnimationFrame(raf); clearTimeout(t0); };
    }, [step]);
    useLayoutEffect(function () {
      var el = cardRef.current;
      if (!el) return;
      function measure() { setCard(function (s) { return s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }; }); }
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      var ro = new ResizeObserver(measure);
      ro.observe(el);
      return function () { ro.disconnect(); };
    }, []);
    useEffect(function () {
      var before = document.activeElement;
      return function () { if (before && before.isConnected && before.focus) before.focus({ preventScroll: true }); };
    }, []);
    useEffect(function () { if (nextRef.current) nextRef.current.focus({ preventScroll: true }); }, [index]);

    var latest = useRef(null);
    latest.current = { props: props, optOut: optOut, last: last };
    useEffect(function () {
      function onKey(e) {
        var act = e.key === 'Escape' || e.key === 'Esc' ? 'skip' : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 'next' : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 'back' : null;
        if (!act || e.altKey || e.ctrlKey || e.metaKey) return;
        var a = document.activeElement;
        if (act !== 'skip') {
          var inCard = !!a && !!cardRef.current && cardRef.current.contains(a);
          var idle = !a || a === document.body;
          var typing = a && (a.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox'));
          if ((!inCard && !idle) || typing) return;
        }
        e.preventDefault(); e.stopPropagation();
        var l = latest.current;
        if (act === 'skip') l.props.onClose('skip', l.optOut);
        else if (act === 'back') l.props.onBack();
        else if (l.last) l.props.onClose('finish', l.optOut);
        else l.props.onNext();
      }
      window.addEventListener('keydown', onKey, true);
      return function () { window.removeEventListener('keydown', onKey, true); };
    }, []);

    if (!step) return null;
    var hole = target && vp.w ? spotlightRect(target, vp) : null;
    var place = vp.w ? placeCard(hole, card, vp) : { mode: 'center' };
    var phone = vp.w > 0 && vp.w < SHEET_BELOW;
    var w = Math.min(CARD_W, (vp.w || CARD_W + 24) - 24);
    var style = place.mode === 'float' ? { left: place.x + 'px', top: place.y + 'px', width: w + 'px' }
      : place.mode === 'center' ? { left: '50%', top: '50%', width: w + 'px', transform: 'translate(-50%, -50%)' }
      : phone ? (place.edge === 'bottom' ? { left: 0, right: 0, bottom: 0 } : { left: 0, right: 0, top: 0 })
      : (place.edge === 'bottom' ? { left: '50%', bottom: '16px', width: Math.min(CARD_W + 40, vp.w - 24) + 'px', transform: 'translateX(-50%)' }
        : { left: '50%', top: '16px', width: Math.min(CARD_W + 40, vp.w - 24) + 'px', transform: 'translateX(-50%)' });
    var sheetEdge = place.mode === 'sheet' && phone ? place.edge : null;
    var label = Math.min(steps.length, index + 1) + ' of ' + steps.length;

    return html`
      <div className="vac-tour" data-tour-root="">
        <svg className="vac-tour-dim" aria-hidden="true" width=${vp.w || undefined} height=${vp.h || undefined}>
          <path d=${'M0 0H' + vp.w + 'V' + vp.h + 'H0Z' + (hole ? holePath(hole) : '')} fillRule="evenodd" />
        </svg>
        ${hole ? html`<div className="vac-tour-ring" aria-hidden="true" data-tour-spotlight="" style=${{ left: hole.x + 'px', top: hole.y + 'px', width: hole.w + 'px', height: hole.h + 'px' }}></div>` : null}
        <div ref=${cardRef} role="dialog" aria-modal="false" aria-labelledby=${uid + '-t'} aria-describedby=${uid + '-b'} data-tour-card="" data-tour-step=${step.id}
          className=${cx('vac-tour-card', sheetEdge && 'sheet-' + sheetEdge)} style=${style}>
          <p className="vac-sr" aria-live="polite">Step ${label}: ${step.title}</p>
          <div className="vac-tour-top">
            <span className="vac-tour-count" data-tour-counter="">${label}</span>
            <span className="vac-tour-dots" aria-hidden="true">
              ${steps.map(function (s, i) { return html`<span key=${s.id} className=${i === index ? 'on' : ''}></span>`; })}
            </span>
            <button type="button" className="vac-tour-x" aria-label="Close the tour" title="Close (Esc)" onClick=${function () { props.onClose('skip', optOut); }}>
              <${Icon} name="x" size=${16} />
            </button>
          </div>
          <h2 id=${uid + '-t'}>${step.title}</h2>
          <p id=${uid + '-b'} className="vac-tour-body">${step.body}</p>
          <label className="vac-tour-opt">
            <input type="checkbox" checked=${optOut} data-tour-optout="" onChange=${function (e) { setOptOut(e.target.checked); }} />
            Don’t show this again
          </label>
          <div className="vac-tour-actions">
            <button type="button" className="vac-tour-skip" onClick=${function () { props.onClose('skip', optOut); }}>Skip tour</button>
            <button type="button" className="vac-btn sm" disabled=${index === 0} onClick=${props.onBack}><${Icon} name="up" className="rot-l" size=${14} />Back</button>
            <button ref=${nextRef} type="button" className="vac-btn sm accent" onClick=${function () { if (last) props.onClose('finish', optOut); else props.onNext(); }}>
              ${last ? html`<${Icon} name="check" size=${14} />Done` : html`Next<${Icon} name="up" className="rot-r" size=${14} />`}
            </button>
          </div>
        </div>
      </div>`;
  }

  window.VacUI = {
    Icon: Icon, BrandSelect: BrandSelect, Menu: Menu, Segmented: Segmented, Switch: Switch, SliderField: SliderField, ColorField: ColorField,
    Tour: Tour, TOUR_KEY: TOUR_KEY, shouldAutoStart: shouldAutoStart, saveTourOutcome: saveTourOutcome, cx: cx, useUid: useUid
  };
})();
