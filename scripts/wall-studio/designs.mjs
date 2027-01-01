// Wall Studio design catalog additions: drawn SVG tiles for wallpaper, wall
// wraps, wall panels, Roman clay, Venetian plaster and cladding.
//
//   node scripts/wall-studio/designs.mjs            → prints a summary
//   node scripts/wall-studio/designs.mjs --sql FILE → writes the seed SQL
//   node scripts/wall-studio/designs.mjs --migration FILE [--inactive] → writes the migration
//   node scripts/wall-studio/designs.mjs --html FILE → writes a preview sheet
//
// Textures (plaster, clay, grain, stone) use feTurbulence with
// stitchTiles="stitch" so repeating tiles join without a seam.
// Prices are starting points; finance roles change them in Admin → Wall Studio.

import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// ─── helpers ────────────────────────────────────────────────────────────────

const hex = (n) => n.toString(16).padStart(2, "0");
function rgb(h) {
  const v = h.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
}
/** Mix a colour toward white (amt > 0) or black (amt < 0). */
export function shade(h, amt) {
  const [r, g, b] = rgb(h);
  const t = amt < 0 ? 0 : 255;
  const a = Math.abs(amt);
  return `#${[r, g, b].map((c) => hex(Math.round(c + (t - c) * a))).join("")}`;
}
const unit = (h) => rgb(h).map((c) => (c / 255).toFixed(3));

