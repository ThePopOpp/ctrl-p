// Color-match slats: slats and the wall behind them painted one colour, so
// the pattern is all light and shadow. Shared by the catalog generator
// (scripts/wall-studio/designs.mjs, which imports this file directly) and the
// Wall Studio editor, where shoppers pick any paint colour for a color-match
// design and the tile is redrawn in that colour.
//
// Pure and dependency-free (relative imports only), so Node can load it from
// the .mjs script with type stripping.

/** Catalog designs whose slug starts with this take a custom paint colour. */
export const COLOR_MATCH_PREFIX = "wp-slat-match-";

export const isColorMatchSlug = (slug: string | null | undefined): boolean => Boolean(slug && slug.startsWith(COLOR_MATCH_PREFIX));

/** "#ABC", "abc", "#AABBCC" → "#aabbcc"; anything else → null. */
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(v)) return `#${v}`;
  if (/^[0-9a-f]{3}$/.test(v)) return `#${v.split("").map((c) => c + c).join("")}`;
  return null;
}

/** Generic paint swatches for the picker (no brand colour names). */
export const PAINT_PRESETS: ReadonlyArray<{ name: string; hex: string }> = [
  { name: "Warm White", hex: "#ebe6dc" },
  { name: "Greige", hex: "#b6ab9b" },
  { name: "Clay", hex: "#c08b6a" },
  { name: "Terracotta", hex: "#a95c43" },
  { name: "Olive", hex: "#6f7048" },
  { name: "Sage", hex: "#62806a" },
  { name: "Forest", hex: "#2f4a3a" },
  { name: "Dusty Blue", hex: "#7f97a8" },
  { name: "Navy", hex: "#2f3e55" },
  { name: "Plum", hex: "#5a3a4a" },
  { name: "Charcoal", hex: "#3b3c3e" },
  { name: "Matte Black", hex: "#2a2a2c" },
];

const hex2 = (n: number) => n.toString(16).padStart(2, "0");

function rgb(h: string): [number, number, number] {
  const v = h.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)) as [number, number, number];
}

/** Mix a colour toward white (amt > 0) or black (amt < 0). */
export function shade(h: string, amt: number): string {
  const [r, g, b] = rgb(h);
  const t = amt < 0 ? 0 : 255;
  const a = Math.abs(amt);
  return `#${[r, g, b].map((c) => hex2(Math.round(c + (t - c) * a))).join("")}`;
}

/** Perceived lightness 0–1. */
export function lightness(h: string): number {
  const [r, g, b] = rgb(h);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * The tile: wider 1.7 in slats with 0.7 in gaps (10 per 24 in), flat matte
 * faces, a lit left edge and a soft shadow in each gap. Tagged
 * data-tile-in="24" so the studio draws it at true size.
 */
export function colorMatchSvg(color: string, seed = 31): string {
  const c = normalizeHex(color) ?? "#62806a";
  const light = lightness(c) > 0.6;
  const INCHES = 24;
  const W = INCHES * 10;
  const n = 10;
  const step = W / n;
  const slat = 17;
  const gap = step - slat;
  const [nr, ng, nb] = rgb(shade(c, -0.25)).map((v) => (v / 255).toFixed(3));
  const noise =
    `<filter id="p" x="0" y="0" width="${W}" height="${W}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.7 0.7" numOctaves="2" seed="${seed}" stitchTiles="stitch"/>` +
    `<feColorMatrix type="matrix" values="0 0 0 0 ${nr} 0 0 0 0 ${ng} 0 0 0 0 ${nb} 0.35 0 0 0 -0.12"/></filter>`;
  const defs =
    `<linearGradient id="s"><stop offset="0" stop-color="#000" stop-opacity="${light ? 0.22 : 0.42}"/><stop offset="1" stop-color="#000" stop-opacity="${light ? 0.03 : 0.08}"/></linearGradient>` +
    `<linearGradient id="f"><stop offset="0" stop-color="${shade(c, 0.1)}"/><stop offset="0.08" stop-color="${c}"/><stop offset="0.9" stop-color="${c}"/><stop offset="1" stop-color="${shade(c, -0.12)}"/></linearGradient>` +
    noise;
  let body = `<rect width="${W}" height="${W}" fill="${shade(c, light ? -0.1 : -0.2)}"/>`;
  for (let i = 0; i < n; i++) {
    const x = i * step;
    body += `<rect x="${(x + slat).toFixed(2)}" width="${gap.toFixed(2)}" height="${W}" fill="url(#s)"/>`;
    body += `<rect x="${x.toFixed(2)}" width="${slat}" height="${W}" fill="url(#f)"/>`;
    body += `<rect x="${(x + slat - 0.7).toFixed(2)}" width="0.7" height="${W}" fill="${shade(c, light ? -0.22 : -0.35)}"/>`;
  }
  body += `<rect width="${W}" height="${W}" filter="url(#p)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}" data-tile-in="${INCHES}"><defs>${defs}</defs>${body}</svg>`;
}

/** A paint colour's display name: the preset's name, or the hex in capitals. */
export function paintLabel(hex: string): string {
  const h = normalizeHex(hex);
  if (!h) return hex;
  return PAINT_PRESETS.find((p) => p.hex === h)?.name ?? h.toUpperCase();
}

/** "Color-Match Slat · Sage" + custom paint → "Color-Match Slat · Terracotta" / "Color-Match Slat · #A95C43". */
export function paintedName(productName: string, hex: string): string {
  const base = productName.split(" · ")[0] || productName;
  return `${base} · ${paintLabel(hex)}`;
}

/** An order line's name: design, paint name and hex (so production has the exact code), and size. */
export function paintedLineName(productName: string, hex: string, w: number, h: number): string {
  const c = normalizeHex(hex) ?? hex;
  const label = paintLabel(c);
  const paint = label === c.toUpperCase() ? label : `${label} ${c.toUpperCase()}`;
  return `${productName.split(" · ")[0] || productName} · ${paint} — ${w}′ × ${h}′`;
}
