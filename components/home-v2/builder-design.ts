// The homepage price builder's design as designer layers, plus the pieces the
// builder hands to the cart and to the designer. Pure: no React, no DOM.
//
// Elements use the designer's element format (public/designer.html,
// dnAddElements; lib/designer/design-elements.ts): positions are fractions of
// the design box, listed back to front. Paths carry their own `d` drawn in a
// 100 × 100 box. Arched text also carries `archW` (the text box width as a
// fraction of the design width): the designer's arc is otherwise sized for
// average-width fonts and would cut off wide lettering such as Alfa Slab One.

import { cartLineId } from "@/components/shop/configurator/options";
import type { CartItem } from "@/lib/cart/cart-context";
import type { TextElement } from "@/lib/designer/design-elements";
import { garmentSizes, type PriceConfig } from "@/lib/pricing/product-price";
import {
  BOARD_DETAIL_TEXT,
  LAYOUT_DEFS,
  RAY_TRIANGLES,
  SCRIPT_TURN,
  TEE_BOX,
  TEE_STYLES,
  disc,
  headlineSize,
  layoutPath,
  star,
  sun,
  teeLayout,
  wrapWords,
  type BoardColor,
  type Graphic,
  type Inset,
  type Layout,
} from "@/components/home-v2/builder-geometry";

export type HomeTextElement = TextElement & { archW?: number };
export type HomePathElement = { type: "path"; name?: string; d: string; evenodd?: boolean; xr: number; yr: number; wr: number; hr: number; color: string; opacity?: number };
export type HomeRectElement = { type: "rect"; name?: string; xr: number; yr: number; wr: number; hr: number; color: string; bleed?: boolean };
export type HomeElement = HomeTextElement | HomePathElement | HomeRectElement;

/** A design: its box (width ÷ height), layers back to front, and the face color under them (boards). */
export type HomeDesign = { ar: number; elements: HomeElement[]; bg: string | null };

const r4 = (n: number) => Math.round(n * 10000) / 10000;
const r2 = (n: number) => Math.round(n * 100) / 100;

/* ── Fonts ─────────────────────────────────────────────────────────── */

/** The designer's font families for the builder's lettering. */
const FAMILY: Record<string, string> = { alfa: "Alfa Slab One", anton: "Anton", pacifico: "Pacifico" };
export const familyOf = (css: string) => FAMILY[Object.keys(FAMILY).find((k) => css.includes(`--font-${k}`)) ?? ""] ?? "Inter";

/**
 * How far above the baseline the designer's text sits (dominant-baseline
 * "middle", the middle of the x-height), in em; measured in Chrome.
 */
const X_MID: Record<string, number> = { Inter: 0.273, Anton: 0.366, "Alfa Slab One": 0.278, Pacifico: 0.23 };
export const xMid = (family: string) => X_MID[family] ?? 0.27;
/** Average capital-letter advance in em (with spaces), to size an arc that the lettering fits. */
const CAP_W: Record<string, number> = { Inter: 0.72, Anton: 0.47, "Alfa Slab One": 0.76, Pacifico: 0.8 };
/** Inter's line box: the baseline sits this far below the top of a line of height lh (em). */
const interBaseline = (lh: number) => lh / 2 + 0.3635;

/* ── Paths ─────────────────────────────────────────────────────────── */

const ARITY: Record<string, number> = { M: 2, L: 2, T: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7, Z: 0 };

/**
 * Redraws an SVG path through an axis-aligned scale + offset: absolute x → fx(x),
 * y → fy(y); relative steps and arc radii scale by sx / sy. Arcs keep their flags.
 */
export function mapPath(d: string, fx: (x: number) => number, fy: (y: number) => number, sx: number, sy: number): string {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const out: string[] = [];
  let i = 0;
  let cmd = "";
  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i])) {
      cmd = tokens[i++];
      out.push(cmd);
      if (cmd.toUpperCase() === "Z") continue;
    }
    const up = cmd.toUpperCase();
    const n = ARITY[up];
    if (!n) { i++; continue; }
    const args = tokens.slice(i, i + n).map(Number);
    i += n;
    if (args.length < n || args.some((a) => !Number.isFinite(a))) break;
    const rel = cmd !== up;
    const X = (v: number) => (rel ? v * sx : fx(v));
    const Y = (v: number) => (rel ? v * sy : fy(v));
    let mapped: number[];
    if (up === "H") mapped = [X(args[0])];
    else if (up === "V") mapped = [Y(args[0])];
    else if (up === "A") mapped = [args[0] * Math.abs(sx), args[1] * Math.abs(sy), args[2], args[3], args[4], X(args[5]), Y(args[6])];
    else mapped = args.map((v, k) => (k % 2 ? Y(v) : X(v)));
    out.push(mapped.map((v) => String(r2(v))).join(" "));
  }
  return out.join(" ").replace(/ ?([A-Za-z]) ?/g, "$1");
}