function rand(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * `inches`: the tile's real width. Wall Studio draws such designs true to the
 * wall's measured width (lib/wall-studio/tiles tileInches / drawnTilePx).
 */
const svg = (w, h, body, defs = "", inches = null) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"${inches ? ` data-tile-in="${inches}"` : ""}>${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;

/**
 * A seamless noise layer: `color` painted where the noise is strong.
 * alpha = k * noise + c, so higher k is more contrast and c shifts coverage.
 */
function noiseFilter(id, { w, h, fx, fy = fx, oct = 4, seed = 1, color, k, c, type = "fractalNoise" }) {
  const [r, g, b] = unit(color);
  return `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feTurbulence type="${type}" baseFrequency="${fx} ${fy}" numOctaves="${oct}" seed="${seed}" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} ${k} 0 0 0 ${c}"/></filter>`;
}
const noiseRect = (id, w, h, opacity = 1) => `<rect width="${w}" height="${h}" filter="url(#${id})"${opacity < 1 ? ` opacity="${opacity}"` : ""}/>`;

// ─── finishes: Roman clay and Venetian plaster ──────────────────────────────

function romanClay(base, seed) {
  const W = 360;
  const defs = [
    noiseFilter("a", { w: W, h: W, fx: 0.011, oct: 3, seed, color: shade(base, -0.16), k: 1.7, c: -0.62 }),
    noiseFilter("b", { w: W, h: W, fx: 0.019, oct: 4, seed: seed + 7, color: shade(base, 0.18), k: 1.9, c: -0.78 }),
    noiseFilter("g", { w: W, h: W, fx: 0.55, oct: 1, seed: seed + 3, color: shade(base, -0.3), k: 0.35, c: -0.1 }),
  ].join("");
  return svg(W, W, `<rect width="${W}" height="${W}" fill="${base}"/>${noiseRect("a", W, W)}${noiseRect("b", W, W)}${noiseRect("g", W, W)}`, defs);
}

function venetian(base, seed, { vein = shade(base, -0.45), veins = 0.55 } = {}) {
  const W = 360;
  const defs = [
    noiseFilter("a", { w: W, h: W, fx: 0.007, oct: 5, seed, color: shade(base, -0.24), k: 2.4, c: -1.0 }),
    noiseFilter("b", { w: W, h: W, fx: 0.013, oct: 5, seed: seed + 11, color: shade(base, 0.32), k: 2.6, c: -1.2 }),
    noiseFilter("v", { w: W, h: W, fx: 0.006, fy: 0.012, oct: 3, seed: seed + 5, color: vein, k: -9, c: 1.05, type: "turbulence" }),
    noiseFilter("s", { w: W, h: W, fx: 0.025, oct: 2, seed: seed + 2, color: "#ffffff", k: 2.2, c: -1.55 }),
  ].join("");
  return svg(W, W, `<rect width="${W}" height="${W}" fill="${base}"/>${noiseRect("a", W, W)}${noiseRect("b", W, W)}${noiseRect("v", W, W, veins)}${noiseRect("s", W, W, 0.7)}`, defs);
}

// ─── wall panels ─────────────────────────────────────────────────────────────

// Panels are drawn at 10 units per inch and tagged with their real tile
// width, so the studio shows slats and flutes at true size.

/** Fluted MDF panel: 1 in concave flutes. */
function fluted(base, n = 24) {
  const W = 240;
  const fw = W / n;
  const defs = `<linearGradient id="f"><stop offset="0" stop-color="${shade(base, 0.2)}"/><stop offset="0.35" stop-color="${shade(base, 0.05)}"/><stop offset="0.8" stop-color="${shade(base, -0.22)}"/><stop offset="1" stop-color="${shade(base, -0.32)}"/></linearGradient>`;
  let body = "";
  for (let i = 0; i < n; i++) body += `<rect x="${(i * fw).toFixed(2)}" width="${fw.toFixed(2)}" height="${W}" fill="url(#f)"/>`;
  return svg(W, W, body, defs, W / 10);
}

/** Tambour: 1 in rounded half-dowel reeds. */
function tambour(base, n = 24) {
  const W = 240;
  const fw = W / n;
  const defs = `<linearGradient id="t"><stop offset="0" stop-color="${shade(base, -0.35)}"/><stop offset="0.18" stop-color="${shade(base, -0.08)}"/><stop offset="0.5" stop-color="${shade(base, 0.22)}"/><stop offset="0.82" stop-color="${shade(base, -0.08)}"/><stop offset="1" stop-color="${shade(base, -0.4)}"/></linearGradient>`;
  let body = "";
  for (let i = 0; i < n; i++) body += `<rect x="${(i * fw).toFixed(2)}" width="${fw.toFixed(2)}" height="${W}" fill="url(#t)"/>`;
  return svg(W, W, body, defs, W / 10);
}

/**
 * Acoustic slat panel at true size, like the common 27 mm slat / 13 mm gap
 * panels: 15 slats per 24 in, so a slat is about 1.06 in with a 0.54 in felt
 * gap. Flat wood faces with vertical grain and a little tone variation from
 * slat to slat, crisp edges, and a soft shadow each slat casts into the gap.
 */
function slats(wood, felt = "#1d1d1f", seed = 3) {
  const INCHES = 24;
  const W = INCHES * 10;
  const n = 15;
  const step = W / n;
  const slat = 10.6;
  const gap = step - slat;
  const r = rand(seed * 7 + 1);
  const defs =
    `<linearGradient id="w"><stop offset="0" stop-color="${shade(wood, 0.08)}"/><stop offset="0.1" stop-color="${wood}"/><stop offset="0.88" stop-color="${wood}"/><stop offset="1" stop-color="${shade(wood, -0.14)}"/></linearGradient>` +
    `<linearGradient id="s"><stop offset="0" stop-color="#000" stop-opacity="0.5"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>` +
    `<filter id="g" x="0" y="0" width="${W}" height="${W}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.16 0.0035" numOctaves="3" seed="${seed}" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 ${unit(shade(wood, -0.42)).join(" 0 0 0 0 ")} 1.5 0 0 0 -0.6"/><feComposite in2="SourceGraphic" operator="in"/></filter>` +
    noiseFilter("fe", { w: W, h: W, fx: 0.9, oct: 1, seed: seed + 1, color: "#000000", k: 0.45, c: -0.15 });
  let faces = "";
  let tones = "";
  let edges = "";
  let shadows = "";
  for (let i = 0; i < n; i++) {
    const x = (i * step).toFixed(2);
    faces += `<rect x="${x}" width="${slat}" height="${W}" fill="url(#w)"/>`;
    // Real slats differ a little in tone.
    const t = r() - 0.5;
    tones += `<rect x="${x}" width="${slat}" height="${W}" fill="${t > 0 ? "#fff" : "#000"}" opacity="${(Math.abs(t) * 0.14).toFixed(3)}"/>`;
    edges += `<rect x="${x}" width="0.5" height="${W}" fill="${shade(wood, 0.22)}" opacity="0.55"/><rect x="${(i * step + slat - 0.6).toFixed(2)}" width="0.6" height="${W}" fill="${shade(wood, -0.4)}"/>`;
    shadows += `<rect x="${(i * step + slat).toFixed(2)}" width="${(gap * 0.75).toFixed(2)}" height="${W}" fill="url(#s)"/>`;
  }
  return svg(
    W,
    W,
    `<rect width="${W}" height="${W}" fill="${felt}"/>${noiseRect("fe", W, W)}${shadows}<g>${faces}</g><g filter="url(#g)">${faces}</g>${tones}${edges}`,
    defs,
    INCHES,
  );
}

/**
 * Shou sugi ban slats: charred black wood, 15 per 24 in over black felt. The
 * char has a fine alligator crackle with a faint silver sheen on the raised
 * grain, and the gaps read as deep shadow rather than a second colour.
 */
function shouSugiBan(seed = 21) {
  const INCHES = 24;
  const W = INCHES * 10;
  const n = 15;
  const step = W / n;
  const slat = 11.4;
  const gap = step - slat;
  const base = "#2d2b28";
  const r = rand(seed);
  const defs =
    `<linearGradient id="s"><stop offset="0" stop-color="#000" stop-opacity="0.6"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>` +
    // Crackle: tight, blocky turbulence; sheen: long vertical streaks.
    `<filter id="c" x="0" y="0" width="${W}" height="${W}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feTurbulence type="turbulence" baseFrequency="0.42 0.07" numOctaves="2" seed="${seed}" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 0.03 0 0 0 0 0.03 0 0 0 0 0.03 -2.4 0 0 0 0.72"/><feComposite in2="SourceGraphic" operator="in"/></filter>` +
    `<filter id="h" x="0" y="0" width="${W}" height="${W}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.2 0.006" numOctaves="3" seed="${seed + 4}" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 0.42 0 0 0 0 0.4 0 0 0 0 0.38 1.9 0 0 0 -1.05"/><feComposite in2="SourceGraphic" operator="in"/></filter>` +
    noiseFilter("fe", { w: W, h: W, fx: 0.9, oct: 1, seed: seed + 1, color: "#000000", k: 0.4, c: -0.1 });
  let faces = "";
  let tones = "";
  let edges = "";
  let shadows = "";
  for (let i = 0; i < n; i++) {
    const x = (i * step).toFixed(2);
    faces += `<rect x="${x}" width="${slat}" height="${W}" fill="${base}"/>`;
    const t = r() - 0.5;
    tones += `<rect x="${x}" width="${slat}" height="${W}" fill="${t > 0 ? "#fff" : "#000"}" opacity="${(Math.abs(t) * 0.07).toFixed(3)}"/>`;
    edges += `<rect x="${x}" width="0.5" height="${W}" fill="#6a635c" opacity="0.7"/><rect x="${(i * step + slat - 0.6).toFixed(2)}" width="0.6" height="${W}" fill="#050505"/>`;
    shadows += `<rect x="${(i * step + slat).toFixed(2)}" width="${(gap * 0.8).toFixed(2)}" height="${W}" fill="url(#s)"/>`;
  }
  return svg(
    W,
    W,
    `<rect width="${W}" height="${W}" fill="#060606"/>${noiseRect("fe", W, W)}${shadows}<g>${faces}</g><g filter="url(#h)">${faces}</g><g filter="url(#c)">${faces}</g>${tones}${edges}`,
    defs,
    INCHES,
  );
}

/**
 * Colour-matched slats: slats and the wall behind them painted one colour,
 * so the pattern is all light and shadow. Wider 1.7 in slats with 0.7 in
 * gaps (10 per 24 in), flat matte faces, a lit left edge and a soft shadow
 * in each gap.
 */
function colorMatchSlats(color, seed = 31) {
  const [cr, cg, cb] = rgb(color);
  const light = (0.299 * cr + 0.587 * cg + 0.114 * cb) / 255 > 0.6;
  const INCHES = 24;
  const W = INCHES * 10;
  const n = 10;
  const step = W / n;
  const slat = 17;
  const gap = step - slat;
  const defs =
    `<linearGradient id="s"><stop offset="0" stop-color="#000" stop-opacity="${light ? 0.22 : 0.42}"/><stop offset="1" stop-color="#000" stop-opacity="${light ? 0.03 : 0.08}"/></linearGradient>` +
    `<linearGradient id="f"><stop offset="0" stop-color="${shade(color, 0.1)}"/><stop offset="0.08" stop-color="${color}"/><stop offset="0.9" stop-color="${color}"/><stop offset="1" stop-color="${shade(color, -0.12)}"/></linearGradient>` +
    noiseFilter("p", { w: W, h: W, fx: 0.7, oct: 2, seed, color: shade(color, -0.25), k: 0.35, c: -0.12 });
  let body = `<rect width="${W}" height="${W}" fill="${shade(color, light ? -0.1 : -0.2)}"/>`;
  for (let i = 0; i < n; i++) {
    const x = i * step;
    body += `<rect x="${(x + slat).toFixed(2)}" width="${gap.toFixed(2)}" height="${W}" fill="url(#s)"/>`;
    body += `<rect x="${x.toFixed(2)}" width="${slat}" height="${W}" fill="url(#f)"/>`;
    body += `<rect x="${(x + slat - 0.7).toFixed(2)}" width="0.7" height="${W}" fill="${shade(color, light ? -0.22 : -0.35)}"/>`;
  }
  body += noiseRect("p", W, W);
  return svg(W, W, body, defs, INCHES);
}

function wainscot(base) {
  const W = 240;
  const hi = shade(base, 0.35);
  const lo = shade(base, -0.2);
  const frame = (x, y, w, h) =>
    `<path d="M${x} ${y + h} V${y} H${x + w}" stroke="${lo}" stroke-width="3" fill="none"/><path d="M${x + w} ${y} V${y + h} H${x}" stroke="${hi}" stroke-width="3" fill="none"/>` +
    `<path d="M${x + 7} ${y + h - 7} V${y + 7} H${x + w - 7}" stroke="${hi}" stroke-width="2" fill="none"/><path d="M${x + w - 7} ${y + 7} V${y + h - 7} H${x + 7}" stroke="${lo}" stroke-width="2" fill="none"/>`;
  return svg(W, W, `<rect width="${W}" height="${W}" fill="${base}"/>${frame(22, 22, 196, 196)}`);
}

function pyramids(base) {
  const S = 120;
  const h = S / 2;
  const tri = (pts, c) => `<polygon points="${pts}" fill="${c}"/>`;
  const one = (x, y) =>
    tri(`${x},${y} ${x + h},${y} ${x + h / 2},${y + h / 2}`, shade(base, 0.22)) +
    tri(`${x + h},${y} ${x + h},${y + h} ${x + h / 2},${y + h / 2}`, shade(base, -0.12)) +
    tri(`${x},${y + h} ${x + h},${y + h} ${x + h / 2},${y + h / 2}`, shade(base, -0.26)) +
    tri(`${x},${y} ${x},${y + h} ${x + h / 2},${y + h / 2}`, shade(base, 0.06));
  return svg(S, S, one(0, 0) + one(h, 0) + one(0, h) + one(h, h));
}

function boardBatten(base) {
  const W = 240;
  const bw = 14;
  let body = `<rect width="${W}" height="${W}" fill="${base}"/>`;
  for (const x of [0, 80, 160]) {
    body += `<rect x="${x}" width="${bw}" height="${W}" fill="${shade(base, 0.05)}"/><rect x="${x + bw}" width="3" height="${W}" fill="${shade(base, -0.22)}"/><rect x="${x}" width="2" height="${W}" fill="${shade(base, 0.3)}"/>`;
  }
  return svg(W, W, body);
}

// ─── cladding ────────────────────────────────────────────────────────────────

function grain(id, w, h, color, seed, fx = 0.35, fy = 0.35, k = 0.6, c = -0.2) {
  return noiseFilter(id, { w, h, fx, fy, oct: 2, seed, color, k, c });
}

function brick(palette, mortar, seed) {
  const W = 256;
  const H = 168;
  const bw = 64;
  const bh = 21;
  const r = rand(seed);
  let body = `<rect width="${W}" height="${H}" fill="${mortar}"/>`;
  for (let row = 0; row < H / bh; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let x = -bw; x < W + bw; x += bw) {
      const color = shade(palette[Math.floor(r() * palette.length)], (r() - 0.5) * 0.14);
      const bx = x + off;
      body += `<rect x="${bx + 2}" y="${row * bh + 2}" width="${bw - 4}" height="${bh - 4}" rx="1.5" fill="${color}"/>`;
    }
  }
  const defs = grain("gr", W, H, "#000000", seed, 0.45, 0.45, 0.7, -0.22) + noiseFilter("sp", { w: W, h: H, fx: 0.05, oct: 3, seed: seed + 9, color: "#ffffff", k: 1.5, c: -0.95 });
  return svg(W, H, `${body}${noiseRect("sp", W, H)}${noiseRect("gr", W, H)}`, defs);
}

