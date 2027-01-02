/*
 * Ctrl+P designer: product previews. Loaded by public/designer.html after its
 * main script; uses that script's globals (currentProduct, layers, gen, bb,
 * designerProducts, getPrintAreaBounds, genColorImage, APPAREL_PHOTO_FRAMES…).
 *
 * 1. "On other products": a column right of the canvas (a flyout on phones)
 *    showing the customer's design on other products, grouped by kind. The
 *    design is rendered once to an image (debounced after edits), fitted by
 *    aspect ratio into each product's print area and drawn onto the product's
 *    photo / drawing; cards draw lazily as they scroll into view. Clicking a
 *    card switches the designer to that product and keeps the design.
 *    Hovering a card (or focusing it with the keyboard) shows it larger in a
 *    floating preview left of the column (#pp-hover; no motion with
 *    prefers-reduced-motion). The column is resizable from its left edge
 *    (designer/js/panels.js; localStorage "pp-col-width"): the grid gets more,
 *    bigger cards as it widens and they redraw at the new size.
 * 2. Realistic garments and bottles on the canvas: the shirt / hat photo's
 *    folds, shadows and highlights are drawn again over the customer's art
 *    (shading maps derived from the photo at runtime: multiply for shadows,
 *    screen for highlights), and full print clips the art to the shirt's
 *    outline (the photo's alpha). The bike bottle gets a cylinder shading pass.
 *
 * Everything drawn over the canvas is .dz-guide (screen only): exports and
 * print files strip it. The full-print mask is on a wrapper around the art
 * (#pp-garment-wrap) that print files drop: they keep the whole print
 * rectangle, the preview shows it trimmed to the shirt.
 */
