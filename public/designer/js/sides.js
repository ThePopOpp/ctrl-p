/*
 * Ctrl+P designer: copy the design to the other side of a double-sided item.
 *
 * Shown only when the product really has two sides:
 *  - generic products with a Front / Back switcher (a 4/4 colorspec, or two surfaces),
 *  - garments with both a front and a back print location (front ↔ back, full front ↔ full back),
 *  - feather flags set to Double-sided.
 * Where: a "Copy to back" / "Copy to front" pill next to the Front / Back switcher
 * (#dn-side-copy; with some layers selected it offers "All layers" or "Selected"),
 * and a "Both sides" block in the Layers panel (dnSidesLayersHtml, called by renderLayers).
 * If the other side already has a design, a dialog asks: replace it, or add on top.
 * The copies keep their place relative to each side's print area (scaled evenly
 * if the areas differ in size), the canvas switches to the other side with the
 * copies selected, and it is one step in Undo / History.
 * A single-sided product that offers a double-sided option gets a short hint in
 * the Layers panel (with a button to switch to it).
 *
 * Uses the main script's globals (layers, selLayer, selGroup, layerToSnapshot,
 * dnReIdSnapshot, saveHistory, getPrintAreaBounds, genSurfaces, genSetSurface, setSide…).
 * dnSideCopyMath.mapLayerToArea is pure (tested in lib/designer/designer-sides.test.ts).
 */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;

  /**
   * A layer's place on the other side: the same spot relative to the print area's
   * centre, scaled evenly by how much the area grew or shrank (the smaller of the
   * width and height ratios, so the design still fits). Areas: { ax, ay, aw, ah }.
   */
  function mapLayerToArea(layer, from, to) {
    var k = Math.min(to.aw / from.aw, to.ah / from.ah);
    if (!(Number.isFinite(k) && k > 0)) k = 1;
    var fcx = from.ax + from.aw / 2, fcy = from.ay + from.ah / 2;
    var tcx = to.ax + to.aw / 2, tcy = to.ay + to.ah / 2;
    var sx = (layer.scaleX != null ? layer.scaleX : layer.scale != null ? layer.scale : 1) * k;
    var sy = (layer.scaleY != null ? layer.scaleY : layer.scale != null ? layer.scale : 1) * k;
    return {
      x: tcx + ((Number(layer.x) || 0) - fcx) * k,
      y: tcy + ((Number(layer.y) || 0) - fcy) * k,
      scaleX: sx,
      scaleY: sy,
      scale: Math.sqrt(sx * sy),
    };
  }
  /** "front" ↔ "back" in a print location key (full-front → full-back, back-top → front-top). */
  function mirrorLocation(key) {
    return String(key || '').replace(/front|back/, function (m) { return m === 'front' ? 'back' : 'front'; });
  }
  root.dnSideCopyMath = { mapLayerToArea: mapLayerToArea, mirrorLocation: mirrorLocation };
  if (typeof document === 'undefined' || typeof getPrintAreaBounds !== 'function') return;

  var SVGNS = 'http://www.w3.org/2000/svg';
  var ICON_COPY = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>';
  function esc(s) { return typeof escapeHtml === 'function' ? escapeHtml(s) : String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function lower(s) { return String(s || '').toLowerCase(); }
  function live() { return (Array.isArray(layers) ? layers : []).filter(function (l) { return l && l.el; }); }

  /** The side being edited and the other one, or null when the product has one side. */
  function sideTarget() {
    try {
      if (!currentProduct) return null;
      if (currentProduct === 'fl') {
        if (fl.sides !== 'double') return null;
        var from = fl.activeSide === 'back' ? 'back' : 'front', to = from === 'back' ? 'front' : 'back';
        return {
          from: { key: from, label: from === 'back' ? 'Back' : 'Front' },
          to: { key: to, label: to === 'back' ? 'Back' : 'Front' },
          go: function () { setSide(to); },
          has: function () { return ((fl.sideLayers && fl.sideLayers[to]) || []).some(function (l) { return l && l.el; }); },
        };
      }
      if (typeof isGeneric !== 'function' || !isGeneric(currentProduct)) return null;
      var surfaces = genSurfaces(), cur = genSurface();
      if (!cur) return null;
      var other = null;
      // Garments: front-view ↔ back-view locations (front ↔ full front is not "the other side").
      if (cur.view || (typeof genUsesLocations === 'function' && genUsesLocations())) {
        var want = cur.view === 'front' ? 'back' : cur.view === 'back' ? 'front' : null;
        if (!want) return null;
        var cands = surfaces.filter(function (s) { return s.view === want; });
        var mirror = mirrorLocation(cur.location || cur.key);
        other = cands.find(function (s) { return s.location === mirror || s.key === mirror; }) || cands[0] || null;
      } else if (surfaces.length === 2) {
        other = surfaces.find(function (s) { return s.key !== cur.key; }) || null;
      }
      if (!other) return null;
      return {
        from: { key: cur.key, label: cur.label || 'Front' },
        to: { key: other.key, label: other.label || 'Back' },
        go: function () { genSetSurface(other.key); },
        has: function () { return genSurfaceHasDesign(other.key); },
      };
    } catch (e) {
      return null;
    }
  }

  /** A single-sided product that offers a double-sided option: { text, action, label } or null. */
  function doubleSidedHint() {
    try {
      if (!currentProduct || sideTarget()) return null;
      if (currentProduct === 'fl') {
        return fl.sides !== 'double' ? { text: 'This flag can be printed on both sides.', label: 'Make it double-sided', action: "setFl('sides','double')" } : null;
      }
      if (!isGeneric(currentProduct) || genApparelKind() === 'garment') return null;
      if (genSurfaces().length !== 1 || isDoubleSidedSpec(gen.colorspec)) return null;
      var o = genOptions();
      var i = o.colorspecs.findIndex(function (c) { return isDoubleSidedSpec(c); });
      if (i < 0) return null;
      return { text: 'Want a printed back? Choose ' + o.colorspecs[i] + ', then copy this design to the back.', label: 'Print both sides', action: "genSetOption('colorspec'," + i + ")" };
    } catch (e) {
      return null;
    }
  }

  // ── Replace-or-add dialog ─────────────────────────────────
  function askReplace(t, count) {
    return new Promise(function (resolve) {
      var back = lower(t.to.label);
      var wrap = document.createElement('div');
      wrap.className = 'dn-backdrop dn-open';
      wrap.id = 'dn-side-copy-modal';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.setAttribute('aria-labelledby', 'dn-scm-title');
      wrap.innerHTML = '<div class="dn-modal">'
        + '<h3 id="dn-scm-title">The ' + esc(back) + ' already has a design</h3>'
        + '<p>Replace it with ' + (count === 1 ? 'a copy of this layer' : 'copies of these ' + count + ' layers') + ', or add ' + (count === 1 ? 'it' : 'them') + ' on top of what is there? You can undo either.</p>'
        + '<button type="button" class="dn-btn dn-btn-primary" data-v="replace">Replace the ' + esc(back) + '’s design</button>'
        + '<button type="button" class="dn-btn dn-btn-outline" data-v="add">Add on top</button>'
        + '<button type="button" class="dn-btn dn-btn-ghost" data-v="">Cancel</button>'
        + '</div>';
      var prev = document.activeElement;
      function done(v) {
        document.removeEventListener('keydown', onKey, true);
        wrap.remove();
        try { if (prev && prev.isConnected) prev.focus(); } catch (e) { /* focus is optional */ }
        resolve(v || null);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
        else if (e.key === 'Tab') {
          var bs = Array.prototype.slice.call(wrap.querySelectorAll('button'));
          var i = bs.indexOf(document.activeElement);
          if (e.shiftKey && i <= 0) { e.preventDefault(); bs[bs.length - 1].focus(); }
          else if (!e.shiftKey && i === bs.length - 1) { e.preventDefault(); bs[0].focus(); }
        }
      }
      wrap.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-v]');
        if (b) done(b.dataset.v);
        else if (e.target === wrap) done(null);
      });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(wrap);
      wrap.querySelector('button').focus();
    });
  }

  // ── Copy ──────────────────────────────────────────────────
  var busy = false;
  /** Copy all layers ('all') or the selected ones ('selected') to the other side. */
  async function copyToOtherSide(scope) {
    if (busy) return;
    var t = sideTarget();
    if (!t) return;
    closeMenu();
    var all = live();
    var chosen = scope === 'selected' ? (typeof dnSelLayers === 'function' ? dnSelLayers() : []).filter(function (l) { return l && l.el; }) : all;
    if (!chosen.length) {
      if (typeof dnToast === 'function') dnToast(scope === 'selected' ? 'Select the layers to copy first.' : 'Add something to the ' + lower(t.from.label) + ' first, then copy it.', 'info');
      return;
    }
    var ordered = all.filter(function (l) { return chosen.indexOf(l) >= 0; }); // stacking order, top first
    var snaps = ordered.map(layerToSnapshot);
    var from = getPrintAreaBounds();
    var what = ordered.length === all.length ? 'the design' : ordered.length === 1 ? (typeof dnLayerName === 'function' ? dnLayerName(ordered[0]) : '1 layer') : ordered.length + ' layers';
    busy = true;
    try {
      var mode = 'add';
      if (t.has()) {
        mode = await askReplace(t, ordered.length);
        if (!mode) return;
      }
      var now = sideTarget();
      if (!now || now.from.key !== t.from.key || now.to.key !== t.to.key) return; // the side changed meanwhile
      t.go();
      var g = document.getElementById('canvas-design');
      if (!g) return;
      var to = getPrintAreaBounds();
      saveHistory('Copied ' + what + ' to the ' + lower(t.to.label));
      if (mode === 'replace') {
        layers.forEach(function (l) { if (l.el) l.el.remove(); });
        layers = [];
        selLayer = -1;
        selGroup = [];
      }
      var added = [];
      snaps.forEach(function (s) {
        var copy = dnReIdSnapshot(s);
        var holder = document.createElementNS(SVGNS, 'g');
        holder.innerHTML = copy.html;
        var el = holder.firstElementChild;
        if (!el) return;
        el.removeAttribute('id');
        g.appendChild(el);
        var meta = Object.assign(copy.meta, mapLayerToArea(copy.meta, from, to));
        added.push(Object.assign({}, meta, { el: el }));
      });
      layers = added.concat(layers);
      added.forEach(function (l, i) { registerLayerElement(l, i); if (l.type === 'text' && typeof dnEnsureFont === 'function') dnEnsureFont(l.fontFamily); });
      refreshLayerIndexes();
      syncLayerStack();
      dnBatchTransform = true;
      try { added.forEach(function (l) { applyLayerTransform(l); }); } finally { dnBatchTransform = false; }
      if (typeof hideProductPlaceholder === 'function') hideProductPlaceholder();
      dnSetSelection(added, added[0]);
      if (typeof renderToolPanel === 'function' && currentTool !== 'layers') renderToolPanel();
      if (typeof dnToast === 'function') dnToast('Copied ' + what + ' to the ' + lower(t.to.label) + '. Undo (Ctrl+Z) takes it back.', 'success', 3600);
    } finally {
      busy = false;
      sync();
    }
  }

  // ── Canvas button (next to the Front / Back switcher) ─────
  function switcherEl() {
    var loc = document.getElementById('loc-switcher');
    if (loc && loc.style.display !== 'none' && loc.offsetParent) return loc.querySelector('.loc-views') || loc;
    var sw = document.getElementById('side-switcher');
    if (sw && sw.style.display !== 'none' && sw.offsetParent) return sw;
    return null;
  }
  function ensureButton() {
    var b = document.getElementById('dn-side-copy');
    if (b) return b;
    var bg = document.querySelector('.canvas-bg');
    if (!bg) return null;
    b = document.createElement('button');
    b.type = 'button';
    b.id = 'dn-side-copy';
    b.hidden = true;
    b.setAttribute('aria-haspopup', 'menu');
    b.addEventListener('click', onButton);
    bg.appendChild(b);
    if (typeof ResizeObserver === 'function') new ResizeObserver(place).observe(bg);
    return b;
  }
  function partialSelection() {
    var sel = typeof dnSelLayers === 'function' ? dnSelLayers().filter(function (l) { return l && l.el; }) : [];
    return sel.length && sel.length < live().length ? sel : null;
  }
  function onButton(e) {
    e.stopPropagation();
    if (document.getElementById('dn-side-copy-menu')) { closeMenu(); return; }
    var sel = partialSelection();
    if (!sel) { copyToOtherSide('all'); return; }
    openMenu(sel.length);
  }
  function openMenu(n) {
    var b = document.getElementById('dn-side-copy');
    var t = sideTarget();
    if (!b || !t) return;
    var m = document.createElement('div');
    m.id = 'dn-side-copy-menu';
    m.setAttribute('role', 'menu');
    m.innerHTML = '<button type="button" role="menuitem" data-s="all">All layers</button>'
      + '<button type="button" role="menuitem" data-s="selected">Selected ' + (n === 1 ? 'layer' : 'layers (' + n + ')') + '</button>';
    m.style.left = b.style.left;
    m.style.top = (b.offsetTop + b.offsetHeight + 6) + 'px';
    m.addEventListener('click', function (e) {
      var it = e.target.closest('button[data-s]');
      if (it) copyToOtherSide(it.dataset.s);
    });
    m.addEventListener('keydown', function (e) {
      var items = Array.prototype.slice.call(m.querySelectorAll('button'));
      var i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); closeMenu(); b.focus(); }
    });
    b.after(m);
    b.setAttribute('aria-expanded', 'true');
    m.querySelector('button').focus();
    setTimeout(function () { document.addEventListener('pointerdown', outside, true); }, 0);
  }
  function outside(e) {
    var m = document.getElementById('dn-side-copy-menu');
    if (m && !m.contains(e.target) && e.target.id !== 'dn-side-copy') closeMenu();
  }
  function closeMenu() {
    document.removeEventListener('pointerdown', outside, true);
    var m = document.getElementById('dn-side-copy-menu');
    if (m) m.remove();
    var b = document.getElementById('dn-side-copy');
    if (b) b.setAttribute('aria-expanded', 'false');
  }
  /** Put the button right of the switcher, or under it when the canvas is narrow (top centre without one). */
  function place() {
    var b = document.getElementById('dn-side-copy');
    var bg = document.querySelector('.canvas-bg');
    if (!b || b.hidden || !bg) return;
    var sw = switcherEl();
    var R = bg.getBoundingClientRect();
    var bw = b.offsetWidth, bh = b.offsetHeight;
    if (!sw) { b.style.left = Math.round((R.width - bw) / 2) + 'px'; b.style.top = '16px'; return; } // no switcher (sides picked in the panel): top centre
    var r = sw.getBoundingClientRect();
    var left = r.right - R.left + 8, top = r.top - R.top + (r.height - bh) / 2;
    if (left + bw > R.width - 12) { left = (R.width - bw) / 2; top = r.bottom - R.top + 6; }
    b.style.left = Math.round(left) + 'px';
    b.style.top = Math.round(top) + 'px';
  }
  // Deferred: a side switch empties the layers, rebuilds the canvas (which calls this) and then restores them.
  var syncRaf = 0;
  function sync() {
    if (!syncRaf) syncRaf = requestAnimationFrame(function () { syncRaf = 0; syncNow(); });
  }
  function syncNow() {
    var b = ensureButton();
    if (!b) return;
    var t = sideTarget();
    var show = !!t && live().length > 0;
    if (!show) { b.hidden = true; closeMenu(); return; }
    b.innerHTML = ICON_COPY + '<span>Copy to ' + esc(lower(t.to.label)) + '</span>';
    b.title = 'Copy the ' + lower(t.from.label) + '’s design to the ' + lower(t.to.label) + ' (Undo takes it back)';
    b.setAttribute('aria-label', 'Copy the ' + lower(t.from.label) + ' design to the ' + lower(t.to.label));
    b.hidden = false;
    place();
  }

  // ── Layers panel block ────────────────────────────────────
  function layersHtml() {
    var t = sideTarget();
    if (t) {
      var n = live().length;
      var sel = typeof dnSelLayers === 'function' ? dnSelLayers().filter(function (l) { return l && l.el; }).length : 0;
      var to = esc(lower(t.to.label));
      return '<div class="ds-block">'
        + '<div class="ds-head"><span class="dl-title">Both sides</span><span class="ds-sub">' + esc(t.from.label) + ' → ' + esc(t.to.label) + '</span></div>'
        + '<div class="dl-grid2">'
        + '<button type="button" class="dl-btn" onclick="dnCopyToOtherSide(\'all\')" ' + (n ? '' : 'disabled') + ' title="Copy every layer to the ' + to + '">' + ICON_COPY + 'All to ' + to + '</button>'
        + '<button type="button" class="dl-btn" onclick="dnCopyToOtherSide(\'selected\')" ' + (sel ? '' : 'disabled') + ' title="' + (sel ? 'Copy the selected layer' + (sel > 1 ? 's' : '') + ' to the ' + to : 'Select layers to copy just those') + '">' + ICON_COPY + 'Selected' + (sel > 1 ? ' (' + sel + ')' : '') + '</button>'
        + '</div>'
        + '<div class="ds-note">' + (n ? 'Copies keep their place on the ' + to + '. If it already has a design you can replace it or add to it.' : 'Add something to this side, then copy it to the ' + to + '.') + '</div>'
        + '</div>';
    }
    var h = doubleSidedHint();
    if (!h) return '';
    return '<div class="ds-block ds-hint"><div class="ds-note" style="margin:0 0 6px;">' + esc(h.text) + '</div>'
      + '<button type="button" class="dl-chip" onclick="' + h.action + '">' + esc(h.label) + '</button></div>';
  }

  root.dnCopyToOtherSide = copyToOtherSide;
  root.dnSideTarget = sideTarget;
  root.dnSidesLayersHtml = layersHtml;
  root.dnSidesSync = sync;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync);
  else sync();
})();
