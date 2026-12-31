// Geometry and print colors for the homepage price builder's graphics. Pure
// (no React, no DOM): builder-art.tsx draws them, builder-design.ts turns them
// into designer layers for "Customize" and into the cart preview.

import type { GarmentColor } from "@/lib/products/garment-colors";

/* ── Shapes ─────────────────────────────────────────────────────────── */

export const n1 = (n: number) => n.toFixed(1);
export const star = (x: number, y: number, q: number) =>
  "M" + Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const k = i % 2 ? q * 0.42 : q;
    return `${n1(x + k * Math.cos(a))} ${n1(y + k * Math.sin(a))}`;
  }).join("L") + "Z";
export const disc = (x: number, y: number, q: number) => `M${x - q} ${y}a${q} ${q} 0 1 0 ${2 * q} 0a${q} ${q} 0 1 0 ${-2 * q} 0Z`;
export const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h-${w}z`;
/** A sun cut into bands: the first band is the rounded top, the rest are trapezoids. */
export const sun = (x: number, y: number, q: number) =>
  [[-1, -0.42], [-0.35, -0.1], [-0.01, 0.17], [0.27, 0.41], [0.52, 0.62]]
    .map(([a, b]) => {
      const u = (t: number) => q * Math.sqrt(Math.max(0, 1 - t * t));
      return a === -1
        ? `M${n1(x - u(b))} ${n1(y + b * q)}A${q} ${q} 0 0 1 ${n1(x + u(b))} ${n1(y + b * q)}Z`
        : `M${n1(x - u(a))} ${n1(y + a * q)}H${n1(x + u(a))}L${n1(x + u(b))} ${n1(y + b * q)}H${n1(x - u(b))}Z`;
    })
    .join("");

/* ── T-shirt ────────────────────────────────────────────────────────── */

export const ALFA = "var(--font-alfa), 'Alfa Slab One', serif";
export const ANTON = "var(--font-anton), Anton, sans-serif";
export const PACIFICO = "var(--font-pacifico), Pacifico, cursive";

/** Print colors per garment color name: lettering, accent shape, lettering on the accent. */
const TEE_INKS: Record<string, [fg: string, acc: string, accFg: string]> = {
  black: ["#ffffff", "#a8ff00", "#18181b"],
  white: ["#18181b", "#1746a2", "#ffffff"],
  "light grey": ["#18181b", "#a3172a", "#ffffff"],
  navy: ["#ffffff", "#ff9a4d", "#18181b"],
  "royal blue": ["#ffffff", "#ffd21f", "#18181b"],
  red: ["#ffffff", "#ffe3a8", "#5c0f18"],
  "forest green": ["#ffffff", "#ffd21f", "#18181b"],
  tan: ["#3a2418", "#a8401f", "#ffffff"],
};

export function isLight(hex: string): boolean {
  const n = parseInt(hex.replace("#", ""), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.62;
}
/** A color added later in the admin still gets readable print colors. */
export function teeInk(color: Pick<GarmentColor, "name" | "hex">) {
  const [fg, acc, accFg] = TEE_INKS[color.name.trim().toLowerCase()] ?? (isLight(color.hex) ? ["#18181b", "#1746a2", "#ffffff"] : ["#ffffff", "#a8ff00", "#18181b"]);
  return { fg, acc, accFg };
}

export const GRAPHICS = ["Varsity", "Badge", "Sunset", "Script", "Block", "Left chest"] as const;
export type Graphic = (typeof GRAPHICS)[number];

export type TeeStyle = {
  font: string;
  /** Average letter width of the font, in em: used to size any message to fit. */
  k: number;
  arc?: "varsity" | "badge";
  upper?: boolean;
  /** Accent-colored shape, then a second shape in the lettering color. */
  d: string;
  d2?: string;
  /** Message box: top and height, and width, in the 300 × 350 print area. */
  box?: [top: number, height: number];
  w?: number;
  maxLines?: number;
  lineHeight?: number;
  x?: number;
  rotate?: string;
  detailY?: number;
  detailSize?: number;
  /** Picker thumbnail (165 × 100): accent shape, lettering shape. */
  thumb: [acc: string, fg: string];
};

/** The print area every tee graphic is drawn in (12 × 14 in). */
export const TEE_BOX = { w: 300, h: 350 } as const;
/** The arcs the Varsity / Badge lettering sits on, and the Badge's lower arc. */
export const TEE_ARCS = {
  varsity: "M18 128A170 170 0 0 1 282 128",
  badge: "M55 150A95 95 0 0 1 245 150",
  badgeBottom: "M41 150A109 109 0 0 0 259 150",
} as const;
/** The Script graphic's lettering turns about this point. */
export const SCRIPT_TURN = { deg: -7, x: 150, y: 120 } as const;

export const TEE_STYLES: Record<Graphic, TeeStyle> = {
  Varsity: { font: ALFA, k: 0.74, arc: "varsity", upper: true, d: star(150, 172, 58), detailY: 262, thumb: [star(82, 62, 24), "M38 58A50 50 0 0 1 126 58L114 64A38 38 0 0 0 50 64Z"] },
  Badge: { font: ALFA, k: 0.8, arc: "badge", upper: true, d: disc(150, 150, 128) + disc(150, 150, 82), d2: star(150, 153, 56), thumb: [disc(82, 50, 40) + disc(82, 50, 25), star(82, 51, 18)] },
  Sunset: { font: ANTON, k: 0.47, upper: true, d: sun(150, 92, 90), box: [160, 118], w: 270, detailY: 304, thumb: [sun(82, 36, 28), rect(44, 62, 76, 12) + rect(56, 80, 52, 6)] },
  Script: { font: PACIFICO, k: 0.52, lineHeight: 1.34, rotate: `rotate(${SCRIPT_TURN.deg} ${SCRIPT_TURN.x} ${SCRIPT_TURN.y})`, d: "M34 214Q150 172 268 190Q160 188 34 214Z", box: [14, 186], w: 280, detailY: 246, thumb: ["M38 76Q84 60 128 66Q86 66 38 76Z", "M42 56L50 34L58 50L68 28L76 48L88 26L96 44L108 22L122 40L106 34L98 54L88 38L78 58L68 40L58 60L51 46L48 57Z"] },
  Block: { font: ANTON, k: 0.47, upper: true, d: rect(20, 24, 260, 9) + rect(20, 262, 260, 9), box: [42, 212], w: 262, detailY: 298, thumb: [rect(40, 14, 84, 5) + rect(40, 81, 84, 5), rect(44, 26, 76, 22) + rect(44, 53, 76, 22)] },
  "Left chest": { font: ANTON, k: 0.47, upper: true, x: 246, d: star(246, 34, 24), box: [62, 38], w: 104, maxLines: 2, detailY: 114, detailSize: 8, thumb: [star(116, 30, 11), rect(102, 45, 28, 6) + rect(106, 54, 20, 4)] },
};

/** Tries every way to break the message into lines and keeps the one that prints largest. */
export function fitLines(text: string, width: number, height: number, k: number, maxLines: number, lh: number) {
  const words = text.split(" ").filter(Boolean);
  let best = { size: 0, lines: [] as string[] };
  const go = (i: number, acc: string[]) => {
    if (i === words.length) {
      const longest = Math.max(...acc.map((l) => l.length));
      const size = Math.min(width / (longest * k), height / (acc.length * lh), 92);
      if (size > best.size) best = { size, lines: acc };
      return;
    }
    if (acc.length) go(i + 1, [...acc.slice(0, -1), `${acc[acc.length - 1]} ${words[i]}`]);
    if (acc.length < maxLines) go(i + 1, [...acc, words[i]]);
  };
  if (words.length) go(0, []);
  return best;
}

/** Everything TeeArt draws for one graphic and message, in print-area units. */
export function teeLayout(graphic: Graphic, text: string) {
  const s = TEE_STYLES[graphic];
  const msg = s.upper ? text.toUpperCase() : text;
  const lh = s.lineHeight ?? 1.08;
  const fit = s.box && s.w ? fitLines(msg, s.w, s.box[1], s.k, s.maxLines ?? 3, lh) : { size: 0, lines: [] as string[] };
  const lineY = (i: number) => s.box![0] + (s.box![1] - fit.lines.length * fit.size * lh) / 2 + (i + (s.lineHeight ? 0.74 : 0.9)) * fit.size * lh;
  const badge = s.arc === "badge";
  const len = Math.max(1, msg.length);
  const arcSize = badge ? Math.min(27, 262 / (len * s.k + len / 27)) : Math.min(56, 296 / (len * s.k + len / 50));
  return { s, msg, lh, fit, lineY, badge, arcSize, x: s.x ?? 150 };
}

/* ── Yard sign and banner ───────────────────────────────────────────── */

/** Face color, lettering, accent shape, lettering on the accent. */
export const BOARD_COLORS = [
  { name: "White", bg: "#ffffff", fg: "#18181b", acc: "#c81e2b", accFg: "#ffffff" },
  { name: "Black", bg: "#1b1b1d", fg: "#ffffff", acc: "#a8ff00", accFg: "#18181b" },
  { name: "Lime", bg: "#a8ff00", fg: "#18181b", acc: "#18181b", accFg: "#ffffff" },
  { name: "Yellow", bg: "#ffd21f", fg: "#18181b", acc: "#18181b", accFg: "#ffd21f" },
  { name: "Orange", bg: "#f7791e", fg: "#18181b", acc: "#ffffff", accFg: "#18181b" },
  { name: "Red", bg: "#c81e2b", fg: "#ffffff", acc: "#ffffff", accFg: "#c81e2b" },
  { name: "Blue", bg: "#1746a2", fg: "#ffffff", acc: "#ffd21f", accFg: "#18181b" },
  { name: "Green", bg: "#0d6b3d", fg: "#ffffff", acc: "#ffd21f", accFg: "#18181b" },
];
export type BoardColor = (typeof BOARD_COLORS)[number];

export const LAYOUTS = ["Bold", "Frame", "Bar", "Split", "Arrow", "Burst"] as const;
export type Layout = (typeof LAYOUTS)[number];

/** Rays of the Burst layout: centre (50, 42), radius 90, 14 rays. */
export const RAY_CENTER = { x: 50, y: 42, r: 90, count: 14 } as const;
const rayPoint = (k: number) => {
  const t = (k / (RAY_CENTER.count * 2)) * 2 * Math.PI;
  return [RAY_CENTER.x + RAY_CENTER.r * Math.cos(t), RAY_CENTER.y + RAY_CENTER.r * Math.sin(t)] as const;
};
/** Each ray as a triangle (centre and two rim points). */
export const RAY_TRIANGLES: [number, number][][] = Array.from({ length: RAY_CENTER.count }, (_, i) => [
  [RAY_CENTER.x, RAY_CENTER.y],
  [...rayPoint(i * 2)] as [number, number],
  [...rayPoint(i * 2 + 1)] as [number, number],
]);
const RAYS = RAY_TRIANGLES.map(([c, a, b]) => `M${c[0]} ${c[1]}L${n1(a[0])} ${n1(a[1])}L${n1(b[0])} ${n1(b[1])}Z`).join("");
const bars = (x: number, w: number, y: number) => rect(x, y, w, 13) + rect(x + w * 0.12, y + 19, w * 0.76, 13);

export type Inset = [top: number, right: number, bottom: number, left: number];
export type LayoutDef = { d?: string; frame?: boolean; head: Inset; detail: Inset; onAccent?: boolean; left?: boolean; opacity?: number; detailSize?: string; thumb: string };
/** Shape in a stretched 100 × 100 box; headline and details boxes as % insets of the face. */
export const LAYOUT_DEFS: Record<Layout, LayoutDef> = {
  Bold: { head: [8, 6, 28, 6], detail: [74, 6, 10, 6], thumb: bars(20, 60, 30) },
  Frame: { frame: true, head: [13, 10, 32, 10], detail: [70, 10, 13, 10], thumb: bars(26, 48, 32) },
  Bar: { d: "M0 74H100V100H0Z", head: [6, 6, 31, 6], detail: [74, 5, 0, 5], onAccent: true, thumb: bars(20, 60, 20) },
  Split: { d: "M0 0H31L20 100H0Z", head: [8, 5, 32, 35], detail: [70, 5, 10, 35], left: true, detailSize: "4.3cqw", thumb: rect(38, 28, 50, 13) + rect(38, 47, 36, 13) },
  Arrow: { d: "M7 75H76V67L94 82L76 97V89H7Z", head: [6, 6, 36, 6], detail: [75, 24, 11, 8], onAccent: true, detailSize: "4.3cqw", thumb: bars(20, 60, 18) },
  Burst: { d: RAYS, opacity: 0.2, head: [8, 6, 28, 6], detail: [74, 6, 10, 6], thumb: bars(20, 60, 30) },
};

/** The details line every board layout carries. */
export const BOARD_DETAIL_TEXT = "Your logo and details here";

/** A border of even thickness on any proportion (ratio = height / width). */
export function framePath(ratio: number) {
  const x = 4, y = 4 / ratio, t = 1.6, u = t / ratio;
  return `M${x} ${y}H${100 - x}V${100 - y}H${x}ZM${x + t} ${y + u}V${100 - y - u}H${100 - x - t}V${y + u}Z`;
}
export const layoutPath = (l: Layout, ratio: number) => (LAYOUT_DEFS[l].frame ? framePath(ratio) : LAYOUT_DEFS[l].d ?? "");

/** Greedy word wrap at `max` characters a line (a word longer than that gets its own line). */
export function wrapWords(text: string, max: number): string[] {
  const lines: string[] = [];
  for (const w of text.split(" ").filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + 1 + w.length <= max) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  return lines;
}

/** Largest headline (in cqw) that fits its box, wrapping between words only. */
export function headlineSize(text: string, head: Inset, ratio: number) {
  const boxW = 100 - head[1] - head[3];
  const boxH = (100 - head[0] - head[2]) * ratio;
  const words = text.split(" ").filter(Boolean);
  const linesAt = (f: number) => {
    const max = boxW / (f * 0.6);
    let lines = 1, used = 0;
    for (const w of words) {
      if (w.length > max) return 99;
      if (used && used + 1 + w.length > max) { lines += 1; used = w.length; } else used += (used ? 1 : 0) + w.length;
    }
    return lines;
  };
  let f = 27;
  while (f > 4 && linesAt(f) * f > boxH) f -= 0.5;
  return f;
}