(function () {
  'use strict';
  if (typeof document === 'undefined' || typeof getPrintAreaBounds !== 'function') return;

  const SVGNS = 'http://www.w3.org/2000/svg';
  const XLINK = 'http://www.w3.org/1999/xlink';
  const DESIGN_MAX_SIDE = 640;  // px: the design image every card reuses
  const RENDER_DEBOUNCE_MS = 450;
  const MAX_CARDS = 20;
  const COLUMN_KEY = 'pp-column';  // localStorage: 'open' | 'closed'
  const COLUMN_WIDTH = { key: 'pp-col-width', min: 220, max: 640, def: 264 };  // px (localStorage: the width)
  const HOVER_DELAY_MS = 110;
  const $ = id => document.getElementById(id);

  // ── Small helpers ─────────────────────────────────────────
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }
  /** Fit w × h inside box, centred, keeping the aspect ratio. */
  function contain(w, h, box) {
    const k = Math.min(box.w / w, box.h / h);
    const W = w * k, H = h * k;
    return { x: box.x + (box.w - W) / 2, y: box.y + (box.h - H) / 2, w: W, h: H };
  }
  /** Map a scene of sw × sh units into an S × S canvas with padding: X = ox + x·k. */
  function place(sw, sh, S, pad = 0.08) {
    const k = Math.min((S * (1 - 2 * pad)) / sw, (S * (1 - 2 * pad)) / sh);
    return { k, ox: (S - sw * k) / 2, oy: (S - sh * k) / 2 };
  }
  const mapRect = (P, x, y, w, h) => ({ x: P.ox + x * P.k, y: P.oy + y * P.k, w: w * P.k, h: h * P.k });
  function roundRectPath(ctx, r, rad) {
    const q = Math.max(0, Math.min(rad, r.w / 2, r.h / 2));
    ctx.moveTo(r.x + q, r.y);
    ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, q);
    ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, q);
    ctx.arcTo(r.x, r.y + r.h, r.x, r.y, q);
    ctx.arcTo(r.x, r.y, r.x + r.w, r.y, q);
    ctx.closePath();
  }
  function setShadow(ctx, blur, offsetY, alpha) {
    ctx.shadowColor = `rgba(0,0,0,${alpha})`;
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = offsetY;
  }
  function clearShadow(ctx) { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
  function gradient(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    return g;
  }
  const isDark = () => !!$('dn-nav')?.classList.contains('dark');
  const coverage = () => (typeof designerPrintCoverage === 'function' ? designerPrintCoverage() : null);
  function blobToDataUrlPP(blob) {
    return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });
  }

  // ── Images (cached) ───────────────────────────────────────
  const imageCache = new Map();
  function loadImage(src) {
    if (!imageCache.has(src)) {
      imageCache.set(src, new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous'; // product photos come from Supabase storage (CORS *): their pixels are read for shading
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => { imageCache.delete(src); reject(new Error('Could not load ' + src)); };
        img.src = src;
      }));
    }
    return imageCache.get(src);
  }

  // ── Shading maps from a product photo ─────────────────────
  // Luminance relative to the fabric's own tone (the middle of the photo):
  // darker than that → a multiply map (folds, shadows); lighter → a screen map
  // (highlights). The maps carry the garment's alpha, so they are also the mask.
  // Photos on a solid background (no transparency) are keyed against the
  // corner color first. Tee photos (opts.tee) also get:
  //  - mask: the shirt's silhouette without the inside of the neck opening
  //    (the full-print clip on the front), as an image URL;
  //  - backShadow / backLight: the maps with the collar and neck opening made
  //    neutral, for the drawn back of the shirt (we have no back photos).
  // Cached per photo (color × style).
  const shadeCache = new Map();
  function shadingFor(src, opts = {}) {
    const key = `${src}|${opts.tee ? 'tee' : ''}`;
    if (!shadeCache.has(key)) shadeCache.set(key, loadImage(src).then(img => computeShading(img, opts)).catch(err => { shadeCache.delete(key); throw err; }));
    return shadeCache.get(key);
  }
  // Tee photo (APPAREL_PHOTO_FRAMES.tee, px): the front neckline (the body's top edge,
  // TEE_SILHOUETTE) and the collar's lower seam.
  const TEE_NECK = { x0: 438, x1: 758, y: 46, cy: 345 };
  const TEE_COLLAR = { x0: 425, x1: 771, y: 52, cy: 390 };
  async function computeShading(img, opts = {}) {
    const k = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const c = makeCanvas(w, h);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.filter = 'blur(0.7px)'; // weave noise out, folds kept
    x.drawImage(img, 0, 0, w, h);
    x.filter = 'none';
    const d = x.getImageData(0, 0, w, h).data;
    // No transparency (a studio background): key it out by its distance to the corners' color.
    const corners = [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]].map(([cx, cy]) => (cy * w + cx) * 4);
    const keyed = corners.every(i => d[i + 3] > 250);
    let alpha = null;
    if (keyed) {
      const bg = [0, 1, 2].map(ch => corners.reduce((s2, i) => s2 + d[i + ch], 0) / corners.length);
      alpha = new Uint8ClampedArray(w * h);
      for (let p = 0, i = 0; p < alpha.length; p++, i += 4) {
        const dist = Math.hypot(d[i] - bg[0], d[i + 1] - bg[1], d[i + 2] - bg[2]);
        alpha[p] = Math.max(0, Math.min(255, ((dist - 14) / 26) * 255));
      }
    }
    const A = i => (alpha ? alpha[i >> 2] : d[i + 3]);
    let sum = 0, n = 0;
    for (let yy = Math.floor(h * 0.3); yy < h * 0.7; yy += 2) {
      for (let xx = Math.floor(w * 0.3); xx < w * 0.7; xx += 2) {
        const i = (yy * w + xx) * 4;
        if (A(i) > 250) { sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; }
      }
    }
    const ref = Math.max(12, n ? sum / n : 200);
    // Folds on a light shirt are a few % darker than the cloth: amplify them. Dark cloth's
    // weave is noisy relative to its tone: amplify less.
    const gain = 1 + 1.6 * (ref / 255);
    // Dark cloth: its weave and sheen are large relative to its tone, so the print
    // would look distressed; keep the folds, soften the rest.
    const dark = ref < 90;
    const damp = dark ? 0.45 : 1, floor = dark ? 0.55 : 0.25;
    const kLight = dark ? 0.32 : 0.55;
    const shadow = x.createImageData(w, h), light = x.createImageData(w, h);
    const S = shadow.data, L = light.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = A(i);
      if (!a) continue;
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const s = 255 * Math.max(floor, 1 - gain * damp * (1 - Math.min(1, lum / ref)));
      const l = 255 * Math.min(0.5, kLight * Math.max(0, (lum - ref) / Math.max(24, 255 - ref)));
      S[i] = S[i + 1] = S[i + 2] = s; S[i + 3] = a;
      L[i] = L[i + 1] = L[i + 2] = l; L[i + 3] = a;
    }
    const shadowCanvas = makeCanvas(w, h), lightCanvas = makeCanvas(w, h);
    shadowCanvas.getContext('2d').putImageData(shadow, 0, 0);
    lightCanvas.getContext('2d').putImageData(light, 0, 0);
    const toUrl = cv => new Promise(res => cv.toBlob(b => res(b ? URL.createObjectURL(b) : cv.toDataURL('image/png')), 'image/png'));
    const out = { ref, shadow: shadowCanvas, light: lightCanvas };
    const jobs = [toUrl(shadowCanvas).then(u => { out.shadowUrl = u; }), toUrl(lightCanvas).then(u => { out.lightUrl = u; })];
    // The silhouette (keyed photos need it; transparent ones use the photo itself until it's ready).
    const mask = makeCanvas(w, h), mx = mask.getContext('2d');
    const md = mx.createImageData(w, h);
    for (let i = 0; i < d.length; i += 4) { md.data[i] = md.data[i + 1] = md.data[i + 2] = 255; md.data[i + 3] = A(i); }
    mx.putImageData(md, 0, 0);
    if (opts.tee) {
      const sx = w / img.naturalWidth, sy = h / img.naturalHeight;
      const curve = (ctx, q, up) => { ctx.beginPath(); ctx.moveTo(q.x0 * sx, q.y * sy); ctx.quadraticCurveTo(((q.x0 + q.x1) / 2) * sx, q.cy * sy, q.x1 * sx, q.y * sy); ctx.lineTo(q.x1 * sx, (q.y - up) * sy); ctx.lineTo(q.x0 * sx, (q.y - up) * sy); ctx.closePath(); };
      // The inside of the neck opening is not printed on.
      mx.globalCompositeOperation = 'destination-out';
      curve(mx, TEE_NECK, 60); mx.fill();
      mx.globalCompositeOperation = 'source-over';
      // The back: the front's collar and neck opening made neutral (no shadow, no highlight).
      const neutral = (cv, fill) => {
        const o2 = makeCanvas(w, h), ox = o2.getContext('2d');
        ox.drawImage(cv, 0, 0);
        ox.save(); curve(ox, { ...TEE_COLLAR, cy: TEE_COLLAR.cy + 40 }, 60); ox.clip();
        ox.globalCompositeOperation = 'source-atop'; ox.fillStyle = fill; ox.fillRect(0, 0, w, h);
        ox.restore();
        return o2;
      };
      const bs = neutral(shadowCanvas, '#ffffff'), bl = neutral(lightCanvas, '#000000');
      jobs.push(toUrl(bs).then(u => { out.backShadowUrl = u; }), toUrl(bl).then(u => { out.backLightUrl = u; }));
    }
    jobs.push(toUrl(mask).then(u => { out.maskUrl = u; }));
    out.mask = mask;
    out.keyed = keyed;
    await Promise.all(jobs);
    return out;
  }

  // Bike bottle: a cylinder's shading (same stops on the canvas and the cards).
  // Multiply: darker at the edges; screen: a narrow specular stripe and a soft one.
  const BOTTLE_SHADE = {
    multiply: [[0, '#787878'], [0.07, '#b8b8b8'], [0.2, '#ececec'], [0.42, '#ffffff'], [0.7, '#f0f0f0'], [0.9, '#b2b2b2'], [1, '#7c7c7c']],
    ends: [[0, '#c4c4c4'], [0.035, '#ffffff'], [0.965, '#ffffff'], [1, '#b8b8b8']],
    screen: [[0, '#000'], [0.13, '#000'], [0.2, '#8a8a8a'], [0.27, '#000'], [0.74, '#000'], [0.8, '#262626'], [0.86, '#000'], [1, '#000']],
  };
  // buildBottleSVG's geometry (viewBox 220 × 420).
  const BOTTLE = { cw: 220, ch: 420, cx: 110, bodyTop: 68, bodyH: 290, bodyW: 118, bodyRx: 16 };
  const bottleBody = () => ({ x: BOTTLE.cx - BOTTLE.bodyW / 2, y: BOTTLE.bodyTop, w: BOTTLE.bodyW, h: BOTTLE.bodyH });

  // ── 2. Realism on the main canvas ─────────────────────────
  let realismToken = 0;
  function applyCanvasRealism() {
    const svg = $('card-svg');
    const design = $('canvas-design');
    if (!svg || !design) return;
    svg.querySelectorAll('#pp-real,#pp-real-defs').forEach(el => el.remove());
    const oldWrap = $('pp-garment-wrap');
    if (oldWrap) { oldWrap.before(design); oldWrap.remove(); }
    const token = ++realismToken;
    if (currentProduct === 'bb') { addBottleShading(svg, design); return; }
    if (!isGeneric(currentProduct)) return;
    const kind = genApparelKind();
    if (!kind) return;
    // Layered mockups (all-over print tee): the art trimmed to the shirt on screen; the
    // shading and texture over it are part of the canvas (genLayeredOverMarkup).
    if (kind === 'layered') {
      if (svg.querySelector('#gen-layered-mask')) {
        const wrap = document.createElementNS(SVGNS, 'g');
        wrap.id = 'pp-garment-wrap';
        wrap.setAttribute('mask', 'url(#gen-layered-mask)');
        design.before(wrap);
        wrap.appendChild(design);
      }
      return;
    }
    const surface = genSurface();
    // Tees: where the color's photo sits on this view (front: the photo itself; back: under the drawn back).
    const src = kind === 'garment' && typeof genShadeSource === 'function' ? genShadeSource() : null;
    const href = src ? src.href : (typeof genColorImage === 'function' ? genColorImage() : null);
    const photo = href ? [...svg.querySelectorAll('image.dz-guide')].find(el => el.getAttribute('href') === href) : null;
    const box = src ? [src.x, src.y, src.w, src.h] : photo ? ['x', 'y', 'width', 'height'].map(a => photo.getAttribute(a)) : null;
    const tee = kind === 'garment';
    // A drawn back uses the front photo's shading with its collar made neutral; a back photo its own.
    const back = !!src && src.view === 'back' && !src.own;
    // Full front / back: the art is clipped to the shirt (the photo's silhouette, else the drawn body).
    const full = tee && !!surface?.full;
    if (full) {
      const defs = document.createElementNS(SVGNS, 'defs');
      defs.id = 'pp-real-defs';
      const body = photo ? null : svg.querySelector('path.dz-guide');
      const shape = photo
        ? `<image id="pp-garment-mask-img" href="${escAttrPP(href)}" x="${photo.getAttribute('x')}" y="${photo.getAttribute('y')}" width="${photo.getAttribute('width')}" height="${photo.getAttribute('height')}" preserveAspectRatio="none"/>`
        : body ? `<path d="${escAttrPP(body.getAttribute('d'))}" fill="#fff"/>` : '';
      if (shape) {
        defs.innerHTML = `<mask id="pp-garment-mask" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000" style="mask-type:alpha">${shape}</mask>`;
        svg.insertBefore(defs, svg.firstChild);
        // On a wrapper, not on #canvas-design: the shading's <use href="#canvas-design"> mask
        // would otherwise nest this mask (Chrome draws nothing then), the previews want the
        // art untrimmed, and print files drop the wrapper's mask (rasterizeDesignPng).
        const wrap = document.createElementNS(SVGNS, 'g');
        wrap.id = 'pp-garment-wrap';
        wrap.setAttribute('mask', 'url(#pp-garment-mask)');
        design.before(wrap);
        wrap.appendChild(design);
      }
    }
    if (!href || !box) return;
    shadingFor(href, { tee }).then(sh => {
      if (token !== realismToken || !design.isConnected) return;
      // The computed silhouette: keyed backgrounds and the neck opening left out.
      const mimg = $('pp-garment-mask-img');
      // (Not on a back photo: the front's neck opening is fabric there; its own alpha is the shirt.)
      if (mimg && sh.maskUrl && !(src && src.own)) mimg.setAttribute('href', sh.maskUrl);
      const shadowUrl = back ? sh.backShadowUrl : sh.shadowUrl;
      const lightUrl = back ? sh.backLightUrl : sh.lightUrl;
      if (!shadowUrl || !lightUrl) return;
      const img = u => `<image href="${u}" x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" preserveAspectRatio="none"/>`;
      // Shadows multiply, highlights screen, each only where the art is; on a full print also
      // trimmed to the shirt. The blend mode sits on the outermost element of each pass: a
      // mask or blend on a shared parent would isolate the group and hide the art under it.
      const trim = full && $('pp-garment-mask') ? ' mask="url(#pp-garment-mask)"' : '';
      const pass = (blend, opacity, u) => `<g style="mix-blend-mode:${blend}" opacity="${opacity}"${trim}><g mask="url(#pp-art-alpha)">${img(u)}</g></g>`;
      insertShadeOverlay(svg, design, pass('multiply', full ? 0.95 : 0.9, shadowUrl) + pass('screen', full ? 0.85 : 0.8, lightUrl));
    }).catch(err => console.warn('Garment shading unavailable:', err?.message || err));
  }
  function escAttrPP(v) { return String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  /** The shading passes, only where the art is (masked by the art's alpha), right above the art. */
  function insertShadeOverlay(svg, design, inner) {
    const g = document.createElementNS(SVGNS, 'g');
    g.id = 'pp-real';
    g.setAttribute('class', 'dz-guide');
    g.setAttribute('pointer-events', 'none');
    g.setAttribute('aria-hidden', 'true');
    g.innerHTML = `<defs><mask id="pp-art-alpha" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000" style="mask-type:alpha"><use href="#canvas-design"/></mask></defs>${inner}`;
    ($('pp-garment-wrap') || design).after(g);
  }
  function addBottleShading(svg, design) {
    const b = bottleBody();
    const stops = list => list.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('');
    const rect = fill => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${BOTTLE.bodyRx}" fill="${fill}"/>`;
    insertShadeOverlay(svg, design, `
      <defs>
        <linearGradient id="pp-bb-mul" x1="0" y1="0" x2="1" y2="0">${stops(BOTTLE_SHADE.multiply)}</linearGradient>
        <linearGradient id="pp-bb-ends" x1="0" y1="0" x2="0" y2="1">${stops(BOTTLE_SHADE.ends)}</linearGradient>
        <linearGradient id="pp-bb-scr" x1="0" y1="0" x2="1" y2="0">${stops(BOTTLE_SHADE.screen)}</linearGradient>
      </defs>
      <g mask="url(#pp-art-alpha)" style="mix-blend-mode:multiply">${rect('url(#pp-bb-mul)')}</g>
      <g mask="url(#pp-art-alpha)" style="mix-blend-mode:multiply">${rect('url(#pp-bb-ends)')}</g>
      <g mask="url(#pp-art-alpha)" style="mix-blend-mode:screen">${rect('url(#pp-bb-scr)')}</g>`);
  }

  // ── The design as one image (debounced) ───────────────────
  let ppDesign = null;          // { sig, ver, empty, canvas, w, h, light }
  let designVer = 0;
  let renderTimer = null;
  let rendering = null;
  const dataUrlCache = new Map();
  const fontCssCache = new Map();

  function scheduleRender(delay = RENDER_DEBOUNCE_MS) {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => { renderDesign().catch(err => console.warn('Design preview failed:', err?.message || err)); }, delay);
  }
  function designSignature() {
    const design = $('canvas-design');
    if (!design || !currentProduct) return null;
    const b = getPrintAreaBounds();
    return designerHash(`${currentProduct}|${b.ax},${b.ay},${b.aw},${b.ah}|${design.getAttribute('mask') || ''}|${design.getAttribute('clip-path') || ''}|${design.innerHTML}`);
  }
  async function inlineImagesCached(root) {
    await Promise.all([...root.querySelectorAll('image')].map(async img => {
      const href = img.getAttribute('href') || img.getAttributeNS(XLINK, 'href') || '';
      if (!href || href.startsWith('data:')) return;
      if (!dataUrlCache.has(href)) {
        if (dataUrlCache.size > 60) dataUrlCache.delete(dataUrlCache.keys().next().value);
        dataUrlCache.set(href, fetch(new URL(href, window.location.href).toString(), { mode: 'cors' })
          .then(r => (r.ok ? r.blob() : Promise.reject(new Error('HTTP ' + r.status))))
          .then(blobToDataUrlPP)
          .catch(() => null));
      }
      const data = await dataUrlCache.get(href);
      if (data) { img.setAttribute('href', data); img.removeAttributeNS(XLINK, 'href'); } else img.remove();
    }));
  }
  /** Web fonts for the SVG image, via the designer's inlineSvgFonts, once per set of families. */
  async function inlineFontsCached(root) {
    if (typeof inlineSvgFonts !== 'function') return;
    const fams = new Set();
    root.querySelectorAll('[font-family]').forEach(el => String(el.getAttribute('font-family')).split(',').forEach(f => fams.add(f.replace(/["']/g, '').trim())));
    root.querySelectorAll('[style*="font-family"]').forEach(el => String(el.style.fontFamily || '').split(',').forEach(f => fams.add(f.replace(/["']/g, '').trim())));
    const list = [...fams].filter(Boolean).sort();
    if (!list.length) return;
    const key = list.join('|');
    if (!fontCssCache.has(key)) {
      fontCssCache.set(key, (async () => {
        const tmp = document.createElementNS(SVGNS, 'svg');
        list.forEach(f => { const t = document.createElementNS(SVGNS, 'text'); t.setAttribute('font-family', f); tmp.appendChild(t); });
        await inlineSvgFonts(tmp);
        return tmp.querySelector('style')?.textContent || '';
      })().catch(() => ''));
    }
    const css = await fontCssCache.get(key);
    if (!css) return;
    const style = document.createElementNS(SVGNS, 'style');
    style.textContent = css;
    root.insertBefore(style, root.firstChild);
  }
  async function renderDesign() {
    if (rendering) { await rendering; }
    const sig = designSignature();
    if (sig === null) { if (ppDesign) { ppDesign = null; designVer++; redrawCards(); } return; }
    if (ppDesign && ppDesign.sig === sig) return;
    rendering = (async () => {
      const live = (Array.isArray(layers) ? layers : []).filter(l => l.el && l.visible !== false);
      if (!live.length) { ppDesign = { sig, ver: ++designVer, empty: true }; return; }
      const svg = $('card-svg');
      const b = getPrintAreaBounds();
      if (!svg || !(b.aw > 0 && b.ah > 0)) { ppDesign = { sig, ver: ++designVer, empty: true }; return; }
      const clone = svg.cloneNode(true);
      // Only the art and the definitions it can use (clips, masks, gradients, patterns, filters).
      const art = clone.querySelector('#canvas-design');
      if (!art) return;
      clone.appendChild(art); // out of #pp-garment-wrap: the art untrimmed, each card trims it to its own product
      [...clone.children].forEach(el => {
        if (el === art || /^(defs|clipPath|mask|pattern|linearGradient|radialGradient|filter|symbol|style)$/.test(el.localName)) return;
        el.remove();
      });
      clone.querySelectorAll('#selection-group,#designer-selection-overlay,.dz-guide').forEach(el => el.remove());
      const scale = DESIGN_MAX_SIDE / Math.max(b.aw, b.ah);
      const W = Math.max(1, Math.round(b.aw * scale)), H = Math.max(1, Math.round(b.ah * scale));
      clone.removeAttribute('style');
      clone.setAttribute('xmlns', SVGNS);
      clone.setAttribute('xmlns:xlink', XLINK);
      clone.setAttribute('viewBox', `${b.ax} ${b.ay} ${b.aw} ${b.ah}`);
      clone.setAttribute('width', String(W));
      clone.setAttribute('height', String(H));
      await inlineImagesCached(clone);
      await inlineFontsCached(clone);
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' }));
      try {
        const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('Could not render the design.')); i.src = url; });
        const canvas = makeCanvas(W, H);
        canvas.getContext('2d').drawImage(img, 0, 0, W, H);
        // Mostly light art (white text, pastel logo) shows on the dark garment / bottle.
        const t = makeCanvas(24, 24), tx = t.getContext('2d', { willReadFrequently: true });
        tx.drawImage(canvas, 0, 0, 24, 24);
        const px = tx.getImageData(0, 0, 24, 24).data;
        let sa = 0, sl = 0;
        for (let i = 0; i < px.length; i += 4) { const a = px[i + 3] / 255; sa += a; sl += a * (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]); }
        ppDesign = { sig, ver: ++designVer, empty: false, canvas, w: W, h: H, light: sa > 0.5 && sl / sa > 205 };
      } finally {
        URL.revokeObjectURL(url);
      }
    })();
    try { await rendering; } finally { rendering = null; }
    redrawCards();
  }

  // Draw the design into box on S × S, optionally clipped (clip), masked (mask: draw
  // with destination-in) and shaded (shade: multiply / screen passes, kept to the art).
  function composeArt(ctx, S, box, opts = {}) {
    if (!ppDesign || ppDesign.empty || !box || !(box.w > 0 && box.h > 0)) return;
    const A = makeCanvas(S, S), a = A.getContext('2d');
    if (opts.clip) { a.save(); a.beginPath(); opts.clip(a); a.clip(); }
    const r = contain(ppDesign.w, ppDesign.h, box);
    a.drawImage(ppDesign.canvas, r.x, r.y, r.w, r.h);
    if (opts.clip) a.restore();
    if (opts.mask) { a.globalCompositeOperation = 'destination-in'; opts.mask(a); a.globalCompositeOperation = 'source-over'; }
    if (opts.shade) {
      const M = makeCanvas(S, S);
      M.getContext('2d').drawImage(A, 0, 0);
      a.save();
      opts.shade(a);
      a.restore();
      a.globalCompositeOperation = 'destination-in';
      a.drawImage(M, 0, 0);
      a.globalCompositeOperation = 'source-over';
    }
    ctx.drawImage(A, 0, 0);
  }

  // ── Which products, and what kind of mockup ───────────────
  const KIND_ORDER = ['tee', 'aop', 'hat', 'bottle', 'yard', 'banner', 'stand', 'poster', 'sticker', 'flag', 'aframe', 'card', 'canvas', 'board'];
  const KIND_HEADING = { tee: 'Apparel & Drinkware', aop: 'Apparel & Drinkware', hat: 'Apparel & Drinkware', bottle: 'Apparel & Drinkware', yard: 'Yard Signs', banner: 'Banners', stand: 'Banner Stands', poster: 'Posters', sticker: 'Stickers & Decals', flag: 'Flags', aframe: 'A-Frame Signs', card: 'Business Cards', canvas: 'Wall Art', board: 'Signs', flat: 'More Products' };
  const PREFERRED = {
    tee: ['custom-t-shirts'], hat: ['custom-hats'], bottle: ['tundra-bike-bottle'], yard: ['yard-signs', 'bulk-yard-signs'],
    banner: ['vinyl-banners', 'mesh-banners', 'banners'], stand: ['retractable-banner-stands', 'x-stand-banner', 'deluxe-retractable-banner-stand'],
    poster: ['photo-gloss-posters', 'blockout-posters'], sticker: ['adhesive-vinyl-decals', 'clear-window-clings', 'removable-wall-decals'],
    flag: ['flags', 'teardrop-flags'], aframe: ['a-frame-signs'], card: ['business-cards', 'die-cut-business-cards'], canvas: ['canvas-prints', 'framed-canvas', 'wall-art'], board: ['rigid-signs', 'aluminum-composite-signs'],
  };
  function kindOf(p) {
    if (!p) return 'flat';
    const key = legacyKeyFor(p);
    const words = `${p.name || ''} ${p.slug || ''}`;
    if (key === 'bb' || /bottle|tumbler/i.test(words)) return 'bottle';
    const ak = genApparelKind(p);
    if (ak === 'garment') return 'tee';
    if (ak === 'layered') return 'aop';
    if (ak === 'hat' || key === 'hat') return 'hat';
    if (key === 'af' || /\ba-?frame\b|sandwich|signicade/i.test(words)) return 'aframe';
    if (genIsYardSign(p)) return 'yard';
    if (p.category === 'banner-stands' || /retractable|x-stand/i.test(p.slug || '')) return 'stand';
    if (genIsBanner(p)) return 'banner';
    if (p.category === 'flags' || key === 'fl') return 'flag';
    if (key === 'bc' || /business-card/.test(p.slug || '')) return 'card';
    if (/decal|sticker|cling/i.test(p.slug || '')) return 'sticker';
    if (p.category === 'posters' || key === 'po') return 'poster';
    if (['canvas', 'wall-art'].includes(p.category) || key === 'wa') return 'canvas';
    if (['rigid-signs', 'signage', 'real-estate', 'reflective-signs', 'dry-erase', 'magnets'].includes(p.category) || key === 'rs') return 'board';
    return 'flat';
  }
  const usable = p => !!p && ((Array.isArray(p.surfaces) && p.surfaces.length > 0) || !!legacyKeyFor(p));
  const rank = p => (p.designer_key ? 0 : 2) + (p.image_url ? 0 : 1);
  function surfaceOf(p) {
    const s = (p.surfaces || []).find(x => x.key === 'front') || (p.surfaces || [])[0];
    const w = Number(s?.width), h = Number(s?.height);
    return w > 0 && h > 0 ? { w, h, shape: s.shape || 'rect' } : { w: 24, h: 18, shape: 'rect' };
  }
  /** Cards per row in the column's grid now (.pp-grid: minmax(112px, 1fr), gap 8; the list has 10px padding). */
  function gridColumns() {
    const list = $('pp-list');
    const w = list && list.clientWidth ? list.clientWidth - 20 : 244;
    return Math.max(2, Math.floor((w + 8) / 120));
  }
  // cols: cards per row. A wider column shows more of each kind, so its rows fill up.
  function pickProducts(cols = 2) {
    const max = Math.max(MAX_CARDS, cols * 10);
    const all = (Array.isArray(designerProducts) ? designerProducts : []).filter(usable);
    const cur = typeof designerCurrentRecord === 'function' ? designerCurrentRecord() : null;
    const curKind = cur ? kindOf(cur) : currentProduct === 'hat' ? 'hat' : null;
    const out = [];
    const seen = new Set(cur ? [cur.id] : []);
    const add = (p, heading) => { if (p && !seen.has(p.id)) { seen.add(p.id); out.push({ p, kind: kindOf(p), heading }); } };
    // Same category first, then one of each other kind.
    if (cur?.category) {
      const heading = designerTitle(cur.category);
      all.filter(p => p.category === cur.category && !seen.has(p.id)).sort((a, b) => rank(a) - rank(b)).slice(0, cols * 2).forEach(p => add(p, heading));
    }
    // A row of each kind where there are that many (two on the default column): the preferred ones, then the best-ranked.
    for (const k of KIND_ORDER) {
      if (out.length >= max) break;
      if (k === curKind || out.some(x => x.kind === k)) continue;
      const pref = (PREFERRED[k] || []).map(slug => all.find(p => p.slug === slug)).filter(Boolean);
      const rest = all.filter(p => kindOf(p) === k && !pref.includes(p)).sort((a, b) => rank(a) - rank(b));
      [...pref, ...rest].filter(p => !seen.has(p.id)).slice(0, cols).forEach(p => add(p, KIND_HEADING[k]));
    }
    return out.slice(0, max);
  }

  // ── Mockup recipes: draw product + art into an S × S canvas ──
  function sceneBackground(ctx, S) {
    ctx.fillStyle = isDark() ? gradient(ctx, 0, 0, 0, S, [[0, '#34343a'], [1, '#26262b']]) : gradient(ctx, 0, 0, 0, S, [[0, '#fafafa'], [1, '#ececee']]);
    ctx.fillRect(0, 0, S, S);
  }
  function garmentPhoto(p, preferDark) {
    const colors = Array.isArray(p.garment_colors) ? p.garment_colors : [];
    const stocks = (p.pricing && Array.isArray(p.pricing.stocks) ? p.pricing.stocks : []).concat(['']);
    const style = stocks.find(s => colors.some(c => genColorImage(c, s))) ?? '';
    const want = preferDark ? /black|charcoal|navy/i : /white/i;
    const color = colors.find(c => want.test(c.name) && genColorImage(c, style)) || colors.find(c => genColorImage(c, style));
    return color ? { href: genColorImage(color, style), style, color } : null;
  }
  async function drawOnPhoto(ctx, S, href, frame, printPx, tee = false) {
    const [img, sh] = await Promise.all([loadImage(href), shadingFor(href, { tee })]);
    const P = place(frame.w, frame.h, S, 0.05);
    const pr = mapRect(P, 0, 0, frame.w, frame.h);
    ctx.save(); setShadow(ctx, S * 0.04, S * 0.012, 0.14); ctx.drawImage(img, pr.x, pr.y, pr.w, pr.h); ctx.restore();
    const box = mapRect(P, printPx.x, printPx.y, printPx.w, printPx.h);
    composeArt(ctx, S, box, {
      mask: a => a.drawImage(sh.mask || img, pr.x, pr.y, pr.w, pr.h),
      shade: a => {
        a.globalCompositeOperation = 'multiply'; a.drawImage(sh.shadow, pr.x, pr.y, pr.w, pr.h);
        a.globalCompositeOperation = 'screen'; a.drawImage(sh.light, pr.x, pr.y, pr.w, pr.h);
      },
    });
  }
  const RECIPES = {
    // Layered mockup (all-over print tee): the shirt in its color with its lighting, the art
    // over the whole shirt trimmed to it and shaded, then the fabric texture over everything.
    async aop(ctx, S, p) {
      const M = typeof genLayeredMockup === 'function' ? genLayeredMockup(p) : null;
      if (!M) return RECIPES.flat(ctx, S, p);
      const colors = Array.isArray(p.garment_colors) ? p.garment_colors : [];
      const color = (ppDesign?.light ? colors.find(c => /black|navy|charcoal/i.test(c.name)) : null) || colors[0] || { hex: '#ffffff' };
      const [mask, floor, lighting, mul, scr, tex] = await Promise.all(['mask', 'floor', 'lighting', 'shade-mul', 'shade-scr', 'texture'].map(f => loadImage(M.base + f + '.webp')));
      const P = place(M.w, M.h, S, 0.03);
      const pr = mapRect(P, 0, 0, M.w, M.h);
      const draw = (c, img) => c.drawImage(img, pr.x, pr.y, pr.w, pr.h);
      draw(ctx, floor);
      const T = makeCanvas(S, S), t = T.getContext('2d');
      draw(t, mask);
      t.globalCompositeOperation = 'source-in'; t.fillStyle = color.hex; t.fillRect(0, 0, S, S);
      t.globalCompositeOperation = 'source-atop'; t.globalAlpha = genLayeredLightingOpacity(color.hex); draw(t, lighting);
      ctx.drawImage(T, 0, 0);
      const sh = M.shirt;
      composeArt(ctx, S, mapRect(P, sh.x0, sh.y0, sh.x1 - sh.x0, sh.y1 - sh.y0), {
        mask: a => draw(a, mask),
        shade: a => {
          a.globalCompositeOperation = 'multiply'; a.globalAlpha = 0.7; draw(a, mul);
          a.globalCompositeOperation = 'screen'; a.globalAlpha = 0.4; draw(a, scr);
        },
      });
      ctx.save(); ctx.globalCompositeOperation = 'soft-light'; draw(ctx, tex); ctx.restore();
    },
    async tee(ctx, S, p) {
      const ph = garmentPhoto(p, ppDesign?.light);
      if (!ph) return RECIPES.flat(ctx, S, p);
      // The style's photo frame (Long Sleeve Tee photos are taller; same print center and scale).
      const F = (typeof genPhotoFrame === 'function' && genPhotoFrame('garment', ph.style)) || APPAREL_PHOTO_FRAMES['tee'];
      let box;
      const cur = isGeneric(currentProduct) && genApparelKind() === 'garment' ? genSurface() : null;
      if (cur?.full && typeof genTeePhotoRect === 'function') {
        // The design on a Full front / back: the whole shirt.
        const r = genTeePhotoRect(cur);
        box = { x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0 };
      } else if (coverage() === 'full') {
        const [x0, y0, x1, y1] = TEE_FULL_BOX.short;
        box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      } else {
        const s = surfaceOf(p);
        const w = Math.min(s.w, 16) * F.ppi, h = Math.min(s.h, 20) * F.ppi;
        box = { x: F.cx - w / 2, y: F.cy + TEE_LOCATIONS.front.y * F.ppi, w, h };
      }
      await drawOnPhoto(ctx, S, ph.href, F, box, true);
    },
    async hat(ctx, S, p) {
      const ph = garmentPhoto(p, ppDesign?.light);
      if (!ph) return RECIPES.flat(ctx, S, p);
      const F = genPhotoFrame('hat', ph.style);
      const s = genStyleFrontArea('hat', ph.style) || surfaceOf(p);
      const w = (s.w || 4) * F.ppi, h = (s.h || 2.25) * F.ppi;
      await drawOnPhoto(ctx, S, ph.href, F, { x: F.cx - w / 2, y: F.cy - h / 2, w, h });
    },
    async bottle(ctx, S) {
      const colorKey = ppDesign?.light ? 'black' : 'white';
      const base = await loadImage(bottleSvgUrl(colorKey));
      const P = place(BOTTLE.cw, BOTTLE.ch, S, 0.04);
      const r = mapRect(P, 0, 0, BOTTLE.cw, BOTTLE.ch);
      ctx.save(); setShadow(ctx, S * 0.05, S * 0.015, 0.2); ctx.drawImage(base, r.x, r.y, r.w, r.h); ctx.restore();
      const b = bottleBody();
      const body = mapRect(P, b.x, b.y, b.w, b.h);
      // The 2½" × 4½" silk-screen area (getBbPrintArea's default), or the whole body for full print.
      const imp = BB_IMPRINT['silkscreen'];
      const iw = Math.min(Math.round(imp.w * 40), 118), ih = Math.min(Math.round(imp.h * 32), BOTTLE.bodyH - 20);
      const area = coverage() === 'full' ? b : { x: BOTTLE.cx - iw / 2, y: BOTTLE.bodyTop + (BOTTLE.bodyH - ih) / 2, w: iw, h: ih };
      composeArt(ctx, S, mapRect(P, area.x, area.y, area.w, area.h), {
        clip: a => roundRectPath(a, body, BOTTLE.bodyRx * P.k),
        shade: a => bottleShadeCanvas(a, body),
      });
    },
    async yard(ctx, S, p) {
      const s = surfaceOf(p);
      const stW = Math.min(YARD_SIGN.stakeWidthIn, s.w * 0.6), stH = stW / YARD_SIGN.stakeAspect;
      const P = place(s.w, s.h + stH, S, 0.07);
      const [board, stake] = await Promise.all([loadImage(YARD_SIGN.board.white), loadImage(YARD_SIGN.stake).catch(() => null)]);
      if (stake) { const st = mapRect(P, (s.w - stW) / 2, s.h * 0.985, stW, stH); ctx.drawImage(stake, st.x, st.y, st.w, st.h); }
      const r = mapRect(P, 0, 0, s.w, s.h);
      ctx.save(); setShadow(ctx, S * 0.035, S * 0.01, 0.18); ctx.drawImage(board, r.x, r.y, r.w, r.h); ctx.restore();
      composeArt(ctx, S, r, { clip: a => a.rect(r.x, r.y, r.w, r.h), shade: a => { a.globalCompositeOperation = 'multiply'; a.drawImage(board, r.x, r.y, r.w, r.h); } });
    },
    async banner(ctx, S, p) {
      const s = surfaceOf(p);
      const land = s.w >= s.h, A = Math.max(s.w, s.h) / Math.min(s.w, s.h);
      const tex = BANNER_TEXTURES.reduce((b, t) => (Math.abs(Math.log(t.aspect / A)) < Math.abs(Math.log(b.aspect / A)) ? t : b));
      const img = await loadImage(tex.src);
      const P = place(s.w, s.h, S, 0.08);
      const r = mapRect(P, 0, 0, s.w, s.h);
      const drawTex = c => {
        if (land) { c.drawImage(img, r.x, r.y, r.w, r.h); return; }
        c.save(); c.translate(r.x + r.w, r.y); c.rotate(Math.PI / 2); c.drawImage(img, 0, 0, r.h, r.w); c.restore();
      };
      ctx.save(); setShadow(ctx, S * 0.035, S * 0.01, 0.18); ctx.fillStyle = '#fff'; ctx.fillRect(r.x, r.y, r.w, r.h); ctx.restore();
      drawTex(ctx);
      composeArt(ctx, S, r, { clip: a => a.rect(r.x, r.y, r.w, r.h), shade: a => { a.globalCompositeOperation = 'multiply'; drawTex(a); } });
      // Grommets at the corners and about every 24".
      const gr = Math.max(1.6, Math.min(r.w, r.h) * 0.022), inset = gr * 2.2;
      const along = (len, inches) => Math.max(1, Math.round(inches / 24));
      const pts = [];
      const nx = along(r.w, s.w), ny = along(r.h, s.h);
      for (let i = 0; i <= nx; i++) { const x = r.x + inset + (i / nx) * (r.w - 2 * inset); pts.push([x, r.y + inset], [x, r.y + r.h - inset]); }
      for (let j = 1; j < ny; j++) { const y = r.y + inset + (j / ny) * (r.h - 2 * inset); pts.push([r.x + inset, y], [r.x + r.w - inset, y]); }
      pts.forEach(([x, y]) => {
        ctx.beginPath(); ctx.arc(x, y, gr, 0, Math.PI * 2); ctx.fillStyle = '#c3c7cc'; ctx.fill();
        ctx.lineWidth = Math.max(0.6, gr * 0.3); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, gr * 0.5, 0, Math.PI * 2); ctx.fillStyle = '#8b9096'; ctx.fill();
      });
    },
    async stand(ctx, S, p) {
      const s = surfaceOf(p);
      const baseH = s.h * 0.05, railH = s.h * 0.014;
      const P = place(s.w * 1.16, s.h + baseH + railH, S, 0.05);
      const ban = mapRect(P, s.w * 0.08, railH, s.w, s.h);
      const base = mapRect(P, 0, railH + s.h - baseH * 0.15, s.w * 1.16, baseH);
      // Floor shadow, pole, banner, top rail, base.
      ctx.fillStyle = 'rgba(0,0,0,.12)';
      ctx.beginPath(); ctx.ellipse(base.x + base.w / 2, base.y + base.h * 1.05, base.w * 0.55, base.h * 0.45, 0, 0, Math.PI * 2); ctx.fill();
      ctx.save(); setShadow(ctx, S * 0.03, S * 0.008, 0.18); ctx.fillStyle = '#fff'; ctx.fillRect(ban.x, ban.y, ban.w, ban.h); ctx.restore();
      composeArt(ctx, S, ban, { clip: a => a.rect(ban.x, ban.y, ban.w, ban.h), shade: a => {
        a.globalCompositeOperation = 'multiply';
        a.fillStyle = gradient(a, ban.x, 0, ban.x + ban.w, 0, [[0, '#e2e2e2'], [0.08, '#fbfbfb'], [0.5, '#ffffff'], [0.92, '#f7f7f7'], [1, '#dcdcdc']]);
        a.fillRect(ban.x, ban.y, ban.w, ban.h);
      } });
      const rail = mapRect(P, s.w * 0.07, 0, s.w * 1.02, railH * 1.6);
      ctx.fillStyle = gradient(ctx, 0, rail.y, 0, rail.y + rail.h, [[0, '#71717a'], [1, '#3f3f46']]);
      ctx.beginPath(); roundRectPath(ctx, rail, rail.h / 2); ctx.fill();
      ctx.fillStyle = gradient(ctx, 0, base.y, 0, base.y + base.h, [[0, '#a1a1aa'], [0.35, '#71717a'], [1, '#3f3f46']]);
      ctx.beginPath(); roundRectPath(ctx, base, base.h * 0.35); ctx.fill();
    },
    async aframe(ctx, S) {
      // /mockups/Products/a-frame-white.svg (665 × 1201) and its insert (see _afDims in designer.html).
      const img = await loadImage('/mockups/Products/a-frame-white.svg');
      const P = place(665, 1201, S, 0.04);
      const fr = mapRect(P, 0, 0, 665, 1201);
      const ins = mapRect(P, 23.369, 191.386, 617.626, 922.285);
      const rad = 12.353 * P.k;
      ctx.save(); setShadow(ctx, S * 0.04, S * 0.012, 0.18); ctx.drawImage(img, fr.x, fr.y, fr.w, fr.h); ctx.restore();
      ctx.save(); ctx.beginPath(); roundRectPath(ctx, ins, rad); ctx.clip(); ctx.fillStyle = '#fff'; ctx.fillRect(ins.x, ins.y, ins.w, ins.h); ctx.restore();
      composeArt(ctx, S, ins, { clip: a => roundRectPath(a, ins, rad) });
      ctx.save(); ctx.beginPath(); roundRectPath(ctx, ins, rad); ctx.clip();
      const sh = ins.h * 0.17;
      ctx.fillStyle = gradient(ctx, 0, ins.y, 0, ins.y + sh, [[0, 'rgba(0,0,0,.3)'], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(ins.x, ins.y, ins.w, sh);
      ctx.fillStyle = gradient(ctx, 0, ins.y + ins.h - sh, 0, ins.y + ins.h, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.3)']]); ctx.fillRect(ins.x, ins.y + ins.h - sh, ins.w, sh);
      ctx.restore();
    },
    async flag(ctx, S, p) {
      const T = FL_FEATHER_TEMPLATES['feather-m'];
      const teardrop = /teardrop/i.test(`${p.slug} ${p.name}`);
      const path = new Path2D(teardrop && typeof genShapePath === 'function' ? genShapePath('teardrop', 250, 1000) : T.d);
      const fw = teardrop ? 250 : T.w, fh = teardrop ? 1000 : 1216;
      const sceneH = fh * 1.12;
      const P = place(fw, sceneH, S, 0.05);
      const poleX = teardrop ? 0 : 11.886;
      ctx.save(); ctx.setTransform(P.k, 0, 0, P.k, P.ox, P.oy);
      ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(poleX, 4); ctx.lineTo(poleX, sceneH - 10); ctx.stroke();
      ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(poleX - 60, sceneH - 6); ctx.lineTo(poleX + 60, sceneH - 6); ctx.stroke();
      setShadow(ctx, 18, 6, 0.16); ctx.fillStyle = '#fff'; ctx.fill(path); clearShadow(ctx);
      ctx.restore();
      const box = mapRect(P, poleX, 0, fw - poleX, fh);
      composeArt(ctx, S, box, {
        mask: a => { a.save(); a.setTransform(P.k, 0, 0, P.k, P.ox, P.oy); a.fillStyle = '#000'; a.fill(path); a.restore(); },
        shade: a => {
          a.globalCompositeOperation = 'multiply';
          a.fillStyle = gradient(a, box.x, 0, box.x + box.w, 0, [[0, '#dedede'], [0.45, '#ffffff'], [0.75, '#f2f2f2'], [1, '#d6d6d6']]);
          a.fillRect(box.x, box.y, box.w, box.h);
        },
      });
    },
    async card(ctx, S, p) {
      const s = surfaceOf(p);
      const P = place(s.w * 1.12, s.h * 1.3, S, 0.08);
      const back = mapRect(P, s.w * 0.12, 0, s.w, s.h);
      const front = mapRect(P, 0, s.h * 0.3, s.w, s.h);
      const rad = Math.min(front.w, front.h) * 0.05;
      ctx.save(); ctx.translate(back.x + back.w / 2, back.y + back.h / 2); ctx.rotate(-0.08);
      setShadow(ctx, S * 0.03, S * 0.008, 0.16); ctx.fillStyle = isDark() ? '#e4e4e7' : '#f4f4f5';
      ctx.beginPath(); roundRectPath(ctx, { x: -back.w / 2, y: -back.h / 2, w: back.w, h: back.h }, rad); ctx.fill(); ctx.restore();
      ctx.save(); setShadow(ctx, S * 0.035, S * 0.01, 0.2); ctx.fillStyle = '#fff'; ctx.beginPath(); roundRectPath(ctx, front, rad); ctx.fill(); ctx.restore();
      composeArt(ctx, S, front, { clip: a => roundRectPath(a, front, rad) });
    },
    async sticker(ctx, S, p) {
      const s = surfaceOf(p);
      const P = place(s.w, s.h, S, 0.12);
      const r = mapRect(P, 0, 0, s.w, s.h);
      const rad = Math.min(r.w, r.h) * 0.1, m = Math.min(r.w, r.h) * 0.06;
      ctx.save(); setShadow(ctx, S * 0.03, S * 0.01, 0.2); ctx.fillStyle = '#fff'; ctx.beginPath(); roundRectPath(ctx, r, rad); ctx.fill(); ctx.restore();
      const inner = { x: r.x + m, y: r.y + m, w: r.w - 2 * m, h: r.h - 2 * m };
      composeArt(ctx, S, inner, { clip: a => roundRectPath(a, inner, Math.max(0, rad - m)) });
      ctx.fillStyle = gradient(ctx, r.x, r.y, r.x + r.w, r.y + r.h, [[0, 'rgba(255,255,255,0)'], [0.45, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,255,255,.28)'], [0.56, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']]);
      ctx.beginPath(); roundRectPath(ctx, r, rad); ctx.fill();
    },
    async poster(ctx, S, p) { return flatPiece(ctx, S, p, { pad: 0.1 }); },
    async canvas(ctx, S, p) { return flatPiece(ctx, S, p, { pad: 0.12, wrap: true }); },
    async board(ctx, S, p) { return flatPiece(ctx, S, p, { pad: 0.1, edge: true }); },
    async flat(ctx, S, p) { return flatPiece(ctx, S, p, { pad: 0.1 }); },
  };
  function flatPiece(ctx, S, p, opts) {
    const s = surfaceOf(p);
    const P = place(s.w, s.h, S, opts.pad);
    const r = mapRect(P, 0, 0, s.w, s.h);
    const circle = s.shape === 'circle';
    const outline = c => { if (circle) c.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2); else c.rect(r.x, r.y, r.w, r.h); };
    if (opts.edge) { ctx.fillStyle = '#c9c9c6'; ctx.fillRect(r.x + 1.5, r.y + 2, r.w, r.h); }
    ctx.save(); setShadow(ctx, S * 0.035, S * 0.012, 0.2); ctx.fillStyle = '#fff'; ctx.beginPath(); outline(ctx); ctx.fill(); ctx.restore();
    composeArt(ctx, S, r, { clip: outline });
    if (opts.wrap) {
      const e = Math.max(2, Math.min(r.w, r.h) * 0.035);
      ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(r.x + r.w - e, r.y, e, r.h);
      ctx.fillStyle = 'rgba(0,0,0,.1)'; ctx.fillRect(r.x, r.y + r.h - e, r.w - e, e);
    }
    ctx.strokeStyle = 'rgba(0,0,0,.1)'; ctx.lineWidth = 1; ctx.beginPath(); outline(ctx); ctx.stroke();
  }
  function bottleShadeCanvas(a, body) {
    a.globalCompositeOperation = 'multiply';
    a.fillStyle = gradient(a, body.x, 0, body.x + body.w, 0, BOTTLE_SHADE.multiply); a.fillRect(body.x, body.y, body.w, body.h);
    a.fillStyle = gradient(a, 0, body.y, 0, body.y + body.h, BOTTLE_SHADE.ends); a.fillRect(body.x, body.y, body.w, body.h);
    a.globalCompositeOperation = 'screen';
    a.fillStyle = gradient(a, body.x, 0, body.x + body.w, 0, BOTTLE_SHADE.screen); a.fillRect(body.x, body.y, body.w, body.h);
  }
  // The bike bottle as buildBottleSVG draws it (lid, nub, body), without the imprint guide.
  const bottleUrls = {};
  function bottleSvgUrl(colorKey) {
    if (bottleUrls[colorKey]) return bottleUrls[colorKey];
    const { cw, ch, cx, bodyTop, bodyH, bodyW, bodyRx } = BOTTLE;
    const lidTop = 28, lidH = 44, lidW = 64, nubTop = 14, nubH = 18, nubW = 22;
    const color = (BB_COLORS[colorKey] || BB_COLORS.white).hex;
    const darkBody = colorKey === 'black';
    const hi = darkBody ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.48)';
    const lo = darkBody ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.13)';
    const svg = `<svg xmlns="${SVGNS}" viewBox="0 0 ${cw} ${ch}" width="${cw * 2}" height="${ch * 2}"><defs>
      <linearGradient id="b" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="${lo}"/><stop offset="16%" stop-color="${hi}"/><stop offset="48%" stop-color="rgba(255,255,255,0)"/><stop offset="100%" stop-color="${lo}"/></linearGradient>
      <linearGradient id="l" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="rgba(0,0,0,0.55)"/><stop offset="38%" stop-color="rgba(255,255,255,0.14)"/><stop offset="100%" stop-color="rgba(0,0,0,0.55)"/></linearGradient></defs>
      <rect x="${cx - nubW / 2}" y="${nubTop}" width="${nubW}" height="${nubH}" rx="5" fill="#111"/>
      <rect x="${cx - lidW / 2}" y="${lidTop}" width="${lidW}" height="${lidH}" rx="8" fill="#18181b"/><rect x="${cx - lidW / 2}" y="${lidTop}" width="${lidW}" height="${lidH}" rx="8" fill="url(#l)"/>
      <rect x="${cx - bodyW / 2}" y="${bodyTop}" width="${bodyW}" height="${bodyH}" rx="${bodyRx}" fill="${color}"/><rect x="${cx - bodyW / 2}" y="${bodyTop}" width="${bodyW}" height="${bodyH}" rx="${bodyRx}" fill="url(#b)"/>
      <ellipse cx="${cx}" cy="${bodyTop + bodyH - 4}" rx="${bodyW / 2 - 4}" ry="6" fill="${darkBody ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)'}"/>
      <rect x="${cx - bodyW / 2}" y="${bodyTop}" width="${bodyW}" height="${bodyH}" rx="${bodyRx}" fill="none" stroke="rgba(0,0,0,0.1)"/></svg>`;
    bottleUrls[colorKey] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    return bottleUrls[colorKey];
  }

  // ── Cards ─────────────────────────────────────────────────
  const cards = new Set();  // mounted card elements
  let observer = null;
  function ensureObserver() {
    if (observer || typeof IntersectionObserver !== 'function') return observer;
    observer = new IntersectionObserver(entries => {
      entries.forEach(e => {
        e.target._ppVisible = e.isIntersecting;
        if (e.isIntersecting) drawCard(e.target);
      });
    }, { root: null, rootMargin: '160px 0px' });
    return observer;
  }
  function cardStamp() { return `${ppDesign ? ppDesign.ver : 'none'}|${isDark() ? 'd' : 'l'}|${coverage() || ''}|${isGeneric(currentProduct) && genApparelKind() === 'garment' && genSurface()?.full ? 'F' : ''}`; }
  /** The product with the design on it, as an S × S canvas. */
  async function paintProduct(p, S) {
    const off = makeCanvas(S, S), ctx = off.getContext('2d');
    try {
      sceneBackground(ctx, S);
      await (RECIPES[kindOf(p)] || RECIPES.flat)(ctx, S, p);
    } catch (err) {
      // A photo that won't load: the flat piece instead.
      try { const c2 = off.getContext('2d'); c2.globalCompositeOperation = 'source-over'; sceneBackground(c2, S); flatPiece(c2, S, p, { pad: 0.1 }); } catch { /* leave the background */ }
    }
    return off;
  }
  const cardProduct = card => (designerProducts || []).find(x => x.id === card.dataset.id);
  async function drawCard(card) {
    if (!card.isConnected) { cards.delete(card); return; }
    const p = cardProduct(card);
    const canvas = card.querySelector('canvas');
    if (!p || !canvas) return;
    // Drawn at the card's size (the column is resizable): a wider column redraws sharper.
    const css = Math.max(80, canvas.clientWidth || 110);
    const S = Math.round(css * Math.min(2, Math.max(1, window.devicePixelRatio || 1)) / 16) * 16;
    const stamp = `${cardStamp()}|${S}`;
    if (card._ppStamp === stamp || card._ppDrawing === stamp) return;
    card._ppDrawing = stamp;
    const off = await paintProduct(p, S);
    if (card._ppDrawing !== stamp) return; // superseded by a newer design
    canvas.width = S; canvas.height = S;
    canvas.getContext('2d').drawImage(off, 0, 0);
    card._ppStamp = stamp;
    card._ppDrawing = null;
    card.classList.remove('pp-loading');
  }
  function syncEmptyNotes() {
    const empty = !(Array.isArray(layers) && layers.some(l => l.el)) || ppDesign?.empty === true;
    document.querySelectorAll('.pp-empty-note').forEach(el => { el.hidden = !empty; });
  }
  function redrawCards() {
    syncEmptyNotes();
    cards.forEach(card => {
      if (!card.isConnected) { cards.delete(card); return; }
      if (card._ppVisible || !observer) drawCard(card);
    });
    if (hoverCard && $('pp-hover')?.classList.contains('pp-on')) showHover(hoverCard);
  }

  // ── Hover / focus preview: the card's product, bigger, left of the column ──
  let hoverCard = null, hoverTimer = 0, hoverToken = 0;
  function hoverBox() {
    let el = $('pp-hover');
    if (!el) {
      el = document.createElement('div');
      el.id = 'pp-hover';
      el.setAttribute('aria-hidden', 'true'); // the card's own label says it all
      el.innerHTML = '<canvas width="8" height="8"></canvas><div class="pp-hover-name"></div><div class="pp-hover-price"></div>';
      document.body.appendChild(el);
    }
    el.classList.toggle('pp-dark', isDark());
    return el;
  }
  function queueHover(card) {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => showHover(card), HOVER_DELAY_MS);
  }
  function showHover(card) {
    const col = $('pp-col');
    if (!card?.isConnected || !col || col.hidden || !col.contains(card) || window.innerWidth < 1024 || document.body.classList.contains('dn-resizing')) return;
    const p = cardProduct(card);
    if (!p) return;
    const cr = col.getBoundingClientRect(), r = card.getBoundingClientRect();
    if (r.bottom < cr.top || r.top > cr.bottom) return;
    const PAD = 8, INFO = 46;
    // Left of the column, over the canvas; as big as fits (and clearly bigger than the card).
    const size = Math.round(Math.min(360, cr.left - 56 - 32, window.innerHeight - 96 - INFO - 24));
    if (size < Math.max(170, r.width * 1.3)) return; // no room: the card's own zoom has to do
    const el = hoverBox();
    const H = size + INFO;
    const left = cr.left - size - 14;
    const top = Math.max(100, Math.min(window.innerHeight - H - 10, r.top + r.height / 2 - H / 2));
    el.style.width = `${size}px`;
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
    el.style.transformOrigin = `100% ${Math.round(Math.max(0, Math.min(H, r.top + r.height / 2 - top)))}px`; // grows out of the card
    el.querySelector('.pp-hover-name').textContent = p.name || '';
    el.querySelector('.pp-hover-price').textContent = p.from_price != null ? `From ${designerMoney(p.from_price)}` : 'Custom quote';
    const cv = el.querySelector('canvas');
    const S = Math.round((size - 2 * PAD) * Math.min(2, Math.max(1, window.devicePixelRatio || 1)));
    if (cv.width !== S) { cv.width = S; cv.height = S; }
    const ctx = cv.getContext('2d');
    const token = ++hoverToken;
    const stamp = `${cardStamp()}|${S}`;
    const big = card._ppBig;
    if (big && big.stamp === stamp) ctx.drawImage(big.canvas, 0, 0);
    else {
      // The card's picture at once, then a sharp one at this size.
      const small = card.querySelector('canvas');
      ctx.imageSmoothingQuality = 'high';
      if (small && small.width > 8) ctx.drawImage(small, 0, 0, S, S);
      paintProduct(p, S).then(off => {
        card._ppBig = { stamp, canvas: off };
        if (token === hoverToken) ctx.drawImage(off, 0, 0);
      });
    }
    hoverCard?.classList.remove('pp-hovered');
    hoverCard = card;
    card.classList.add('pp-hovered');
    el.classList.add('pp-on');
  }
  function hideHover() {
    clearTimeout(hoverTimer);
    hoverToken++;
    hoverCard?.classList.remove('pp-hovered');
    hoverCard = null;
    $('pp-hover')?.classList.remove('pp-on');
  }
  function buildList(container) {
    hideHover();
    cards.forEach(c => { if (container.contains(c)) { observer?.unobserve(c); cards.delete(c); } });
    container.innerHTML = '';
    const note = text => { const d = document.createElement('div'); d.className = 'pp-note'; d.textContent = text; container.appendChild(d); };
    if (!currentProduct) { note('Choose a product to see your design on others.'); return; }
    if (!designerProducts?.length) { note(designerCatalogStatus === 'loading' ? 'Loading products…' : 'Products are unavailable right now.'); return; }
    const cols = container.id === 'pp-list' ? gridColumns() : 2;
    container._ppCols = cols;
    const picks = pickProducts(cols);
    if (!picks.length) { note('No other products to show.'); return; }
    note('Add text, a logo or an image and it shows up on each product.');
    container.lastChild.classList.add('pp-empty-note');
    syncEmptyNotes();
    const groups = new Map();
    picks.forEach(x => { if (!groups.has(x.heading)) groups.set(x.heading, []); groups.get(x.heading).push(x.p); });
    const obs = ensureObserver();
    for (const [heading, items] of groups) {
      const h = document.createElement('div');
      h.className = 'pp-h';
      h.textContent = heading;
      const grid = document.createElement('div');
      grid.className = 'pp-grid';
      items.forEach(p => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'pp-card pp-loading';
        card.dataset.id = p.id;
        card.title = `Switch to ${p.name}. Your design comes with you.`;
        card.setAttribute('aria-label', `${p.name}, ${p.from_price != null ? `from ${designerMoney(p.from_price)}` : 'custom quote'}. Switch to this product and keep your design.`);
        card.innerHTML = `<canvas class="pp-thumb" width="220" height="220" aria-hidden="true"></canvas><span class="pp-name"></span><span class="pp-price"></span>`;
        card.querySelector('.pp-name').textContent = p.name;
        card.querySelector('.pp-price').textContent = p.from_price != null ? `From ${designerMoney(p.from_price)}` : 'Custom quote';
        card.addEventListener('click', () => switchTo(p.id));
        card.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') queueHover(card); });
        card.addEventListener('pointerleave', hideHover);
        card.addEventListener('focus', () => { if (card.matches(':focus-visible')) queueHover(card); });
        card.addEventListener('blur', hideHover);
        grid.appendChild(card);
        cards.add(card);
        if (obs) obs.observe(card);
      });
      container.appendChild(h);
      container.appendChild(grid);
    }
    if (!obs) redrawCards();
  }

  // ── Switching product, keeping the design ─────────────────
  function switchTo(id) {
    hideHover();
    const rec = (designerProducts || []).find(p => p.id === id);
    if (!rec || typeof selectDesignerProduct !== 'function') return;
    const from = getPrintAreaBounds();
    const had = (layers || []).some(l => l.el);
    if (window.innerWidth < 1024 && typeof closeMobileFlyout === 'function') closeMobileFlyout();
    selectDesignerProduct(id);
    const to = getPrintAreaBounds();
    // The design keeps its proportions, scaled to fit the new print area and centred like before.
    if (had && from.aw > 0 && from.ah > 0 && to.aw > 0 && to.ah > 0) {
      const k = Math.min(to.aw / from.aw, to.ah / from.ah);
      const fcx = from.ax + from.aw / 2, fcy = from.ay + from.ah / 2, tcx = to.ax + to.aw / 2, tcy = to.ay + to.ah / 2;
      layers.forEach(l => {
        if (!l.el) return;
        l.x = tcx + (l.x - fcx) * k;
        l.y = tcy + (l.y - fcy) * k;
        l.scaleX = (l.scaleX ?? l.scale ?? 1) * k;
        l.scaleY = (l.scaleY ?? l.scale ?? 1) * k;
        l.scale = Math.sqrt(l.scaleX * l.scaleY);
        applyLayerTransform(l);
      });
      if (typeof updateSelectionBox === 'function') updateSelectionBox();
      if (typeof hideProductPlaceholder === 'function') hideProductPlaceholder();
    }
    if (typeof dnToast === 'function') dnToast(had ? `Your design is now on ${rec.name}. Check its size and options.` : `Switched to ${rec.name}.`, 'success', 3500);
  }

  // ── Column, collapsed tab and phone button ────────────────
  function injectStyles() {
    if ($('pp-style')) return;
    const st = document.createElement('style');
    st.id = 'pp-style';
    st.textContent = `
      #pp-col { width: 264px; flex-shrink: 0; background: #fff; border-left: 1px solid #e4e4e7; display: flex; flex-direction: column; min-height: 0; position: relative; }
      #pp-col[hidden], #pp-tab[hidden] { display: none !important; }
      .pp-head { display: flex; align-items: flex-start; gap: 8px; padding: 12px 12px 10px; border-bottom: 1px solid #f0f0f0; flex-shrink: 0; }
      .pp-title { font-size: 13px; font-weight: 700; color: #18181b; line-height: 1.3; }
      .pp-sub { font-size: 11px; color: #71717a; margin-top: 2px; line-height: 1.35; }
      .pp-hide { margin-left: auto; flex-shrink: 0; width: 26px; height: 26px; border-radius: 6px; border: none; background: none; color: #a1a1aa; cursor: pointer; display: flex; align-items: center; justify-content: center; }
      .pp-hide:hover { background: #f4f4f5; color: #18181b; }
      .pp-list { flex: 1; overflow-y: auto; padding: 0 10px 16px; }
      .pp-h { font-size: 10px; font-weight: 700; color: #a1a1aa; text-transform: uppercase; letter-spacing: .05em; margin: 12px 2px 6px; }
      /* Two columns at the default width; more (and bigger cards) as the column widens. */
      .pp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 8px; }
      .pp-card { display: flex; flex-direction: column; border: 1.5px solid #e4e4e7; border-radius: 9px; background: #fff; cursor: pointer; overflow: hidden; text-align: left; padding: 0; font: inherit; transition: border-color .12s, box-shadow .12s; min-width: 0; }
      .pp-card:hover, .pp-card.pp-hovered { border-color: #93c5fd; box-shadow: 0 2px 10px rgba(0,0,0,.07); }
      .pp-card:focus-visible { outline: 2px solid #2563eb; outline-offset: 1px; }
      .pp-thumb { display: block; width: 100%; aspect-ratio: 1 / 1; height: auto; background: #f1f1f3; transition: transform .28s cubic-bezier(.2,.8,.2,1); }
      .pp-card:hover .pp-thumb, .pp-card:focus-visible .pp-thumb, .pp-card.pp-hovered .pp-thumb { transform: scale(1.07); }
      #pp-hover { position: fixed; z-index: 35; pointer-events: none; padding: 8px; border-radius: 14px; background: #fff; border: 1px solid #e4e4e7; box-shadow: 0 18px 50px rgba(0,0,0,.22); opacity: 0; visibility: hidden; transform: scale(.88); transition: opacity .16s ease, transform .22s cubic-bezier(.2,.8,.2,1), visibility 0s linear .22s; }
      #pp-hover.pp-on { opacity: 1; visibility: visible; transform: none; transition: opacity .16s ease, transform .22s cubic-bezier(.2,.8,.2,1), visibility 0s; }
      #pp-hover canvas { display: block; width: 100%; height: auto; aspect-ratio: 1 / 1; border-radius: 9px; background: #f1f1f3; }
      .pp-hover-name { font-size: 13px; font-weight: 700; color: #18181b; line-height: 1.3; padding: 8px 4px 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .pp-hover-price { font-size: 11.5px; color: #71717a; padding: 2px 4px 2px; }
      #pp-hover.pp-dark { background: #232327; border-color: #3f3f46; }
      #pp-hover.pp-dark canvas { background: #2c2c31; }
      #pp-hover.pp-dark .pp-hover-name { color: #f4f4f5; }
      #pp-hover.pp-dark .pp-hover-price { color: #a1a1aa; }
      @media (prefers-reduced-motion: reduce) {
        .pp-thumb, #pp-hover, #pp-hover.pp-on { transition: none; }
        .pp-card:hover .pp-thumb, .pp-card:focus-visible .pp-thumb, .pp-card.pp-hovered .pp-thumb { transform: none; }
        #pp-hover { transform: none; }
      }
      .pp-loading .pp-thumb { animation: pp-pulse 1.2s ease-in-out infinite; }
      @keyframes pp-pulse { 50% { opacity: .55; } }
      .pp-name { display: block; font-size: 11.5px; font-weight: 600; color: #18181b; line-height: 1.25; padding: 7px 8px 0; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .pp-price { display: block; font-size: 10.5px; color: #71717a; padding: 2px 8px 8px; }
      .pp-note { font-size: 11.5px; color: #71717a; line-height: 1.45; padding: 12px 4px 2px; }
      #pp-tab { flex-shrink: 0; width: 34px; border: none; border-left: 1px solid #e4e4e7; background: #fff; color: #52525b; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 14px 0; font: inherit; font-size: 11px; font-weight: 600; }
      #pp-tab span { writing-mode: vertical-rl; transform: rotate(180deg); letter-spacing: .02em; }
      #pp-tab:hover { background: #fafafa; color: #18181b; }
      #pp-mob-btn { position: absolute; left: 12px; bottom: 74px; z-index: 12; display: none; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 999px; border: 1px solid #e4e4e7; background: rgba(255,255,255,.96); color: #18181b; font-size: 12px; font-weight: 600; box-shadow: 0 4px 14px rgba(0,0,0,.12); cursor: pointer; }
      #pp-mob-btn[hidden] { display: none !important; }
      .pp-mob-panel .pp-head { border-bottom: none; padding-bottom: 2px; }
      .pp-mob-panel .pp-list { padding: 0 12px 20px; }
      .pp-mob-panel .pp-grid { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }
      @media (max-width: 1023px) { #pp-col, #pp-tab, #pp-hover { display: none !important; } #pp-mob-btn { display: flex; } }
      #pp-col.pp-dark, #pp-tab.pp-dark { background: #18181b; border-left-color: #27272a; }
      .pp-dark .pp-head { border-bottom-color: #27272a; }
      .pp-dark .pp-title, .pp-dark .pp-name { color: #f4f4f5; }
      .pp-dark .pp-sub, .pp-dark .pp-price, .pp-dark .pp-note { color: #a1a1aa; }
      .pp-dark .pp-h { color: #71717a; }
      .pp-dark .pp-card { background: #232327; border-color: #3f3f46; }
      .pp-dark .pp-card:hover { border-color: #60a5fa; }
      .pp-dark .pp-thumb { background: #2c2c31; }
      .pp-dark .pp-hide:hover { background: #27272a; color: #fff; }
      #pp-tab.pp-dark { color: #d4d4d8; }
      #pp-tab.pp-dark:hover { background: #27272a; color: #fff; }
    `;
    document.head.appendChild(st);
  }
  const ICON_LAYERS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>';
  function columnWanted() {
    const saved = (() => { try { return localStorage.getItem(COLUMN_KEY); } catch { return null; } })();
    if (saved === 'open') return true;
    if (saved === 'closed') return false;
    return window.innerWidth >= 1280; // narrower desktops keep the canvas room; the tab opens it
  }
  function mountColumn() {
    const canvasBg = document.querySelector('.canvas-bg');
    if (!canvasBg || $('pp-col')) return;
    const col = document.createElement('aside');
    col.id = 'pp-col';
    col.setAttribute('aria-label', 'Your design on other products');
    col.innerHTML = `
      <div class="pp-head">
        <div><div class="pp-title">On other products</div><div class="pp-sub">Your design, fitted to each one. Click to switch.</div></div>
        <button type="button" class="pp-hide" title="Hide" aria-label="Hide other products"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg></button>
      </div>
      <div class="pp-list thin-scroll" id="pp-list"></div>
      <div class="dn-resizer pp-resize" style="left:-6px;" tabindex="0" aria-label="Resize the other products column"><span class="dn-resizer-knob"></span></div>`;
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.id = 'pp-tab';
    tab.title = 'See your design on other products';
    tab.innerHTML = `${ICON_LAYERS}<span>Other products</span>`;
    canvasBg.after(col);
    col.after(tab);
    col.querySelector('.pp-hide').addEventListener('click', () => setColumn(false));
    col.querySelector('.pp-list').addEventListener('scroll', hideHover, { passive: true });
    col.addEventListener('keydown', e => { if (e.key === 'Escape') hideHover(); });
    // Drag the left edge (or focus it and use the arrow keys) to resize: more and bigger cards.
    if (typeof window.dnMakeResizable === 'function') {
      window.dnMakeResizable({
        target: col, handle: col.querySelector('.pp-resize'), edge: 'left',
        key: COLUMN_WIDTH.key, min: COLUMN_WIDTH.min, max: COLUMN_WIDTH.max, def: COLUMN_WIDTH.def,
        onStart: hideHover,
        // More cards per row: pick more products of each kind; else redraw the cards at their new size.
        onEnd: () => { const list = $('pp-list'); if (list && list._ppCols !== gridColumns()) refreshList(true); else redrawCards(); },
      });
    }
    tab.addEventListener('click', () => setColumn(true));
    const mob = document.createElement('button');
    mob.type = 'button';
    mob.id = 'pp-mob-btn';
    mob.innerHTML = `${ICON_LAYERS}On other products`;
    mob.addEventListener('click', openMobile);
    canvasBg.appendChild(mob);
    applyColumnState(columnWanted(), false);
  }
  function applyColumnState(open, refit = true) {
    const col = $('pp-col'), tab = $('pp-tab');
    if (!col || !tab) return;
    col.hidden = !open;
    tab.hidden = open;
    if (!open) hideHover();
    if (open && typeof window.dnReclampPanels === 'function') window.dnReclampPanels();
    if (open) refreshList(true);
    if (refit) refitCanvas();
  }
  function setColumn(open) {
    try { localStorage.setItem(COLUMN_KEY, open ? 'open' : 'closed'); } catch { /* private mode */ }
    applyColumnState(open);
  }
  /** The canvas area changed width: zoom the generic canvas to fit again (as genAutoFit does on load). */
  function refitCanvas() {
    if (typeof window.dnRefitCanvas === 'function') { window.dnRefitCanvas(); return; }
    const svg = $('card-svg');
    if (!svg || !isGeneric(currentProduct) || typeof genAutoFit !== 'function') return;
    const w = Number(svg.getAttribute('width')), h = Number(svg.getAttribute('height'));
    if (w > 0 && h > 0) genAutoFit(`pp-refit:${Date.now()}`, w, h);
  }
  function openMobile() {
    if (typeof openMobileFlyout !== 'function') return;
    openMobileFlyout(`<div class="pp-mob-panel"><div class="pp-head"><div><div class="pp-title">Your design on other products</div><div class="pp-sub">Tap one to switch. Your design comes with you.</div></div></div><div class="pp-list" id="pp-mob-list"></div></div>`);
    const list = $('pp-mob-list');
    if (list) buildList(list);
    if (!ppDesign) scheduleRender(0);
  }
  let listKey = null;
  function refreshList(force = false) {
    const col = $('pp-col');
    const list = $('pp-list');
    const mob = $('pp-mob-btn');
    if (mob) mob.hidden = !currentProduct;
    if (!col || !list || col.hidden) return;
    const rec = typeof designerCurrentRecord === 'function' ? designerCurrentRecord() : null;
    const key = `${currentProduct}|${rec?.id || ''}|${coverage() || ''}|${designerProducts?.length || 0}|${designerCatalogStatus}`;
    if (!force && key === listKey) return;
    listKey = key;
    buildList(list);
  }
  function syncTheme() {
    const dark = isDark();
    ['pp-col', 'pp-tab', 'pp-hover'].forEach(id => $(id)?.classList.toggle('pp-dark', dark));
    redrawCards();
  }

  // ── Wiring ────────────────────────────────────────────────
  window.ppAfterBuildCanvas = function ppAfterBuildCanvas() {
    try { applyCanvasRealism(); } catch (err) { console.warn('Canvas shading failed:', err); }
    refreshList();
    scheduleRender();
  };
  window.ppOpenOtherProducts = function () { if (window.innerWidth < 1024) openMobile(); else setColumn(true); };

  function watchDesign() {
    const svg = $('card-svg');
    if (!svg || typeof MutationObserver !== 'function') return;
    const skip = '#selection-group,#designer-selection-overlay,#pp-real,#pp-real-defs';
    new MutationObserver(records => {
      const relevant = records.some(r => {
        const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        return !(el && el.closest && el.closest(skip));
      });
      if (relevant) scheduleRender();
    }).observe(svg, { subtree: true, childList: true, attributes: true, characterData: true });
  }

  function init() {
    injectStyles();
    mountColumn();
    syncTheme();
    const nav = $('dn-nav');
    if (nav && typeof MutationObserver === 'function') new MutationObserver(syncTheme).observe(nav, { attributes: true, attributeFilter: ['class'] });
    watchDesign();
    // The catalog loads after this script on most visits; refresh once it's in.
    if (typeof loadDesignerCatalog === 'function') loadDesignerCatalog().then(() => refreshList(true)).catch(() => refreshList(true));
    let wasWide = window.innerWidth >= 1024;
    window.addEventListener('resize', () => {
      const wide = window.innerWidth >= 1024;
      if (wide !== wasWide) { wasWide = wide; refreshList(true); }
    });
    if (currentProduct) window.ppAfterBuildCanvas();
    else refreshList(true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