/** A path drawn in a W × H box, placed in the 100 × 100 box of the designer's path layer covering `box`. */
function pathElement(d: string, box: [x0: number, y0: number, x1: number, y1: number], W: number, H: number, color: string, extra: Partial<HomePathElement> = {}): HomePathElement {
  const [x0, y0, x1, y1] = box;
  const sx = 100 / (x1 - x0), sy = 100 / (y1 - y0);
  return {
    type: "path",
    d: mapPath(d, (x) => (x - x0) * sx, (y) => (y - y0) * sy, sx, sy),
    xr: r4((x0 + x1) / 2 / W),
    yr: r4((y0 + y1) / 2 / H),
    wr: r4((x1 - x0) / W),
    hr: r4((y1 - y0) / H),
    color,
    ...extra,
  };
}

type Pt = [number, number];
/** Sutherland–Hodgman: a convex or concave polygon clipped to the 0–100 box. */
export function clipToBox(poly: Pt[], lo = 0, hi = 100): Pt[] {
  const edges: [(p: Pt) => boolean, (a: Pt, b: Pt) => Pt][] = [
    [(p) => p[0] >= lo, (a, b) => [lo, a[1] + ((b[1] - a[1]) * (lo - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= hi, (a, b) => [hi, a[1] + ((b[1] - a[1]) * (hi - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= lo, (a, b) => [a[0] + ((b[0] - a[0]) * (lo - a[1])) / (b[1] - a[1]), lo]],
    [(p) => p[1] <= hi, (a, b) => [a[0] + ((b[0] - a[0]) * (hi - a[1])) / (b[1] - a[1]), hi]],
  ];
  let pts = poly;
  for (const [inside, cut] of edges) {
    const next: Pt[] = [];
    pts.forEach((cur, k) => {
      const prev = pts[(k + pts.length - 1) % pts.length];
      if (inside(cur)) {
        if (!inside(prev)) next.push(cut(prev, cur));
        next.push(cur);
      } else if (inside(prev)) next.push(cut(prev, cur));
    });
    pts = next;
    if (!pts.length) break;
  }
  return pts;
}

/** The Burst rays kept inside the face (the homepage preview clips them; a layer would spill over). */
export function burstPath(): string {
  return RAY_TRIANGLES.map((t) => clipToBox(t))
    .filter((p) => p.length >= 3)
    .map((p) => "M" + p.map(([x, y]) => `${r2(x)} ${r2(y)}`).join("L") + "Z")
    .join("");
}

/* ── T-shirt ───────────────────────────────────────────────────────── */

const TEE_SHAPES: Record<Graphic, { name: string; box: [number, number, number, number] }> = {
  Varsity: { name: "Star", box: [92, 114, 208, 230] },
  Badge: { name: "Badge ring", box: [22, 22, 278, 278] },
  Sunset: { name: "Sunset", box: [60, 2, 240, 182] },
  Script: { name: "Swash", box: [34, 172, 268, 214] },
  Block: { name: "Bars", box: [20, 24, 280, 271] },
  "Left chest": { name: "Star", box: [222, 10, 270, 58] },
};

/**
 * Lettering on a circular arc as a designer arch: the designer bends text on a
 * parabola (half-width h, control point `bend` from the chord). Matching the
 * circle's curvature at the top gives bend = h² / R; h is made long enough for
 * the lettering so no letter falls off the end.
 */
function arcText(opts: {
  text: string; upper: boolean; family: string; size: number; spacing: number; weight?: number; color: string; name: string;
  /** Circle radius of the baseline, and the y of the baseline's top (over) or bottom (under) point. */
  radius: number; apexY: number; under?: boolean;
}): HomeTextElement {
  const { size: fs, spacing, family } = opts;
  const n = Math.max(1, opts.text.length);
  const mid = xMid(family) * fs;
  // Glyph middles run on a circle a little outside (over) or inside (under) the baseline.
  const rMid = opts.under ? opts.radius - mid : opts.radius + mid;
  const wf = (opts.weight ?? 400) >= 700 ? 0.68 : 0.58;
  const measured = Math.max(fs * 3, n * (fs * wf + spacing));
  const designerHalf = Math.max(fs * 2, n * fs * 0.32, (measured / 2) * 0.9);
  const textHalf = (n * (CAP_W[family] ?? 0.75) * fs + n * spacing) / 2;
  const half = Math.max(designerHalf, textHalf * 1.1 + fs * 0.5);
  // The parabola y = x² · bend / (2 h²) drops as far as the circle does at the ends of the lettering.
  const xe = Math.min(textHalf, rMid * 0.95);
  const drop = rMid - Math.sqrt(rMid * rMid - xe * xe);
  const bend = (2 * half * half * drop) / (xe * xe);
  const midApex = opts.apexY - mid; // glyphs stand above the baseline either way
  return {
    type: "text",
    name: opts.name,
    text: opts.text,
    ...(opts.upper ? { uppercase: true } : {}),
    xr: 0.5,
    yr: r4((opts.under ? midApex - bend / 2 : midApex + bend / 2) / TEE_BOX.h),
    sizer: r4(fs / TEE_BOX.w),
    font: family,
    ...(opts.weight ? { weight: opts.weight } : {}),
    color: opts.color,
    tracking: r4(spacing / fs),
    arch: opts.under ? "under" : "over",
    bend: r4(bend / fs),
    archW: r4((half * 2) / 0.9 / TEE_BOX.w),
  };
}

/** A T-shirt print (one of the six graphics) as layers in the 12 × 14 in print area. */
export function teeDesign(graphic: Graphic, text: string, ink: { fg: string; acc: string; accFg: string }): HomeDesign {
  const W = TEE_BOX.w, H = TEE_BOX.h;
  const { s, lh, fit, lineY, badge, arcSize, x } = teeLayout(graphic, text);
  const family = familyOf(s.font);
  const shape = TEE_SHAPES[graphic];
  const els: HomeElement[] = [];

  // The accent shape. Star, ring and sun are drawn around their centre so they stay true in any box.
  const acc =
    graphic === "Varsity" ? star(50, 50, 50)
    : graphic === "Badge" ? disc(50, 50, 50) + disc(50, 50, (50 * 82) / 128)
    : graphic === "Sunset" ? sun(50, 50, 50)
    : graphic === "Left chest" ? star(50, 50, 50)
    : null;
  els.push(acc ? { ...pathElement(acc, [0, 0, 100, 100], 100, 100, ink.acc), ...boxFrac(shape.box, W, H), name: shape.name, evenodd: true } : pathElement(s.d, shape.box, W, H, ink.acc, { name: shape.name, evenodd: true }));
  if (badge) els.push({ ...pathElement(star(50, 50, 50), [0, 0, 100, 100], 100, 100, ink.fg), ...boxFrac([94, 97, 206, 209], W, H), name: "Star" });

  if (s.arc && text.trim()) {
    // Arc lettering follows the homepage's arcs (builder-geometry TEE_ARCS).
    const geo = badge ? { radius: 95, apexY: 55 } : { radius: 170, apexY: 128 + Math.sqrt(170 * 170 - 132 * 132) - 170 };
    els.push(arcText({ text: text.trim(), upper: !!s.upper, family, size: arcSize, spacing: 1, color: badge ? ink.accFg : ink.fg, name: "Message", ...geo }));
  }
  if (badge) {
    els.push(arcText({ text: "YOUR DETAILS HERE", upper: false, family: "Inter", size: 14, spacing: 1.5, weight: 700, color: ink.accFg, name: "Details", radius: 109, apexY: 259, under: true }));
  }

  if (fit.lines.length) {
    // fitLines breaks on words only, so the typed text splits the same way as the printed (uppercased) one.
    const words = text.split(" ").filter(Boolean);
    let w = 0;
    const lines = fit.lines.map((l) => {
      const count = l.split(" ").length;
      const out = words.slice(w, w + count).join(" ");
      w += count;
      return out;
    });
    // The designer centres a multi-line block on the layer, so anchor the block centre (line 0 plus half the extra lines).
    let cx = x, cy = lineY(0) - xMid(family) * fit.size + ((lines.length - 1) * fit.size * lh) / 2;
    let rot: number | undefined;
    if (s.rotate) {
      // Turn the first line's anchor about the same point the homepage turns the lettering.
      const a = (SCRIPT_TURN.deg * Math.PI) / 180;
      const dx = cx - SCRIPT_TURN.x, dy = cy - SCRIPT_TURN.y;
      cx = SCRIPT_TURN.x + dx * Math.cos(a) - dy * Math.sin(a);
      cy = SCRIPT_TURN.y + dx * Math.sin(a) + dy * Math.cos(a);
      rot = SCRIPT_TURN.deg;
    }
    els.push({
      type: "text",
      name: "Message",
      text: lines.join("\n"),
      ...(s.upper ? { uppercase: true } : {}),
      xr: r4(cx / W),
      yr: r4(cy / H),
      ...(rot ? { rot } : {}),
      sizer: r4(fit.size / W),
      font: family,
      color: ink.fg,
      lineHeight: lh,
    });
  }
  if (s.detailY) {
    const size = s.detailSize ?? 15;
    const detail = "YOUR DETAILS HERE";
    // The homepage lets it spill past the print area (Left chest); the designer would cut it off.
    const half = (detail.length * (CAP_W.Inter * size + 1)) / 2 + 2;
    const dx = Math.min(Math.max(x, half), W - half);
    els.push({ type: "text", name: "Details", text: detail, xr: r4(dx / W), yr: r4((s.detailY - xMid("Inter") * size) / H), sizer: r4(size / W), font: "Inter", weight: 700, color: ink.fg, tracking: r4(1 / size) });
  }
  return { ar: W / H, elements: els, bg: null };
}

const boxFrac = ([x0, y0, x1, y1]: [number, number, number, number], W: number, H: number) => ({ xr: r4((x0 + x1) / 2 / W), yr: r4((y0 + y1) / 2 / H), wr: r4((x1 - x0) / W), hr: r4((y1 - y0) / H) });

/* ── Yard sign and banner ──────────────────────────────────────────── */

/**
 * Text set like the homepage's flex box: centred in the inset box (or set
 * left), `size` in % of the face width, lines wrapped at an average letter width.
 */
function boardText(text: string, inset: Inset, ratio: number, size: number, opts: { left?: boolean; lh: number; letterW: number; weight: number; color: string; name: string; tracking?: number }): HomeTextElement | null {
  const [t, r, b, l] = inset;
  const lines = wrapWords(text, (100 - r - l) / (size * opts.letterW));
  if (!lines.length) return null;
  const em = size / 100 / ratio; // 1 em as a fraction of the face height
  const top = (t + 100 - b) / 200 - (lines.length * opts.lh * em) / 2;
  return {
    type: "text",
    name: opts.name,
    text: lines.join("\n"),
    xr: r4(opts.left ? l / 100 : (l + 100 - r) / 200),
    // Block centre: line 0 plus half the extra lines (the designer centres the block on the layer).
    yr: r4(top + (interBaseline(opts.lh) - xMid("Inter")) * em + ((lines.length - 1) * opts.lh * em) / 2),
    sizer: r4(size / 100),
    font: "Inter",
    weight: opts.weight,
    color: opts.color,
    lineHeight: opts.lh,
    ...(opts.left ? { align: "left" as const } : {}),
    ...(opts.tracking ? { tracking: opts.tracking } : {}),
  };
}

/** A yard sign or banner face (one of the six layouts) as layers. */
export function boardDesign(layout: Layout, text: string, color: BoardColor, widthIn: number, heightIn: number): HomeDesign {
  const def = LAYOUT_DEFS[layout];
  const ratio = heightIn / widthIn;
  const els: HomeElement[] = [{ type: "rect", name: "Background", xr: 0.5, yr: 0.5, wr: 1, hr: 1, color: color.bg, bleed: true }];
  const d = layout === "Burst" ? burstPath() : layoutPath(layout, ratio);
  if (d) els.push({ type: "path", name: layout === "Burst" ? "Burst" : "Accent", d, evenodd: true, xr: 0.5, yr: 0.5, wr: 1, hr: 1, color: color.acc, ...(def.opacity ? { opacity: def.opacity } : {}) });
  const head = text.trim() ? boardText(text.trim(), def.head, ratio, headlineSize(text, def.head, ratio), { left: def.left, lh: 1, letterW: 0.6, weight: 800, color: color.fg, name: "Message", tracking: -0.03 }) : null;
  if (head) els.push(head);
  const detailSize = parseFloat(def.detailSize ?? "5");
  const detail = boardText(BOARD_DETAIL_TEXT, def.detail, ratio, detailSize, { left: def.left, lh: 1.1, letterW: 0.53, weight: 600, color: def.onAccent ? color.accFg : color.fg, name: "Details" });
  if (detail) els.push(detail);
  return { ar: widthIn / heightIn, elements: els, bg: color.bg };
}

/* ── Hand-off to the designer ──────────────────────────────────────── */

/** localStorage key the designer reads once when opened with ?from=home. */
export const HOME_DESIGN_KEY = "ctrlp_home_design";
/** The designer ignores a hand-off older than this. */
export const HOME_DESIGN_MAX_AGE_MS = 6 * 60 * 60 * 1000;

export type HomeDesignHandoff = { v: 1; slug: string; at: number; name: string; ar: number; elements: HomeElement[] };

export function homeHandoff(slug: string, name: string, design: HomeDesign, now = Date.now()): HomeDesignHandoff {
  return { v: 1, slug, at: now, name, ar: r4(design.ar), elements: design.elements };
}

/**
 * The checks public/designer.html (dnHomeDesignFromUrl) makes before adding the
 * layers: right version and product, recent, and a sane element list.
 */
export function readHomeHandoff(raw: string | null, slug: string, now = Date.now()): HomeDesignHandoff | null {
  if (!raw) return null;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!data || typeof data !== "object") return null;
  const h = data as Partial<HomeDesignHandoff>;
  if (h.v !== 1 || String(h.slug ?? "").toLowerCase() !== slug.toLowerCase()) return null;
  if (!(Number(h.at) > 0) || now - Number(h.at) > HOME_DESIGN_MAX_AGE_MS || Number(h.at) - now > 60_000) return null;
  if (!Array.isArray(h.elements) || !h.elements.length) return null;
  return { v: 1, slug: String(h.slug), at: Number(h.at), name: String(h.name ?? ""), ar: Number(h.ar) > 0 ? Number(h.ar) : 1, elements: h.elements.slice(0, 40) };
}

/**
 * The designer sells apparel as a quantity per size (it opens on M × the
 * minimum otherwise). The builder only picks a price band, so the designer gets
 * the whole quantity in that band's middle size (M when the band has it), which
 * the customer then splits; the price is the same for every size in a band.
 */
export function teeSizeSplit(bands: string[], band: string | null, qty: number): Record<string, number> | null {
  const sizes = garmentSizes(bands)?.filter((s) => !band || s.band === band);
  if (!sizes?.length || !(qty > 0)) return null;
  const pick = sizes.find((s) => s.size === "M") ?? sizes[Math.floor((sizes.length - 1) / 2)];
  return { [pick.size]: Math.round(qty) };
}

/** The designer link with the hand-off flag (designerLink already carries product + config). */
export const withHomeFlag = (href: string) => `${href}${href.includes("?") ? "&" : "?"}from=home`;

/* ── Cart ──────────────────────────────────────────────────────────── */

export type BuilderCartInput = {
  product: { id: string; name: string; sku: string };
  config: PriceConfig;
  /** The quote's total for the whole quantity. */
  total: number;
  summary: string;
  image: string | null;
};

/**
 * The cart line for the builder's selection: the same config the price was
 * quoted from, so checkout re-prices it to the same total. The design itself
 * travels in the summary (what to print) and the preview image.
 */
export function builderCartItem({ product, config, total, summary, image }: BuilderCartInput): CartItem {
  const qty = Math.max(1, Math.round(config.qty));
  return {
    product_id: product.id,
    name: product.name,
    sku: product.sku,
    unit_price: Number((total / qty).toFixed(2)),
    quantity: qty,
    image,
    line_id: cartLineId(product.id, config, summary, false),
    config,
    summary,
    artwork_mode: "design",
  };
}

const quote = (s: string) => `“${s}”`;

/** "Varsity print, “DESERT CREW” · Black · S to XL (…)": what to print, for the cart and the order. */
export function teeSummary(graphic: Graphic, text: string, colorName: string, size: string | null): string {
  const msg = TEE_STYLES[graphic].upper ? text.toUpperCase() : text;
  return [`${graphic} print, ${msg.trim() ? quote(msg.trim()) : "no message"}`, colorName, size && `${size} (size split confirmed with your proof)`].filter(Boolean).join(" · ");
}

/** "24 × 18 in · Bar layout, White · “Grand Opening”". */
export function boardSummary(sizeLabel: string, layout: Layout, colorName: string, text: string): string {
  return [sizeLabel, `${layout} layout, ${colorName}`, text.trim() ? quote(text.trim()) : "no message"].join(" · ");
}