function ledgerStone(palette, seed) {
  const W = 256;
  const H = 192;
  const r = rand(seed);
  let body = `<rect width="${W}" height="${H}" fill="${shade(palette[0], -0.55)}"/>`;
  let y = 0;
  while (y < H) {
    const h = Math.min(H - y, 10 + Math.floor(r() * 3) * 6);
    let x = -Math.floor(r() * 60);
    while (x < W) {
      const w = 40 + Math.floor(r() * 90);
      const color = shade(palette[Math.floor(r() * palette.length)], (r() - 0.5) * 0.2);
      // Wrap stones that cross the right edge so the tile repeats cleanly.
      body += `<rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="${h - 2}" fill="${color}"/>`;
      if (x + w > W) body += `<rect x="${x - W + 1}" y="${y + 1}" width="${w - 2}" height="${h - 2}" fill="${color}"/>`;
      x += w;
    }
    y += h;
  }
  const defs = grain("gr", W, H, "#000000", seed, 0.3, 0.6, 0.9, -0.3);
  return svg(W, H, `${body}${noiseRect("gr", W, H)}`, defs);
}

function boards(palette, seed, { h = 40, gap = 3, joints = true, grainColor } = {}) {
  const W = 240;
  const H = 240;
  const r = rand(seed);
  let body = `<rect width="${W}" height="${H}" fill="${shade(palette[0], -0.5)}"/>`;
  for (let y = 0; y < H; y += h) {
    let x = joints ? -Math.floor(r() * 120) : 0;
    while (x < W) {
      const w = joints ? 110 + Math.floor(r() * 130) : W;
      const color = shade(palette[Math.floor(r() * palette.length)], (r() - 0.5) * 0.16);
      body += `<rect x="${x}" y="${y}" width="${w - (joints ? 2 : 0)}" height="${h - gap}" fill="${color}"/>`;
      if (x + w > W) body += `<rect x="${x - W}" y="${y}" width="${w - 2}" height="${h - gap}" fill="${color}"/>`;
      x += w;
    }
  }
  const defs = grain("gr", W, H, grainColor ?? shade(palette[0], -0.5), seed, 0.004, 0.12, 1.5, -0.6);
  return svg(W, H, `${body}${noiseRect("gr", W, H, 0.75)}`, defs);
}

function lapSiding(base, seed) {
  const W = 240;
  const H = 240;
  const bh = 30;
  let body = "";
  const defs =
    `<linearGradient id="l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(base, -0.28)}"/><stop offset="0.12" stop-color="${shade(base, 0.08)}"/><stop offset="0.85" stop-color="${base}"/><stop offset="1" stop-color="${shade(base, -0.12)}"/></linearGradient>` +
    grain("gr", W, H, shade(base, -0.45), seed, 0.004, 0.2, 1.4, -0.55);
  for (let y = 0; y < H; y += bh) body += `<rect y="${y}" width="${W}" height="${bh}" fill="url(#l)"/>`;
  return svg(W, H, `${body}${noiseRect("gr", W, H, 0.7)}`, defs);
}

function corrugated(base, seed, rust = false) {
  const W = 240;
  const H = 240;
  const defs =
    `<linearGradient id="c" x1="0" y1="0" x2="16" y2="0" gradientUnits="userSpaceOnUse" spreadMethod="repeat"><stop offset="0" stop-color="${shade(base, -0.28)}"/><stop offset="0.3" stop-color="${shade(base, 0.25)}"/><stop offset="0.55" stop-color="${shade(base, 0.05)}"/><stop offset="1" stop-color="${shade(base, -0.28)}"/></linearGradient>` +
    noiseFilter("m", { w: W, h: H, fx: 0.02, oct: 4, seed, color: rust ? "#8a3f1c" : shade(base, -0.35), k: rust ? 2.4 : 1.2, c: rust ? -1.0 : -0.55 });
  return svg(W, H, `<rect width="${W}" height="${H}" fill="url(#c)"/>${noiseRect("m", W, H, rust ? 0.95 : 0.5)}`, defs);
}

