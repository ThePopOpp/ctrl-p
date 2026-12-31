// Live previews for the homepage price builder: a real blank-shirt photo with
// one of six prints on the chest, and yard-sign / banner faces with one of six
// layouts. Pure presentation: prices come from the builder.

import { colorImage, type GarmentColor } from "@/lib/products/garment-colors";

/* ── Shapes ─────────────────────────────────────────────────────────── */

const n1 = (n: number) => n.toFixed(1);
const star = (x: number, y: number, q: number) =>
  "M" + Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const k = i % 2 ? q * 0.42 : q;
    return `${n1(x + k * Math.cos(a))} ${n1(y + k * Math.sin(a))}`;
  }).join("L") + "Z";
const disc = (x: number, y: number, q: number) => `M${x - q} ${y}a${q} ${q} 0 1 0 ${2 * q} 0a${q} ${q} 0 1 0 ${-2 * q} 0Z`;
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h-${w}z`;
/** A sun cut into bands: the first band is the rounded top, the rest are trapezoids. */
const sun = (x: number, y: number, q: number) =>
  [[-1, -0.42], [-0.35, -0.1], [-0.01, 0.17], [0.27, 0.41], [0.52, 0.62]]
    .map(([a, b]) => {
      const u = (t: number) => q * Math.sqrt(Math.max(0, 1 - t * t));
      return a === -1
        ? `M${n1(x - u(b))} ${n1(y + b * q)}A${q} ${q} 0 0 1 ${n1(x + u(b))} ${n1(y + b * q)}Z`
        : `M${n1(x - u(a))} ${n1(y + a * q)}H${n1(x + u(a))}L${n1(x + u(b))} ${n1(y + b * q)}H${n1(x - u(b))}Z`;
    })
    .join("");

/* ── T-shirt ────────────────────────────────────────────────────────── */

const ALFA = "var(--font-alfa), 'Alfa Slab One', serif";
const ANTON = "var(--font-anton), Anton, sans-serif";
const PACIFICO = "var(--font-pacifico), Pacifico, cursive";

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

type TeeStyle = {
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

const TEE_STYLES: Record<Graphic, TeeStyle> = {
  Varsity: { font: ALFA, k: 0.74, arc: "varsity", upper: true, d: star(150, 172, 58), detailY: 262, thumb: [star(82, 62, 24), "M38 58A50 50 0 0 1 126 58L114 64A38 38 0 0 0 50 64Z"] },
  Badge: { font: ALFA, k: 0.8, arc: "badge", upper: true, d: disc(150, 150, 128) + disc(150, 150, 82), d2: star(150, 153, 56), thumb: [disc(82, 50, 40) + disc(82, 50, 25), star(82, 51, 18)] },
  Sunset: { font: ANTON, k: 0.47, upper: true, d: sun(150, 92, 90), box: [160, 118], w: 270, detailY: 304, thumb: [sun(82, 36, 28), rect(44, 62, 76, 12) + rect(56, 80, 52, 6)] },
  Script: { font: PACIFICO, k: 0.52, lineHeight: 1.34, rotate: "rotate(-7 150 120)", d: "M34 214Q150 172 268 190Q160 188 34 214Z", box: [14, 186], w: 280, detailY: 246, thumb: ["M38 76Q84 60 128 66Q86 66 38 76Z", "M42 56L50 34L58 50L68 28L76 48L88 26L96 44L108 22L122 40L106 34L98 54L88 38L78 58L68 40L58 60L51 46L48 57Z"] },
  Block: { font: ANTON, k: 0.47, upper: true, d: rect(20, 24, 260, 9) + rect(20, 262, 260, 9), box: [42, 212], w: 262, detailY: 298, thumb: [rect(40, 14, 84, 5) + rect(40, 81, 84, 5), rect(44, 26, 76, 22) + rect(44, 53, 76, 22)] },
  "Left chest": { font: ANTON, k: 0.47, upper: true, x: 246, d: star(246, 34, 24), box: [62, 38], w: 104, maxLines: 2, detailY: 114, detailSize: 8, thumb: [star(116, 30, 11), rect(102, 45, 28, 6) + rect(106, 54, 20, 4)] },
};

/** Tries every way to break the message into lines and keeps the one that prints largest. */
function fitLines(text: string, width: number, height: number, k: number, maxLines: number, lh: number) {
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

/** The blank-shirt photo in the chosen color with the print on its chest. */
export function TeeArt({ colors, color, stock, graphic, text }: { colors: GarmentColor[]; color: GarmentColor; stock: string | null; graphic: Graphic; text: string }) {
  const s = TEE_STYLES[graphic];
  const ink = teeInk(color);
  const msg = s.upper ? text.toUpperCase() : text;
  const lh = s.lineHeight ?? 1.08;
  const fit = s.box && s.w ? fitLines(msg, s.w, s.box[1], s.k, s.maxLines ?? 3, lh) : { size: 0, lines: [] };
  const lineY = (i: number) => s.box![0] + (s.box![1] - fit.lines.length * fit.size * lh) / 2 + (i + (s.lineHeight ? 0.74 : 0.9)) * fit.size * lh;
  const badge = s.arc === "badge";
  const len = Math.max(1, msg.length);
  const arcSize = badge ? Math.min(27, 262 / (len * s.k + len / 27)) : Math.min(56, 296 / (len * s.k + len / 50));
  const arcFill = badge ? ink.accFg : ink.fg;
  const x = s.x ?? 150;

  return (
    <div
      role="img"
      aria-label={`${color.name} T-shirt with a ${graphic} print that says ${text || "your text"}`}
      className="relative aspect-[1200/1373] w-full [filter:drop-shadow(0_18px_18px_rgba(24,24,27,0.22))]"
    >
      {/* Every color stays mounted so switching crossfades instead of flashing. */}
      {colors.map((c) => {
        const src = colorImage(c, stock);
        return src ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote garment photos
          <img key={c.name} src={src} alt="" className="absolute inset-0 h-full w-full transition-opacity duration-300" style={{ opacity: c.name === color.name ? 1 : 0 }} />
        ) : null;
      })}
      <svg viewBox="0 0 300 350" aria-hidden="true" className="absolute left-[26.7%] top-[19.2%] w-[46.6%] overflow-visible opacity-95">
        <defs>
          <path id="hv2-arc-top" d={badge ? "M55 150A95 95 0 0 1 245 150" : "M18 128A170 170 0 0 1 282 128"} />
          <path id="hv2-arc-bottom" d="M41 150A109 109 0 0 0 259 150" />
        </defs>
        <path d={s.d} fill={ink.acc} fillRule="evenodd" />
        {s.d2 && <path d={s.d2} fill={ink.fg} />}
        {s.arc && (
          <text style={{ fontFamily: s.font }} fontSize={arcSize} fill={arcFill} textAnchor="middle" letterSpacing="1">
            <textPath href="#hv2-arc-top" startOffset="50%">{msg}</textPath>
          </text>
        )}
        {badge && (
          <text fontWeight="700" fontSize="14" fill={arcFill} textAnchor="middle" letterSpacing="1.5">
            <textPath href="#hv2-arc-bottom" startOffset="50%">YOUR DETAILS HERE</textPath>
          </text>
        )}
        {fit.lines.length > 0 && (
          <g transform={s.rotate} style={{ fontFamily: s.font }} fontSize={fit.size} fill={ink.fg} textAnchor="middle">
            {fit.lines.map((l, i) => <text key={i} x={x} y={lineY(i)}>{l}</text>)}
          </g>
        )}
        {s.detailY && <text x={x} y={s.detailY} fontWeight="700" fontSize={s.detailSize ?? 15} fill={ink.fg} textAnchor="middle" letterSpacing="1">YOUR DETAILS HERE</text>}
      </svg>
    </div>
  );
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

const RAYS = Array.from({ length: 14 }, (_, i) => {
  const p = (k: number) => {
    const t = (k / 28) * 2 * Math.PI;
    return `${n1(50 + 90 * Math.cos(t))} ${n1(42 + 90 * Math.sin(t))}`;
  };
  return `M50 42L${p(i * 2)}L${p(i * 2 + 1)}Z`;
}).join("");
const bars = (x: number, w: number, y: number) => rect(x, y, w, 13) + rect(x + w * 0.12, y + 19, w * 0.76, 13);

type Inset = [top: number, right: number, bottom: number, left: number];
type LayoutDef = { d?: string; frame?: boolean; head: Inset; detail: Inset; onAccent?: boolean; left?: boolean; opacity?: number; detailSize?: string; thumb: string };
/** Shape in a stretched 100 × 100 box; headline and details boxes as % insets of the face. */
const LAYOUT_DEFS: Record<Layout, LayoutDef> = {
  Bold: { head: [8, 6, 28, 6], detail: [74, 6, 10, 6], thumb: bars(20, 60, 30) },
  Frame: { frame: true, head: [13, 10, 32, 10], detail: [70, 10, 13, 10], thumb: bars(26, 48, 32) },
  Bar: { d: "M0 74H100V100H0Z", head: [6, 6, 31, 6], detail: [74, 5, 0, 5], onAccent: true, thumb: bars(20, 60, 20) },
  Split: { d: "M0 0H31L20 100H0Z", head: [8, 5, 32, 35], detail: [70, 5, 10, 35], left: true, detailSize: "4.3cqw", thumb: rect(38, 28, 50, 13) + rect(38, 47, 36, 13) },
  Arrow: { d: "M7 75H76V67L94 82L76 97V89H7Z", head: [6, 6, 36, 6], detail: [75, 24, 11, 8], onAccent: true, detailSize: "4.3cqw", thumb: bars(20, 60, 18) },
  Burst: { d: RAYS, opacity: 0.2, head: [8, 6, 28, 6], detail: [74, 6, 10, 6], thumb: bars(20, 60, 30) },
};

/** A border of even thickness on any proportion (ratio = height / width). */
function framePath(ratio: number) {
  const x = 4, y = 4 / ratio, t = 1.6, u = t / ratio;
  return `M${x} ${y}H${100 - x}V${100 - y}H${x}ZM${x + t} ${y + u}V${100 - y - u}H${100 - x - t}V${y + u}Z`;
}
const layoutPath = (l: Layout, ratio: number) => (LAYOUT_DEFS[l].frame ? framePath(ratio) : LAYOUT_DEFS[l].d ?? "");

/** Largest headline (in cqw) that fits its box, wrapping between words only. */
function headlineSize(text: string, head: Inset, ratio: number) {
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

export function BoardArt({ kind, text, color, layout, widthIn, heightIn, label, previewWidth }: { kind: "sign" | "banner"; text: string; color: BoardColor; layout: Layout; widthIn: number; heightIn: number; label: string; previewWidth: string }) {
  const def = LAYOUT_DEFS[layout];
  const ratio = heightIn / widthIn;
  const inset = (i: Inset) => i.map((n) => `${n}%`).join(" ");
  const align = def.left ? "justify-start text-left" : "justify-center text-center";
  return (
    <div className="relative mx-auto transition-[width] duration-300 ease-[cubic-bezier(.2,.8,.2,1)]" style={{ width: previewWidth }}>
      <SizeLabel>{label}</SizeLabel>
      <div
        className="relative isolate overflow-hidden shadow-[0_0_0_1px_rgba(24,24,27,0.12),0_20px_34px_-18px_rgba(24,24,27,0.5)] transition-colors duration-300"
        style={{ aspectRatio: `${widthIn} / ${heightIn}`, background: color.bg, color: color.fg, containerType: "inline-size" }}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full">
          <path d={layoutPath(layout, ratio)} fill={color.acc} fillRule="evenodd" opacity={def.opacity ?? 1} />
        </svg>
        <div className={`absolute flex items-center font-extrabold leading-none tracking-[-0.03em] [overflow-wrap:anywhere] ${align}`} style={{ inset: inset(def.head), fontSize: `${headlineSize(text, def.head, ratio)}cqw` }}>{text}</div>
        <div className={`absolute flex items-center font-semibold leading-[1.1] ${align}`} style={{ inset: inset(def.detail), fontSize: def.detailSize ?? "5cqw", color: def.onAccent ? color.accFg : color.fg }}>Your logo and details here</div>
        {kind === "sign" && (
          <>
            {/* Coroplast flutes from the real board photos, over the print. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- local texture */}
            <img src="/designer/yard-sign/white-board.jpg" alt="" className="absolute inset-0 h-full w-full mix-blend-multiply" />
            {color.name !== "White" && (
              // eslint-disable-next-line @next/next/no-img-element -- local texture
              <img src="/designer/yard-sign/black-board.jpg" alt="" className="absolute inset-0 h-full w-full opacity-70 mix-blend-screen" />
            )}
          </>
        )}
        {kind === "banner" && (
          <svg viewBox="0 0 200 100" aria-hidden="true" className="absolute inset-0 h-full w-full">
            <g fill="#ffffff" stroke="#a1a1aa" strokeWidth="1.1">
              {[[5, 5], [195, 5], [5, 95], [195, 95]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.9" />)}
            </g>
          </svg>
        )}
      </div>
      {kind === "sign" && (
        // eslint-disable-next-line @next/next/no-img-element -- local cut-out of the wire H-stake
        <img src="/designer/yard-sign/h-stake.png" alt="" className="mx-auto block" style={{ width: `${(860 / widthIn).toFixed(1)}%` }} />
      )}
    </div>
  );
}

/** "—— 24 × 18 in ——" above every preview. */
export function SizeLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2.5 text-[13px] font-semibold text-zinc-700 dark:text-zinc-300">
      <span className="h-px flex-1 bg-zinc-500" />
      {children}
      <span className="h-px flex-1 bg-zinc-500" />
    </div>
  );
}

/** Picker thumbnail. Takes the selected color, so the thumbnails recolor with the product. */
export function GraphicThumb(props: { graphic: Graphic; color: GarmentColor } | { layout: Layout; color: BoardColor; ratio: number }) {
  const tee = "graphic" in props;
  const [acc, fg] = tee ? TEE_STYLES[props.graphic].thumb : [layoutPath(props.layout, props.ratio), LAYOUT_DEFS[props.layout].thumb];
  const ink = tee ? { bg: props.color.hex, ...teeInk(props.color) } : props.color;
  return (
    <svg viewBox={tee ? "0 0 165 100" : "0 0 100 100"} preserveAspectRatio="none" aria-hidden="true" className="mb-1.5 block h-[46px] w-full rounded border border-zinc-300 dark:border-zinc-700">
      <rect width="165" height="100" fill={ink.bg} />
      <path d={acc} fill={ink.acc} fillRule="evenodd" opacity={tee ? 1 : LAYOUT_DEFS[props.layout].opacity ?? 1} />
      <path d={fg} fill={ink.fg} />
    </svg>
  );
}
