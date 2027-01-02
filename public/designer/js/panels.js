/*
 * Ctrl+P designer: resizable side panels (desktop, 1024px and up).
 *
 *  - The tool panel (#tool-panel, next to the icon rail) has a handle on its
 *    right edge (#dn-panel-resize). Width saved in localStorage "dn-panel-width".
 *  - "On other products" (#pp-col, designer/product-previews.js) has one on its
 *    left edge; product-previews.js wires it with dnMakeResizable below.
 *    Width saved in localStorage "pp-col-width".
 *
 * Drag a handle, or focus it (Tab) and use Left / Right (Shift: bigger steps),
 * Home / End (narrowest / widest). Double-click or Enter resets the default.
 * The canvas between the panels keeps at least MIN_CANVAS px and is zoomed to
 * fit again when a resize ends (generic products, as when the column opens).
 * Galleries in the tool panel (.dn-tiles: templates, styles, icons, shapes,
 * patterns, products…) get more columns as it widens (#tool-panel[data-wide]).
 * Phones and tablets (< 1024px) use the flyout: no handles there.
 */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  var DESKTOP = 1024;
  var RAIL = 56;
  var MIN_CANVAS = 380;
  var PANEL = { key: 'dn-panel-width', min: 300, max: 760, def: 400 };
  var WIDE_AT = 440; // px: wider than the default layout, galleries reflow

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function readWidth(key) { try { var n = Number(localStorage.getItem(key)); return n > 0 ? n : null; } catch (e) { return null; } }
  function writeWidth(key, v) { try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, String(Math.round(v))); } catch (e) { /* private mode */ } }
  function desktop() { return window.innerWidth >= DESKTOP; }
  function shown(el) { return !!el && !el.hidden && el.offsetParent !== null; }

  /** Width the rail and the other side panels take, so the canvas keeps MIN_CANVAS. */
  function otherWidth(except) {
    var w = RAIL;
    ['tool-panel', 'pp-col', 'pp-tab'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el !== except && shown(el)) w += el.getBoundingClientRect().width;
    });
    return w;
  }

  /** The canvas area changed width: zoom the generic canvas to fit again (as genAutoFit does on load). */
  function refitCanvas() {
    try {
      var svg = document.getElementById('card-svg');
      if (svg && typeof isGeneric === 'function' && isGeneric(currentProduct) && typeof genAutoFit === 'function') {
        var w = Number(svg.getAttribute('width')), h = Number(svg.getAttribute('height'));
        if (w > 0 && h > 0) genAutoFit('panel-refit:' + Date.now(), w, h);
      }
      if (typeof rulerVisible !== 'undefined' && rulerVisible && typeof drawRulers === 'function') setTimeout(drawRulers, 60);
    } catch (e) { /* the canvas keeps its zoom */ }
  }

  /**
   * Make `target` resizable by dragging / keying `handle`.
   * opt: { target, handle, key, min, max, def, edge: 'right' | 'left' (which edge of target the handle is on),
   *        onResize(w), onEnd(w) }. Returns { apply(), reset() }.
   */
  function makeResizable(opt) {
    var target = opt.target, handle = opt.handle;
    if (!target || !handle || handle._dnResizable) return handle && handle._dnResizable;
    var grow = opt.edge === 'left' ? -1 : 1; // pointer dx → width change
    function maxNow() { return Math.max(opt.min, Math.min(opt.max, window.innerWidth - otherWidth(target) - MIN_CANVAS)); }
    function width() { return target.getBoundingClientRect().width || opt.def; }
    function set(w) {
      w = Math.round(clamp(w, opt.min, maxNow()));
      target.style.width = w + 'px';
      handle.setAttribute('aria-valuenow', String(w));
      handle.setAttribute('aria-valuemin', String(opt.min));
      handle.setAttribute('aria-valuemax', String(Math.round(maxNow())));
      if (opt.onResize) opt.onResize(w);
      return w;
    }
    var endTimer = 0;
    function end(persist) {
      clearTimeout(endTimer);
      var w = Math.round(width());
      if (persist) writeWidth(opt.key, w);
      if (opt.onEnd) opt.onEnd(w);
      refitCanvas();
    }

    // Drag.
    var drag = null, raf = 0;
    handle.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || !desktop()) return;
      e.preventDefault();
      drag = { x: e.clientX, w: width(), next: null };
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
      handle.classList.add('dn-drag');
      document.body.classList.add('dn-resizing');
      if (opt.onStart) opt.onStart();
    });
    handle.addEventListener('pointermove', function (e) {
      if (!drag) return;
      drag.next = drag.w + grow * (e.clientX - drag.x);
      if (!raf) raf = requestAnimationFrame(function () { raf = 0; if (drag && drag.next != null) set(drag.next); });
    });
    function stop() {
      if (!drag) return;
      if (drag.next != null) set(drag.next);
      drag = null;
      handle.classList.remove('dn-drag');
      document.body.classList.remove('dn-resizing');
      end(true);
    }
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
    handle.addEventListener('lostpointercapture', stop);
    handle.addEventListener('dblclick', function () { reset(); });

    // Keyboard: ← / → (Shift ×4), Home / End, Enter resets.
    handle.addEventListener('keydown', function (e) {
      var step = e.shiftKey ? 64 : 16;
      var w = null;
      if (e.key === 'ArrowLeft') w = width() - grow * step;
      else if (e.key === 'ArrowRight') w = width() + grow * step;
      else if (e.key === 'Home') w = opt.min;
      else if (e.key === 'End') w = maxNow();
      else if (e.key === 'Enter') { e.preventDefault(); reset(); return; }
      if (w == null) return;
      e.preventDefault();
      set(w);
      clearTimeout(endTimer);
      endTimer = setTimeout(function () { end(true); }, 280);
    });

    function apply() {
      if (!desktop()) return;
      set(readWidth(opt.key) || opt.def);
    }
    function reset() {
      writeWidth(opt.key, null);
      set(opt.def);
      end(false);
    }
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-orientation', 'vertical');
    if (!handle.hasAttribute('tabindex')) handle.tabIndex = 0;
    if (target.id) handle.setAttribute('aria-controls', target.id);
    if (!handle.title) handle.title = 'Drag to resize. Double-click to reset.';
    var api = { apply: apply, reset: reset, set: set };
    handle._dnResizable = api;
    apply();
    return api;
  }

  // ── The tool panel ────────────────────────────────────────
  function markWide(panel) {
    var w = panel.getBoundingClientRect().width;
    if (w >= WIDE_AT) panel.setAttribute('data-wide', '');
    else panel.removeAttribute('data-wide');
  }
  var panelApi = null;
  function init() {
    var panel = document.getElementById('tool-panel');
    var handle = document.getElementById('dn-panel-resize');
    if (!panel || !handle) return;
    panelApi = makeResizable({
      target: panel, handle: handle, key: PANEL.key, min: PANEL.min, max: PANEL.max, def: PANEL.def, edge: 'right',
      onResize: function () { markWide(panel); },
    });
    markWide(panel);
    if (typeof ResizeObserver === 'function') new ResizeObserver(function () { markWide(panel); }).observe(panel);
    // A smaller window: keep the canvas its minimum (without saving the squeezed width).
    var t = 0;
    window.addEventListener('resize', function () {
      clearTimeout(t);
      t = setTimeout(reclamp, 120);
    });
  }
  /** Re-apply the saved widths within what fits now (window resized, a column opened). */
  function reclamp() {
    if (!desktop()) return;
    if (panelApi) panelApi.apply();
    var col = document.getElementById('pp-col');
    var h = col && col.querySelector('.dn-resizer');
    if (h && h._dnResizable && shown(col)) h._dnResizable.apply();
  }

  window.dnMakeResizable = makeResizable;
  window.dnRefitCanvas = refitCanvas;
  window.dnReclampPanels = reclamp;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
