// Vision Art Chart: sizes, materials, frames, their rules and retail prices,
// for the builder (public/vision-art-chart.html).
//
// Browser copy of lib/products/vision-art-chart.ts, which is the source of
// truth. lib/products/vision-art-chart.test.ts loads this file and checks it
// gives the same answer as the TypeScript module for every size × material ×
// frame × quantity tier, so change both together.
(function (root) {
  'use strict';

  function mkSize(w, h) { return { key: w + 'x' + h, w: w, h: h, label: w + '" x ' + h + '"' }; }

  var VAC_SIZES = [
    [8, 10], [11, 14], [11, 17], [12, 18], [16, 16], [16, 20], [16, 24], [18, 24],
    [24, 24], [20, 30], [24, 36], [24, 46], [30, 40], [36, 36], [24, 60], [36, 46],
    [36, 48], [24, 72], [46, 46], [36, 60], [36, 72], [46, 60], [46, 72], [60, 60],
    [60, 72], [72, 72]
  ].map(function (p) { return mkSize(p[0], p[1]); });

  var DEFAULT_SIZE = '18x24';
  var STANDARD = ['none', 'black', 'white', 'natural-wood', 'walnut', 'custom'];

  var SUBSTRATES = [
    { key: 'paper', label: 'Premium Paper', stock: 'Premium Poster Paper (Matte or Luster)',
      description: 'Heavyweight archival poster paper in a matte or luster finish. The classic choice; frame it or hang it as is.',
      limits: { minShort: 8, maxShort: 60, maxLong: 120 }, base: 25, rate: 9, frames: STANDARD,
      noFrameReason: 'Float frames are made for canvas' },
    { key: 'canvas', label: 'Canvas', stock: 'Canvas Gallery Wrap (1.5" Stretcher Bars)',
      description: 'Artist canvas stretched over 1.5" bars with the image wrapping the sides. Hangs without a frame.',
      limits: { minShort: 8, maxShort: 54, maxLong: 96 }, base: 45, rate: 14, frames: ['none', 'float', 'custom'],
      noFrameReason: 'Canvas uses a float frame, not a standard frame' },
    { key: 'metal', label: 'Metal', stock: 'Aluminum Metal Print (HD Dye-Sub or Direct Print)',
      description: 'Aluminum panel with the image infused (HD dye-sub) or printed directly. Vivid, scratch resistant, ships with a float mount.',
      limits: { minShort: 8, maxShort: 40, maxLong: 60 }, base: 45, rate: 22, frames: ['none', 'float', 'custom'], quoteFrames: ['float'],
      noFrameReason: "Metal can't take a standard frame" },
    { key: 'styrene', label: 'Styrene', stock: 'Styrene Board (0.03" Rigid Plastic)',
      description: 'Thin, smooth, rigid plastic sheet. Lies flat in a frame and costs less than a mounted board.',
      limits: { minShort: 8, maxShort: 48, maxLong: 96 }, base: 20, rate: 8, frames: STANDARD,
      noFrameReason: 'Float frames are made for canvas' },
    { key: 'coroplast', label: 'Coroplast', stock: 'Coroplast (4mm Corrugated Plastic)',
      description: 'The weatherproof corrugated plastic used for yard signs. Light and tough; made unframed.',
      limits: { minShort: 12, maxShort: 24, maxLong: 36 }, base: 15, rate: 6, frames: ['none'],
      noFrameReason: "Coroplast can't be framed" },
    { key: 'foam-board', label: 'Foam Board', stock: 'Foam Board (3/16" Mounted)',
      description: 'Print mounted on a light 3/16" foam core board. Stands on an easel or goes straight into a frame.',
      limits: { minShort: 8, maxShort: 48, maxLong: 96 }, base: 20, rate: 9, frames: STANDARD,
      noFrameReason: 'Float frames are made for canvas' },
    { key: 'acrylic', label: 'Acrylic', stock: 'Acrylic (1/4" Face-Mounted)',
      description: 'Print face-mounted behind 1/4" clear acrylic for a glossy, gallery look. Hangs on standoffs; made unframed.',
      limits: { minShort: 8, maxShort: 48, maxLong: 72 }, base: 55, rate: 28, frames: ['none'],
      noFrameReason: "Acrylic can't be framed" },
    { key: 'vinyl-banner', label: 'Vinyl Banner', stock: 'Vinyl Banner (13 oz, Hemmed & Grommeted)',
      description: 'Flexible 13 oz vinyl with hemmed edges and grommets. For big walls, events and outdoor use; not framed.',
      limits: { minShort: 12, maxShort: 120, maxLong: 600 }, base: 15, rate: 5, frames: ['none'],
      noFrameReason: "Vinyl banners can't be framed" }
  ];
  var DEFAULT_SUBSTRATE = 'paper';

  var FRAMES = [
    { key: 'none', label: 'No Frame', description: 'Ships ready to frame or hang as is.', kind: 'none', addonKey: null, base: 0, perFt: 0, limits: null, swatch: ['#ffffff', '#e4e4e7'] },
    { key: 'black', label: 'Black', description: 'Satin black wood moulding with clear acrylic glazing, wired to hang.', kind: 'standard', addonKey: 'frame-black', base: 20, perFt: 5, limits: { maxShort: 40, maxLong: 60 }, swatch: ['#3f3f46', '#09090b'] },
    { key: 'white', label: 'White', description: 'Satin white wood moulding with clear acrylic glazing, wired to hang.', kind: 'standard', addonKey: 'frame-white', base: 20, perFt: 5, limits: { maxShort: 40, maxLong: 60 }, swatch: ['#ffffff', '#d9d9d4'] },
    { key: 'natural-wood', label: 'Natural Wood', description: 'Light oak-tone solid wood moulding with clear acrylic glazing.', kind: 'standard', addonKey: 'frame-natural-wood', base: 25, perFt: 6.5, limits: { maxShort: 40, maxLong: 60 }, swatch: ['#e8d2a4', '#b8915a'] },
    { key: 'walnut', label: 'Walnut', description: 'Dark walnut solid wood moulding with clear acrylic glazing.', kind: 'standard', addonKey: 'frame-walnut', base: 30, perFt: 7.5, limits: { maxShort: 40, maxLong: 60 }, swatch: ['#8b6f47', '#3f2d17'] },
    { key: 'float', label: 'Float Frame', description: 'A slim frame with a gap around the edge so the canvas appears to float.', kind: 'float', addonKey: 'frame-float', base: 30, perFt: 7, limits: { maxShort: 48, maxLong: 72 }, swatch: ['#27272a', '#09090b'] },
    { key: 'custom', label: 'Custom Frame', description: 'Any moulding, mat, shadow box or size. Our framing team prices it by hand.', kind: 'custom', addonKey: null, base: 0, perFt: 0, limits: null, swatch: ['#c8a24a', '#7a5a17'] }
  ];
  var DEFAULT_FRAME = 'none';

  var QTY_TIERS = [
    { from: 1, to: 4, pct: 0 },
    { from: 5, to: 9, pct: 8 },
    { from: 10, to: null, pct: 15 }
  ];

  function shortSide(s) { return Math.min(s.w, s.h); }
  function longSide(s) { return Math.max(s.w, s.h); }
  function sqFt(s) { return (s.w * s.h) / 144; }
  function perimeterFt(s) { return (2 * (s.w + s.h)) / 12; }
  function fmtSize(a, b) { return a + '×' + b; }
  function cents(n) { return Math.round(n * 100) / 100; }
  function charm(n) { return cents(Math.max(1, Math.round(n)) - 0.01); }

  function findSize(raw) {
    if (!raw) return null;
    var m = /(\d+(?:\.\d+)?)\D+?(\d+(?:\.\d+)?)/.exec(String(raw));
    if (!m) return null;
    var a = Number(m[1]), b = Number(m[2]);
    for (var i = 0; i < VAC_SIZES.length; i++) {
      var s = VAC_SIZES[i];
      if ((s.w === a && s.h === b) || (s.w === b && s.h === a)) return s;
    }
    return null;
  }
  function findIn(list, key) {
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }
  function findSubstrate(key) { return findIn(SUBSTRATES, key); }
  function findFrame(key) { return findIn(FRAMES, key); }

  var ALIASES = {
    poster: 'paper', 'premium-paper': 'paper', matte: 'paper', luster: 'paper', lustre: 'paper',
    'gallery-wrap': 'canvas', aluminum: 'metal', aluminium: 'metal', 'metal-print': 'metal',
    'corrugated-plastic': 'coroplast', coro: 'coroplast', foam: 'foam-board', foamboard: 'foam-board', 'foam-core': 'foam-board',
    vinyl: 'vinyl-banner', banner: 'vinyl-banner',
    'no-frame': 'none', unframed: 'none', natural: 'natural-wood', wood: 'natural-wood', oak: 'natural-wood', maple: 'natural-wood',
    'float-frame': 'float'
  };
  function normKey(raw) {
    var k = String(raw == null ? '' : raw).trim().toLowerCase().replace(/[\s_]+/g, '-');
    return Object.prototype.hasOwnProperty.call(ALIASES, k) ? ALIASES[k] : k;
  }

  function selectionFromParams(params) {
    var out = {};
    var size = findSize(params.get('size'));
    if (size) out.size = size.key;
    var raw = params.get('substrate');
    if (raw == null) raw = params.get('material');
    if (raw == null) raw = params.get('stock');
    var sub = findSubstrate(normKey(raw));
    if (sub) out.substrate = sub.key;
    var frame = findFrame(normKey(params.get('frame')));
    if (frame) out.frame = frame.key;
    var q = params.get('qty');
    if (q == null) q = params.get('quantity');
    var qty = Math.floor(Number(q));
    if (isFinite(qty) && qty >= 1) out.qty = Math.min(qty, 999);
    return out;
  }

  var OK = { status: 'ok', reason: null };

  function sizeAvailability(substrate, size) {
    var l = substrate.limits, sh = shortSide(size), lg = longSide(size);
    if (sh < l.minShort) return { status: 'quote', reason: substrate.label + ' starts at ' + l.minShort + '" on the short side; smaller is quoted' };
    if (sh > l.maxShort || lg > l.maxLong) return { status: 'quote', reason: substrate.label + ' is made up to ' + fmtSize(l.maxShort, l.maxLong) + ' online; larger is quoted' };
    return OK;
  }

  function frameAvailability(substrate, frame, size) {
    if (substrate.frames.indexOf(frame.key) < 0) return { status: 'unavailable', reason: substrate.noFrameReason };
    if (frame.kind === 'custom') return { status: 'quote', reason: 'Custom frames are quoted by our framing team' };
    if (substrate.quoteFrames && substrate.quoteFrames.indexOf(frame.key) >= 0) return { status: 'quote', reason: frame.label + 's for ' + substrate.label.toLowerCase() + ' are quoted' };
    if (size && frame.limits && (shortSide(size) > frame.limits.maxShort || longSide(size) > frame.limits.maxLong)) {
      return { status: 'quote', reason: frame.label + ' frames are made up to ' + fmtSize(frame.limits.maxShort, frame.limits.maxLong) + ' online; larger is quoted' };
    }
    return OK;
  }

  function tierFor(qty) {
    for (var i = 0; i < QTY_TIERS.length; i++) {
      var t = QTY_TIERS[i];
      if (qty >= t.from && (t.to === null || qty <= t.to)) return t;
    }
    return QTY_TIERS[0];
  }
  function printPrice(substrate, size) { return charm(substrate.base + substrate.rate * sqFt(size)); }
  function tierPrintPrice(substrate, size, pct) {
    var one = printPrice(substrate, size);
    return pct ? charm(one * (1 - pct / 100)) : one;
  }
  function framePrice(frame, size) {
    return frame.kind === 'none' || frame.kind === 'custom' ? 0 : charm(frame.base + frame.perFt * perimeterFt(size));
  }

  function evaluateSelection(sel) {
    sel = sel || {};
    var size = findSize(sel.size || null);
    var substrate = findSubstrate(sel.substrate || null);
    var frame = findFrame(sel.frame || 'none');
    var qty = Math.max(1, Math.floor(Number(sel.qty) || 1));
    function out(extra) {
      var o = { size: size, substrate: substrate, frame: frame, qty: qty, pricing: null, priceConfig: null };
      for (var k in extra) o[k] = extra[k];
      return o;
    }
    var missing = [];
    if (!size) missing.push('Choose a size');
    if (!substrate) missing.push('Choose a material');
    if (!frame) missing.push('Choose a frame');
    if (missing.length) return out({ mode: 'invalid', reasons: missing });

    var fa = frameAvailability(substrate, frame, size);
    if (fa.status === 'unavailable') return out({ mode: 'invalid', reasons: [fa.reason || "That frame isn't available"] });
    var sa = sizeAvailability(substrate, size);

    var reasons = [sa, fa].filter(function (a) { return a.status === 'quote' && a.reason; }).map(function (a) { return a.reason; });
    var tier = tierFor(qty);
    var print = tierPrintPrice(substrate, size, tier.pct);
    var fp = framePrice(frame, size);
    var unit = cents(print + fp);
    var pricing = { print: print, frame: fp, discountPct: tier.pct, unit: unit, total: cents(unit * qty) };

    if (reasons.length) return out({ mode: 'quote', reasons: reasons, pricing: sa.status === 'ok' && frame.kind !== 'custom' ? pricing : null });
    return out({
      mode: 'cart', reasons: [], pricing: pricing,
      priceConfig: { qty: qty, size: size.label, stock: substrate.stock, addons: frame.addonKey ? [frame.addonKey] : [] }
    });
  }

  function coerceSelection(sel) {
    var substrate = findSubstrate(sel.substrate) || findSubstrate(DEFAULT_SUBSTRATE);
    var frame = findFrame(sel.frame) || findFrame(DEFAULT_FRAME);
    var size = findSize(sel.size) || findSize(DEFAULT_SIZE);
    var next = { size: size.key, substrate: substrate.key, frame: frame.key, qty: Math.max(1, Math.floor(Number(sel.qty) || 1)) };
    if (frameAvailability(substrate, frame).status === 'unavailable') {
      next.frame = 'none';
      return { selection: next, changed: substrate.noFrameReason + ', so the frame was removed.' };
    }
    return { selection: next, changed: null };
  }

  function selectionSummary(ev) {
    return [ev.size && ev.size.label, ev.substrate && ev.substrate.label, ev.frame && ev.frame.kind !== 'none' ? ev.frame.label : 'No frame']
      .filter(Boolean).join(' · ');
  }

  var api = {
    VAC_SLUG: 'vision-art-chart', VAC_SKU: 'vac', VAC_PRODUCT_NAME: 'Vision Art Chart', FRAME_GROUP: 'Frame',
    VAC_SIZES: VAC_SIZES, SUBSTRATES: SUBSTRATES, FRAMES: FRAMES, QTY_TIERS: QTY_TIERS,
    DEFAULT_SIZE: DEFAULT_SIZE, DEFAULT_SUBSTRATE: DEFAULT_SUBSTRATE, DEFAULT_FRAME: DEFAULT_FRAME,
    findSize: findSize, findSubstrate: findSubstrate, findFrame: findFrame, selectionFromParams: selectionFromParams,
    sizeAvailability: sizeAvailability, frameAvailability: frameAvailability,
    charm: charm, tierFor: tierFor, printPrice: printPrice, tierPrintPrice: tierPrintPrice, framePrice: framePrice,
    evaluateSelection: evaluateSelection, coerceSelection: coerceSelection, selectionSummary: selectionSummary
  };
  root.VacRules = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