function concretePanel(base, seed) {
  const W = 300;
  const defs = [
    noiseFilter("a", { w: W, h: W, fx: 0.012, oct: 4, seed, color: shade(base, -0.18), k: 1.5, c: -0.55 }),
    noiseFilter("b", { w: W, h: W, fx: 0.5, oct: 1, seed: seed + 4, color: shade(base, -0.4), k: 0.6, c: -0.32 }),
  ].join("");
  const holes = [[45, 45], [255, 45], [45, 255], [255, 255], [150, 45], [150, 255]]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="${shade(base, -0.3)}"/><circle cx="${x - 1}" cy="${y - 1}" r="5" fill="${shade(base, -0.45)}"/>`)
    .join("");
  return svg(W, W, `<rect width="${W}" height="${W}" fill="${base}"/>${noiseRect("a", W, W)}${noiseRect("b", W, W)}<path d="M0 0.75 H${W} M0.75 0 V${W}" stroke="${shade(base, -0.35)}" stroke-width="1.5"/>${holes}`, defs);
}

function ashlar(palette, seed) {
  const W = 288;
  const H = 192;
  const r = rand(seed);
  const rowH = 48;
  let body = `<rect width="${W}" height="${H}" fill="${shade(palette[0], -0.18)}"/>`;
  for (let row = 0; row < H / rowH; row++) {
    const off = row % 2 ? 48 : 0;
    for (let x = -96; x < W + 96; x += 96) {
      const color = shade(palette[Math.floor(r() * palette.length)], (r() - 0.5) * 0.1);
      body += `<rect x="${x + off + 1.5}" y="${row * rowH + 1.5}" width="93" height="${rowH - 3}" fill="${color}"/>`;
    }
  }
  const defs = noiseFilter("a", { w: W, h: H, fx: 0.03, oct: 4, seed, color: shade(palette[0], -0.2), k: 1.3, c: -0.55 }) + grain("gr", W, H, "#000000", seed + 2, 0.6, 0.6, 0.35, -0.1);
  return svg(W, H, `${body}${noiseRect("a", W, H)}${noiseRect("gr", W, H)}`, defs);
}

// ─── wallpaper ───────────────────────────────────────────────────────────────

const pinstripe = (bg, line) =>
  svg(60, 60, `<rect width="60" height="60" fill="${bg}"/><rect x="0" width="2" height="60" fill="${line}"/><rect x="30" width="1" height="60" fill="${line}" opacity="0.6"/>`);

function grasscloth(base, seed) {
  const W = 300;
  const defs =
    noiseFilter("f", { w: W, h: W, fx: 0.003, fy: 0.45, oct: 3, seed, color: shade(base, -0.3), k: 1.8, c: -0.7 }) +
    noiseFilter("h", { w: W, h: W, fx: 0.004, fy: 0.3, oct: 2, seed: seed + 5, color: shade(base, 0.25), k: 1.6, c: -0.75 });
  return svg(W, W, `<rect width="${W}" height="${W}" fill="${base}"/>${noiseRect("f", W, W)}${noiseRect("h", W, W)}<path d="M100 0 V${W} M200 0 V${W} M0 0 V${W}" stroke="${shade(base, -0.2)}" stroke-width="1" opacity="0.5"/>`, defs);
}

const chevron = (bg, fg) =>
  svg(80, 40, `<rect width="80" height="40" fill="${bg}"/><path d="M0 30 L20 10 L40 30 L60 10 L80 30" stroke="${fg}" stroke-width="9" fill="none" stroke-linejoin="miter"/>`);

const scallop = (bg, fg) =>
  svg(60, 30, `<rect width="60" height="30" fill="${bg}"/><g fill="none" stroke="${fg}" stroke-width="2.5"><path d="M0 30 A15 15 0 0 1 30 30 A15 15 0 0 1 60 30"/><path d="M-15 15 A15 15 0 0 1 15 15 A15 15 0 0 1 45 15 A15 15 0 0 1 75 15"/></g>`);

const trellis = (bg, fg) =>
  svg(80, 80, `<rect width="80" height="80" fill="${bg}"/><g fill="none" stroke="${fg}" stroke-width="3"><path d="M40 0 C55 20 55 20 40 40 C25 60 25 60 40 80"/><path d="M40 0 C25 20 25 20 40 40 C55 60 55 60 40 80"/><path d="M0 40 C15 20 15 20 0 0 M80 40 C65 20 65 20 80 0 M0 40 C15 60 15 60 0 80 M80 40 C65 60 65 60 80 80"/></g>`);

function moroccan(bg, fg) {
  const star = (cx, cy, r1, r2) => {
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const rr = i % 2 ? r2 : r1;
      const a = (Math.PI * i) / 8;
      pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
    }
    return `<polygon points="${pts.join(" ")}" fill="${fg}"/>`;
  };
  return svg(80, 80, `<rect width="80" height="80" fill="${bg}"/>${star(40, 40, 22, 14)}${star(0, 0, 22, 14)}${star(80, 0, 22, 14)}${star(0, 80, 22, 14)}${star(80, 80, 22, 14)}<circle cx="40" cy="40" r="6" fill="${bg}"/>`);
}

const fern = (bg, fg) =>
  svg(140, 140, `<rect width="140" height="140" fill="${bg}"/><g stroke="${fg}" stroke-width="2" fill="none" stroke-linecap="round"><path d="M30 130 Q40 80 70 20"/>${Array.from({ length: 9 }, (_, i) => { const t = i / 9; const x = 30 + (70 - 30) * t + 4 * Math.sin(t * 3); const y = 130 - 110 * t; return `<path d="M${x.toFixed(1)} ${y.toFixed(1)} q-14 -2 -20 -12 M${x.toFixed(1)} ${y.toFixed(1)} q12 -6 16 -18"/>`; }).join("")}<path d="M110 60 Q115 95 100 135"/>${Array.from({ length: 6 }, (_, i) => { const t = i / 6; const x = 110 - 10 * t; const y = 60 + 75 * t; return `<path d="M${x.toFixed(1)} ${y.toFixed(1)} q-12 4 -16 14 M${x.toFixed(1)} ${y.toFixed(1)} q12 2 16 12"/>`; }).join("")}</g>`);

function damask(bg, fg) {
  const motif = (cx, cy) =>
    `<g transform="translate(${cx} ${cy})" fill="${fg}"><path d="M0 -34 C10 -22 14 -12 6 -2 C16 -6 24 0 22 12 C18 24 8 26 0 34 C-8 26 -18 24 -22 12 C-24 0 -16 -6 -6 -2 C-14 -12 -10 -22 0 -34 Z"/><circle cy="-40" r="3"/><circle cy="40" r="3"/><path d="M-30 -6 C-40 -14 -40 -26 -30 -30 C-34 -20 -30 -12 -22 -8 Z"/><path d="M30 -6 C40 -14 40 -26 30 -30 C34 -20 30 -12 22 -8 Z"/></g>`;
  return svg(120, 120, `<rect width="120" height="120" fill="${bg}"/>${motif(60, 60)}<g opacity="0.55">${motif(0, 0)}${motif(120, 0)}${motif(0, 120)}${motif(120, 120)}</g>`);
}

// ─── wall wraps ──────────────────────────────────────────────────────────────

function marbleSlab(base, vein, seed) {
  const W = 600;
  const H = 400;
  const defs = [
    noiseFilter("v", { w: W, h: H, fx: 0.004, fy: 0.007, oct: 4, seed, color: vein, k: -12, c: 1.1, type: "turbulence" }),
    noiseFilter("v2", { w: W, h: H, fx: 0.009, fy: 0.014, oct: 3, seed: seed + 3, color: shade(vein, 0.35), k: -14, c: 1.0, type: "turbulence" }),
    noiseFilter("c", { w: W, h: H, fx: 0.006, oct: 4, seed: seed + 8, color: shade(base, -0.08), k: 1.4, c: -0.55 }),
  ].join("");
  return svg(W, H, `<rect width="${W}" height="${H}" fill="${base}"/>${noiseRect("c", W, H)}${noiseRect("v2", W, H, 0.6)}${noiseRect("v", W, H)}`, defs);
}

function rawConcrete(base, seed) {
  const W = 360;
  const defs = [
    noiseFilter("a", { w: W, h: W, fx: 0.008, oct: 4, seed, color: shade(base, -0.2), k: 1.6, c: -0.6 }),
    noiseFilter("b", { w: W, h: W, fx: 0.02, oct: 3, seed: seed + 3, color: shade(base, 0.15), k: 1.8, c: -0.85 }),
    noiseFilter("p", { w: W, h: W, fx: 0.35, oct: 1, seed: seed + 6, color: shade(base, -0.5), k: 4, c: -3.4 }),
  ].join("");
  return svg(W, W, `<rect width="${W}" height="${W}" fill="${base}"/>${noiseRect("a", W, W)}${noiseRect("b", W, W)}${noiseRect("p", W, W)}`, defs);
}

function brushedMetal(base, seed) {
  const W = 300;
  const defs =
    noiseFilter("s", { w: W, h: W, fx: 0.002, fy: 0.9, oct: 2, seed, color: shade(base, -0.3), k: 1.1, c: -0.4 }) +
    noiseFilter("h", { w: W, h: W, fx: 0.002, fy: 0.6, oct: 2, seed: seed + 2, color: shade(base, 0.35), k: 1.1, c: -0.45 });
  return svg(W, W, `<rect width="${W}" height="${W}" fill="${base}"/>${noiseRect("s", W, W)}${noiseRect("h", W, W)}`, defs);
}

function chalkboard(base, seed) {
  const W = 360;
  const defs =
    noiseFilter("a", { w: W, h: W, fx: 0.01, oct: 4, seed, color: "#ffffff", k: 0.9, c: -0.38 }) +
    noiseFilter("d", { w: W, h: W, fx: 0.6, oct: 1, seed: seed + 1, color: "#ffffff", k: 0.3, c: -0.12 });
  return svg(W, W, `<rect width="${W}" height="${W}" fill="${base}"/>${noiseRect("a", W, W)}${noiseRect("d", W, W)}`, defs);
}

function oceanHorizon() {
  const defs = `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6d7b8"/><stop offset="0.45" stop-color="#f3b38f"/><stop offset="0.55" stop-color="#8fb9c9"/><stop offset="1" stop-color="#2f6f8a"/></linearGradient>`;
  return svg(600, 300, `<rect width="600" height="300" fill="url(#sky)"/><circle cx="420" cy="150" r="40" fill="#fbe3c3" opacity="0.9"/><rect y="158" width="600" height="142" fill="#3d7f99" opacity="0.55"/><g stroke="#e8f3f6" stroke-width="2" opacity="0.5" stroke-linecap="round"><path d="M40 190 h60 M180 210 h90 M330 180 h50 M470 230 h80 M90 250 h120 M380 265 h90"/></g>`, defs);
}

