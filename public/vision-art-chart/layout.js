// Vision Art Chart: the chart's layout engine (pure; no React, no DOM except the
// optional canvas measurer).
//
// computeLayout(config, state, size, measure) turns a chart design into exact
// positions: the page box, the silhouette, every row's glyph x positions and
// baseline, the fraction columns, the footer stamp and the guides. The preview
// and every export (SVG, PNG, PDF) draw from this one object, so what you see
// is what prints.
//
// Rows are placed glyph by glyph (an SVG x list), from measured glyph widths and
// ink bounds (canvas measureText), so alignment is optical and exact:
//   left     the first letter's ink starts on the column's left edge
//   center   the row's ink is centred on the column
//   right    the last letter's ink ends on the column's right edge
//   justify  the letter spacing is solved per row so the ink spans the column
//            exactly (a row too long for the column is shrunk instead)
//   fit      the row's size is solved so it spans the column at the chosen
//            letter spacing (capped at the top-row size, then justified)
// Chart units: the page is 800 wide and 800 × h / w tall for a w × h print.
(function (root) {
  'use strict';

  var PAGE_W = 800;
  var REF = 200; // measuring size (px); metrics are stored per 1px of font size
  var ACUITY = ['20/200', '20/100', '20/70', '20/50', '20/40', '20/30', '20/20', '20/15', '20/13', '20/10', '20/8', '20/6', '20/5'];
  var MAX_ROWS = 12;

  // Typefaces. `google` ones are loaded by vision-art-chart.html and embedded
  // into exported files; Helvetica is a system font.
  var FONTS = [
    { key: 'dm-sans', label: 'DM Sans', family: 'DM Sans', fallback: 'system-ui, sans-serif', cat: 'Sans serif', weights: [400, 500, 600, 700, 800], google: true },
    { key: 'inter', label: 'Inter', family: 'Inter', fallback: 'system-ui, sans-serif', cat: 'Sans serif', weights: [400, 500, 600, 700, 800, 900], google: true },
    { key: 'helvetica', label: 'Helvetica', family: 'Helvetica Neue', fallback: 'Helvetica, Arial, sans-serif', cat: 'Sans serif', weights: [400, 700], google: false },
    { key: 'montserrat', label: 'Montserrat', family: 'Montserrat', fallback: 'system-ui, sans-serif', cat: 'Sans serif', weights: [400, 500, 600, 700, 800, 900], google: true },
    { key: 'poppins', label: 'Poppins', family: 'Poppins', fallback: 'system-ui, sans-serif', cat: 'Sans serif', weights: [400, 500, 600, 700, 800], google: true },
    { key: 'work-sans', label: 'Work Sans', family: 'Work Sans', fallback: 'system-ui, sans-serif', cat: 'Sans serif', weights: [400, 500, 600, 700, 800], google: true },
    { key: 'space-grotesk', label: 'Space Grotesk', family: 'Space Grotesk', fallback: 'system-ui, sans-serif', cat: 'Sans serif', weights: [400, 500, 600, 700], google: true },
    { key: 'josefin', label: 'Josefin Sans', family: 'Josefin Sans', fallback: 'system-ui, sans-serif', cat: 'Sans serif', weights: [400, 600, 700], google: true },
    { key: 'oswald', label: 'Oswald', family: 'Oswald', fallback: 'Impact, sans-serif', cat: 'Condensed', weights: [400, 500, 600, 700], google: true },
    { key: 'barlow-condensed', label: 'Barlow Condensed', family: 'Barlow Condensed', fallback: 'Arial Narrow, sans-serif', cat: 'Condensed', weights: [400, 500, 600, 700, 800], google: true },
    { key: 'bebas', label: 'Bebas Neue', family: 'Bebas Neue', fallback: 'Impact, sans-serif', cat: 'Condensed', weights: [400], google: true },
    { key: 'anton', label: 'Anton', family: 'Anton', fallback: 'Impact, sans-serif', cat: 'Condensed', weights: [400], google: true },
    { key: 'dm-serif', label: 'DM Serif Display', family: 'DM Serif Display', fallback: 'Georgia, serif', cat: 'Serif', weights: [400], google: true },
    { key: 'playfair', label: 'Playfair Display', family: 'Playfair Display', fallback: 'Georgia, serif', cat: 'Serif', weights: [400, 600, 700, 800, 900], google: true },
    { key: 'libre-baskerville', label: 'Libre Baskerville', family: 'Libre Baskerville', fallback: 'Georgia, serif', cat: 'Serif', weights: [400, 700], google: true },
    { key: 'cormorant', label: 'Cormorant Garamond', family: 'Cormorant Garamond', fallback: 'Georgia, serif', cat: 'Serif', weights: [500, 600, 700], google: true },
    { key: 'abril', label: 'Abril Fatface', family: 'Abril Fatface', fallback: 'Georgia, serif', cat: 'Serif', weights: [400], google: true },
    { key: 'mono', label: 'Roboto Mono', family: 'Roboto Mono', fallback: 'ui-monospace, monospace', cat: 'Monospace', weights: [400, 500, 600, 700], google: true },
    { key: 'plex-mono', label: 'IBM Plex Mono', family: 'IBM Plex Mono', fallback: 'ui-monospace, monospace', cat: 'Monospace', weights: [400, 500, 600, 700], google: true },
    { key: 'courier-prime', label: 'Courier Prime', family: 'Courier Prime', fallback: 'Courier New, monospace', cat: 'Monospace', weights: [400, 700], google: true }
  ];
  var WEIGHT_NAMES = { 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };

  function findFont(key) {
    for (var i = 0; i < FONTS.length; i++) if (FONTS[i].key === key) return FONTS[i];
    return FONTS[0];
  }
  function fontStack(key) {
    var f = findFont(key);
    return "'" + f.family + "', " + f.fallback;
  }
  /** The nearest weight the typeface has (so nothing is faux-bolded). */
  function nearestWeight(key, w) {
    var ws = findFont(key).weights, best = ws[0];
    w = Number(w) || 400;
    for (var i = 0; i < ws.length; i++) if (Math.abs(ws[i] - w) < Math.abs(best - w) || (Math.abs(ws[i] - w) === Math.abs(best - w) && ws[i] > best)) best = ws[i];
    return best;
  }

  // ── Defaults ────────────────────────────────────────────────────────────────

  var STYLE_DEFAULTS = {
    font: 'dm-sans', weight: 600, textCase: 'upper',
    align: 'center', spacing: 6, colWidth: 400, colOffset: 0,
    sizeTop: 108, sizeBottom: 32, rowGap: 34, vAlign: 'top',
    marginTop: 90, marginBottom: 70,
    silShow: true, silSize: 170, silX: 0, silY: 0, silGap: 56, silStyle: 'fill',
    fracLeft: true, fracRight: true, fracFont: 'same', fracSize: 14, fracWeight: 500,
    bgType: 'solid', bgColor1: '#fafaf7', bgColor2: '#ffffff', bgAngle: 180,
    ink: '#111111', silColor: '#111111', lineColor: '#111111',
    border: true, borderInset: 48, borderWidth: 1, borderStyle: 'single',
    footShow: true, footAlign: 'right', footScale: 1, footBox: true
  };

  var uid = 0;
  function rowId() { uid += 1; return 'r' + Date.now().toString(36) + uid.toString(36); }
  function makeRow(text, note, extra) {
    var r = { id: rowId(), text: text || '', note: note || '', acuity: null, size: null, spacing: null, weight: null, color: null, locked: null };
    if (extra) for (var k in extra) r[k] = extra[k];
    return r;
  }
  /** The state's own rows: its abbreviation, then its cities. */
  function defaultRows(state) {
    var rows = [makeRow(state.abbr, state.abbrRightLabel || '', { weight: 700 })];
    (state.defaultCities || []).forEach(function (c) { if (c.label) rows.push(makeRow(c.label, c.rightLabel || '')); });
    return rows;
  }
  function defaultConfig(state) {
    var c = { v: 2, stateKey: state.abbr, rows: defaultRows(state),
      footerTitle: 'VISION ART CO.', footerSubtitle: new Date().getFullYear() + ' // CHANDLER, AZ', footerLogoDataUrl: null };
    for (var k in STYLE_DEFAULTS) c[k] = STYLE_DEFAULTS[k];
    return c;
  }
  var FONT_BY_STACK = { "'DM Sans', system-ui, sans-serif": 'dm-sans', "'Inter', system-ui, sans-serif": 'inter',
    "'Helvetica Neue', Helvetica, Arial, sans-serif": 'helvetica', "'DM Serif Display', Georgia, serif": 'dm-serif',
    "'Playfair Display', Georgia, serif": 'playfair', "'Roboto Mono', ui-monospace, monospace": 'mono' };

  /** A saved design from any version, as a complete v2 config (null if unusable). */
  function normalizeConfig(raw, states) {
    if (!raw || typeof raw !== 'object' || !states[raw.stateKey]) return null;
    var state = states[raw.stateKey];
    var c = defaultConfig(state);
    if (raw.v === 2 && Array.isArray(raw.rows)) {
      for (var k in c) if (Object.prototype.hasOwnProperty.call(raw, k) && raw[k] !== undefined) c[k] = raw[k];
      c.rows = raw.rows.filter(function (r) { return r && typeof r === 'object'; }).slice(0, MAX_ROWS).map(function (r) {
        var row = makeRow(String(r.text || ''), String(r.note || ''));
        ['acuity', 'size', 'spacing', 'weight', 'color', 'locked'].forEach(function (f) { if (r[f] != null) row[f] = r[f]; });
        if (r.id) row.id = String(r.id);
        return row;
      });
      if (!c.rows.length) c.rows = defaultRows(state);
      c.font = findFont(c.font).key;
      return c;
    }
    // v1 (the original builder): abbreviation + six city slots, one spacing, one alignment.
    c.rows = [makeRow(state.abbr, raw.abbrRightLabel != null ? String(raw.abbrRightLabel) : (state.abbrRightLabel || ''), { weight: 700 })];
    (Array.isArray(raw.cities) ? raw.cities : []).forEach(function (ct) { if (ct && ct.label) c.rows.push(makeRow(String(ct.label), String(ct.rightLabel || ''))); });
    if (raw.footerTitle != null) c.footerTitle = String(raw.footerTitle);
    if (raw.footerSubtitle != null) c.footerSubtitle = String(raw.footerSubtitle);
    if (raw.footerLogoDataUrl) c.footerLogoDataUrl = raw.footerLogoDataUrl;
    if (isFinite(Number(raw.letterSpacing))) c.spacing = Number(raw.letterSpacing);
    if (['left', 'center', 'right', 'justify'].indexOf(raw.textAlign) >= 0) c.align = raw.textAlign;
    if (raw.textAlign === 'justify' && isFinite(Number(raw.justifyLetterWidth))) c.colWidth = Number(raw.justifyLetterWidth);
    if (isFinite(Number(raw.citySpacing))) c.rowGap = Math.max(0, 34 + Number(raw.citySpacing));
    if (raw.fontStack && FONT_BY_STACK[raw.fontStack]) c.font = FONT_BY_STACK[raw.fontStack];
    ['bgType', 'bgColor1', 'bgColor2', 'bgAngle'].forEach(function (f) { if (raw[f] != null) c[f] = raw[f]; });
    return c;
  }

  // ── Measuring ───────────────────────────────────────────────────────────────

  /** Glyph metrics from a 2D canvas, per 1px of font size. Call reset() when fonts finish loading. */
  function createMeasurer(doc) {
    var ctx = (doc || document).createElement('canvas').getContext('2d');
    var cache = Object.create(null);
    function glyph(stack, weight, ch) {
      var key = weight + '|' + stack + '|' + ch;
      var v = cache[key];
      if (v) return v;
      ctx.font = weight + ' ' + REF + 'px ' + stack;
      var m = ctx.measureText(ch);
      v = { adv: m.width / REF, l: (m.actualBoundingBoxLeft || 0) / REF, r: (m.actualBoundingBoxRight || m.width) / REF,
        a: (m.actualBoundingBoxAscent || REF * 0.7) / REF, d: (m.actualBoundingBoxDescent || 0) / REF, ink: !/\s/.test(ch) };
      cache[key] = v;
      return v;
    }
    return { glyph: glyph, reset: function () { cache = Object.create(null); } };
  }

  function caseText(text, textCase) {
    var t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (textCase === 'upper') return t.toUpperCase();
    if (textCase === 'lower') return t.toLowerCase();
    return t;
  }

  /** Glyph x positions (from 0) at a size and letter spacing, with the ink box. */
  function placeGlyphs(glyphs, size, ls) {
    var xs = [], x = 0, inkL = Infinity, inkR = -Infinity, asc = 0, desc = 0;
    for (var j = 0; j < glyphs.length; j++) {
      var g = glyphs[j];
      xs.push(x);
      if (g.ink) {
        inkL = Math.min(inkL, x - g.l * size);
        inkR = Math.max(inkR, x + g.r * size);
        asc = Math.max(asc, g.a * size);
        desc = Math.max(desc, g.d * size);
      }
      x += g.adv * size + ls;
    }
    if (inkL === Infinity) { inkL = 0; inkR = 0; }
    return { xs: xs, inkL: inkL, inkR: inkR, asc: asc, desc: desc };
  }

  /** The letter spacing that makes the ink exactly `target` wide (gaps ≥ 1). */
  function solveSpacing(glyphs, size, target, start) {
    var gaps = glyphs.length - 1;
    var ls = start, p;
    for (var it = 0; it < 8; it++) {
      p = placeGlyphs(glyphs, size, ls);
      var err = target - (p.inkR - p.inkL);
      if (Math.abs(err) < 1e-6) break;
      ls += err / gaps;
    }
    return ls;
  }

  // ── Layout ──────────────────────────────────────────────────────────────────

  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function autoSize(i, n, top, bottom) {
    if (n <= 1) return top;
    var t = i / (n - 1);
    return top * Math.pow(bottom / top, t);
  }

  /**
   * The whole chart, in chart units.
   * @param config  a v2 config (normalizeConfig)
   * @param state   its state (silhouette + defaults)
   * @param size    the print size { w, h } in inches
   * @param m       a measurer (createMeasurer)
   */
  function computeLayout(config, state, size, m) {
    var c = config;
    var W = PAGE_W;
    var H = Math.round(PAGE_W * size.h / size.w * 100) / 100;
    var CX = W / 2;
    var font = findFont(c.font);
    var stack = fontStack(font.key);
    var baseWeight = nearestWeight(font.key, c.weight);
    var align = c.align || 'center';
    var colW = clamp(num(c.colWidth, 400), 40, W - 40);
    var colCX = CX + num(c.colOffset, 0);
    var colL = colCX - colW / 2, colR = colCX + colW / 2;
    var spacing = num(c.spacing, 6);
    var sizeTop = clamp(num(c.sizeTop, 108), 8, 400), sizeBottom = clamp(num(c.sizeBottom, 32), 6, 400);
    var inset = clamp(num(c.borderInset, 48), 0, 200);
    var capRatio = m.glyph(stack, baseWeight, 'H').a;

    // The rows that have text, with their measured glyphs.
    var src = (c.rows || []).filter(function (r) { return caseText(r.text, c.textCase).length > 0; });
    var n = src.length;
    var prepared = src.map(function (r, i) {
      var text = caseText(r.text, c.textCase);
      var weight = nearestWeight(font.key, r.weight != null ? r.weight : baseWeight);
      var chars = Array.from(text);
      var glyphs = chars.map(function (ch) { return m.glyph(stack, weight, ch); });
      return { src: r, index: i, text: text, chars: chars, glyphs: glyphs, weight: weight };
    });

    var rowCount = prepared.length;
    var warnings = [];

    function layoutRows(k) {
      return prepared.map(function (p) {
        var r = p.src;
        var out = { id: r.id, text: p.text, chars: p.chars, weight: p.weight, color: r.color || c.ink, locked: !!r.locked,
          note: r.note || '', acuity: r.acuity != null && r.acuity !== '' ? String(r.acuity) : (ACUITY[p.index + 1] || ''),
          shrunk: false, mode: align, autoSize: null };
        var gl = p.glyphs;
        var inkCount = gl.filter(function (g) { return g.ink; }).length;
        var base = r.size != null ? num(r.size, 40) : autoSize(p.index, rowCount, sizeTop, sizeBottom);
        out.autoSize = autoSize(p.index, rowCount, sizeTop, sizeBottom);
        var sz = base * k, ls = r.spacing != null ? num(r.spacing, spacing) : spacing, place, x0;

        if (r.locked) {
          // Frozen: its own size, spacing and left edge, whatever the globals do.
          sz = num(r.locked.size, sz);
          ls = num(r.locked.spacing, ls);
          place = placeGlyphs(gl, sz, ls);
          x0 = num(r.locked.x, colL) - place.inkL;
          out.mode = 'locked';
        } else {
          var mode = align;
          if (mode === 'fit' && r.size != null) mode = 'justify';
          if ((mode === 'justify' || mode === 'fit') && inkCount < 2) mode = 'center';
          if (mode === 'fit') {
            var unit = placeGlyphs(gl, 1, 0);
            var u = unit.inkR - unit.inkL;
            var fitSize = u > 0 ? (colW - (gl.length - 1) * ls) / u : sz;
            var cap = sizeTop * k;
            sz = clamp(fitSize, 6, cap);
            mode = 'justify';
          }
          if (mode === 'justify') {
            var first = placeGlyphs(gl, sz, 0);
            var guess = (colW - (first.inkR - first.inkL)) / (gl.length - 1);
            ls = solveSpacing(gl, sz, colW, guess);
            if (ls < 0) {
              // Too long for the column even set tight: shrink it to fit at zero spacing.
              var tight = placeGlyphs(gl, sz, 0);
              sz = sz * colW / (tight.inkR - tight.inkL);
              ls = solveSpacing(gl, sz, colW, 0);
              out.shrunk = true;
            }
            place = placeGlyphs(gl, sz, ls);
            x0 = colL - place.inkL;
          } else {
            place = placeGlyphs(gl, sz, ls);
            if (mode === 'left') x0 = colL - place.inkL;
            else if (mode === 'right') x0 = colR - place.inkR;
            else x0 = colCX - (place.inkL + place.inkR) / 2;
          }
        }
        out.size = sz;
        out.spacing = ls;
        out.xs = place.xs.map(function (x) { return x + x0; });
        out.inkL = place.inkL + x0;
        out.inkR = place.inkR + x0;
        out.asc = place.asc;
        out.desc = place.desc;
        out.capH = capRatio * sz;
        return out;
      });
    }

    // Footer stamp (fixed to the bottom of the page).
    var fs = clamp(num(c.footScale, 1), 0.5, 2.5);
    var footer = null;
    if (c.footShow) {
      var fTitle = caseText(c.footerTitle, 'upper');
      var fSub = String(c.footerSubtitle || '');
      var logoW = c.footerLogoDataUrl ? 30 * fs : 0;
      var tW = textWidth(m, stack, 700, fTitle, 11 * fs, 1 * fs);
      var sW = textWidth(m, stack, 400, fSub, 9 * fs, 0.5 * fs);
      var fw = Math.max(170 * fs, 12 * fs + logoW + tW + 12 * fs, 12 * fs + sW + 12 * fs);
      var fh = 60 * fs;
      var fy = H - clamp(num(c.marginBottom, 70), 0, H / 2) - fh;
      var edge = c.border ? inset + 2 : inset;
      var fx = c.footAlign === 'left' ? edge : c.footAlign === 'center' ? (W - fw) / 2 : W - edge - fw;
      footer = { x: fx, y: fy, w: fw, h: fh, s: fs, title: fTitle, subtitle: fSub, logo: c.footerLogoDataUrl || null, box: c.footBox !== false };
    }

    // Vertical stack: silhouette, then the rows; shrink everything to fit above the footer.
    var top = clamp(num(c.marginTop, 90), 0, H / 2);
    var limit = footer ? footer.y - 20 : H - clamp(num(c.marginBottom, 70), 0, H / 2);
    var silSize = clamp(num(c.silSize, 170), 20, 600), silGap = num(c.silGap, 56), rowGap = num(c.rowGap, 34);

    function stack_(k, extraGap) {
      var rows = layoutRows(k);
      var y = top, sil = null;
      if (c.silShow) {
        var s = silSize * k;
        sil = { size: s, x: CX + num(c.silX, 0) - s / 2, y: y + num(c.silY, 0) * k };
        y += s + silGap * k + extraGap;
      }
      rows.forEach(function (r, i) {
        r.top = y;
        r.baseline = y + r.asc;
        r.bottom = r.baseline + r.desc;
        r.mid = r.baseline - r.capH / 2;
        y = r.bottom + (i < rows.length - 1 ? rowGap * k + extraGap : 0);
      });
      return { rows: rows, sil: sil, bottom: rows.length ? y : (sil ? sil.y + sil.size : top) };
    }

    var k = 1, res = stack_(1, 0);
    for (var pass = 0; pass < 5 && res.bottom > limit + 0.5; pass++) {
      k *= clamp((limit - top) / Math.max(1, res.bottom - top), 0.05, 1) * 0.999;
      res = stack_(k, 0);
    }
    if (k < 0.999) warnings.push({ code: 'scaled', level: 'info', text: 'The chart was scaled to ' + Math.round(k * 100) + '% so it fits this page above the footer.' });
    var extra = Math.max(0, limit - res.bottom);
    if (extra > 0.5 && c.vAlign === 'spread') {
      var gaps = Math.max(1, (res.rows.length - 1) + (c.silShow && res.rows.length ? 1 : 0));
      res = stack_(k, extra / gaps);
    } else if (extra > 0.5 && c.vAlign === 'center') {
      var shift = extra / 2;
      if (res.sil) res.sil.y += shift;
      res.rows.forEach(function (r) { r.top += shift; r.baseline += shift; r.bottom += shift; r.mid += shift; });
      res.bottom += shift;
    }

    // Fraction columns.
    var fracFontKey = c.fracFont && c.fracFont !== 'same' ? c.fracFont : font.key;
    var frac = {
      stack: fontStack(fracFontKey), font: fracFontKey, weight: nearestWeight(fracFontKey, c.fracWeight),
      size: clamp(num(c.fracSize, 14), 6, 40) * k,
      leftX: inset + 42, rightX: W - inset - 42, left: !!c.fracLeft, right: !!c.fracRight
    };
    frac.lineW = 30 * frac.size / 14;
    var fracItems = [];
    if (res.sil) fracItems.push({ row: null, y: res.sil.y + res.sil.size / 2, left: ACUITY[0], right: '' });
    res.rows.forEach(function (r) { fracItems.push({ row: r.id, y: r.mid, left: r.acuity, right: r.note }); });
    frac.items = fracItems;

    // Checks on the layout itself (sizes in print units are checked by printCheck).
    var fracInnerL = frac.left ? frac.leftX + 12 : inset, fracInnerR = frac.right ? frac.rightX - 12 : W - inset;
    res.rows.forEach(function (r, i) {
      if (r.shrunk) warnings.push({ code: 'shrunk', level: 'info', row: r.id, text: 'Row ' + (i + 1) + ' (' + r.text + ') is longer than the column, so it was made smaller to fit.' });
      if (r.inkL < fracInnerL - 0.5 || r.inkR > fracInnerR + 0.5) {
        var off = r.inkL < inset || r.inkR > W - inset;
        warnings.push({ code: off ? 'offpage' : 'fractions', level: off ? 'error' : 'warn', row: r.id,
          text: 'Row ' + (i + 1) + ' (' + r.text + ') ' + (off ? 'runs past the border.' : 'runs into the side numbers.') + ' Narrow the column or make the row smaller.' });
      }
      if (footer && r.bottom > footer.y && r.inkR > footer.x && r.inkL < footer.x + footer.w) {
        warnings.push({ code: 'footer', level: 'warn', row: r.id, text: 'Row ' + (i + 1) + ' overlaps the footer stamp.' });
      }
    });

    return {
      W: W, H: H, k: k, font: font, stack: stack, weight: baseWeight, align: align,
      column: { left: colL, right: colR, center: colCX, width: colW },
      border: c.border ? { inset: inset, width: clamp(num(c.borderWidth, 1), 0.25, 8), style: c.borderStyle === 'double' ? 'double' : 'single' } : null,
      silhouette: res.sil ? { x: res.sil.x, y: res.sil.y, size: res.sil.size, scale: res.sil.size / Number(String(state.svgViewBox).split(/\s+/)[2] || 512),
        color: c.silColor || c.ink, style: c.silStyle === 'outline' ? 'outline' : 'fill' } : null,
      rows: res.rows, frac: frac, footer: footer, warnings: warnings,
      colors: { ink: c.ink, line: c.lineColor || c.ink, bg: c.bgColor1, bg2: c.bgColor2 }
    };
  }

  function textWidth(m, stack, weight, text, size, ls) {
    var chars = Array.from(String(text || ''));
    var w = 0;
    for (var i = 0; i < chars.length; i++) w += m.glyph(stack, weight, chars[i]).adv * size + (i < chars.length - 1 ? ls : 0);
    return w;
  }

  /** How far each row's ink is from the column edges (for the readout and tests). */
  function alignmentReport(layout) {
    var col = layout.column, worst = 0;
    var rows = layout.rows.filter(function (r) { return r.mode !== 'locked'; });
    rows.forEach(function (r) {
      var e;
      if (layout.align === 'justify' || layout.align === 'fit') {
        e = r.chars.filter(function (ch) { return !/\s/.test(ch); }).length < 2 ? Math.abs((r.inkL + r.inkR) / 2 - col.center) : Math.max(Math.abs(r.inkL - col.left), Math.abs(r.inkR - col.right));
      } else if (layout.align === 'left') e = Math.abs(r.inkL - col.left);
      else if (layout.align === 'right') e = Math.abs(r.inkR - col.right);
      else e = Math.abs((r.inkL + r.inkR) / 2 - col.center);
      worst = Math.max(worst, e);
    });
    return { rows: rows.length, worst: worst };
  }

  // ── Print check ─────────────────────────────────────────────────────────────

  function hexRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.split('').map(function (x) { return x + x; }).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function luminance(rgb) {
    var a = rgb.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }
  function contrast(a, b) {
    var x = hexRgb(a), y = hexRgb(b);
    if (!x || !y) return 21;
    var l1 = luminance(x), l2 = luminance(y);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  /** Points at the print size for a chart-unit font size. */
  function toPoints(px, size) { return px * (size.w / PAGE_W) * 72; }

  /**
   * Will it print well? Text sizes at the real print size, the layout's own
   * warnings, contrast and the logo's resolution.
   * @param logoPx  the footer logo's natural width in px (or null)
   */
  function printCheck(layout, config, size, logoPx) {
    var out = layout.warnings.slice();
    var MIN_PT = 6;
    layout.rows.forEach(function (r, i) {
      var pt = toPoints(r.size, size);
      if (pt < MIN_PT) out.push({ code: 'small', level: pt < 4 ? 'error' : 'warn', row: r.id, text: 'Row ' + (i + 1) + ' (' + r.text + ') prints at ' + pt.toFixed(1) + ' pt on ' + size.w + '″ × ' + size.h + '″, which is hard to read. Make it bigger or choose a larger print.' });
    });
    if (layout.frac.left || layout.frac.right) {
      var fpt = toPoints(layout.frac.size, size);
      if (fpt < MIN_PT) out.push({ code: 'frac-small', level: 'warn', text: 'The side numbers print at ' + fpt.toFixed(1) + ' pt. Make them bigger in Type.' });
    }
    if (layout.footer) {
      var spt = toPoints(9 * layout.footer.s, size);
      if (spt < 5) out.push({ code: 'foot-small', level: 'warn', text: 'The footer subtitle prints at ' + spt.toFixed(1) + ' pt. Make the stamp bigger in Footer.' });
      if (layout.footer.logo && logoPx) {
        var inches = 24 * layout.footer.s * size.w / PAGE_W;
        var dpi = logoPx / inches;
        if (dpi < 150) out.push({ code: 'logo-dpi', level: 'warn', text: 'The logo is ' + Math.round(dpi) + ' DPI at this size; upload a larger image (at least ' + Math.ceil(inches * 200) + ' px wide) for a sharp print.' });
      }
    }
    var bg = config.bgType === 'gradient' ? [config.bgColor1, config.bgColor2] : [config.bgColor1];
    var low = bg.map(function (b) { return contrast(config.ink, b); }).reduce(function (a, b) { return Math.min(a, b); }, 21);
    if (low < 3) out.push({ code: 'contrast', level: 'warn', text: 'The text and background are close in color (contrast ' + low.toFixed(1) + ':1). Pick a darker or lighter text color.' });
    return out;
  }

  var api = {
    PAGE_W: PAGE_W, ACUITY: ACUITY, MAX_ROWS: MAX_ROWS, FONTS: FONTS, WEIGHT_NAMES: WEIGHT_NAMES, STYLE_DEFAULTS: STYLE_DEFAULTS,
    findFont: findFont, fontStack: fontStack, nearestWeight: nearestWeight, makeRow: makeRow, defaultRows: defaultRows,
    defaultConfig: defaultConfig, normalizeConfig: normalizeConfig, createMeasurer: createMeasurer, caseText: caseText,
    placeGlyphs: placeGlyphs, solveSpacing: solveSpacing, autoSize: autoSize, computeLayout: computeLayout,
    alignmentReport: alignmentReport, printCheck: printCheck, contrast: contrast, toPoints: toPoints
  };
  root.VacLayout = api;
  if (typeof module === 'object' && module && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
