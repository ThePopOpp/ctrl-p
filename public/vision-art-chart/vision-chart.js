// Vision Art Chart builder (public/vision-art-chart.html).
//
// A state silhouette over rows of letters that step down in size, with 20/200…
// acuity fractions on the left, number notes on the right and a footer stamp,
// shown in its frame (or in a room, to scale) and sold in the sizes, materials
// and frames of public/vision-art-chart/rules.js (a copy of
// lib/products/vision-art-chart.ts).
//
// Files:
//   states.js   the 50 silhouettes and default rows
//   layout.js   the layout engine: exact glyph positions for every row
//               (optical left / center / right, true justify, fit width), the
//               vertical stack, fractions, footer and the print check. The
//               preview and the PNG / SVG / PDF exports all draw from it.
//   ui.js       brand select, menus, segmented controls, sliders, the tour
//   this file   the app: dark tool bar, tool rail + panels, stage, ordering
//
// Ordering: "Add to cart" writes the same ctrlp_cart line the online designer
// does (checkout re-prices it from the product's price lines); anything that
// can't be priced online becomes "Request a quote" through /api/contact.
(function () {
  'use strict';
  function bootError(msg) {
    var el = document.getElementById('vac-app');
    if (el) el.innerHTML = '<div class="vac-boot-error"><strong>The builder couldn\u2019t load.</strong> ' + msg +
      ' You can still order on the <a href="/shop/vision-art-chart">product page</a> or <a href="/contact?type=new_client">request a quote</a>.</div>';
  }
  if (!window.React || !window.ReactDOM || !window.htm) { bootError('Required scripts did not load. Check your connection and refresh.'); return; }
  if (!window.VacRules) { bootError('The size and material tables did not load.'); return; }
  if (!window.VacStates || !window.VacLayout || !window.VacUI) { bootError('Part of the builder did not load. Please refresh.'); return; }

  var React = window.React;
  var ReactDOM = window.ReactDOM;
  var useState = React.useState, useEffect = React.useEffect, useMemo = React.useMemo, useRef = React.useRef, useCallback = React.useCallback;
  var forwardRef = React.forwardRef;
  var html = window.htm.bind(React.createElement);
  var R = window.VacRules;
  var L = window.VacLayout;
  var UI = window.VacUI;
  var STATES = window.VacStates;
  var STATE_KEYS = Object.keys(STATES);
  var Icon = UI.Icon, BrandSelect = UI.BrandSelect, Menu = UI.Menu, Segmented = UI.Segmented, Switch = UI.Switch, SliderField = UI.SliderField, ColorField = UI.ColorField;
  var cx = UI.cx;

  // ── Style presets ───────────────────────────────────────────────────────────
  // Approximate colors of each state's flag: [primary, accent].
  var STATE_COLORS = {
    AL: ['#9e1b32', '#1f2a44'], AK: ['#0f204b', '#d4a017'], AZ: ['#002868', '#bf5b24'], AR: ['#b31942', '#0a3161'], CA: ['#8c2332', '#6b4423'],
    CO: ['#002868', '#bf0a30'], CT: ['#1b3e8b', '#b8932f'], DE: ['#1f4e79', '#c9a66b'], FL: ['#b31942', '#2f6b3a'], GA: ['#0a3161', '#b31942'],
    HI: ['#012169', '#c8102e'], ID: ['#002f6c', '#b8932f'], IL: ['#1d3461', '#b31942'], IN: ['#002868', '#c99700'], IA: ['#1f4e9e', '#c8102e'],
    KS: ['#00205b', '#c99700'], KY: ['#1b365d', '#b8932f'], LA: ['#002a86', '#b8932f'], ME: ['#003c71', '#1e5a3c'], MD: ['#1a1a1a', '#c8102e'],
    MA: ['#14284b', '#b8932f'], MI: ['#00274c', '#c99700'], MN: ['#00205b', '#4f8fcb'], MS: ['#1f3a93', '#b22234'], MO: ['#002868', '#bf0a30'],
    MT: ['#0d3b66', '#b8932f'], NE: ['#00205b', '#b8932f'], NV: ['#003da5', '#7a7d80'], NH: ['#1b2a6b', '#b8932f'], NJ: ['#0a5394', '#b08a4e'],
    NM: ['#b31942', '#d4a000'], NY: ['#002d72', '#d08a1e'], NC: ['#002868', '#bf0a30'], ND: ['#1d3a8a', '#b8932f'], OH: ['#bf0a30', '#002868'],
    OK: ['#2e6fa8', '#8c6a43'], OR: ['#002a86', '#c99700'], PA: ['#1b3764', '#b8932f'], RI: ['#002e6d', '#b8932f'], SC: ['#002d62', '#5a7d3a'],
    SD: ['#1c6fb3', '#c99700'], TN: ['#bf0a30', '#002868'], TX: ['#002868', '#bf0a30'], UT: ['#002868', '#b8932f'], VT: ['#003087', '#2e6b3c'],
    VA: ['#002868', '#8b1a1a'], WA: ['#00723a', '#b8932f'], WV: ['#00457c', '#c99700'], WI: ['#002d72', '#b8932f'], WY: ['#002868', '#bf0a30']
  };
  var PRESETS = [
    { key: 'classic', label: 'Classic', desc: 'Black on warm white', style: { font: 'dm-sans', weight: 600, bgType: 'solid', bgColor1: '#fafaf7', ink: '#111111', silColor: '#111111', lineColor: '#111111', silStyle: 'fill', border: true, borderStyle: 'single' } },
    { key: 'vintage', label: 'Vintage cream', desc: 'Serif on aged paper', style: { font: 'playfair', weight: 700, bgType: 'gradient', bgColor1: '#f4ead5', bgColor2: '#e6d7b8', bgAngle: 180, ink: '#3b2a1a', silColor: '#7b4a26', lineColor: '#5c4329', silStyle: 'fill', border: true, borderStyle: 'double' } },
    { key: 'modern', label: 'Modern dark', desc: 'Bold type, lime state', style: { font: 'inter', weight: 800, bgType: 'solid', bgColor1: '#111214', ink: '#f5f5f0', silColor: '#a3e635', lineColor: '#71717a', silStyle: 'fill', border: true, borderStyle: 'single' } },
    { key: 'blueprint', label: 'Blueprint', desc: 'Mono type, outlined state', style: { font: 'plex-mono', weight: 600, bgType: 'solid', bgColor1: '#12365e', ink: '#e6f0ff', silColor: '#e6f0ff', lineColor: '#8fb3dd', silStyle: 'outline', border: true, borderStyle: 'double' } },
    { key: 'desert', label: 'Desert sunset', desc: 'Condensed, warm fade', style: { font: 'oswald', weight: 600, bgType: 'gradient', bgColor1: '#fde8cc', bgColor2: '#f4b084', bgAngle: 180, ink: '#4a1d0f', silColor: '#b5451b', lineColor: '#7a3318', silStyle: 'fill', border: true, borderStyle: 'single' } },
    { key: 'minimal', label: 'Minimal', desc: 'Light type, no border', style: { font: 'helvetica', weight: 400, bgType: 'solid', bgColor1: '#ffffff', ink: '#1a1a1a', silColor: '#1a1a1a', lineColor: '#9a9a9a', silStyle: 'fill', border: false, borderStyle: 'single' } },
    { key: 'state', label: 'State colors', desc: 'From the state flag', state: true }
  ];
  function presetStyle(p, stateKey) {
    if (!p.state) return p.style;
    var c = STATE_COLORS[stateKey] || ['#111111', '#111111'];
    return { bgType: 'solid', bgColor1: '#fbfaf6', ink: c[0], silColor: c[1], lineColor: c[0], silStyle: 'fill', border: true };
  }
  function activePreset(config) {
    for (var i = 0; i < PRESETS.length; i++) {
      var s = presetStyle(PRESETS[i], config.stateKey), ok = true;
      for (var k in s) {
        if (k === 'bgColor2' || k === 'bgAngle') { if (s.bgType === 'gradient' && config[k] !== s[k]) ok = false; continue; }
        if (config[k] !== s[k]) { ok = false; break; }
      }
      if (ok) return PRESETS[i].key;
    }
    return null;
  }

  // ── Fonts ───────────────────────────────────────────────────────────────────
  function ensureFonts(keys, weights) {
    if (!document.fonts || !document.fonts.load) return Promise.resolve(false);
    var jobs = [];
    keys.forEach(function (k) {
      var f = L.findFont(k);
      if (!f.google) return;
      weights.forEach(function (w) {
        var spec = L.nearestWeight(k, w) + " 100px '" + f.family + "'";
        if (!document.fonts.check(spec, 'AZ20')) jobs.push(document.fonts.load(spec, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcxyz 0123456789/.'));
      });
    });
    if (!jobs.length) return Promise.resolve(false);
    return Promise.all(jobs).then(function () { return true; }, function () { return true; });
  }

  // Embedded fonts for exported files (an SVG drawn as an image can't use the page's fonts).
  function fetchWithTimeout(url, ms) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 9000);
    return fetch(url, ctrl ? { signal: ctrl.signal } : undefined).then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r; }, function (e) { clearTimeout(t); throw e; });
  }
  function blobToDataUrl(blob) {
    return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = rej; fr.readAsDataURL(blob); });
  }
  // The same font files the page renders with (the family's Google Fonts CSS,
  // as the page's own <link> asks for it), so the file matches the preview exactly.
  var familyCssCache = {}, fileCache = {};
  function familyCss(f) {
    var fam = encodeURIComponent(f.family).replace(/%20/g, '+');
    var url = 'https://fonts.googleapis.com/css2?family=' + fam + (f.weights.length > 1 ? ':wght@' + f.weights.join(';') : '') + '&display=swap';
    if (!familyCssCache[url]) {
      familyCssCache[url] = fetchWithTimeout(url).then(function (r) { return r.text(); });
      familyCssCache[url].catch(function () { delete familyCssCache[url]; });
    }
    return familyCssCache[url];
  }
  function fontFile(url) {
    if (!fileCache[url]) {
      fileCache[url] = fetchWithTimeout(url).then(function (r) { return r.blob(); }).then(blobToDataUrl);
      fileCache[url].catch(function () { delete fileCache[url]; });
    }
    return fileCache[url];
  }
  function parseRanges(txt) {
    return String(txt || 'U+0-10FFFF').split(',').map(function (part) {
      var m = /U\+([0-9a-f?]+)(?:-([0-9a-f]+))?/i.exec(part.trim());
      if (!m) return null;
      if (m[1].indexOf('?') >= 0) return [parseInt(m[1].replace(/\?/g, '0'), 16), parseInt(m[1].replace(/\?/g, 'f'), 16)];
      return [parseInt(m[1], 16), parseInt(m[2] || m[1], 16)];
    }).filter(Boolean);
  }
  function fontFaceCss(fontKey, weight, text) {
    var f = L.findFont(fontKey);
    if (!f.google) return Promise.resolve('');
    var cps = Array.from(String(text || '')).map(function (ch) { return ch.codePointAt(0); });
    return familyCss(f).then(function (css) {
      var faces = [];
      css.replace(/@font-face\s*{([^}]*)}/g, function (m, body) {
        var w = /font-weight:\s*(\d+)/.exec(body), st = /font-style:\s*(\w+)/.exec(body), src = /url\(([^)]+)\)/.exec(body), ur = /unicode-range:\s*([^;]+);/.exec(body);
        if (!src || (st && st[1] !== 'normal') || (w && Number(w[1]) !== weight && f.weights.length > 1)) return m;
        var ranges = parseRanges(ur && ur[1]);
        var needed = cps.some(function (cp) { return ranges.some(function (r) { return cp >= r[0] && cp <= r[1]; }); });
        if (needed) faces.push({ url: src[1].replace(/['"]/g, ''), range: ur ? ur[1] : null });
        return m;
      });
      return Promise.all(faces.map(function (fc) {
        return fontFile(fc.url).then(function (data) {
          return "@font-face{font-family:'" + f.family + "';font-style:normal;font-weight:" + weight + ';src:url(' + data + ") format('woff2');" + (fc.range ? 'unicode-range:' + fc.range + ';' : '') + '}';
        });
      })).then(function (parts) { return parts.join('\n'); });
    });
  }
  /** Every typeface, weight and character the chart uses. */
  function usedFonts(layout, config) {
    var need = {};
    function add(fontKey, weight, text) {
      var w = L.nearestWeight(fontKey, weight);
      var k = fontKey + '|' + w;
      need[k] = need[k] || { font: fontKey, weight: w, chars: {} };
      Array.from(String(text || '')).forEach(function (ch) { need[k].chars[ch] = 1; });
    }
    layout.rows.forEach(function (r) { add(layout.font.key, r.weight, r.text); });
    if (layout.footer) { add(layout.font.key, 700, layout.footer.title); add(layout.font.key, 400, layout.footer.subtitle); }
    if (layout.frac.left || layout.frac.right) layout.frac.items.forEach(function (it) { add(layout.frac.font, layout.frac.weight, it.left + it.right + '0123456789/'); });
    return Object.keys(need).map(function (k) { var n = need[k]; return { font: n.font, weight: n.weight, text: Object.keys(n.chars).sort().join('') }; });
  }
  function embeddedFontCss(layout, config) {
    return Promise.all(usedFonts(layout, config).map(function (u) {
      return fontFaceCss(u.font, u.weight, u.text).catch(function () { return null; });
    })).then(function (parts) {
      return { css: parts.filter(Boolean).join('\n'), missing: parts.filter(function (p) { return p === null; }).length };
    });
  }

  // ── Defaults and storage ────────────────────────────────────────────────────
  var CART_KEY = 'ctrlp_cart';           // lib/cart/cart-context.tsx STORAGE_KEY (shared with public/designer.html)
  var DESIGN_KEY = 'vac-builder-design'; // the chart, kept between visits
  var SAVED_KEY = 'vac-builder-saved';   // named designs
  var PRODUCT_URL = '/shop/' + R.VAC_SLUG;

  function readSavedDesign() {
    try { return L.normalizeConfig(JSON.parse(localStorage.getItem(DESIGN_KEY) || 'null'), STATES); } catch (e) { return null; }
  }
  function readSavedList() {
    try { var l = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); return Array.isArray(l) ? l.filter(function (d) { return d && d.config; }) : []; } catch (e) { return []; }
  }
  function writeSavedList(list) {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 24))); return true; } catch (e) { return false; }
  }
  function keepable(config) {
    var keep = Object.assign({}, config);
    if (keep.footerLogoDataUrl && keep.footerLogoDataUrl.length > 150000) keep.footerLogoDataUrl = null;
    return keep;
  }
  function b64urlEncode(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlDecode(s) {
    var b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    var bytes = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function shareLink(sel, config) {
    var c = Object.assign({}, config, { footerLogoDataUrl: null });
    var p = new URLSearchParams({ size: sel.size, substrate: sel.substrate, frame: sel.frame, qty: String(sel.qty), state: config.stateKey });
    return window.location.origin + window.location.pathname + '?' + p.toString() + '#d=' + b64urlEncode(JSON.stringify(c));
  }
  function designFromHash() {
    var m = /[#&]d=([A-Za-z0-9_-]+)/.exec(window.location.hash || '');
    if (!m) return null;
    try { return L.normalizeConfig(JSON.parse(b64urlDecode(m[1])), STATES); } catch (e) { return null; }
  }

  function initialDoc() {
    var params = new URLSearchParams(window.location.search);
    var fromUrl = R.selectionFromParams(params);
    var c = R.coerceSelection({
      size: fromUrl.size || R.DEFAULT_SIZE,
      substrate: fromUrl.substrate || R.DEFAULT_SUBSTRATE,
      frame: fromUrl.frame || R.DEFAULT_FRAME,
      qty: fromUrl.qty || 1
    });
    var wanted = String(params.get('state') || '').toUpperCase();
    var shared = designFromHash();
    var saved = readSavedDesign();
    var config = shared
      || (STATES[wanted] ? (saved && saved.stateKey === wanted ? saved : L.defaultConfig(STATES[wanted]))
      : saved || L.defaultConfig(STATES.AZ));
    return { doc: { sel: c.selection, config: config }, notice: c.changed, shared: !!shared };
  }

  // ── History (undo / redo) ───────────────────────────────────────────────────
  function useHistory(initial) {
    var s = useState({ past: [], present: initial, future: [], tag: null, at: 0 });
    var h = s[0], setH = s[1];
    var set = useCallback(function (updater, tag) {
      setH(function (prev) {
        var next = typeof updater === 'function' ? updater(prev.present) : updater;
        if (next === prev.present) return prev;
        var now = Date.now();
        var merge = tag && prev.tag === tag && now - prev.at < 900;
        return { past: merge ? prev.past : prev.past.concat([prev.present]).slice(-120), present: next, future: [], tag: tag || null, at: now };
      });
    }, []);
    var undo = useCallback(function () {
      setH(function (prev) { if (!prev.past.length) return prev; return { past: prev.past.slice(0, -1), present: prev.past[prev.past.length - 1], future: [prev.present].concat(prev.future), tag: null, at: 0 }; });
    }, []);
    var redo = useCallback(function () {
      setH(function (prev) { if (!prev.future.length) return prev; return { past: prev.past.concat([prev.present]), present: prev.future[0], future: prev.future.slice(1), tag: null, at: 0 }; });
    }, []);
    return { doc: h.present, set: set, undo: undo, redo: redo, canUndo: h.past.length > 0, canRedo: h.future.length > 0 };
  }

  // ── Money, cart, quote text ─────────────────────────────────────────────────
  function cents(n) { return Math.round(n * 100) / 100; }
  function money(n) { return '$' + Number(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function readCart() {
    try { var c = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); return Array.isArray(c) ? c : []; } catch (e) { return []; }
  }
  function cartCount() { return readCart().reduce(function (s, i) { return s + (Number(i.quantity) || 0); }, 0); }
  // Same keying as lib/cart/cart-context.tsx: line_id when present, else product_id.
  function lineKey(i) { return i.line_id || i.product_id; }
  function hash(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }
  function sizeText(size) { return size.w + '\u2033 \xd7 ' + size.h + '\u2033'; }

  /**
   * The product's own retail price for a cart config: the same answer
   * quoteProductPrice() (lib/pricing/product-price.ts) gives for a "fixed" line
   * without a turnaround, which is what checkout charges. Only an exact line
   * (this size AND this material) counts, so an old price line with no
   * material can never price a builder order. Null when there's no such line.
   */
  function serverQuote(matrix, cfg) {
    if (!matrix || !cfg || matrix.method !== 'fixed' || !Array.isArray(matrix.lines)) return null;
    var qty = cfg.qty;
    var line = null;
    for (var i = 0; i < matrix.lines.length; i++) {
      var l = matrix.lines[i];
      if (l.method === 'fixed' && l.stock === cfg.stock && l.size_label === cfg.size && !l.colorspec &&
          qty >= l.qty_from && (l.qty_to == null || qty <= l.qty_to)) { line = l; break; }
    }
    if (!line || !(Number(line.price_each) > 0)) return null;
    if (line.max_qty && qty > line.max_qty) return null;
    var total = cents(Number(line.price_each) * qty);
    for (var k = 0; k < cfg.addons.length; k++) {
      var a = null;
      for (var j = 0; j < (line.addons || []).length; j++) if (line.addons[j].key === cfg.addons[k] && !line.addons[j].hidden) a = line.addons[j];
      if (!a || (a.unit !== 'each' && a.unit !== 'order')) return null;
      total = cents(total + cents(a.unit === 'order' ? a.price : a.price * qty));
    }
    if (matrix.sale && matrix.sale.kind === 'pct') total = cents(total - cents(total * (matrix.sale.pct / 100)));
    return { unit: cents(total / qty), total: total };
  }

  function visibleRows(config) { return config.rows.filter(function (r) { return L.caseText(r.text, config.textCase); }); }
  function chartText(config) {
    var st = STATES[config.stateKey];
    var rows = visibleRows(config).map(function (r) { return L.caseText(r.text, config.textCase); });
    if (rows[0] === st.abbr) rows = rows.slice(1);
    return st.abbr + ' chart: ' + rows.join(', ');
  }
  function orderSummary(ev, config) {
    return (R.selectionSummary(ev) + ' · ' + chartText(config) + (config.footShow && config.footerTitle ? ' · footer ' + config.footerTitle.toUpperCase() : '')).slice(0, 300);
  }
  function designSignature(config) {
    var c = Object.assign({}, config, { footerLogoDataUrl: !!config.footerLogoDataUrl });
    c.rows = config.rows.map(function (r) { var x = Object.assign({}, r); delete x.id; return x; });
    return c;
  }
  function builderLink(sel, config) {
    var p = new URLSearchParams({ size: sel.size, substrate: sel.substrate, frame: sel.frame, qty: String(sel.qty), state: config.stateKey });
    return window.location.origin + '/vision-art-chart.html?' + p.toString();
  }
  function productPageLink(sel) {
    var p = new URLSearchParams({ size: sel.size, substrate: sel.substrate, frame: sel.frame, qty: String(sel.qty) });
    return PRODUCT_URL + '?' + p.toString();
  }
  function quoteMessage(ev, sel, config, notes) {
    var st = STATES[config.stateKey];
    var font = L.findFont(config.font);
    var lines = [
      'Quote request for Vision Art Chart (SKU ' + R.VAC_SKU.toUpperCase() + ')',
      'Design link (opens this exact chart): ' + shareLink(sel, config),
      'Product page: ' + window.location.origin + PRODUCT_URL,
      '',
      'Size: ' + (ev.size ? ev.size.label : sel.size),
      'Material: ' + (ev.substrate ? ev.substrate.label + ' \u2014 ' + ev.substrate.stock : sel.substrate),
      'Frame: ' + (ev.frame ? ev.frame.label : sel.frame),
      'Quantity: ' + sel.qty,
      ev.reasons.length ? 'Why it needs a quote: ' + ev.reasons.join('; ') : 'Requested from the builder',
      ev.pricing ? 'Online price before the quoted part: ' + money(ev.pricing.unit) + ' each' : null,
      '',
      'Chart: ' + st.name + ' (' + st.abbr + ')',
      'Rows: ' + visibleRows(config).map(function (r) { return L.caseText(r.text, config.textCase) + (r.note ? ' (' + r.note + ')' : ''); }).join(', '),
      'Typography: ' + font.label + ' ' + (L.WEIGHT_NAMES[L.nearestWeight(config.font, config.weight)] || config.weight) + ', ' + config.align + (config.align === 'justify' || config.align === 'fit' ? ' to ' + config.colWidth + ' units' : '') + ', letter spacing ' + config.spacing + ', row gap ' + config.rowGap,
      'Colors: text ' + config.ink + ', state ' + config.silColor + ', lines ' + config.lineColor + ', background ' + (config.bgType === 'gradient' ? 'gradient ' + config.bgColor1 + ' \u2192 ' + config.bgColor2 + ' at ' + config.bgAngle + '\xb0' : config.bgColor1),
      'Footer stamp: ' + (config.footShow ? (config.footerTitle || '\u2014') + ' / ' + (config.footerSubtitle || '\u2014') + (config.footerLogoDataUrl ? ' (logo added in the builder: please send the logo file)' : '') : 'none'),
      notes && notes.trim() ? '\n' + notes.trim() : null
    ];
    return lines.filter(function (v) { return v !== null; }).join('\n').trim().slice(0, 8000);
  }

  // ── The chart (one SVG for the preview and every export) ───────────────────
  function r3(n) { return Math.round(n * 1000) / 1000; }
  function gradientCoords(angleDeg) {
    var rad = angleDeg * Math.PI / 180;
    var dx = Math.sin(rad), dy = -Math.cos(rad);
    return { x1: 0.5 - 0.5 * dx, y1: 0.5 - 0.5 * dy, x2: 0.5 + 0.5 * dx, y2: 0.5 + 0.5 * dy };
  }
  var TEXT_STYLE = { fontKerning: 'none', fontVariantLigatures: 'none' };

  var Silhouette = React.memo(function Silhouette(props) {
    var sil = props.sil;
    var outline = sil.style === 'outline';
    return html`<g transform=${'translate(' + r3(sil.x) + ',' + r3(sil.y) + ') scale(' + r3(sil.scale) + ')'}>
      <path d=${props.d} fill=${outline ? 'none' : sil.color} stroke=${outline ? sil.color : 'none'} strokeWidth=${outline ? r3(2.2 / sil.scale) : undefined} strokeLinejoin="round" />
    </g>`;
  });

  function Fraction(props) {
    var f = props.frac, s = f.size / 14, side = props.side, raw = String(props.text || '').trim();
    if (!raw) return null;
    var parts = raw.split('/').map(function (p) { return p.trim(); });
    var x = side === 'left' ? f.leftX : f.rightX;
    var tx = side === 'left' ? -2 * s : 0;
    var anchor = side === 'left' ? 'end' : 'start';
    var common = { fontFamily: f.stack, fontSize: r3(f.size), fontWeight: f.weight, fill: props.ink, textAnchor: anchor, style: TEXT_STYLE };
    if (parts.length !== 2) {
      return html`<text ...${common} x=${r3(x + tx)} y=${r3(props.y + f.size * 0.36)}>${raw}</text>`;
    }
    var lx1 = side === 'left' ? -28 * s : -2 * s, lx2 = side === 'left' ? 2 * s : 32 * s;
    return html`<g transform=${'translate(' + r3(x) + ',' + r3(props.y) + ')'}>
      <text ...${common} x=${r3(tx)} y=${r3(-6 * s)}>${parts[0]}</text>
      <line x1=${r3(lx1)} y1="0" x2=${r3(lx2)} y2="0" stroke=${props.line} strokeWidth=${r3(0.8 * s)} />
      <text ...${common} x=${r3(tx)} y=${r3(14 * s)}>${parts[1]}</text>
    </g>`;
  }

  var ChartSVG = forwardRef(function ChartSVG(props, ref) {
    var lay = props.layout, state = props.state, config = props.config;
    var gid = UI.useUid('vac-grad');
    var g = gradientCoords(Number(config.bgAngle) || 0);
    var b = lay.border;
    var f = lay.footer;
    var fs = f ? f.s : 1;
    return html`
      <svg ref=${ref} xmlns="http://www.w3.org/2000/svg" viewBox=${'0 0 ' + lay.W + ' ' + lay.H} width="100%" height="100%"
           preserveAspectRatio="xMidYMid meet" style=${{ display: 'block' }} data-vac-chart="" role="img"
           aria-label=${STATES[config.stateKey].name + ' vision chart: ' + lay.rows.map(function (r) { return r.text; }).join(', ')}>
        <defs>
          <linearGradient id=${gid} x1=${g.x1} y1=${g.y1} x2=${g.x2} y2=${g.y2}>
            <stop offset="0%" stopColor=${config.bgColor1} />
            <stop offset="100%" stopColor=${config.bgColor2} />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width=${lay.W} height=${lay.H} fill=${config.bgType === 'gradient' ? 'url(#' + gid + ')' : config.bgColor1} />
        ${b ? html`<rect x=${b.inset} y=${b.inset} width=${r3(lay.W - b.inset * 2)} height=${r3(lay.H - b.inset * 2)} fill="none" stroke=${lay.colors.line} strokeWidth=${b.width} />` : null}
        ${b && b.style === 'double' ? html`<rect x=${r3(b.inset + b.width * 3 + 2)} y=${r3(b.inset + b.width * 3 + 2)} width=${r3(lay.W - (b.inset + b.width * 3 + 2) * 2)} height=${r3(lay.H - (b.inset + b.width * 3 + 2) * 2)} fill="none" stroke=${lay.colors.line} strokeWidth=${r3(b.width * 0.6)} />` : null}
        ${lay.silhouette ? html`<${Silhouette} sil=${lay.silhouette} d=${state.svgPath} />` : null}
        ${lay.rows.map(function (r) {
          return html`<text key=${r.id} data-row=${r.id} x=${r.xs.map(r3).join(' ')} y=${r3(r.baseline)} fontFamily=${lay.stack} fontSize=${r3(r.size)}
            fontWeight=${r.weight} fill=${r.color} xmlSpace="preserve" style=${TEXT_STYLE}>${r.text}</text>`;
        })}
        ${lay.frac.items.map(function (it, i) {
          return html`<g key=${'f' + i}>
            ${lay.frac.left ? html`<${Fraction} frac=${lay.frac} side="left" text=${it.left} y=${it.y} ink=${lay.colors.ink} line=${lay.colors.line} />` : null}
            ${lay.frac.right ? html`<${Fraction} frac=${lay.frac} side="right" text=${it.right} y=${it.y} ink=${lay.colors.ink} line=${lay.colors.line} />` : null}
          </g>`;
        })}
        ${f ? html`<g transform=${'translate(' + r3(f.x) + ',' + r3(f.y) + ')'}>
          ${f.box ? html`<rect x="0" y="0" width=${r3(f.w)} height=${r3(f.h)} fill="none" stroke=${lay.colors.line} strokeWidth=${r3(0.8 * fs)} />` : null}
          ${f.logo ? html`<image href=${f.logo} x=${r3(10 * fs)} y=${r3(6 * fs)} width=${r3(24 * fs)} height=${r3(20 * fs)} preserveAspectRatio="xMidYMid meet" />` : null}
          <text x=${r3(12 * fs + (f.logo ? 30 * fs : 0))} y=${r3(20 * fs)} fontFamily=${lay.stack} fontSize=${r3(11 * fs)} fontWeight="700" letterSpacing=${r3(fs)} fill=${lay.colors.ink}>${f.title}</text>
          ${f.box ? html`<line x1="0" y1=${r3(32 * fs)} x2=${r3(f.w)} y2=${r3(32 * fs)} stroke=${lay.colors.line} strokeWidth=${r3(0.5 * fs)} />` : null}
          <text x=${r3(12 * fs)} y=${r3(48 * fs)} fontFamily=${lay.stack} fontSize=${r3(9 * fs)} fontWeight="400" letterSpacing=${r3(0.5 * fs)} fill=${lay.colors.ink}>${f.subtitle}</text>
        </g>` : null}
      </svg>`;
  });

  /** Alignment guides over the preview (never exported). */
  function Guides(props) {
    var lay = props.layout;
    if (!lay.rows.length) return null;
    var col = lay.column;
    var y0 = lay.rows[0].top - 14, y1 = lay.rows[lay.rows.length - 1].bottom + 14;
    var edges = lay.align !== 'center';
    return html`
      <svg className=${cx('vac-guides', props.show && 'on')} viewBox=${'0 0 ' + lay.W + ' ' + lay.H} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        ${props.show ? html`
          <line className="g-center" x1=${col.center} y1=${y0} x2=${col.center} y2=${y1} />
          ${edges ? html`<line className="g-edge" x1=${col.left} y1=${y0} x2=${col.left} y2=${y1} /><line className="g-edge" x1=${col.right} y1=${y0} x2=${col.right} y2=${y1} />` : null}
          ${lay.rows.map(function (r) {
            return html`<rect key=${r.id} className=${cx('g-row', r.locked && 'locked', r.shrunk && 'shrunk')} x=${r.inkL} y=${r.baseline - r.asc} width=${Math.max(0.5, r.inkR - r.inkL)} height=${Math.max(0.5, r.asc + r.desc)} />`;
          })}
          ${lay.footer ? html`<line className="g-limit" x1=${lay.column.left - 60} y1=${lay.footer.y - 20} x2=${lay.column.right + 60} y2=${lay.footer.y - 20} />` : null}
        ` : null}
        ${props.focusRow ? lay.rows.filter(function (r) { return r.id === props.focusRow; }).map(function (r) {
          return html`<rect key="focus" className="g-focus" x=${r.inkL - 6} y=${r.baseline - r.asc - 6} width=${r.inkR - r.inkL + 12} height=${r.asc + r.desc + 12} rx="4" />`;
        }) : null}
      </svg>`;
  }

  // ── Export ──────────────────────────────────────────────────────────────────
  /** The chart as a standalone SVG file: fonts embedded, real size (inches, or px for rasterizing). */
  function serialize(svg, fontCss, width, height) {
    var c = svg.cloneNode(true);
    c.setAttribute('width', String(width));
    c.setAttribute('height', String(height));
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    c.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    c.removeAttribute('style');
    c.removeAttribute('data-vac-chart');
    if (fontCss) {
      var st = document.createElementNS('http://www.w3.org/2000/svg', 'style');
      st.textContent = fontCss;
      var defs = c.querySelector('defs');
      (defs || c).insertBefore(st, (defs || c).firstChild);
    }
    return new XMLSerializer().serializeToString(c);
  }
  function dl(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }
  function rasterize(src, pxW, pxH) {
    var url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml;charset=utf-8' }));
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var ready = img.decode ? img.decode().catch(function () {}) : Promise.resolve();
        ready.then(function () {
          // One frame for the embedded fonts to settle before drawing.
          setTimeout(function () {
            try {
              var canvas = document.createElement('canvas');
              canvas.width = pxW; canvas.height = pxH;
              canvas.getContext('2d').drawImage(img, 0, 0, pxW, pxH);
              URL.revokeObjectURL(url);
              resolve(canvas);
            } catch (e) { URL.revokeObjectURL(url); reject(e); }
          }, 60);
        });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('The chart could not be drawn.')); };
      img.src = url;
    });
  }
  function exportPixels(size, perInch, cap) {
    var w = size.w * perInch, h = size.h * perInch, s = Math.min(1, cap / Math.max(w, h));
    return { w: Math.round(w * s), h: Math.round(h * s), dpi: Math.round(perInch * s) };
  }
  // jsPDF is only needed for PDF export: load it on first use.
  var jspdfPromise = null;
  function loadJsPdf() {
    if (window.jspdf) return Promise.resolve(window.jspdf);
    if (!jspdfPromise) {
      jspdfPromise = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = 'https://unpkg.com/jspdf@2.5.1/dist/jspdf.umd.min.js';
        s.crossOrigin = 'anonymous';
        s.onload = function () { window.jspdf ? resolve(window.jspdf) : reject(new Error('The PDF library did not load.')); };
        s.onerror = function () { jspdfPromise = null; reject(new Error('The PDF library did not load.')); };
        document.head.appendChild(s);
      });
    }
    return jspdfPromise;
  }

  // ── Framed piece and room ───────────────────────────────────────────────────
  var MOULDING_IN = { none: 0, standard: 1.25, float: 0.75, custom: 2 };
  function pieceInches(size, frame) {
    var m = MOULDING_IN[frame.kind] || 0, gap = frame.kind === 'float' ? 0.375 : 0;
    return { m: m, gap: gap, w: size.w + 2 * (m + gap), h: size.h + 2 * (m + gap) };
  }
  function geometryAt(size, frame, scale) {
    var p = pieceInches(size, frame);
    var mPx = p.m ? Math.max(4, Math.round(p.m * scale)) : 0;
    var gPx = p.gap ? Math.max(2, Math.round(p.gap * scale)) : 0;
    var artW = Math.round(size.w * scale), artH = Math.round(size.h * scale);
    return { w: artW + 2 * (mPx + gPx), h: artH + 2 * (mPx + gPx), m: mPx, gap: gPx, artW: artW, artH: artH };
  }
  function pieceGeometry(size, frame, box) {
    var p = pieceInches(size, frame);
    return geometryAt(size, frame, Math.max(0.5, Math.min(box.w / p.w, box.h / p.h)));
  }
  var ART_SHADOW = {
    paper: '0 12px 26px -10px rgba(0,0,0,.35)',
    canvas: '5px 6px 0 rgba(0,0,0,.16), 0 18px 36px -12px rgba(0,0,0,.42)',
    metal: '0 0 0 1px rgba(255,255,255,.5), 0 24px 44px -14px rgba(0,0,0,.5)',
    styrene: '0 10px 22px -10px rgba(0,0,0,.35)',
    coroplast: '2px 2px 0 #d4d4d8, 0 12px 26px -10px rgba(0,0,0,.35)',
    'foam-board': '4px 4px 0 #fafafa, 5px 5px 0 rgba(0,0,0,.14), 0 16px 30px -12px rgba(0,0,0,.35)',
    acrylic: '5px 6px 0 rgba(205,232,255,.6), 0 22px 44px -12px rgba(0,0,0,.45)',
    'vinyl-banner': '0 8px 20px -10px rgba(0,0,0,.3)'
  };
  var TEX_DOT = {
    paper: '#f7f5ef',
    canvas: 'repeating-linear-gradient(0deg,#e9e4d8 0 1px,#f6f2e8 1px 3px)',
    metal: 'linear-gradient(135deg,#f4f5f7,#aab0b8 50%,#eef0f2)',
    styrene: 'linear-gradient(135deg,#ffffff,#eceff3)',
    coroplast: 'repeating-linear-gradient(90deg,#e4e4e7 0 1px,#fafafa 1px 4px)',
    'foam-board': '#ffffff',
    acrylic: 'linear-gradient(120deg,#e0f2fe,#ffffff 40%,#bae6fd)',
    'vinyl-banner': 'radial-gradient(circle at 25% 25%,#a1a1aa 0 1.5px,#f1f5f9 2px)'
  };

  function Piece(props) {
    var ev = props.ev, config = props.config, g = props.geom;
    var frame = ev.frame, sub = ev.substrate;
    var framed = frame.kind !== 'none';
    var moulding = null;
    if (framed) {
      var cls = 'vac-moulding ' + (frame.kind === 'custom' ? 'custom' : 'standard' + (frame.key === 'natural-wood' || frame.key === 'walnut' ? ' wood' : ''));
      var bg = frame.kind === 'custom' ? undefined : 'linear-gradient(135deg,' + frame.swatch[0] + ' 0%,' + frame.swatch[1] + ' 50%,' + frame.swatch[0] + ' 100%)';
      moulding = html`<div className=${cls} style=${bg ? { background: bg } : undefined}></div>`;
    }
    var inset = g.m + g.gap;
    var artStyle = {
      left: inset + 'px', top: inset + 'px', width: g.artW + 'px', height: g.artH + 'px',
      background: config.bgType === 'gradient' ? config.bgColor2 : config.bgColor1,
      boxShadow: frame.kind === 'float' ? '0 2px 7px rgba(0,0,0,.6)' : framed ? 'inset 0 0 6px rgba(0,0,0,.25)' : ART_SHADOW[sub.key]
    };
    var extras = [];
    if (!framed && (sub.key === 'acrylic' || sub.key === 'vinyl-banner')) {
      var pts = sub.key === 'acrylic'
        ? [[0.04, 0.03], [0.96, 0.03], [0.04, 0.97], [0.96, 0.97]]
        : [[0.02, 0.015], [0.5, 0.015], [0.98, 0.015], [0.02, 0.985], [0.5, 0.985], [0.98, 0.985], [0.02, 0.5], [0.98, 0.5]];
      pts.forEach(function (p, i) {
        extras.push(html`<span key=${'x' + i} className=${sub.key === 'acrylic' ? 'vac-standoff' : 'vac-grommet'}
          style=${{ left: (inset + p[0] * g.artW) + 'px', top: (inset + p[1] * g.artH) + 'px' }}></span>`);
      });
    }
    return html`
      <div className="vac-piece" data-frame=${frame.key} data-substrate=${sub.key} style=${{ width: g.w + 'px', height: g.h + 'px' }}>
        ${moulding}
        ${frame.kind === 'float' ? html`<div className="vac-float-gap" style=${{ left: g.m + 'px', top: g.m + 'px', right: g.m + 'px', bottom: g.m + 'px' }}></div>` : null}
        <div className=${'vac-art tex-' + sub.key} style=${artStyle}>
          <${ChartSVG} ref=${props.svgRef} layout=${props.layout} state=${props.state} config=${config} />
          ${props.guides !== false ? html`<${Guides} layout=${props.layout} show=${props.showGuides} focusRow=${props.focusRow} />` : null}
        </div>
        ${extras}
      </div>`;
  }

  var ROOM_WALLS = [
    { key: 'warm', label: 'Warm white', wall: '#ece7de' },
    { key: 'sage', label: 'Sage', wall: '#b7c1ad' },
    { key: 'slate', label: 'Slate blue', wall: '#8293a3' },
    { key: 'charcoal', label: 'Charcoal', wall: '#3a3b3d' }
  ];
  function RoomScene(props) {
    var box = props.box, size = props.ev.size, frame = props.ev.frame;
    var p = pieceInches(size, frame);
    var SOFA_W = 84, SOFA_H = 32, FLOOR = 10, ABOVE = 9;
    var sceneW = Math.max(150, p.w * 1.7, SOFA_W * 1.55);
    var sceneH = Math.max(96, FLOOR + SOFA_H + ABOVE + p.h + 14);
    var ppi = Math.min(box.w / sceneW, (box.h - 24) / sceneH);
    var W = sceneW * ppi, H = sceneH * ppi;
    var g = geometryAt(size, frame, ppi);
    var wall = ROOM_WALLS.filter(function (w) { return w.key === props.wall; })[0] || ROOM_WALLS[0];
    var sofaTop = H - (FLOOR + SOFA_H) * ppi;
    var artBottom = sofaTop - ABOVE * ppi;
    return html`
      <div className="vac-room-wrap">
        <div className="vac-room" style=${{ width: W + 'px', height: H + 'px', background: 'linear-gradient(180deg,' + wall.wall + ' 0%,' + wall.wall + ' 70%,rgba(0,0,0,.08) 100%),' + wall.wall }} data-testid="room-view">
          <div className="vac-room-light"></div>
          <div className="vac-room-floor" style=${{ height: FLOOR * ppi + 'px' }}></div>
          <svg className="vac-room-sofa" viewBox="0 0 84 32" style=${{ width: SOFA_W * ppi + 'px', height: SOFA_H * ppi + 'px', left: (W - SOFA_W * ppi) / 2 + 'px', bottom: FLOOR * ppi + 'px' }} aria-hidden="true">
            <rect x="3" y="4" width="78" height="17" rx="4" fill="#5b5f66" />
            <rect x="0" y="12" width="9" height="16" rx="3" fill="#4d5157" />
            <rect x="75" y="12" width="9" height="16" rx="3" fill="#4d5157" />
            <rect x="8" y="17" width="68" height="10" rx="2.5" fill="#676b72" />
            <line x1="42" y1="17" x2="42" y2="27" stroke="#575b61" strokeWidth="0.6" />
            <rect x="8" y="27" width="2" height="5" fill="#2b2118" /><rect x="74" y="27" width="2" height="5" fill="#2b2118" />
          </svg>
          <svg className="vac-room-plant" viewBox="0 0 20 46" style=${{ width: 20 * ppi + 'px', height: 46 * ppi + 'px', left: Math.max(4, (W - SOFA_W * ppi) / 2 - 26 * ppi) + 'px', bottom: FLOOR * ppi + 'px' }} aria-hidden="true">
            <path d="M10 30C4 24 2 14 4 6C8 12 10 20 10 30ZM10 30C16 22 19 12 16 3C12 10 10 20 10 30ZM10 30C7 20 9 8 11 0C13 9 12 20 10 30Z" fill="#4f6b43" />
            <path d="M5 30H15L14 46H6Z" fill="#c9b79c" />
          </svg>
          <div className="vac-room-piece" style=${{ left: (W - g.w) / 2 + 'px', top: artBottom - g.h + 'px' }}>
            <${Piece} ev=${props.ev} config=${props.config} geom=${g} svgRef=${props.svgRef} layout=${props.layout} state=${props.state} guides=${false} />
          </div>
        </div>
        <div className="vac-room-note">Shown to scale over an 84″ sofa · piece ${Math.round(p.w * 10) / 10}″ × ${Math.round(p.h * 10) / 10}″${frame.kind !== 'none' ? ' with frame' : ''}</div>
      </div>`;
  }

  // ── Row editor ──────────────────────────────────────────────────────────────
  function RowCard(props) {
    var row = props.row, lr = props.layoutRow, i = props.index, config = props.config;
    var locked = !!row.locked;
    var weightOptions = [{ value: 'inherit', label: 'Same as chart (' + (L.WEIGHT_NAMES[L.nearestWeight(config.font, config.weight)] || '') + ')' }]
      .concat(L.findFont(config.font).weights.map(function (w) { return { value: String(w), label: (L.WEIGHT_NAMES[w] || w) + ' ' + w }; }));
    var justifying = config.align === 'justify' || config.align === 'fit';
    var bodyId = 'vac-row-body-' + row.id;
    var label = 'Row ' + (i + 1);
    return html`
      <div className=${cx('vac-rowcard', props.expanded && 'open', locked && 'locked', props.dragOver && 'drag-over', props.dragging && 'dragging')}
        data-row-card=${row.id} draggable=${props.draggable ? 'true' : 'false'}
        onDragStart=${props.onDragStart} onDragOver=${props.onDragOver} onDrop=${props.onDrop} onDragEnd=${props.onDragEnd}
        onMouseEnter=${function () { props.onFocusRow(row.id); }} onMouseLeave=${function () { props.onFocusRow(null); }}
        onFocus=${function () { props.onFocusRow(row.id); }} onBlur=${function (e) { if (!e.currentTarget.contains(e.relatedTarget)) props.onFocusRow(null); }}>
        <div className="vac-rowcard-main">
          <button type="button" className="vac-grip" aria-label=${'Move ' + label + (row.text ? ' (' + row.text + ')' : '') + '. Use the up and down arrow keys.'} title="Drag to reorder (or use the arrow keys)"
            disabled=${locked} onPointerDown=${props.onGrip} onKeyDown=${function (e) {
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); props.onMove(e.key === 'ArrowUp' ? -1 : 1, true); }
            }}><${Icon} name="grip" size=${16} /></button>
          <span className="vac-acuity" title="Acuity label">${lr ? lr.acuity : (row.acuity || '\u2014')}</span>
          <input id=${'vac-row-text-' + row.id} className=${cx('vac-input vac-row-text', config.textCase === 'upper' && 'upper')} aria-label=${label + ' text'} value=${row.text}
            placeholder="TYPE A CITY" disabled=${locked} maxLength="24" spellCheck="false"
            onChange=${function (e) { props.onChange({ text: e.target.value }, 'text-' + row.id); }} />
          <input className="vac-input vac-row-note" aria-label=${label + ' side note'} value=${row.note} placeholder="1 / 85" disabled=${locked} maxLength="14"
            onChange=${function (e) { props.onChange({ note: e.target.value }, 'note-' + row.id); }} />
          <button type="button" className=${cx('vac-icon-btn sm', locked && 'on')} aria-pressed=${locked ? 'true' : 'false'} aria-label=${(locked ? 'Unlock ' : 'Lock ') + label}
            title=${locked ? 'Unlock: follow the chart settings again' : 'Lock: keep this row exactly as it is'} disabled=${!lr && !locked} onClick=${props.onLock}>
            <${Icon} name=${locked ? 'lock' : 'unlock'} size=${15} />
          </button>
          <button type="button" className="vac-icon-btn sm vac-row-more" aria-expanded=${props.expanded ? 'true' : 'false'} aria-controls=${bodyId}
            aria-label=${(props.expanded ? 'Hide ' : 'Show ') + label + ' settings'} onClick=${props.onToggle}>
            <${Icon} name="chevron" size=${15} />
          </button>
        </div>
        ${props.expanded ? html`
          <div className="vac-rowcard-body" id=${bodyId}>
            ${locked ? html`<div className="vac-note info">Locked: this row keeps its size, spacing and position whatever you change elsewhere. Unlock it to edit.</div>` : null}
            <${SliderField} label="Size" min=${8} max=${240} step=${0.5} unit=" px" disabled=${locked}
              value=${row.size != null ? row.size : (lr ? Math.round(lr.size * 2) / 2 : 40)}
              onChange=${function (v) { props.onChange({ size: v }, 'size-' + row.id); }} onActive=${props.onAdjust}
              right=${html`<button type="button" className=${cx('vac-chip-btn', row.size == null && 'on')} aria-pressed=${row.size == null ? 'true' : 'false'} disabled=${locked}
                onClick=${function () { props.onChange({ size: null }); }} title="Follow the top and bottom row sizes">Auto</button>`}
              hint=${config.align === 'fit' && row.size == null ? 'Fit width sets this row\u2019s size to span the column.' : null} />
            <${SliderField} label="Letter spacing" min=${-10} max=${120} step=${0.5} unit=" px" disabled=${locked || justifying}
              value=${justifying && lr ? Math.round(lr.spacing * 10) / 10 : row.spacing != null ? row.spacing : config.spacing}
              onChange=${function (v) { props.onChange({ spacing: v }, 'sp-' + row.id); }} onActive=${props.onAdjust}
              right=${justifying ? null : html`<button type="button" className=${cx('vac-chip-btn', row.spacing == null && 'on')} aria-pressed=${row.spacing == null ? 'true' : 'false'} disabled=${locked}
                onClick=${function () { props.onChange({ spacing: null }); }} title="Use the chart's letter spacing">Auto</button>`}
              hint=${justifying ? 'Justify works out this row\u2019s spacing so it spans the column exactly.' : null} />
            <div className="vac-row-2">
              <div className="vac-field">
                <span className="vac-label" id=${'vac-rw-' + row.id}>Weight</span>
                <${BrandSelect} labelId=${'vac-rw-' + row.id} size="sm" disabled=${locked} value=${row.weight != null ? String(L.nearestWeight(config.font, row.weight)) : 'inherit'}
                  options=${weightOptions} onChange=${function (v) { props.onChange({ weight: v === 'inherit' ? null : Number(v) }); }} />
              </div>
              <div className="vac-field">
                <label className="vac-label" htmlFor=${'vac-ra-' + row.id}>Acuity label</label>
                <input id=${'vac-ra-' + row.id} className="vac-input" value=${row.acuity || ''} placeholder=${L.ACUITY[i + 1] || ''} disabled=${locked} maxLength="8"
                  onChange=${function (e) { props.onChange({ acuity: e.target.value || null }, 'ac-' + row.id); }} />
              </div>
            </div>
            <${Switch} label="Own color" checked=${row.color != null} disabled=${locked} onChange=${function (on) { props.onChange({ color: on ? config.ink : null }); }} />
            ${row.color != null ? html`<${ColorField} label=${label + ' color'} value=${row.color} disabled=${locked} onChange=${function (v) { props.onChange({ color: v }, 'col-' + row.id); }} />` : null}
            ${lr ? html`<div className="vac-muted vac-mono">Now: ${Math.round(lr.size * 10) / 10} px type · ${Math.round(lr.spacing * 10) / 10} px spacing${lr.shrunk ? ' · shrunk to fit' : ''}</div>` : null}
            <div className="vac-row-actions">
              <button type="button" className="vac-btn sm" disabled=${i === 0 || locked} onClick=${function () { props.onMove(-1); }}><${Icon} name="up" size=${14} />Up</button>
              <button type="button" className="vac-btn sm" disabled=${props.last || locked} onClick=${function () { props.onMove(1); }}><${Icon} name="down" size=${14} />Down</button>
              <button type="button" className="vac-btn sm" onClick=${props.onReset} title="Size, spacing, weight and color back to the chart's">Reset</button>
              <button type="button" className="vac-btn sm danger" disabled=${!props.canRemove} onClick=${props.onRemove}><${Icon} name="trash" size=${14} />Remove</button>
            </div>
          </div>` : null}
      </div>`;
  }

  function RowsEditor(props) {
    var config = props.config, lay = props.layout;
    var s1 = useState(null), open = s1[0], setOpen = s1[1];
    var s2 = useState(null), drag = s2[0], setDrag = s2[1];
    var s3 = useState(null), over = s3[0], setOver = s3[1];
    var byId = {};
    lay.rows.forEach(function (r) { byId[r.id] = r; });
    var rows = config.rows;
    function setRows(next, tag) { props.update({ rows: next }, tag); }
    function patchRow(id, patch, tag) { setRows(rows.map(function (r) { return r.id === id ? Object.assign({}, r, patch) : r; }), tag); }
    function move(idx, dir, keepFocus) {
      var j = idx + dir;
      if (j < 0 || j >= rows.length) return;
      var next = rows.slice(); var t = next[idx]; next[idx] = next[j]; next[j] = t;
      setRows(next);
      if (keepFocus) setTimeout(function () { var el = document.querySelector('[data-row-card="' + t.id + '"] .vac-grip'); if (el) el.focus(); }, 0);
    }
    function add() {
      if (rows.length >= L.MAX_ROWS) return;
      var r = L.makeRow('', '');
      setRows(rows.concat([r]));
      setTimeout(function () { var el = document.getElementById('vac-row-text-' + r.id); if (el) { el.focus(); el.scrollIntoView({ block: 'nearest' }); } }, 30);
    }
    function lock(r) {
      if (r.locked) { patchRow(r.id, { locked: null }); props.toast('Row unlocked: it follows the chart settings again.'); return; }
      var lr = byId[r.id];
      if (!lr) return;
      patchRow(r.id, { locked: { size: lr.size, spacing: lr.spacing, x: lr.inkL } });
    }
    function eyeOrder() {
      // Shortest first, the way an eye chart reads; the first row (the state) and locked rows stay put.
      var first = rows[0];
      var rest = rows.slice(1).map(function (r, i) { return { r: r, i: i }; });
      var free = rest.filter(function (x) { return !x.r.locked; }).sort(function (a, b) {
        var la = L.caseText(a.r.text, config.textCase).replace(/\s/g, '').length || 99, lb = L.caseText(b.r.text, config.textCase).replace(/\s/g, '').length || 99;
        return la - lb || a.i - b.i;
      });
      var k = 0;
      setRows([first].concat(rest.map(function (x) { return x.r.locked ? x.r : free[k++].r; })));
    }
    function shuffle() {
      var first = rows[0], rest = rows.slice(1);
      var free = rest.filter(function (r) { return !r.locked; });
      for (var i = free.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = free[i]; free[i] = free[j]; free[j] = t; }
      var k = 0;
      setRows([first].concat(rest.map(function (r) { return r.locked ? r : free[k++]; })));
    }
    return html`
      <div className="vac-rows" data-tour="rows">
        <div className="vac-rows-head">
          <div className="vac-sub-title">Rows <span className="vac-count-chip">${rows.length}</span></div>
          <div className="vac-rows-tools">
            <button type="button" className="vac-icon-btn sm" title="Eye-chart order: shortest rows first" aria-label="Sort rows shortest first" onClick=${eyeOrder}><${Icon} name="sort" size=${15} /></button>
            <button type="button" className="vac-icon-btn sm" title="Shuffle the rows" aria-label="Shuffle the rows" onClick=${shuffle}><${Icon} name="shuffle" size=${15} /></button>
            <button type="button" className="vac-icon-btn sm" title=${'Restore ' + STATES[config.stateKey].name + '\u2019s rows'} aria-label="Restore the state's rows" onClick=${props.restore}><${Icon} name="reset" size=${15} /></button>
          </div>
        </div>
        <div className="vac-rowlist" onDragLeave=${function (e) { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}>
          ${rows.map(function (r, i) {
            return html`<${RowCard} key=${r.id} row=${r} index=${i} last=${i === rows.length - 1} config=${config} layoutRow=${byId[r.id]}
              expanded=${open === r.id} onToggle=${function () { setOpen(open === r.id ? null : r.id); }}
              onChange=${function (patch, tag) { patchRow(r.id, patch, tag); }} onAdjust=${props.onAdjust}
              onMove=${function (d, f) { move(i, d, f); }} onLock=${function () { lock(r); }}
              onReset=${function () { patchRow(r.id, { size: null, spacing: null, weight: null, color: null, acuity: null, locked: null }); }}
              onRemove=${function () { setRows(rows.filter(function (x) { return x.id !== r.id; })); props.toast('Row removed.', true); }}
              canRemove=${rows.length > 1} onFocusRow=${props.onFocusRow}
              draggable=${drag === r.id} dragging=${drag === r.id} dragOver=${over === r.id && drag && drag !== r.id}
              onGrip=${function () { setDrag(r.id); }}
              onDragStart=${function (e) { if (drag !== r.id) { e.preventDefault(); return; } e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', r.id); } catch (x) {} }}
              onDragOver=${function (e) { if (!drag || r.locked) return; e.preventDefault(); if (over !== r.id) setOver(r.id); }}
              onDrop=${function (e) {
                e.preventDefault();
                if (!drag || drag === r.id || r.locked) { setDrag(null); setOver(null); return; }
                var from = -1; rows.forEach(function (x, k) { if (x.id === drag) from = k; });
                var next = rows.slice(); var moved = next.splice(from, 1)[0]; next.splice(i, 0, moved);
                setRows(next); setDrag(null); setOver(null);
              }}
              onDragEnd=${function () { setDrag(null); setOver(null); }} />`;
          })}
        </div>
        <button type="button" className="vac-btn sm dashed block" disabled=${rows.length >= L.MAX_ROWS} onClick=${add}><${Icon} name="plus" size=${14} />Add a row${rows.length >= L.MAX_ROWS ? ' (' + L.MAX_ROWS + ' max)' : ''}</button>
        <div className="vac-muted">Drag the handle or use its arrow keys to reorder. Lock a row to keep it exactly as it is. Empty rows are left out.</div>
      </div>`;
  }

  // ── Tour steps ──────────────────────────────────────────────────────────────
  var TOUR_STEPS = [
    { id: 'print', tool: 'print', title: 'Choose size, material and frame', body: 'Pick the print size, what it\u2019s printed on and a frame. The price updates as you go; options that need a person to price them say Quote.', targets: ['[data-tour="print"]', '[data-tour="tool-print"]'] },
    { id: 'state', tool: 'chart', title: 'Pick your state', body: 'Choose a state for the silhouette and its starter rows of city abbreviations. Type in the list to find a state fast.', targets: ['[data-tour="state"]'] },
    { id: 'rows', tool: 'chart', title: 'Make the rows yours', body: 'Edit any row\u2019s letters and its side note. Open a row for its own size, spacing, weight and color, lock it, or drag the handle to reorder. Add up to 12 rows.', targets: ['[data-tour="rows"]'] },
    { id: 'justify', tool: 'type', title: 'Line every row up', body: 'Justify spaces each row so its first and last letters sit exactly on the same edges; Fit width sizes the rows to the column instead. Guides show the edges while you adjust.', targets: ['[data-tour="align"]'] },
    { id: 'style', tool: 'style', title: 'Colors and style', body: 'Start from a look (classic, vintage, modern, your state\u2019s colors), then fine-tune the text, state and line colors, the background, silhouette and border.', targets: ['[data-tour="presets"]'] },
    { id: 'footer', tool: 'footer', title: 'The footer stamp', body: 'Put your name, a date or a place in the corner stamp, add a small logo, and choose where it sits.', targets: ['[data-tour="footer"]'] },
    { id: 'preview', title: 'Preview, zoom and room view', body: 'Zoom in to check the details, turn the guides on, or switch to Room to see the print to scale on a wall over a sofa.', targets: ['[data-tour="stage-tools"]'] },
    { id: 'cart', title: 'Check and add to cart', body: 'Export runs a print check for text that\u2019s too small at your size. When it looks right, add it to your cart. You can take this tour again from the Tour button.', targets: ['[data-tour="cart"]', '[data-tour="cart-m"]'] }
  ];

  // ── App ─────────────────────────────────────────────────────────────────────
  var TOOLS = [
    { key: 'print', label: 'Print', icon: 'print', title: 'Size, material & frame' },
    { key: 'chart', label: 'Chart', icon: 'rows', title: 'Chart content' },
    { key: 'type', label: 'Type', icon: 'type', title: 'Type & alignment' },
    { key: 'style', label: 'Style', icon: 'palette', title: 'Colors & style' },
    { key: 'footer', label: 'Footer', icon: 'stamp', title: 'Footer stamp' },
    { key: 'export', label: 'Export', icon: 'file', title: 'Print check & files' }
  ];
  var ALIGN_OPTIONS = [
    { value: 'left', label: 'Left', icon: 'alignLeft' },
    { value: 'center', label: 'Center', icon: 'alignCenter' },
    { value: 'right', label: 'Right', icon: 'alignRight' },
    { value: 'justify', label: 'Justify', icon: 'alignJustify' },
    { value: 'fit', label: 'Fit width', icon: 'alignFit' }
  ];
  var ALIGN_HELP = {
    left: 'Every row starts on the column\u2019s left edge (measured from the letter shapes, not the type box).',
    center: 'Every row is centred on the column.',
    right: 'Every row ends on the column\u2019s right edge.',
    justify: 'Each row\u2019s letter spacing is worked out so its first and last letters land exactly on both edges of the column.',
    fit: 'Each row is sized to span the column at your letter spacing (never bigger than the top-row size), then justified.'
  };
  function typing(el) {
    return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(range|checkbox|radio|button|color)$/.test(el.type));
  }

  function App() {
    var init = useMemo(initialDoc, []);
    var hist = useHistory(init.doc);
    var doc = hist.doc, sel = doc.sel, config = doc.config;
    var s1 = useState(init.notice), notice = s1[0], setNotice = s1[1];
    var s2 = useState({ status: 'loading', productId: null, matrix: null }), catalog = s2[0], setCatalog = s2[1];
    var s3 = useState(null), busy = s3[0], setBusy = s3[1];
    var s4 = useState(100), zoom = s4[0], setZoom = s4[1];
    var s5 = useState('print'), tool = s5[0], setTool = s5[1];
    var s6 = useState(cartCount()), count = s6[0], setCount = s6[1];
    var s7 = useState(null), flash = s7[0], setFlash = s7[1];
    var s8 = useState(false), quoteOpen = s8[0], setQuoteOpen = s8[1];
    var s9 = useState({ first: '', last: '', email: '', phone: '', company: '', notes: '' }), qf = s9[0], setQf = s9[1];
    var s10 = useState({ state: 'idle', error: '' }), qs = s10[0], setQs = s10[1];
    var s11 = useState({ w: 480, h: 640 }), box = s11[0], setBox = s11[1];
    var s12 = useState(0), fontsTick = s12[0], setFontsTick = s12[1];
    var s13 = useState(false), guidesOn = s13[0], setGuidesOn = s13[1];
    var s14 = useState(false), guideFlash = s14[0], setGuideFlash = s14[1];
    var s15 = useState(null), focusRow = s15[0], setFocusRow = s15[1];
    var s16 = useState('studio'), view = s16[0], setView = s16[1];
    var s17 = useState('warm'), roomWall = s17[0], setRoomWall = s17[1];
    var s18 = useState(null), toastMsg = s18[0], setToastMsg = s18[1];
    var s19 = useState(false), saveOpen = s19[0], setSaveOpen = s19[1];
    var s20 = useState({ open: false, index: 0 }), tour = s20[0], setTour = s20[1];
    var s21 = useState(null), logoPx = s21[0], setLogoPx = s21[1];
    var s22 = useState(function () { return document.documentElement.classList.contains('dark'); }), dark = s22[0], setDark = s22[1];
    var svgRef = useRef(null), stageRef = useRef(null), guideTimer = useRef(0), toastTimer = useRef(0);
    var measurer = useMemo(function () { return L.createMeasurer(document); }, []);

    var state = STATES[config.stateKey];
    var ev = R.evaluateSelection(sel);
    var size = ev.size, sub = ev.substrate, frame = ev.frame;
    var server = ev.mode === 'cart' && catalog.status === 'ready' ? serverQuote(catalog.matrix, ev.priceConfig) : null;
    var orderMode = ev.mode === 'quote' ? 'quote'
      : ev.mode === 'invalid' ? 'invalid'
      : server ? 'cart'
      : catalog.status === 'loading' ? 'loading' : 'product-page';
    var unit = server ? server.unit : ev.pricing ? ev.pricing.unit : null;
    var total = server ? server.total : ev.pricing ? ev.pricing.total : null;

    var layout = useMemo(function () { return L.computeLayout(config, state, size, measurer); }, [config, state, size, fontsTick]);
    var checks = useMemo(function () { return L.printCheck(layout, config, size, logoPx); }, [layout, config, size, logoPx]);
    var report = L.alignmentReport(layout);
    var problems = checks.filter(function (c) { return c.level !== 'info'; }).length;

    // ── effects ──
    useEffect(function () {
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 10000);
      fetch('/api/products/' + R.VAC_SLUG + '/pricing', ctrl ? { signal: ctrl.signal } : undefined)
        .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)); })
        .then(function (d) {
          var m = d && d.pricing;
          setCatalog(m && m.product_id ? { status: 'ready', productId: m.product_id, matrix: m } : { status: 'failed', productId: null, matrix: null });
        })
        .catch(function () { setCatalog({ status: 'failed', productId: null, matrix: null }); })
        .then(function () { clearTimeout(timer); });
    }, []);
    // Fonts: measure again once the chosen faces have loaded.
    useEffect(function () {
      var weights = [config.weight, 700, 400].concat(config.rows.map(function (r) { return r.weight; }).filter(function (w) { return w != null; }));
      var keys = [config.font];
      if (config.fracFont && config.fracFont !== 'same') keys.push(config.fracFont);
      var alive = true;
      ensureFonts(keys, weights.concat([config.fracWeight])).then(function (loaded) { if (alive && loaded) { measurer.reset(); setFontsTick(function (t) { return t + 1; }); } });
      return function () { alive = false; };
    }, [config.font, config.weight, config.fracFont, config.fracWeight, config.rows]);
    useEffect(function () {
      if (!document.fonts || !document.fonts.addEventListener) return;
      function done() { measurer.reset(); setFontsTick(function (t) { return t + 1; }); }
      document.fonts.addEventListener('loadingdone', done);
      if (document.fonts.ready) document.fonts.ready.then(done);
      return function () { document.fonts.removeEventListener('loadingdone', done); };
    }, []);
    // Keep the URL shareable and the design for next time.
    useEffect(function () {
      try {
        var p = new URLSearchParams(window.location.search);
        p.set('size', sel.size); p.set('substrate', sel.substrate); p.set('frame', sel.frame); p.set('qty', String(sel.qty)); p.set('state', config.stateKey);
        window.history.replaceState(null, '', window.location.pathname + '?' + p.toString() + (init.shared ? '' : window.location.hash));
      } catch (e) {}
    }, [sel, config.stateKey]);
    useEffect(function () {
      try { localStorage.setItem(DESIGN_KEY, JSON.stringify(keepable(config))); } catch (e) {}
    }, [config]);
    useEffect(function () {
      function onStorage(e) { if (!e || e.key === CART_KEY) setCount(cartCount()); }
      window.addEventListener('storage', onStorage);
      return function () { window.removeEventListener('storage', onStorage); };
    }, []);
    useEffect(function () {
      if (!config.footerLogoDataUrl) { setLogoPx(null); return; }
      var img = new Image();
      img.onload = function () { setLogoPx(img.naturalWidth || null); };
      img.src = config.footerLogoDataUrl;
    }, [config.footerLogoDataUrl]);
    useEffect(function () {
      if (init.shared) showToast('Opened a shared design. Your own last design is still in Save.');
      if (UI.shouldAutoStart()) { var t = setTimeout(function () { startTour(); }, 700); return function () { clearTimeout(t); }; }
    }, []);
    // Fit the piece to the stage.
    useEffect(function () {
      var el = stageRef.current;
      if (!el) return;
      function measure() {
        var cs = window.getComputedStyle(el);
        var w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        var h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 30;
        setBox({ w: Math.max(120, Math.min(w, 760)), h: Math.max(120, h) });
      }
      measure();
      if (typeof ResizeObserver !== 'undefined') {
        var ro = new ResizeObserver(measure);
        ro.observe(el);
        return function () { ro.disconnect(); };
      }
      window.addEventListener('resize', measure);
      return function () { window.removeEventListener('resize', measure); };
    }, []);

    // ── actions ──
    function showToast(text, undoable) {
      clearTimeout(toastTimer.current);
      setToastMsg({ text: text, undo: !!undoable, id: Date.now() });
      toastTimer.current = setTimeout(function () { setToastMsg(null); }, undoable ? 6000 : 4200);
    }
    function update(patch, tag) {
      hist.set(function (d) { return Object.assign({}, d, { config: Object.assign({}, d.config, patch) }); }, tag);
      setFlash(null);
    }
    function choose(patch) {
      var next = R.coerceSelection(Object.assign({}, sel, patch));
      hist.set(function (d) { return Object.assign({}, d, { sel: next.selection }); });
      setNotice(next.changed);
      setFlash(null);
    }
    function flashGuides() {
      setGuideFlash(true);
      clearTimeout(guideTimer.current);
      guideTimer.current = setTimeout(function () { setGuideFlash(false); }, 1400);
    }
    function changeState(next) {
      if (!STATES[next] || next === config.stateKey) return;
      var st = STATES[next];
      update({ stateKey: next, rows: L.defaultRows(st) });
    }
    function restoreRows() { update({ rows: L.defaultRows(state) }); showToast(state.name + '\u2019s rows are back.', true); }
    function resetDesign() {
      var fresh = L.defaultConfig(state);
      fresh.footerTitle = config.footerTitle; fresh.footerSubtitle = config.footerSubtitle; fresh.footerLogoDataUrl = config.footerLogoDataUrl;
      hist.set(function (d) { return Object.assign({}, d, { config: fresh }); });
      showToast('The design is back to the ' + state.name + ' starting point.', true);
    }
    function applyPreset(p) {
      update(presetStyle(p, config.stateKey));
      ensureFonts([p.style && p.style.font || config.font], [700]);
    }
    function handleLogoUpload(e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 4 * 1024 * 1024) { showToast('That image is over 4 MB. Please use a smaller logo file.'); return; }
      var reader = new FileReader();
      reader.onload = function (evt) { update({ footerLogoDataUrl: evt.target.result }); };
      reader.readAsDataURL(file);
      e.target.value = '';
    }
    function toggleTheme() {
      var d = document.documentElement.classList.toggle('dark');
      setDark(d);
      try { localStorage.setItem('cp-theme', d ? 'dark' : 'light'); } catch (e) {}
    }
    function setQty(v) {
      var n = Math.floor(Number(v));
      choose({ qty: isFinite(n) && n >= 1 ? Math.min(n, 999) : 1 });
    }
    function startTour() { setTour({ open: true, index: 0 }); var s = TOUR_STEPS[0]; if (s.tool) setTool(s.tool); }
    function tourGo(i) {
      var step = TOUR_STEPS[i];
      if (!step) return;
      if (step.tool) setTool(step.tool);
      if (step.id === 'preview') setView('studio');
      setTour({ open: true, index: i });
    }
    function tourClose(how, optOut) { UI.saveTourOutcome(how, optOut); setTour({ open: false, index: 0 }); }

    function fileBase() { return 'vision-art-' + state.abbr.toLowerCase() + '-' + size.key; }
    function doExport(kind) {
      var svg = svgRef.current;
      if (!svg) return;
      setBusy(kind);
      var fail = function (err) { console.warn(err); setBusy(null); showToast('Export failed: ' + (err && err.message || 'please try again') + '.'); };
      embeddedFontCss(layout, config).then(function (fonts) {
        var note = fonts.missing ? ' (a font couldn\u2019t be embedded, so it may look slightly different)' : '';
        if (kind === 'svg') {
          dl(new Blob([serialize(svg, fonts.css, size.w + 'in', size.h + 'in')], { type: 'image/svg+xml;charset=utf-8' }), fileBase() + '.svg');
          setBusy(null); showToast('SVG downloaded with its fonts embedded' + note + '.');
          return null;
        }
        if (kind === 'png') {
          var px = exportPixels(size, 300, 6000);
          return rasterize(serialize(svg, fonts.css, px.w, px.h), px.w, px.h).then(function (canvas) {
            return new Promise(function (res, rej) {
              canvas.toBlob(function (b) { if (!b) return rej(new Error('the image was too large')); dl(b, fileBase() + '.png'); res(); }, 'image/png');
            });
          }).then(function () { setBusy(null); showToast('PNG downloaded: ' + px.w + ' \xd7 ' + px.h + ' px (' + px.dpi + ' DPI at ' + sizeText(size) + ')' + note + '.'); });
        }
        var pp = exportPixels(size, 300, 5400);
        return Promise.all([loadJsPdf(), rasterize(serialize(svg, fonts.css, pp.w, pp.h), pp.w, pp.h)]).then(function (res) {
          var lib = res[0], canvas = res[1];
          var pdf = new lib.jsPDF({ orientation: size.w > size.h ? 'landscape' : 'portrait', unit: 'in', format: [size.w, size.h] });
          pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, size.w, size.h);
          pdf.save(fileBase() + '.pdf');
          setBusy(null); showToast('PDF downloaded: ' + sizeText(size) + ' at ' + pp.dpi + ' DPI' + note + '.');
        });
      }).catch(fail);
    }

    function addToCart() {
      if (orderMode !== 'cart' || !server) return;
      var cfg = ev.priceConfig;
      var design = hash(JSON.stringify(designSignature(config)));
      var lineId = catalog.productId + ':' + hash(JSON.stringify({ c: { size: cfg.size, stock: cfg.stock, addons: cfg.addons }, d: design }));
      var item = {
        product_id: catalog.productId,
        sku: R.VAC_SKU,
        name: R.VAC_PRODUCT_NAME + ' \u2014 ' + R.selectionSummary(ev),
        unit_price: server.unit,
        quantity: cfg.qty,
        image: null,
        line_id: lineId,
        config: cfg,
        summary: orderSummary(ev, config)
      };
      try {
        var cart = readCart();
        var idx = -1;
        for (var i = 0; i < cart.length; i++) if (lineKey(cart[i]) === lineId) idx = i;
        // Same chart, size, material and frame: the line is replaced (its qty is part of the price).
        if (idx >= 0) cart[idx] = item; else cart.push(item);
        localStorage.setItem(CART_KEY, JSON.stringify(cart));
      } catch (e) {
        setFlash({ kind: 'err', text: 'Your browser blocked the cart. Please allow site storage, or request a quote instead.' });
        return;
      }
      setCount(cartCount());
      setFlash({ kind: 'ok', text: 'Added to your cart: ' + cfg.qty + ' \xd7 ' + R.selectionSummary(ev) + '.' });
    }
    function onPrimary() {
      if (orderMode === 'cart') addToCart();
      else if (orderMode === 'quote') { setQs({ state: 'idle', error: '' }); setQuoteOpen(true); }
      else if (orderMode === 'product-page') window.location.href = productPageLink(sel);
    }
    function sendQuote(e) {
      e.preventDefault();
      if (!qf.first.trim() || !qf.email.trim()) { setQs({ state: 'idle', error: 'Please add your name and email so we can send the quote.' }); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(qf.email.trim())) { setQs({ state: 'idle', error: 'That email address doesn\u2019t look right.' }); return; }
      setQs({ state: 'sending', error: '' });
      fetch('/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          first_name: qf.first, last_name: qf.last, email: qf.email, phone: qf.phone, company: qf.company,
          subject: 'Quote request: ' + R.VAC_PRODUCT_NAME + ' (' + R.selectionSummary(ev) + ')',
          message: quoteMessage(ev, sel, config, qf.notes)
        })
      })
        .then(function (r) {
          if (r.ok) return setQs({ state: 'sent', error: '' });
          return r.json().catch(function () { return {}; }).then(function (d) {
            setQs({ state: 'idle', error: (d && d.error) || 'Something went wrong. Please try again, or call (480) 999-9906.' });
          });
        })
        .catch(function () { setQs({ state: 'idle', error: 'Could not send your request. Please check your connection and try again.' }); });
    }
    function setField(k) { return function (e) { var v = e.target.value; setQf(function (p) { var n = Object.assign({}, p); n[k] = v; return n; }); }; }

    // Keyboard: undo / redo, save, tool numbers.
    var keyRef = useRef(null);
    keyRef.current = { hist: hist, setTool: setTool, setSaveOpen: setSaveOpen, tourOpen: tour.open };
    useEffect(function () {
      function onKey(e) {
        var k = keyRef.current, mod = e.ctrlKey || e.metaKey, t = document.activeElement;
        if (mod && !e.altKey && (e.key === 'z' || e.key === 'Z')) {
          if (typing(t)) return;
          e.preventDefault();
          if (e.shiftKey) k.hist.redo(); else k.hist.undo();
        } else if (mod && !e.altKey && (e.key === 'y' || e.key === 'Y')) {
          if (typing(t)) return;
          e.preventDefault(); k.hist.redo();
        } else if (mod && (e.key === 's' || e.key === 'S')) {
          e.preventDefault(); k.setSaveOpen(true);
        } else if (!mod && !e.altKey && /^[1-6]$/.test(e.key) && !typing(t) && !k.tourOpen && !(t && t.closest && t.closest('[role="listbox"],[role="menu"],[role="dialog"]'))) {
          k.setTool(TOOLS[Number(e.key) - 1].key);
        }
      }
      window.addEventListener('keydown', onKey);
      return function () { window.removeEventListener('keydown', onKey); };
    }, []);

    // ── pieces of UI ──
    var geom = pieceGeometry(size, frame, box);
    var caption = sizeText(size) + ' \xb7 ' + sub.label + ' \xb7 ' + (frame.kind === 'none' ? 'no frame' : frame.label.toLowerCase().replace(' frame', '') + ' frame');
    var subtitle = sizeText(size) + ' \xb7 ' + sub.label + ' \xb7 ' + (frame.kind === 'none' ? 'No frame' : frame.label);
    var toolDef = TOOLS.filter(function (t) { return t.key === tool; })[0];
    var ctaLabel = orderMode === 'cart' ? 'Add to cart'
      : orderMode === 'quote' ? 'Request a quote'
      : orderMode === 'loading' ? 'Checking price\u2026'
      : orderMode === 'product-page' ? 'Order on the product page'
      : 'Choose a frame this material takes';
    var barCta = orderMode === 'cart' ? 'Add to cart' : orderMode === 'quote' ? 'Request a quote' : orderMode === 'loading' ? 'Checking\u2026' : orderMode === 'product-page' ? 'Order' : 'Add to cart';
    var showGuides = guidesOn || guideFlash;
    var downloadItems = [
      { key: 'png', label: 'PNG image', hint: 'High resolution, 300 DPI', icon: 'download', onSelect: function () { doExport('png'); }, disabled: !!busy },
      { key: 'pdf', label: 'PDF', hint: 'Print-ready at ' + sizeText(size), icon: 'file', onSelect: function () { doExport('pdf'); }, disabled: !!busy },
      { key: 'svg', label: 'SVG', hint: 'Vector, fonts embedded', icon: 'frame', onSelect: function () { doExport('svg'); }, disabled: !!busy }
    ];

    var sizeOptions = R.VAC_SIZES.map(function (z) {
      var a = R.sizeAvailability(sub, z);
      return { value: z.key, label: sizeText(z), keywords: z.w + 'x' + z.h + ' ' + z.label, hint: a.status === 'ok' ? money(R.printPrice(sub, z)) : 'Quote' };
    });
    var sizeAvail = R.sizeAvailability(sub, size);
    var materialCards = R.SUBSTRATES.map(function (m) {
      var a = R.sizeAvailability(m, size);
      var active = m.key === sub.key;
      return html`
        <button key=${m.key} type="button" className=${'vac-choice' + (active ? ' active' : '')} aria-pressed=${active ? 'true' : 'false'}
          data-substrate=${m.key} onClick=${function () { choose({ substrate: m.key }); }}>
          <span className="vac-choice-name"><span className="vac-tex-dot" style=${{ background: TEX_DOT[m.key] }}></span>${m.label}</span>
          <span className="vac-choice-meta">${a.status === 'ok' ? money(R.printPrice(m, size)) + ' at this size' : html`<span className="vac-chip">Quote</span> at this size`}</span>
        </button>`;
    });
    var frameCards = R.FRAMES.map(function (f) {
      var a = R.frameAvailability(sub, f, size);
      var active = f.key === frame.key;
      var off = a.status === 'unavailable';
      var meta = off ? html`<span className="vac-choice-meta why">${a.reason}</span>`
        : a.status === 'quote' ? html`<span className="vac-choice-meta"><span className="vac-chip">Quote</span></span>`
        : html`<span className="vac-choice-meta">${f.kind === 'none' ? 'Included' : '+' + money(R.framePrice(f, size)) + ' each'}</span>`;
      return html`
        <button key=${f.key} type="button" className=${'vac-choice' + (active ? ' active' : '')} aria-pressed=${active ? 'true' : 'false'}
          disabled=${off} title=${off ? a.reason : a.reason || f.description} data-frame=${f.key}
          onClick=${function () { if (!off) choose({ frame: f.key }); }}>
          <span className="vac-choice-name"><span className="vac-swatch" style=${{ background: f.kind === 'none' ? 'transparent' : 'linear-gradient(135deg,' + f.swatch[0] + ',' + f.swatch[1] + ')', borderStyle: f.kind === 'none' ? 'dashed' : 'solid' }}></span>${f.label}</span>
          ${meta}
        </button>`;
    });
    var frameAvail = R.frameAvailability(sub, frame, size);
    var stateOptions = STATE_KEYS.map(function (k) { return { value: k, label: STATES[k].name, hint: k, keywords: k }; });
    var fontOptions = L.FONTS.map(function (f) { return { value: f.key, label: f.label, group: f.cat, style: { fontFamily: L.fontStack(f.key), fontSize: '15px' }, keywords: f.cat }; });
    var font = L.findFont(config.font);
    var weightOptions = font.weights.map(function (w) { return { value: String(w), label: (L.WEIGHT_NAMES[w] || '') + ' ' + w, style: { fontFamily: L.fontStack(font.key), fontWeight: w } }; });
    var fracFontOptions = [{ value: 'same', label: 'Same as the rows (' + font.label + ')' }].concat(L.FONTS.map(function (f) { return { value: f.key, label: f.label, group: f.cat, style: { fontFamily: L.fontStack(f.key) } }; }));
    var presetKey = activePreset(config);
    var colIn = Math.round(layout.column.width * size.w / L.PAGE_W * 100) / 100;

    // Panels
    var panels = {
      print: html`
        <div className="vac-panel-body" data-tour="print">
          <div className="vac-field">
            <span className="vac-label" id="vac-size-label">Print size</span>
            <${BrandSelect} id="vac-size" labelId="vac-size-label" value=${sel.size} options=${sizeOptions} searchable=${true} searchPlaceholder="Search sizes, e.g. 24x36"
              onChange=${function (v) { choose({ size: v }); }} />
            ${sizeAvail.status !== 'ok' ? html`<div className="vac-muted">${sizeAvail.reason}.</div>` : null}
          </div>
          <div className="vac-sub">
            <div className="vac-sub-title">Material</div>
            <div className="vac-choices" role="group" aria-label="Material">${materialCards}</div>
            <div className="vac-muted" data-testid="material-description">${sub.description}</div>
          </div>
          <div className="vac-sub">
            <div className="vac-sub-title">Frame</div>
            <div className="vac-choices" role="group" aria-label="Frame">${frameCards}</div>
            <div className="vac-muted">${frameAvail.status === 'quote' ? frameAvail.reason + '.' : frame.description}</div>
          </div>
          ${notice ? html`<div className="vac-note info" role="status">${notice}</div>` : null}
          <div className="vac-sub">
            <div className="vac-sub-title">Quantity</div>
            <div className="vac-qty">
              <button type="button" aria-label="Fewer" onClick=${function () { setQty(sel.qty - 1); }}>\u2212</button>
              <input className="vac-input" type="number" min="1" max="999" aria-label="Quantity" value=${sel.qty} onChange=${function (e) { setQty(e.target.value); }} />
              <button type="button" aria-label="More" onClick=${function () { setQty(sel.qty + 1); }}>+</button>
            </div>
            <div className="vac-muted">Order 5 or more to save 8% on the prints, 10 or more to save 15%. Frames are priced per piece.</div>
          </div>
        </div>`,
      chart: html`
        <div className="vac-panel-body">
          <div className="vac-field" data-tour="state">
            <span className="vac-label" id="vac-state-label">State</span>
            <${BrandSelect} id="vac-state" labelId="vac-state-label" value=${config.stateKey} options=${stateOptions} searchable=${true} searchPlaceholder="Search states or type AZ"
              onChange=${changeState} />
            <div className="vac-muted">Changing the state brings in its silhouette and starter rows; your style stays.</div>
          </div>
          <${RowsEditor} config=${config} layout=${layout} update=${update} restore=${restoreRows} onFocusRow=${setFocusRow} onAdjust=${flashGuides} toast=${showToast} />
        </div>`,
      type: html`
        <div className="vac-panel-body">
          <div className="vac-field">
            <span className="vac-label" id="vac-font-label">Typeface</span>
            <${BrandSelect} id="vac-font" labelId="vac-font-label" value=${config.font} options=${fontOptions} searchable=${true} searchPlaceholder="Search typefaces"
              onChange=${function (v) { update({ font: v, weight: L.nearestWeight(v, config.weight) }); }} />
          </div>
          <div className="vac-row-2">
            <div className="vac-field">
              <span className="vac-label" id="vac-weight-label">Weight</span>
              <${BrandSelect} labelId="vac-weight-label" value=${String(L.nearestWeight(config.font, config.weight))} options=${weightOptions}
                onChange=${function (v) { update({ weight: Number(v) }); }} />
            </div>
            <div className="vac-field">
              <span className="vac-label">Case</span>
              <${Segmented} ariaLabel="Letter case" value=${config.textCase} onChange=${function (v) { update({ textCase: v }); }}
                options=${[{ value: 'upper', label: 'AB', title: 'Capitals' }, { value: 'asis', label: 'Ab', title: 'As typed' }, { value: 'lower', label: 'ab', title: 'Lowercase' }]} />
            </div>
          </div>
          <div className="vac-sub" data-tour="align">
            <div className="vac-sub-title">Alignment</div>
            <${Segmented} ariaLabel="Row alignment" className="vac-align" iconOnly=${true} value=${config.align} options=${ALIGN_OPTIONS}
              onChange=${function (v) { update({ align: v }); flashGuides(); }} />
            <div className="vac-align-names" aria-hidden="true">${ALIGN_OPTIONS.map(function (o) { return html`<span key=${o.value} className=${o.value === config.align ? 'on' : ''}>${o.label}</span>`; })}</div>
            <div className="vac-muted">${ALIGN_HELP[config.align]}</div>
            ${report.rows > 0 ? html`<div className=${cx('vac-readout', report.worst < 0.05 ? 'ok' : 'warn')} role="status" data-testid="align-readout">
              <${Icon} name=${report.worst < 0.05 ? 'check' : 'alert'} size=${14} />
              ${config.align === 'justify' || config.align === 'fit'
                ? (report.worst < 0.05 ? 'All ' + report.rows + ' rows span exactly ' + colIn + '\u2033 on the print, edge to edge.' : 'Rows are off the edges by up to ' + (Math.round(report.worst * 100) / 100) + ' units.')
                : (report.worst < 0.05 ? 'All ' + report.rows + ' rows are ' + (config.align === 'center' ? 'centred' : 'aligned ' + config.align) + ' exactly.' : 'Rows are off by up to ' + (Math.round(report.worst * 100) / 100) + ' units.')}
              ${layout.rows.some(function (r) { return r.locked; }) ? ' Locked rows are left as they are.' : ''}
            </div>` : null}
            <${SliderField} label="Column width" min=${120} max=${700} step=${1} unit=" px" value=${config.colWidth} onActive=${flashGuides}
              onChange=${function (v) { update({ colWidth: v }, 'colWidth'); }} hint=${config.align === 'center' ? 'Used by left, right, justify and fit.' : colIn + '\u2033 wide on the print.'} />
            <${SliderField} label="Column offset" min=${-200} max=${200} step=${1} unit=" px" value=${config.colOffset} onActive=${flashGuides}
              onChange=${function (v) { update({ colOffset: v }, 'colOffset'); }} />
            <${SliderField} label="Letter spacing" min=${-10} max=${60} step=${0.5} unit=" px" value=${config.spacing} disabled=${config.align === 'justify'} onActive=${flashGuides}
              onChange=${function (v) { update({ spacing: v }, 'spacing'); }} hint=${config.align === 'justify' ? 'Justify works out each row\u2019s spacing.' : null} />
          </div>
          <div className="vac-sub">
            <div className="vac-sub-title">Row sizes and spacing</div>
            <${SliderField} label="Top row size" min=${20} max=${240} step=${1} unit=" px" value=${config.sizeTop} onActive=${flashGuides}
              onChange=${function (v) { update({ sizeTop: v }, 'sizeTop'); }} />
            <${SliderField} label="Bottom row size" min=${8} max=${160} step=${1} unit=" px" value=${config.sizeBottom} onActive=${flashGuides}
              onChange=${function (v) { update({ sizeBottom: v }, 'sizeBottom'); }} hint="Rows in between step down evenly, like an eye chart." />
            <${SliderField} label="Gap between rows" min=${0} max=${140} step=${1} unit=" px" value=${config.rowGap} onActive=${flashGuides}
              onChange=${function (v) { update({ rowGap: v }, 'rowGap'); }} />
            <div className="vac-field">
              <span className="vac-label">Vertical layout</span>
              <${Segmented} ariaLabel="Vertical layout" value=${config.vAlign} onChange=${function (v) { update({ vAlign: v }); }}
                options=${[{ value: 'top', label: 'Top' }, { value: 'center', label: 'Center' }, { value: 'spread', label: 'Fill page' }]} />
            </div>
            <div className="vac-row-2">
              <${SliderField} label="Top margin" min=${0} max=${400} step=${1} unit=" px" value=${config.marginTop} onChange=${function (v) { update({ marginTop: v }, 'marginTop'); }} />
              <${SliderField} label="Bottom margin" min=${0} max=${300} step=${1} unit=" px" value=${config.marginBottom} onChange=${function (v) { update({ marginBottom: v }, 'marginBottom'); }} />
            </div>
          </div>
          <div className="vac-sub">
            <div className="vac-sub-title">Side numbers</div>
            <${Switch} label="Acuity fractions (left)" checked=${config.fracLeft} onChange=${function (v) { update({ fracLeft: v }); }} />
            <${Switch} label="Notes (right)" hint="Each row's side note, e.g. 10 / 86" checked=${config.fracRight} onChange=${function (v) { update({ fracRight: v }); }} />
            ${config.fracLeft || config.fracRight ? html`
              <div className="vac-field">
                <span className="vac-label" id="vac-ffont-label">Number typeface</span>
                <${BrandSelect} labelId="vac-ffont-label" value=${config.fracFont || 'same'} options=${fracFontOptions} searchable=${true} onChange=${function (v) { update({ fracFont: v }); }} />
              </div>
              <div className="vac-row-2">
                <${SliderField} label="Size" min=${6} max=${32} step=${0.5} unit=" px" value=${config.fracSize} onChange=${function (v) { update({ fracSize: v }, 'fracSize'); }} />
                <div className="vac-field">
                  <span className="vac-label" id="vac-fw-label">Weight</span>
                  <${BrandSelect} labelId="vac-fw-label" size="sm" value=${String(L.nearestWeight(config.fracFont && config.fracFont !== 'same' ? config.fracFont : config.font, config.fracWeight))}
                    options=${L.findFont(config.fracFont && config.fracFont !== 'same' ? config.fracFont : config.font).weights.map(function (w) { return { value: String(w), label: (L.WEIGHT_NAMES[w] || '') + ' ' + w }; })}
                    onChange=${function (v) { update({ fracWeight: Number(v) }); }} />
                </div>
              </div>` : null}
          </div>
        </div>`,
      style: html`
        <div className="vac-panel-body">
          <div className="vac-field" data-tour="presets">
            <div className="vac-sub-title">Looks</div>
            <div className="vac-presets" role="group" aria-label="Looks">
              ${PRESETS.map(function (p) {
                var s = presetStyle(p, config.stateKey);
                var on = presetKey === p.key;
                var bg = s.bgType === 'gradient' ? 'linear-gradient(' + (s.bgAngle || 180) + 'deg,' + s.bgColor1 + ',' + s.bgColor2 + ')' : s.bgColor1;
                return html`<button key=${p.key} type="button" className=${cx('vac-preset', on && 'active')} aria-pressed=${on ? 'true' : 'false'} onClick=${function () { applyPreset(p); }}>
                  <span className="vac-preset-art" style=${{ background: bg, borderColor: s.border === false ? 'transparent' : s.lineColor }}>
                    <svg viewBox=${state.svgViewBox} aria-hidden="true"><path d=${state.svgPath} fill=${s.silStyle === 'outline' ? 'none' : s.silColor} stroke=${s.silStyle === 'outline' ? s.silColor : 'none'} strokeWidth="14" /></svg>
                    <b style=${{ color: s.ink, fontFamily: L.fontStack(s.font || config.font), fontWeight: s.weight || config.weight }}>${state.abbr}</b>
                    <i style=${{ background: s.ink }}></i><i style=${{ background: s.ink }}></i>
                  </span>
                  <span className="vac-preset-name">${p.label}</span>
                  <span className="vac-preset-desc">${p.desc}</span>
                </button>`;
              })}
            </div>
          </div>
          <div className="vac-sub">
            <div className="vac-sub-title">Colors</div>
            <div className="vac-field"><span className="vac-label">Text</span><${ColorField} label="Text color" value=${config.ink} onChange=${function (v) { update({ ink: v }, 'ink'); }} /></div>
            <div className="vac-field"><span className="vac-label">State silhouette</span><${ColorField} label="Silhouette color" value=${config.silColor} onChange=${function (v) { update({ silColor: v }, 'silColor'); }} /></div>
            <div className="vac-field"><span className="vac-label">Lines and border</span><${ColorField} label="Line color" value=${config.lineColor} onChange=${function (v) { update({ lineColor: v }, 'lineColor'); }} /></div>
          </div>
          <div className="vac-sub">
            <div className="vac-sub-title">Background</div>
            <${Segmented} ariaLabel="Background" value=${config.bgType} onChange=${function (v) { update({ bgType: v }); }} options=${[{ value: 'solid', label: 'Solid' }, { value: 'gradient', label: 'Gradient' }]} />
            ${config.bgType === 'solid'
              ? html`<${ColorField} label="Background color" value=${config.bgColor1} onChange=${function (v) { update({ bgColor1: v }, 'bg1'); }} />`
              : html`
                <div className="vac-field"><span className="vac-label">Start</span><${ColorField} label="Gradient start" value=${config.bgColor1} onChange=${function (v) { update({ bgColor1: v }, 'bg1'); }} /></div>
                <div className="vac-field"><span className="vac-label">End</span><${ColorField} label="Gradient end" value=${config.bgColor2} onChange=${function (v) { update({ bgColor2: v }, 'bg2'); }} /></div>
                <${SliderField} label="Angle" min=${0} max=${360} step=${1} unit="\xb0" value=${config.bgAngle} onChange=${function (v) { update({ bgAngle: v }, 'bgAngle'); }} />`}
          </div>
          <div className="vac-sub">
            <div className="vac-sub-title">State silhouette</div>
            <${Switch} label="Show the state" checked=${config.silShow} onChange=${function (v) { update({ silShow: v }); }} />
            ${config.silShow ? html`
              <${Segmented} ariaLabel="Silhouette style" value=${config.silStyle} onChange=${function (v) { update({ silStyle: v }); }} options=${[{ value: 'fill', label: 'Filled' }, { value: 'outline', label: 'Outline' }]} />
              <${SliderField} label="Size" min=${40} max=${420} step=${1} unit=" px" value=${config.silSize} onChange=${function (v) { update({ silSize: v }, 'silSize'); }} />
              <div className="vac-row-2">
                <${SliderField} label="Left / right" min=${-300} max=${300} step=${1} unit=" px" value=${config.silX} onChange=${function (v) { update({ silX: v }, 'silX'); }} />
                <${SliderField} label="Up / down" min=${-80} max=${200} step=${1} unit=" px" value=${config.silY} onChange=${function (v) { update({ silY: v }, 'silY'); }} />
              </div>
              <${SliderField} label="Space below the state" min=${-60} max=${240} step=${1} unit=" px" value=${config.silGap} onChange=${function (v) { update({ silGap: v }, 'silGap'); }} />` : null}
          </div>
          <div className="vac-sub">
            <div className="vac-sub-title">Border</div>
            <${Switch} label="Border" checked=${config.border} onChange=${function (v) { update({ border: v }); }} />
            ${config.border ? html`
              <${Segmented} ariaLabel="Border style" value=${config.borderStyle} onChange=${function (v) { update({ borderStyle: v }); }} options=${[{ value: 'single', label: 'Single' }, { value: 'double', label: 'Double' }]} />
              <div className="vac-row-2">
                <${SliderField} label="Inset" min=${8} max=${140} step=${1} unit=" px" value=${config.borderInset} onChange=${function (v) { update({ borderInset: v }, 'borderInset'); }} />
                <${SliderField} label="Weight" min=${0.25} max=${6} step=${0.25} unit=" px" value=${config.borderWidth} onChange=${function (v) { update({ borderWidth: v }, 'borderWidth'); }} />
              </div>` : null}
          </div>
        </div>`,
      footer: html`
        <div className="vac-panel-body" data-tour="footer">
          <${Switch} label="Footer stamp" checked=${config.footShow} onChange=${function (v) { update({ footShow: v }); }} />
          ${config.footShow ? html`
            <div className="vac-field">
              <label className="vac-label" htmlFor="vac-ft">Title</label>
              <input id="vac-ft" className="vac-input" value=${config.footerTitle} maxLength="40" onChange=${function (e) { update({ footerTitle: e.target.value }, 'ft'); }} />
            </div>
            <div className="vac-field">
              <label className="vac-label" htmlFor="vac-fs">Subtitle</label>
              <input id="vac-fs" className="vac-input" value=${config.footerSubtitle} maxLength="60" onChange=${function (e) { update({ footerSubtitle: e.target.value }, 'fs'); }} />
              <div className="vac-quick">
                ${[new Date().getFullYear() + ' // ' + (visibleRows(config)[1] ? L.caseText(visibleRows(config)[1].text, 'upper') : state.abbr) + ', ' + state.abbr, 'EST. ' + new Date().getFullYear(), state.name.toUpperCase() + ' // USA'].map(function (t) {
                  return html`<button key=${t} type="button" className="vac-chip-btn" onClick=${function () { update({ footerSubtitle: t }); }}>${t}</button>`;
                })}
              </div>
            </div>
            <div className="vac-field">
              <span className="vac-label">Logo</span>
              ${config.footerLogoDataUrl
                ? html`<div className="vac-logo-row">
                    <img src=${config.footerLogoDataUrl} alt="Logo preview" />
                    <button type="button" className="vac-btn sm" onClick=${function () { update({ footerLogoDataUrl: null }); }}>Remove</button>
                  </div>`
                : html`<label className="vac-btn dashed vac-upload">
                    <${Icon} name="plus" size=${14} /> Upload a logo image
                    <input type="file" accept="image/*" onChange=${handleLogoUpload} />
                  </label>`}
              <div className="vac-muted">PNG, JPG or SVG. It sits beside the title.</div>
            </div>
            <div className="vac-field">
              <span className="vac-label">Position</span>
              <${Segmented} ariaLabel="Footer position" value=${config.footAlign} onChange=${function (v) { update({ footAlign: v }); }}
                options=${[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }]} />
            </div>
            <${SliderField} label="Stamp size" min=${0.6} max=${2.2} step=${0.05} unit="\xd7" value=${config.footScale} onChange=${function (v) { update({ footScale: v }, 'footScale'); }} />
            <${Switch} label="Box outline" checked=${config.footBox !== false} onChange=${function (v) { update({ footBox: v }); }} />` : html`<div className="vac-muted">No stamp on this chart.</div>`}
        </div>`,
      export: html`
        <div className="vac-panel-body">
          <div className="vac-field">
            <div className="vac-sub-title">Print check</div>
            <ul className="vac-checks" data-testid="print-check">
              ${checks.length ? checks.map(function (c, i) {
                return html`<li key=${i} className=${'lvl-' + c.level}><${Icon} name=${c.level === 'info' ? 'info' : 'alert'} size=${15} /><span>${c.text}</span></li>`;
              }) : html`<li className="lvl-ok"><${Icon} name="check" size=${15} /><span>Looks good: every row, number and the stamp are big enough to read at ${sizeText(size)}, and the colors have good contrast.</span></li>`}
            </ul>
          </div>
          <div className="vac-sub">
            <div className="vac-sub-title">Download your file <small>free</small></div>
            <div className="vac-row-exports">
              ${downloadItems.map(function (d) {
                return html`<button key=${d.key} type="button" className="vac-btn sm" disabled=${!!busy} onClick=${d.onSelect}>${busy === d.key ? 'Working\u2026' : d.key.toUpperCase()}</button>`;
              })}
            </div>
            <div className="vac-muted">PNG and PDF are 300 DPI at ${sizeText(size)} (capped for very large prints); the page is the full print, edge to edge. The files are drawn from the same layout as the preview, with the fonts embedded.</div>
          </div>
          <div className="vac-sub">
            <div className="vac-sub-title">Share or keep it</div>
            <button type="button" className="vac-btn sm block" onClick=${function () { setSaveOpen(true); }}><${Icon} name="save" size=${14} />Save or share this design</button>
          </div>
        </div>`
    };

    var priceChip = orderMode === 'quote' ? null : unit != null ? money(total) : null;

    return html`
      <div className="vac-grid">
        <header className="vac-bar">
          <a className="vac-bar-btn icon" href=${productPageLink(sel)} aria-label="Close the builder and go to the product page" title="Close">
            <${Icon} name="x" size=${18} />
          </a>
          <div className="vac-bar-title">
            <h1>Vision Art Chart</h1>
            <p data-testid="bar-subtitle">${subtitle}</p>
          </div>
          <span className="vac-bar-div" aria-hidden="true"></span>
          <button type="button" className="vac-bar-btn icon" onClick=${hist.undo} disabled=${!hist.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><${Icon} name="undo" size=${16} /></button>
          <button type="button" className="vac-bar-btn icon" onClick=${hist.redo} disabled=${!hist.canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><${Icon} name="redo" size=${16} /></button>
          <div className="vac-bar-desk">
            <button type="button" className="vac-bar-btn" onClick=${resetDesign} title="Put the chart design back to the state's starting point"><${Icon} name="reset" size=${16} />Reset</button>
            <${Menu} className="vac-bar-btn" ariaLabel="Download" title="Download a print file" label=${html`<${Icon} name="download" size=${16} />${busy ? 'Working\u2026' : 'Download'}<${Icon} name="chevron" size=${14} />`}
              items=${downloadItems} />
          </div>
          <div className="vac-bar-right">
            <button type="button" className="vac-bar-btn icon vac-hide-sm" onClick=${toggleTheme} aria-label=${dark ? 'Switch to light mode' : 'Switch to dark mode'} title="Light / dark mode">
              <${Icon} name=${dark ? 'sun' : 'moon'} size=${16} />
            </button>
            <a className="vac-bar-btn icon vac-hide-sm vac-cart-link" href="/cart" aria-label=${'Cart, ' + count + ' item' + (count === 1 ? '' : 's')} title="Your cart">
              <${Icon} name="cart" size=${16} />
              ${count > 0 ? html`<span className="vac-count" data-testid="cart-count">${count}</span>` : null}
            </a>
            <button type="button" className="vac-bar-btn vac-tour-btn" data-tour-restart="" onClick=${startTour} aria-label="Take the tour" title="Take the tour">
              <${Icon} name="help" size=${16} /><span className="vac-xl">Tour</span>
            </button>
            <${Menu} className="vac-bar-btn icon vac-more" ariaLabel="More actions" align="end" label=${html`<${Icon} name="more" size=${18} />`}
              items=${[
                { key: 'reset', label: 'Reset design', icon: 'reset', onSelect: resetDesign },
                { key: 'sep1', separator: true },
                { key: 'h', heading: true, label: 'Download' }
              ].concat(downloadItems).concat([
                { key: 'sep2', separator: true },
                { key: 'theme', label: dark ? 'Light mode' : 'Dark mode', icon: dark ? 'sun' : 'moon', onSelect: toggleTheme },
                { key: 'cart', label: 'View cart' + (count ? ' (' + count + ')' : ''), icon: 'cart', onSelect: function () { window.location.href = '/cart'; } }
              ])} />
            <button type="button" className="vac-bar-btn outline" onClick=${function () { setSaveOpen(true); }} title="Save or share this design (Ctrl+S)">
              <${Icon} name="save" size=${16} /><span className="vac-hide-sm">Save</span><span className="vac-sr vac-show-sm">Save design</span>
            </button>
            <button type="button" className=${cx('vac-bar-cta', orderMode === 'quote' && 'quote')} data-tour="cart" data-testid="bar-cta" onClick=${onPrimary}
              disabled=${orderMode === 'loading' || orderMode === 'invalid'}>
              <${Icon} name=${orderMode === 'quote' ? 'file' : 'cart'} size=${15} />
              ${barCta}
              ${priceChip ? html`<span className="vac-bar-price">${priceChip}</span>` : null}
            </button>
          </div>
        </header>

        <nav className="vac-rail" aria-label="Builder tools">
          ${TOOLS.map(function (t, i) {
            var on = tool === t.key;
            return html`<button key=${t.key} type="button" className=${cx('vac-rail-btn', on && 'active')} aria-pressed=${on ? 'true' : 'false'}
              data-tour=${'tool-' + t.key} title=${t.title + ' (' + (i + 1) + ')'} onClick=${function () { setTool(t.key); }}>
              <${Icon} name=${t.icon} size=${19} />${t.label}
              ${t.key === 'export' && problems ? html`<span className="vac-rail-dot" aria-label=${problems + ' print check notes'}>${problems}</span>` : null}
            </button>`;
          })}
        </nav>

        <aside className="vac-controls" aria-label=${toolDef.title}>
          <header className="vac-panel-head">
            <h2>${toolDef.title}</h2>
            <span>${tool === 'chart' ? state.name : tool === 'print' ? sizeText(size) : tool === 'type' ? font.label : tool === 'export' ? (problems ? problems + ' to check' : 'Ready to print') : ''}</span>
          </header>
          <div className="vac-scroll" key=${tool}>
            ${panels[tool]}
          </div>

          <div className="vac-order" data-testid="order-bar" data-mode=${orderMode}>
            ${flash ? html`<div className=${'vac-note ' + flash.kind} role="status">${flash.text}${flash.kind === 'ok' ? html` <a href="/cart">View cart</a> \xb7 <a href="/checkout">Checkout</a>` : null}</div>` : null}
            ${orderMode === 'quote' ? html`<div className="vac-note" data-testid="quote-reason">${ev.reasons.join('. ')}. We\u2019ll price it by hand, usually within one business day.</div>` : null}
            ${orderMode === 'product-page' ? html`<div className="vac-note info">Online checkout for this option isn\u2019t set up yet. Continue on the product page, or request a quote.</div>` : null}
            <div className="vac-order-top">
              <div className="vac-order-sum"><b>${sizeText(size)} \xb7 ${sub.label}</b><br />${frame.kind === 'none' ? 'No frame' : frame.label}${sel.qty > 1 ? ' \xb7 qty ' + sel.qty : ''}${ev.pricing && ev.pricing.discountPct && orderMode !== 'quote' ? ' \xb7 ' + ev.pricing.discountPct + '% off prints' : ''}</div>
              <div className="vac-price" data-testid="price">
                ${orderMode === 'quote' ? html`Quote<small>priced by hand</small>`
                  : unit != null ? html`${money(total)}<small>${sel.qty > 1 ? money(unit) + ' each' : 'each'}</small>` : '\u2014'}
              </div>
            </div>
            <button type="button" className=${'vac-btn block ' + (orderMode === 'quote' ? 'quote' : 'primary')} data-testid="cta" data-tour="cart-m" disabled=${orderMode === 'loading' || orderMode === 'invalid'} onClick=${onPrimary}>
              ${orderMode === 'cart' ? html`<${Icon} name="cart" size=${16} />` : null}
              ${ctaLabel}
            </button>
            <div className="vac-order-links">
              <a href=${productPageLink(sel)}>Product details</a>
              ${orderMode !== 'quote' ? html`<a href="#" onClick=${function (e) { e.preventDefault(); setQs({ state: 'idle', error: '' }); setQuoteOpen(true); }}>Need something custom? Request a quote</a>` : html`<a href="tel:+14809999906">Questions? (480) 999-9906</a>`}
            </div>
          </div>
        </aside>

        <main className="vac-stage" ref=${stageRef} aria-label="Preview">
          ${view === 'studio' ? html`
            <div className="vac-preview" style=${{ transform: 'scale(' + (zoom / 100) + ')' }}>
              <${Piece} ev=${ev} config=${config} geom=${geom} svgRef=${svgRef} layout=${layout} state=${state} showGuides=${showGuides} focusRow=${focusRow} />
              <div className="vac-caption" data-testid="preview-caption">${caption}</div>
            </div>` : html`<${RoomScene} ev=${ev} config=${config} layout=${layout} state=${state} svgRef=${svgRef} box=${box} wall=${roomWall} />`}
          <div className="vac-stage-tools" data-tour="stage-tools">
            <${Segmented} ariaLabel="Preview" className="vac-view" value=${view} onChange=${setView}
              options=${[{ value: 'studio', label: 'Studio', icon: 'frame' }, { value: 'room', label: 'Room', icon: 'room' }]} />
            ${view === 'studio' ? html`
              <button type="button" className=${cx('vac-tool-btn', guidesOn && 'on')} aria-pressed=${guidesOn ? 'true' : 'false'} onClick=${function () { setGuidesOn(!guidesOn); }} title="Show alignment guides">
                <${Icon} name="guides" size=${16} /><span>Guides</span>
              </button>
              <div className="vac-zoom" role="group" aria-label="Preview zoom">
                <button type="button" onClick=${function () { setZoom(Math.max(50, zoom - 10)); }} aria-label="Zoom out"><${Icon} name="zoomOut" size=${15} /></button>
                <input type="range" min="50" max="200" step="5" value=${zoom} onChange=${function (e) { setZoom(Number(e.target.value)); }} aria-label="Zoom" aria-valuetext=${zoom + '%'} />
                <button type="button" onClick=${function () { setZoom(Math.min(200, zoom + 10)); }} aria-label="Zoom in"><${Icon} name="zoomIn" size=${15} /></button>
                <button type="button" className="vac-zoom-val" onClick=${function () { setZoom(100); }} title="Back to 100%">${zoom}%</button>
              </div>` : html`
              <div className="vac-walls" role="radiogroup" aria-label="Wall color">
                ${ROOM_WALLS.map(function (w) {
                  return html`<button key=${w.key} type="button" role="radio" aria-checked=${roomWall === w.key ? 'true' : 'false'} aria-label=${w.label} title=${w.label}
                    className=${cx('vac-wall-swatch', roomWall === w.key && 'on')} style=${{ background: w.wall }} onClick=${function () { setRoomWall(w.key); }}></button>`;
                })}
              </div>`}
          </div>
          ${problems ? html`<button type="button" className="vac-check-chip" onClick=${function () { setTool('export'); }}><${Icon} name="alert" size=${14} />Print check: ${problems} to look at</button>` : null}
        </main>

        ${toastMsg ? html`<div key=${toastMsg.id} className="vac-toast" role="status">
          <span>${toastMsg.text}</span>
          ${toastMsg.undo ? html`<button type="button" onClick=${function () { hist.undo(); setToastMsg(null); }}>Undo</button>` : null}
          <button type="button" className="x" aria-label="Dismiss" onClick=${function () { setToastMsg(null); }}><${Icon} name="x" size=${14} /></button>
        </div>` : null}

        ${saveOpen ? html`<${SaveSheet} config=${config} sel=${sel} state=${state} size=${size} onClose=${function () { setSaveOpen(false); }}
          onLoad=${function (d) { hist.set(function (cur) { return { sel: R.coerceSelection(d.sel || cur.sel).selection, config: d.config }; }); setSaveOpen(false); showToast('Opened \u201c' + d.name + '\u201d.', true); }}
          toast=${showToast} />` : null}

        ${quoteOpen ? html`
          <div className="vac-sheet-bg" onClick=${function (e) { if (e.target === e.currentTarget) setQuoteOpen(false); }}>
            <form className="vac-sheet" role="dialog" aria-modal="true" aria-label="Request a quote" onSubmit=${sendQuote}
              onKeyDown=${function (e) { if (e.key === 'Escape') setQuoteOpen(false); }}>
              <div className="vac-sheet-head">
                <div>
                  <h2>Request a quote</h2>
                  <div className="vac-muted">${sizeText(size)} \xb7 ${sub.label} \xb7 ${frame.label} \xb7 qty ${sel.qty}. Your chart design comes with the request.</div>
                </div>
                <button type="button" className="vac-icon-btn" aria-label="Close" onClick=${function () { setQuoteOpen(false); }}><${Icon} name="x" size=${18} /></button>
              </div>
              ${qs.state === 'sent'
                ? html`<div className="vac-note ok" role="status">Thanks, your quote request is in. We\u2019ll email ${qf.email.trim()} a quote and a proof, usually within one business day.</div>
                    <button type="button" className="vac-btn block primary" onClick=${function () { setQuoteOpen(false); }}>Back to the builder</button>`
                : html`
                  ${ev.reasons.length ? html`<div className="vac-note">${ev.reasons.join('. ')}.</div>` : null}
                  <div className="vac-row-2">
                    <div className="vac-field"><label className="vac-label" htmlFor="q-first">First name *</label><input id="q-first" className="vac-input" autoComplete="given-name" value=${qf.first} onChange=${setField('first')} /></div>
                    <div className="vac-field"><label className="vac-label" htmlFor="q-last">Last name</label><input id="q-last" className="vac-input" autoComplete="family-name" value=${qf.last} onChange=${setField('last')} /></div>
                  </div>
                  <div className="vac-row-2">
                    <div className="vac-field"><label className="vac-label" htmlFor="q-email">Email *</label><input id="q-email" type="email" className="vac-input" autoComplete="email" value=${qf.email} onChange=${setField('email')} /></div>
                    <div className="vac-field"><label className="vac-label" htmlFor="q-phone">Phone</label><input id="q-phone" type="tel" className="vac-input" autoComplete="tel" value=${qf.phone} onChange=${setField('phone')} /></div>
                  </div>
                  <div className="vac-field"><label className="vac-label" htmlFor="q-company">Practice or business</label><input id="q-company" className="vac-input" autoComplete="organization" value=${qf.company} onChange=${setField('company')} /></div>
                  <div className="vac-field"><label className="vac-label" htmlFor="q-notes">Anything else?</label><textarea id="q-notes" className="vac-input" placeholder="Frame style you have in mind, the wall it's going on, a deadline…" value=${qf.notes} onChange=${setField('notes')}></textarea></div>
                  ${qs.error ? html`<div className="vac-note err" role="alert">${qs.error}</div>` : null}
                  <button type="submit" className="vac-btn block quote" disabled=${qs.state === 'sending'}>${qs.state === 'sending' ? 'Sending\u2026' : 'Send my quote request'}</button>`}
            </form>
          </div>` : null}

        ${tour.open ? html`<${UI.Tour} steps=${TOUR_STEPS} index=${tour.index}
          onNext=${function () { tourGo(tour.index + 1); }} onBack=${function () { tourGo(Math.max(0, tour.index - 1)); }} onClose=${tourClose} />` : null}
      </div>`;
  }

  // ── Save / share sheet ──────────────────────────────────────────────────────
  function SaveSheet(props) {
    var s1 = useState(readSavedList()), list = s1[0], setList = s1[1];
    var s2 = useState(props.state.abbr + ' chart \u2014 ' + props.size.w + '\xd7' + props.size.h), name = s2[0], setName = s2[1];
    var s3 = useState(''), copied = s3[0], setCopied = s3[1];
    var inputRef = useRef(null);
    useEffect(function () { if (inputRef.current) inputRef.current.select(); }, []);
    function save(e) {
      e.preventDefault();
      var n = name.trim() || 'My chart';
      var entry = { id: 'd' + Date.now().toString(36), name: n.slice(0, 60), savedAt: new Date().toISOString(), config: keepable(props.config), sel: props.sel };
      var next = [entry].concat(list.filter(function (d) { return d.name !== entry.name; }));
      if (writeSavedList(next)) { setList(next); props.toast('Saved \u201c' + entry.name + '\u201d in this browser.'); }
      else props.toast('Your browser blocked saving. Use the share link instead.');
    }
    function remove(id) { var next = list.filter(function (d) { return d.id !== id; }); writeSavedList(next); setList(next); }
    function copy() {
      var link = shareLink(props.sel, props.config);
      var done = function () { setCopied(link); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, done); else done();
    }
    return html`
      <div className="vac-sheet-bg" onClick=${function (e) { if (e.target === e.currentTarget) props.onClose(); }}>
        <div className="vac-sheet" role="dialog" aria-modal="true" aria-labelledby="vac-save-title" onKeyDown=${function (e) { if (e.key === 'Escape') props.onClose(); }}>
          <div className="vac-sheet-head">
            <div><h2 id="vac-save-title">Save or share</h2><div className="vac-muted">Designs are kept in this browser. The share link opens this exact chart anywhere.</div></div>
            <button type="button" className="vac-icon-btn" aria-label="Close" onClick=${props.onClose}><${Icon} name="x" size=${18} /></button>
          </div>
          <form className="vac-save-row" onSubmit=${save}>
            <label className="vac-sr" htmlFor="vac-save-name">Design name</label>
            <input ref=${inputRef} id="vac-save-name" className="vac-input" value=${name} maxLength="60" onChange=${function (e) { setName(e.target.value); }} />
            <button type="submit" className="vac-btn primary"><${Icon} name="save" size=${15} />Save</button>
          </form>
          <div className="vac-field">
            <button type="button" className="vac-btn sm" onClick=${copy}><${Icon} name="link" size=${14} />Copy share link</button>
            ${copied ? html`<input className="vac-input vac-mono" readOnly value=${copied} aria-label="Share link" onFocus=${function (e) { e.target.select(); }} />` : null}
            ${copied ? html`<div className="vac-muted" role="status">Link copied.${props.config.footerLogoDataUrl ? ' The logo isn\u2019t in the link; it stays in your saved design.' : ''}</div>` : null}
          </div>
          <div className="vac-sub">
            <div className="vac-sub-title">Saved designs</div>
            ${list.length ? html`<ul className="vac-saved">
              ${list.map(function (d) {
                var st = STATES[d.config && d.config.stateKey];
                return html`<li key=${d.id}>
                  <span><b>${d.name}</b><small>${st ? st.name : ''} \xb7 ${new Date(d.savedAt).toLocaleDateString()}</small></span>
                  <button type="button" className="vac-btn sm" onClick=${function () { var c = L.normalizeConfig(d.config, STATES); if (c) props.onLoad({ name: d.name, config: c, sel: d.sel }); }}>Open</button>
                  <button type="button" className="vac-icon-btn sm" aria-label=${'Delete ' + d.name} onClick=${function () { remove(d.id); }}><${Icon} name="trash" size=${14} /></button>
                </li>`;
              })}
            </ul>` : html`<div className="vac-muted">Nothing saved yet.</div>`}
          </div>
        </div>
      </div>`;
  }

  // ── Mount ───────────────────────────────────────────────────────────────────
  try {
    var root = ReactDOM.createRoot(document.getElementById('vac-app'));
    root.render(html`<${App} />`);
  } catch (err) {
    bootError('The builder hit an error while starting.');
    console.error(err);
  }
})();