function forestMist() {
  const layer = (y, color, seed) => {
    const r = rand(seed);
    let trees = "";
    for (let x = -20; x < 620; x += 16 + Math.floor(r() * 22)) {
      const h = 50 + Math.floor(r() * 70);
      trees += `<polygon points="${x},${y} ${x + 14},${y - h} ${x + 28},${y}" fill="${color}"/>`;
    }
    return `${trees}<rect y="${y}" width="600" height="${300 - y}" fill="${color}"/>`;
  };
  const defs = `<linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7ece9"/><stop offset="1" stop-color="#c7d3cd"/></linearGradient>`;
  return svg(600, 300, `<rect width="600" height="300" fill="url(#m)"/>${layer(190, "#a9bab2", 3)}${layer(230, "#7d948a", 7)}${layer(275, "#4a6158", 11)}`, defs);
}

function colorBlock() {
  return svg(600, 300, `<rect width="600" height="300" fill="#efe6da"/><rect x="0" y="0" width="230" height="300" fill="#c86b4a"/><circle cx="230" cy="150" r="95" fill="#e2b457"/><rect x="330" y="60" width="150" height="240" rx="75" fill="#2f5b57"/><rect x="480" y="0" width="120" height="120" fill="#d9a38e"/>`);
}

// ─── the catalog ─────────────────────────────────────────────────────────────

const RC = { category: "roman_clay", install: 9.5, blend: "multiply", repeat: true };
const VP = { category: "venetian_plaster", install: 13.0, blend: "multiply", repeat: true };
const WP = { category: "wall_panel", install: 6.5, blend: "multiply", repeat: true };
const CL = { category: "cladding", install: 8.0, blend: "multiply", repeat: true };
const PAPER = { category: "wallpaper", install: 3.25, blend: "multiply", repeat: true };
const WRAP = { category: "wall_wrap", install: 4.0, blend: "multiply", repeat: true };

export const DESIGNS = [
  // Roman clay: soft, matte, hand-troweled.
  { ...RC, slug: "rc-bone", name: "Roman Clay · Bone", price: 7.5, accent: "#e6dccb", style: "Minimal", svg: romanClay("#e6dccb", 11), description: "Warm off-white with soft, cloudy trowel marks." },
  { ...RC, slug: "rc-sandstone", name: "Roman Clay · Sandstone", price: 7.5, accent: "#cdb89a", style: "Organic", svg: romanClay("#cdb89a", 21), description: "Desert sand, matte and chalky." },
  { ...RC, slug: "rc-terracotta", name: "Roman Clay · Terracotta", price: 7.75, accent: "#b8684a", style: "Organic", svg: romanClay("#b8684a", 31), description: "Sun-baked clay red for a Mediterranean feel." },
  { ...RC, slug: "rc-sage", name: "Roman Clay · Sage", price: 7.75, accent: "#9aa78f", style: "Organic", svg: romanClay("#9aa78f", 41), description: "Muted green with gentle movement." },
  { ...RC, slug: "rc-blush", name: "Roman Clay · Blush", price: 7.75, accent: "#d9b4a6", style: "Minimal", svg: romanClay("#d9b4a6", 51), description: "Soft pink plaster, calm and warm." },
  { ...RC, slug: "rc-ochre", name: "Roman Clay · Ochre", price: 7.75, accent: "#c39a4f", style: "Bold", svg: romanClay("#c39a4f", 61), description: "Golden earth tone with depth." },
  { ...RC, slug: "rc-slate", name: "Roman Clay · Slate", price: 7.75, accent: "#6f767a", style: "Modern", svg: romanClay("#6f767a", 71), description: "Cool stone grey, moody and matte." },
  { ...RC, slug: "rc-charcoal", name: "Roman Clay · Charcoal", price: 8.0, accent: "#3b3a38", style: "Modern", svg: romanClay("#3b3a38", 81), description: "Deep charcoal with subtle cloud." },

  // Venetian plaster: polished, marbled, with a soft sheen.
  { ...VP, slug: "vp-carrara", name: "Venetian Plaster · Carrara", price: 11.0, accent: "#eeeae4", style: "Luxe", svg: venetian("#eeeae4", 12, { vein: "#8d8d92", veins: 0.5 }), description: "Polished white with grey marble veining." },
  { ...VP, slug: "vp-travertine", name: "Venetian Plaster · Travertine", price: 11.0, accent: "#d8c6a8", style: "Classic", svg: venetian("#d8c6a8", 22, { veins: 0.4 }), description: "Honeyed stone with soft veins." },
  { ...VP, slug: "vp-verde", name: "Venetian Plaster · Verde", price: 11.5, accent: "#5f7d6a", style: "Luxe", svg: venetian("#5f7d6a", 32), description: "Polished green marble look." },
  { ...VP, slug: "vp-nero", name: "Venetian Plaster · Nero", price: 11.5, accent: "#2a2a2c", style: "Luxe", svg: venetian("#2a2a2c", 42, { vein: "#c9c6bf", veins: 0.45 }), description: "Black polished plaster with light veins." },
  { ...VP, slug: "vp-midnight", name: "Venetian Plaster · Midnight", price: 11.5, accent: "#24354f", style: "Bold", svg: venetian("#24354f", 52, { vein: "#8ea2bf", veins: 0.4 }), description: "Deep navy with a silky sheen." },
  { ...VP, slug: "vp-rosso", name: "Venetian Plaster · Rosso", price: 11.5, accent: "#8e3b32", style: "Bold", svg: venetian("#8e3b32", 62), description: "Rich oxblood red, polished." },
  { ...VP, slug: "vp-greige", name: "Venetian Plaster · Greige", price: 11.0, accent: "#b8b0a4", style: "Minimal", svg: venetian("#b8b0a4", 72, { veins: 0.35 }), description: "Warm grey-beige, quiet and refined." },
  { ...VP, slug: "vp-gilded", name: "Venetian Plaster · Gilded", price: 12.5, accent: "#b89556", style: "Luxe", svg: venetian("#b89556", 82, { vein: "#f1dfb0", veins: 0.5 }), description: "Gold-glazed plaster with bright veins." },

  // Wall panels: fluted, slat, moulding and 3D.
  { ...WP, slug: "wp-fluted-white", name: "Fluted Panel · Chalk White", price: 18.5, accent: "#eeebe5", style: "Modern", svg: fluted("#eeebe5"), description: "Vertical concave flutes for soft shadow lines." },
  { ...WP, slug: "wp-fluted-oak", name: "Fluted Panel · Natural Oak", price: 20.0, accent: "#c49a6c", style: "Organic", svg: fluted("#c49a6c"), description: "Warm oak-tone flutes." },
  { ...WP, slug: "wp-fluted-black", name: "Fluted Panel · Matte Black", price: 20.0, accent: "#2b2b2d", style: "Modern", svg: fluted("#2b2b2d"), description: "Dramatic black flutes for feature walls." },
  { ...WP, slug: "wp-fluted-sage", name: "Fluted Panel · Sage", price: 19.0, accent: "#a3ae98", style: "Organic", svg: fluted("#a3ae98"), description: "Soft green flutes." },
  { ...WP, slug: "wp-slat-oak", name: "Acoustic Slat · Oak on Black", price: 22.0, accent: "#c39463", style: "Modern", svg: slats("#c39463", "#1d1d1f", 5), description: "Wood slats over black acoustic felt." },
  { ...WP, slug: "wp-slat-walnut", name: "Acoustic Slat · Walnut", price: 23.5, accent: "#6e4a32", style: "Luxe", svg: slats("#6e4a32", "#1b1a19", 9), description: "Dark walnut slats, quiet and rich." },
  { ...WP, slug: "wp-slat-ash", name: "Acoustic Slat · White Ash", price: 22.0, accent: "#dccdb6", style: "Minimal", svg: slats("#dccdb6", "#2c2c2e", 13), description: "Pale ash slats over grey felt." },
  { ...WP, slug: "wp-tambour-walnut", name: "Tambour · Walnut", price: 20.5, accent: "#7a5238", style: "Luxe", svg: tambour("#7a5238"), description: "Rounded half-dowel reeds." },
  { ...WP, slug: "wp-slat-shou-sugi-ban", name: "Acoustic Slat · Shou Sugi Ban", price: 26.0, accent: "#1f1d1b", style: "Luxe", svg: shouSugiBan(21), description: "Charred black slats with a fine crackle, over black felt." },
  { ...WP, slug: "wp-slat-match-sage", name: "Color-Match Slat · Sage", price: 19.5, accent: "#62806a", style: "Organic", svg: colorMatchSlats("#62806a", 31), description: "Slats and wall painted one sage green, all light and shadow." },
  { ...WP, slug: "wp-slat-match-white", name: "Color-Match Slat · Warm White", price: 19.5, accent: "#ebe6dc", style: "Minimal", svg: colorMatchSlats("#ebe6dc", 33), description: "Tone-on-tone warm white slats for quiet texture." },
  { ...WP, slug: "wp-slat-match-greige", name: "Color-Match Slat · Greige", price: 19.5, accent: "#b6ab9b", style: "Modern", svg: colorMatchSlats("#b6ab9b", 35), description: "Soft greige slats and wall in one colour." },
  { ...WP, slug: "wp-slat-match-black", name: "Color-Match Slat · Matte Black", price: 19.5, accent: "#2a2a2c", style: "Bold", svg: colorMatchSlats("#2a2a2c", 37), description: "Matte black slats painted to match a black wall." },
  { ...WP, slug: "wp-slat-match-navy", name: "Color-Match Slat · Navy", price: 19.5, accent: "#2f3e55", style: "Classic", svg: colorMatchSlats("#2f3e55", 39), description: "Deep navy slats and wall, painted to match." },
  { ...WP, slug: "wp-wainscot-white", name: "Picture-Frame Moulding · White", price: 16.0, accent: "#f1efe9", style: "Classic", svg: wainscot("#f1efe9"), description: "Classic raised frame panels." },
  { ...WP, slug: "wp-wainscot-navy", name: "Picture-Frame Moulding · Navy", price: 16.0, accent: "#2c3e5c", style: "Classic", svg: wainscot("#2c3e5c"), description: "Painted navy moulding for libraries and dens." },
  { ...WP, slug: "wp-board-batten", name: "Board & Batten · White", price: 14.5, accent: "#f0eee8", style: "Classic", svg: boardBatten("#f0eee8"), description: "Farmhouse vertical battens." },
  { ...WP, slug: "wp-board-batten-charcoal", name: "Board & Batten · Charcoal", price: 14.5, accent: "#3c3d40", style: "Modern", svg: boardBatten("#3c3d40"), description: "Modern dark battens." },
  { ...WP, slug: "wp-pyramid-white", name: "3D Pyramid · White", price: 19.5, accent: "#ecebe8", style: "Modern", svg: pyramids("#ecebe8"), description: "Faceted 3D panels that catch the light." },
  { ...WP, slug: "wp-pyramid-concrete", name: "3D Pyramid · Concrete", price: 19.5, accent: "#a5a29d", style: "Industrial", svg: pyramids("#a5a29d"), description: "Geometric panels in concrete grey." },

  // Cladding: brick, stone, wood and metal looks.
  { ...CL, slug: "cl-brick-red", name: "Brick · Classic Red", price: 15.5, accent: "#9c4a35", style: "Industrial", svg: brick(["#9c4a35", "#a8553c", "#8a3f2e", "#b0603f", "#7f3a2a"], "#cfc5b8", 7), description: "Running-bond red brick with light mortar." },
  { ...CL, slug: "cl-brick-white", name: "Brick · Whitewashed", price: 15.5, accent: "#e4ddd3", style: "Coastal", svg: brick(["#ece6dd", "#e2d9cc", "#d8cfc2", "#f1ece5"], "#bdb4a8", 17), description: "Painted white brick, soft and bright." },
  { ...CL, slug: "cl-brick-charcoal", name: "Brick · Charcoal", price: 15.5, accent: "#3f3c3a", style: "Modern", svg: brick(["#3f3c3a", "#4a4643", "#35322f", "#55504b"], "#2a2826", 27), description: "Dark brick with tight dark mortar." },
  { ...CL, slug: "cl-ledger-grey", name: "Ledgerstone · Grey", price: 21.0, accent: "#8d8a86", style: "Modern", svg: ledgerStone(["#8d8a86", "#a09d98", "#767370", "#b3afa8", "#6a6764"], 13), description: "Stacked stone strips in cool greys." },
  { ...CL, slug: "cl-ledger-desert", name: "Ledgerstone · Desert", price: 21.0, accent: "#b59a78", style: "Organic", svg: ledgerStone(["#b59a78", "#c8ae8b", "#9f8465", "#d4bf9f", "#8e7358"], 23), description: "Warm sandstone ledger for fireplaces." },
  { ...CL, slug: "cl-limestone", name: "Limestone Block", price: 19.0, accent: "#ddd3c1", style: "Classic", svg: ashlar(["#ddd3c1", "#e5dccd", "#d3c8b4", "#e9e2d6"], 33), description: "Smooth cut limestone in ashlar courses." },
  { ...CL, slug: "cl-shiplap-white", name: "Shiplap · White", price: 12.5, accent: "#f0ede6", style: "Coastal", svg: boards(["#f0ede6", "#ebe7df"], 3, { h: 40, gap: 3, joints: false, grainColor: "#cfc8bb" }), description: "Painted horizontal shiplap." },
  { ...CL, slug: "cl-shiplap-grey", name: "Shiplap · Weathered Grey", price: 13.0, accent: "#9b9892", style: "Coastal", svg: boards(["#9b9892", "#a7a49d", "#8e8b85"], 8, { h: 40, gap: 3 }), description: "Driftwood grey boards." },
  { ...CL, slug: "cl-reclaimed", name: "Reclaimed Barnwood", price: 17.5, accent: "#8a6a4f", style: "Organic", svg: boards(["#8a6a4f", "#a07b5a", "#6f5440", "#b08d69", "#5e4a3a"], 19, { h: 30, gap: 2 }), description: "Mixed reclaimed planks with character." },
  { ...CL, slug: "cl-cedar", name: "Cedar Lap Siding", price: 15.0, accent: "#a8623f", style: "Organic", svg: lapSiding("#a8623f", 29), description: "Warm cedar lap boards." },
  { ...CL, slug: "cl-corrugated", name: "Corrugated Metal · Galvanized", price: 14.0, accent: "#a6abaf", style: "Industrial", svg: corrugated("#a6abaf", 4), description: "Ribbed galvanized steel." },
  { ...CL, slug: "cl-corrugated-rust", name: "Corrugated Metal · Rusted", price: 14.5, accent: "#8d5a3b", style: "Industrial", svg: corrugated("#8f7e70", 14, true), description: "Weathered corten-style metal." },
  { ...CL, slug: "cl-concrete-panel", name: "Architectural Concrete Panel", price: 16.5, accent: "#a9a7a2", style: "Industrial", svg: concretePanel("#a9a7a2", 24), description: "Board-formed concrete panels with tie holes." },

  // More wallpaper.
  { ...PAPER, slug: "wp-damask-ivory", name: "Damask · Ivory & Gold", price: 7.0, accent: "#c9a95c", style: "Classic", svg: damask("#f3ece0", "#c9a95c"), description: "Traditional damask medallions." },
  { ...PAPER, slug: "wp-damask-charcoal", name: "Damask · Charcoal", price: 7.0, accent: "#3a3a3c", style: "Luxe", svg: damask("#3a3a3c", "#6b6b6e"), description: "Tone-on-tone dark damask." },
  { ...PAPER, slug: "wp-pinstripe", name: "Pinstripe · Navy", price: 6.25, accent: "#27395a", style: "Classic", svg: pinstripe("#f3f1ec", "#27395a"), description: "Crisp tailored stripes." },
  { ...PAPER, slug: "wp-grasscloth-natural", name: "Grasscloth · Natural", price: 7.5, accent: "#cbb690", style: "Organic", svg: grasscloth("#cbb690", 6), description: "Woven natural fibre texture." },
  { ...PAPER, slug: "wp-grasscloth-indigo", name: "Grasscloth · Indigo", price: 7.5, accent: "#2f4366", style: "Luxe", svg: grasscloth("#2f4366", 16), description: "Deep blue woven texture." },
  { ...PAPER, slug: "wp-fern", name: "Botanical Fern", price: 6.75, accent: "#3f6b4a", style: "Organic", svg: fern("#eef1e8", "#3f6b4a"), description: "Hand-drawn fern fronds." },
  { ...PAPER, slug: "wp-trellis", name: "Garden Trellis", price: 6.5, accent: "#5d7d6b", style: "Classic", svg: trellis("#f2efe7", "#5d7d6b"), description: "Ogee lattice in garden green." },
  { ...PAPER, slug: "wp-chevron", name: "Chevron · Blush", price: 6.25, accent: "#d9a79a", style: "Bold", svg: chevron("#f7efe9", "#d9a79a"), description: "Bold zigzag rows." },
  { ...PAPER, slug: "wp-scallop", name: "Scallop · Sea Glass", price: 6.5, accent: "#7fa9a3", style: "Coastal", svg: scallop("#eef4f2", "#7fa9a3"), description: "Fish-scale scallops." },
  { ...PAPER, slug: "wp-moroccan", name: "Moroccan Star", price: 6.75, accent: "#b5623c", style: "Bold", svg: moroccan("#f4ebe0", "#b5623c"), description: "Eight-point star tiles." },

  // More wall wraps.
  { ...WRAP, slug: "ww-calacatta", name: "Calacatta Marble", price: 9.75, accent: "#efece7", style: "Luxe", repeat: false, svg: marbleSlab("#f1eee9", "#7d766d", 17), description: "Bookmatched-look white marble with bold veins." },
  { ...WRAP, slug: "ww-nero-marquina", name: "Nero Marquina Marble", price: 9.75, accent: "#1f1f21", style: "Luxe", repeat: false, svg: marbleSlab("#1f1f21", "#e4e1da", 27), description: "Black marble with white veining." },
  { ...WRAP, slug: "ww-raw-concrete", name: "Raw Concrete", price: 8.5, accent: "#9d9b96", style: "Industrial", svg: rawConcrete("#9d9b96", 37), description: "Cast concrete with pits and mottling." },
  { ...WRAP, slug: "ww-brushed-steel", name: "Brushed Steel", price: 9.0, accent: "#b5b8bb", style: "Industrial", svg: brushedMetal("#b5b8bb", 47), description: "Horizontal brushed metal." },
  { ...WRAP, slug: "ww-chalkboard", name: "Chalkboard", price: 8.5, accent: "#2f3a34", style: "Bold", svg: chalkboard("#2f3a34", 57), description: "Dusty chalkboard for cafés and menus." },
  { ...WRAP, slug: "ww-ocean-horizon", name: "Ocean Horizon Mural", price: 9.75, accent: "#3d7f99", style: "Coastal", repeat: false, svg: oceanHorizon(), description: "Sunset over calm water." },
  { ...WRAP, slug: "ww-forest-mist", name: "Forest Mist Mural", price: 9.75, accent: "#4a6158", style: "Organic", repeat: false, svg: forestMist(), description: "Layered pines fading into fog." },
  { ...WRAP, slug: "ww-color-block", name: "Mid-Century Color Block", price: 9.5, accent: "#c86b4a", style: "Bold", repeat: false, svg: colorBlock(), description: "Shapes in terracotta, mustard and teal." },
];

/** Styles used for the editor's style filter, with the original 16 designs tagged too. */
export const EXISTING_STYLES = {
  palm: "Organic", terr: "Bold", deco: "Luxe", herr: "Classic",
  carbon: "Industrial", slate: "Modern", mural: "Organic",
  "navy-gold-geometric": "Luxe", "coffee-roastery-mural": "Bold", "lime-speed-stripes": "Bold", "navy-deco-fans": "Luxe",
  "terrazzo-confetti": "Bold", "sunset-ridges-mural": "Organic", "eucalyptus-watercolor": "Organic",
  fdot: "Minimal", fstripe: "Minimal",
};

export const INSTALL_BASE_RATES = { wall_panel: 6.5, roman_clay: 9.5, venetian_plaster: 13.0, cladding: 8.0 };

// ─── output ──────────────────────────────────────────────────────────────────

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

export function seedSql({ active, slugs = null }) {
  const rows = DESIGNS.filter((d) => !slugs || slugs.includes(d.slug)).map(
    (d, i) =>
      `  (${q(d.slug)}, ${q(d.name)}, ${q(d.category)}, ${d.price.toFixed(2)}, ${d.install.toFixed(2)}, ${q(d.accent)}, ${q(d.blend)}, ${d.repeat}, ${q(d.style)}, ${q(d.description)}, ${active}, now() + interval '${i + 1} milliseconds',\n   ${q(d.svg)})`,
  );
  return `insert into ws_products (slug, name, category, price_per_sqft, install_rate_per_sqft, accent_hex, blend_mode, repeat_pattern, style, description, active, created_at, tile_svg) values\n${rows.join(",\n")}\non conflict (slug) do nothing;\n`;
}

function previewHtml() {
  const uri = (s) => `data:image/svg+xml;utf8,${encodeURIComponent(s)}`;
  const cards = DESIGNS.map(
    (d) =>
      `<figure><div style="background-image:url('${uri(d.svg)}');background-size:${d.repeat ? "180px auto" : "cover"}"></div><figcaption><b>${d.name}</b><br>${d.category} · ${d.style} · $${d.price.toFixed(2)}/sq ft</figcaption></figure>`,
  ).join("");
  return `<!DOCTYPE html><meta charset="utf-8"><title>Wall Studio designs</title><style>body{font:13px system-ui;margin:20px;background:#f4f4f5}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}figure{margin:0;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 1px 3px #0002}figure div{height:160px;background-repeat:repeat}figcaption{padding:8px 10px;color:#444}</style><main>${cards}</main>`;
}

/** The full migration: categories, style/description columns, install rates, styles for the originals, seed rows. */
export function migrationSql({ active }) {
  const cats = ["wallpaper", "wall_wrap", "wall_panel", "roman_clay", "venetian_plaster", "cladding", "window_film"];
  const styles = ["Minimal", "Modern", "Organic", "Classic", "Luxe", "Bold", "Industrial", "Coastal"];
  const existing = Object.entries(EXISTING_STYLES)
    .map(([slug, style]) => `  (${q(slug)}, ${q(style)})`)
    .join(",\n");
  return `-- Wall Studio: more categories and designs.
--
-- Adds four categories (wall_panel, roman_clay, venetian_plaster, cladding)
-- next to wallpaper, wall_wrap and window_film; a style tag and a one-line
-- description on every design (the editor filters by style); install base
-- rates for the new categories (existing rates are kept); style tags for
-- the original 16 designs; and ${DESIGNS.length} new drawn designs.
--
-- Generated by scripts/wall-studio/designs.mjs (--migration). Prices are
-- starting points; finance roles change them in Admin -> Wall Studio.
-- Safe to re-run: designs insert with "on conflict (slug) do nothing".

alter table public.ws_products drop constraint if exists ws_products_category_check;
alter table public.ws_products add constraint ws_products_category_check
  check (category in (${cats.map(q).join(", ")}));

alter table public.ws_products add column if not exists style text;
alter table public.ws_products add column if not exists description text;
alter table public.ws_products drop constraint if exists ws_products_style_check;
alter table public.ws_products add constraint ws_products_style_check
  check (style is null or style in (${styles.map(q).join(", ")}));
alter table public.ws_products drop constraint if exists ws_products_description_check;
alter table public.ws_products add constraint ws_products_description_check
  check (description is null or char_length(description) <= 240);

-- New categories get a base install rate; rates already set are kept.
insert into public.ws_pricing_rules (key, value)
values ('install_base_rates', ${q(JSON.stringify(INSTALL_BASE_RATES))}::jsonb)
on conflict (key) do update
  set value = ${q(JSON.stringify(INSTALL_BASE_RATES))}::jsonb || public.ws_pricing_rules.value;

update public.ws_products p set style = v.style
from (values
${existing}
) as v(slug, style)
where p.slug = v.slug and p.style is null;

${seedSql({ active }).replace("insert into ws_products", "insert into public.ws_products")}`;
}

/** Redraw existing designs in place: tile_svg only, by slug. */
export function updateSvgSql(slugs) {
  const rows = DESIGNS.filter((d) => slugs.includes(d.slug));
  const missing = slugs.filter((s) => !rows.some((d) => d.slug === s));
  if (missing.length) throw new Error(`Unknown slugs: ${missing.join(", ")}`);
  return rows.map((d) => `update public.ws_products set tile_svg = ${q(d.svg)} where slug = ${q(d.slug)};`).join("\n\n") + "\n";
}

/** Slats at true size: redraw the original panels, add Shou Sugi Ban and the colour-match slats. */
export const PANEL_REDRAW_SLUGS = ["wp-slat-oak", "wp-slat-walnut", "wp-slat-ash", "wp-fluted-white", "wp-fluted-oak", "wp-fluted-black", "wp-fluted-sage", "wp-tambour-walnut"];
export const PANEL_NEW_SLUGS = ["wp-slat-shou-sugi-ban", "wp-slat-match-sage", "wp-slat-match-white", "wp-slat-match-greige", "wp-slat-match-black", "wp-slat-match-navy"];

export function panelMigrationSql({ active }) {
  return `-- Wall Studio: slat, fluted and tambour panels at true size, plus Shou Sugi
-- Ban and colour-match slats.
--
-- Redraws the eight original panel designs (tile_svg only) and tags each with
-- its real tile width (data-tile-in="24"), so the studio draws them true to
-- the wall's measured width (lib/wall-studio/tiles drawnTilePx). Acoustic
-- slats are now about 1.06 in wide with 0.54 in felt gaps (15 per 24 in, like
-- 27 mm / 13 mm panels) with flat grained faces; fluted and tambour are 1 in.
--
-- Adds ${PANEL_NEW_SLUGS.length} designs${active ? "" : " (hidden until turned on in Admin -> Wall Studio)"}: charred-black Shou Sugi Ban slats, and colour-match
-- slats (slats and wall painted one colour) in five colours.
--
-- Generated by scripts/wall-studio/designs.mjs (--panels). Safe to re-run:
-- updates set the drawing only; new designs insert "on conflict (slug) do nothing".

${updateSvgSql(PANEL_REDRAW_SLUGS)}
${seedSql({ active, slugs: PANEL_NEW_SLUGS }).replace("insert into ws_products", "insert into public.ws_products")}`;
}

const args = process.argv.slice(2);
const at = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  if (at("--sql")) writeFileSync(at("--sql"), seedSql({ active: !args.includes("--inactive") }));
  if (at("--migration")) writeFileSync(at("--migration"), migrationSql({ active: !args.includes("--inactive") }));
  if (at("--html")) writeFileSync(at("--html"), previewHtml());
  if (at("--panels")) writeFileSync(at("--panels"), panelMigrationSql({ active: !args.includes("--inactive") }));
  if (at("--update-svg")) writeFileSync(at("--update-svg"), updateSvgSql(String(at("--slugs") ?? "").split(",").filter(Boolean)));
  const by = {};
  for (const d of DESIGNS) by[d.category] = (by[d.category] ?? 0) + 1;
  console.log(`${DESIGNS.length} designs`, by);
}
