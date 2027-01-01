// Vision Art Chart (sku "vac", slug "vision-art-chart"): the print sizes,
// substrates (print materials) and frames it is sold in, the rules between
// them, and RETAIL prices.
//
// One source of truth for:
//   - the builder at public/vision-art-chart.html, whose browser copy of these
//     rules is public/vision-art-chart/rules.js (vision-art-chart.test.ts
//     checks the two agree on every combination);
//   - scripts/seed-vision-art-chart-options.mjs, which turns priceLines() into
//     the product's "fixed" price lines (size → stock → quantity tier, with the
//     frames as a per-line "Frame" add-on group), so the product page, cart and
//     checkout re-pricing (lib/pricing/product-price.ts) charge these prices.
//
// Pure module: no imports, so the seed script can load it with Node's type
// stripping. Prices are retail; nothing here is a vendor cost.

export const VAC_SLUG = "vision-art-chart";
export const VAC_SKU = "vac";
export const VAC_PRODUCT_NAME = "Vision Art Chart";
/** The add-on group frames use on the price lines. */
export const FRAME_GROUP = "Frame";

// ─── Sizes ───────────────────────────────────────────────────────────────────

export type VacSize = {
  /** "24x36": width x height in inches, portrait (width ≤ height). */
  key: string;
  w: number;
  h: number;
  /** The price-line size label, in the format the live lines use: 24" x 36". */
  label: string;
};

const mkSize = (w: number, h: number): VacSize => ({ key: `${w}x${h}`, w, h, label: `${w}" x ${h}"` });

/**
 * Every size, smallest first. The standard frame sizes (8×10 … 36×48), the
 * sizes the product already sold (11×17, 18×24, 24×36 price lines; the
 * 16×16 … 72×72 variants) and the old builder's 11×14 / 16×20.
 */
export const VAC_SIZES: VacSize[] = [
  [8, 10], [11, 14], [11, 17], [12, 18], [16, 16], [16, 20], [16, 24], [18, 24],
  [24, 24], [20, 30], [24, 36], [24, 46], [30, 40], [36, 36], [24, 60], [36, 46],
  [36, 48], [24, 72], [46, 46], [36, 60], [36, 72], [46, 60], [46, 72], [60, 60],
  [60, 72], [72, 72],
].map(([w, h]) => mkSize(w, h));

export const DEFAULT_SIZE = "18x24";

const shortSide = (s: VacSize) => Math.min(s.w, s.h);
const longSide = (s: VacSize) => Math.max(s.w, s.h);
const sqFt = (s: VacSize) => (s.w * s.h) / 144;
const perimeterFt = (s: VacSize) => (2 * (s.w + s.h)) / 12;
const fmtSize = (short: number, long: number) => `${short}×${long}`;

/** Accepts "24x36", "24X36", "24×36", "36x24", `24" x 36"`; null when unknown. */
export function findSize(raw: string | null | undefined): VacSize | null {
  if (!raw) return null;
  const m = /(\d+(?:\.\d+)?)\D+?(\d+(?:\.\d+)?)/.exec(String(raw));
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return VAC_SIZES.find((s) => (s.w === a && s.h === b) || (s.w === b && s.h === a)) ?? null;
}

// ─── Substrates ──────────────────────────────────────────────────────────────

export type SubstrateKey = "paper" | "canvas" | "metal" | "styrene" | "coroplast" | "foam-board" | "acrylic" | "vinyl-banner";
export type FrameKey = "none" | "black" | "white" | "natural-wood" | "walnut" | "float" | "custom";

/** Size window a material can be made in online, in inches (short side / long side). */
export type SizeLimits = { minShort: number; maxShort: number; maxLong: number };

export type Substrate = {
  key: SubstrateKey;
  label: string;
  /** The price-line stock label (what the product page shows as the material). */
  stock: string;
  description: string;
  limits: SizeLimits;
  /** Retail: base + rate × sq ft, charm-rounded to .99. */
  base: number;
  rate: number;
  /** Which frames the material takes. Anything not listed can't be framed on it. */
  frames: FrameKey[];
  /** Frames that are possible on it but priced by hand (quote). */
  quoteFrames?: FrameKey[];
  /** Why the other frames can't be used ("Coroplast can't be framed"). */
  noFrameReason: string;
};

const STANDARD: FrameKey[] = ["none", "black", "white", "natural-wood", "walnut", "custom"];

export const SUBSTRATES: Substrate[] = [
  {
    key: "paper",
    label: "Premium Paper",
    stock: "Premium Poster Paper (Matte or Luster)",
    description: "Heavyweight archival poster paper in a matte or luster finish. The classic choice; frame it or hang it as is.",
    limits: { minShort: 8, maxShort: 60, maxLong: 120 },
    base: 25,
    rate: 9,
    frames: STANDARD,
    noFrameReason: "Float frames are made for canvas",
  },
  {
    key: "canvas",
    label: "Canvas",
    stock: "Canvas Gallery Wrap (1.5\" Stretcher Bars)",
    description: "Artist canvas stretched over 1.5\" bars with the image wrapping the sides. Hangs without a frame.",
    limits: { minShort: 8, maxShort: 54, maxLong: 96 },
    base: 45,
    rate: 14,
    frames: ["none", "float", "custom"],
    noFrameReason: "Canvas uses a float frame, not a standard frame",
  },
  {
    key: "metal",
    label: "Metal",
    stock: "Aluminum Metal Print (HD Dye-Sub or Direct Print)",
    description: "Aluminum panel with the image infused (HD dye-sub) or printed directly. Vivid, scratch resistant, ships with a float mount.",
    limits: { minShort: 8, maxShort: 40, maxLong: 60 },
    base: 45,
    rate: 22,
    frames: ["none", "float", "custom"],
    quoteFrames: ["float"],
    noFrameReason: "Metal can't take a standard frame",
  },
  {
    key: "styrene",
    label: "Styrene",
    stock: "Styrene Board (0.03\" Rigid Plastic)",
    description: "Thin, smooth, rigid plastic sheet. Lies flat in a frame and costs less than a mounted board.",
    limits: { minShort: 8, maxShort: 48, maxLong: 96 },
    base: 20,
    rate: 8,
    frames: STANDARD,
    noFrameReason: "Float frames are made for canvas",
  },
  {
    key: "coroplast",
    label: "Coroplast",
    stock: "Coroplast (4mm Corrugated Plastic)",
    description: "The weatherproof corrugated plastic used for yard signs. Light and tough; made unframed.",
    limits: { minShort: 12, maxShort: 24, maxLong: 36 },
    base: 15,
    rate: 6,
    frames: ["none"],
    noFrameReason: "Coroplast can't be framed",
  },
  {
    key: "foam-board",
    label: "Foam Board",
    stock: "Foam Board (3/16\" Mounted)",
    description: "Print mounted on a light 3/16\" foam core board. Stands on an easel or goes straight into a frame.",
    limits: { minShort: 8, maxShort: 48, maxLong: 96 },
    base: 20,
    rate: 9,
    frames: STANDARD,
    noFrameReason: "Float frames are made for canvas",
  },
  {
    key: "acrylic",
    label: "Acrylic",
    stock: "Acrylic (1/4\" Face-Mounted)",
    description: "Print face-mounted behind 1/4\" clear acrylic for a glossy, gallery look. Hangs on standoffs; made unframed.",
    limits: { minShort: 8, maxShort: 48, maxLong: 72 },
    base: 55,
    rate: 28,
    frames: ["none"],
    noFrameReason: "Acrylic can't be framed",
  },
  {
    key: "vinyl-banner",
    label: "Vinyl Banner",
    stock: "Vinyl Banner (13 oz, Hemmed & Grommeted)",
    description: "Flexible 13 oz vinyl with hemmed edges and grommets. For big walls, events and outdoor use; not framed.",
    limits: { minShort: 12, maxShort: 120, maxLong: 600 },
    base: 15,
    rate: 5,
    frames: ["none"],
    noFrameReason: "Vinyl banners can't be framed",
  },
];

export const DEFAULT_SUBSTRATE: SubstrateKey = "paper";

// ─── Frames ──────────────────────────────────────────────────────────────────

export type Frame = {
  key: FrameKey;
  label: string;
  description: string;
  kind: "none" | "standard" | "float" | "custom";
  /** The price-line add-on key (none for "none" and the quote-only custom frame). */
  addonKey: string | null;
  /** Retail per piece: base + perFt × perimeter in feet, charm-rounded. */
  base: number;
  perFt: number;
  /** Largest size the frame is made in online; bigger is quoted. */
  limits: { maxShort: number; maxLong: number } | null;
  /** Preview: moulding colors (light → dark) and width. */
  swatch: [string, string];
};

export const FRAMES: Frame[] = [
  { key: "none", label: "No Frame", description: "Ships ready to frame or hang as is.", kind: "none", addonKey: null, base: 0, perFt: 0, limits: null, swatch: ["#ffffff", "#e4e4e7"] },
  { key: "black", label: "Black", description: "Satin black wood moulding with clear acrylic glazing, wired to hang.", kind: "standard", addonKey: "frame-black", base: 20, perFt: 5, limits: { maxShort: 40, maxLong: 60 }, swatch: ["#3f3f46", "#09090b"] },
  { key: "white", label: "White", description: "Satin white wood moulding with clear acrylic glazing, wired to hang.", kind: "standard", addonKey: "frame-white", base: 20, perFt: 5, limits: { maxShort: 40, maxLong: 60 }, swatch: ["#ffffff", "#d9d9d4"] },
  { key: "natural-wood", label: "Natural Wood", description: "Light oak-tone solid wood moulding with clear acrylic glazing.", kind: "standard", addonKey: "frame-natural-wood", base: 25, perFt: 6.5, limits: { maxShort: 40, maxLong: 60 }, swatch: ["#e8d2a4", "#b8915a"] },
  { key: "walnut", label: "Walnut", description: "Dark walnut solid wood moulding with clear acrylic glazing.", kind: "standard", addonKey: "frame-walnut", base: 30, perFt: 7.5, limits: { maxShort: 40, maxLong: 60 }, swatch: ["#8b6f47", "#3f2d17"] },
  { key: "float", label: "Float Frame", description: "A slim frame with a gap around the edge so the canvas appears to float.", kind: "float", addonKey: "frame-float", base: 30, perFt: 7, limits: { maxShort: 48, maxLong: 72 }, swatch: ["#27272a", "#09090b"] },
  { key: "custom", label: "Custom Frame", description: "Any moulding, mat, shadow box or size. Our framing team prices it by hand.", kind: "custom", addonKey: null, base: 0, perFt: 0, limits: null, swatch: ["#c8a24a", "#7a5a17"] },
];

export const DEFAULT_FRAME: FrameKey = "none";

// ─── Quantity tiers ──────────────────────────────────────────────────────────

/** Volume pricing on the print (clinics ordering sets). Frames aren't discounted. */
export const QTY_TIERS: { from: number; to: number | null; pct: number }[] = [
  { from: 1, to: 4, pct: 0 },
  { from: 5, to: 9, pct: 8 },
  { from: 10, to: null, pct: 15 },
];

/**
 * Turnarounds on the price lines (surcharge on print + frame). The builder
 * orders at the standard turnaround; the product page offers rush.
 */
export const TURNAROUNDS: { key: string; label: string; surcharge_pct: number; max_qty?: number }[] = [
  { key: "standard-3-business-days", label: "Standard – 2 to 3 Business Days", surcharge_pct: 0 },
  { key: "rush-next-business-day", label: "Rush – Next Business Day", surcharge_pct: 35, max_qty: 10 },
];

// ─── Lookups ─────────────────────────────────────────────────────────────────

export const findSubstrate = (key: string | null | undefined): Substrate | null => SUBSTRATES.find((s) => s.key === key) ?? null;
export const findFrame = (key: string | null | undefined): Frame | null => FRAMES.find((f) => f.key === key) ?? null;

const ALIASES: Record<string, string> = {
  poster: "paper", "premium-paper": "paper", matte: "paper", luster: "paper", lustre: "paper",
  "gallery-wrap": "canvas", aluminum: "metal", aluminium: "metal", "metal-print": "metal",
  "corrugated-plastic": "coroplast", coro: "coroplast", foam: "foam-board", foamboard: "foam-board", "foam-core": "foam-board",
  vinyl: "vinyl-banner", banner: "vinyl-banner",
  "no-frame": "none", unframed: "none", natural: "natural-wood", wood: "natural-wood", oak: "natural-wood", maple: "natural-wood",
  "float-frame": "float",
};
const normKey = (raw: string | null | undefined) => {
  const k = String(raw ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  return ALIASES[k] ?? k;
};

/** Read ?size=…&substrate=…&frame=…&qty=… (substrate also as material / stock). Unknown values are dropped. */
export function selectionFromParams(params: { get(name: string): string | null }): Partial<VacSelection> {
  const out: Partial<VacSelection> = {};
  const size = findSize(params.get("size"));
  if (size) out.size = size.key;
  const sub = findSubstrate(normKey(params.get("substrate") ?? params.get("material") ?? params.get("stock")));
  if (sub) out.substrate = sub.key;
  const frame = findFrame(normKey(params.get("frame")));
  if (frame) out.frame = frame.key;
  const qty = Math.floor(Number(params.get("qty") ?? params.get("quantity")));
  if (Number.isFinite(qty) && qty >= 1) out.qty = Math.min(qty, 999);
  return out;
}

// ─── Rules ───────────────────────────────────────────────────────────────────

/**
 * ok: made and priced online. quote: possible, priced by hand. unavailable:
 * can't be made (and can't be chosen).
 */
export type Availability = { status: "ok" | "quote" | "unavailable"; reason: string | null };

const OK: Availability = { status: "ok", reason: null };

/** Can this material be printed at this size online? Outside its window → quote. */
export function sizeAvailability(substrate: Substrate, size: VacSize): Availability {
  const { minShort, maxShort, maxLong } = substrate.limits;
  const sh = shortSide(size);
  const lg = longSide(size);
  if (sh < minShort) return { status: "quote", reason: `${substrate.label} starts at ${minShort}" on the short side; smaller is quoted` };
  if (sh > maxShort || lg > maxLong) return { status: "quote", reason: `${substrate.label} is made up to ${fmtSize(maxShort, maxLong)} online; larger is quoted` };
  return OK;
}

/** Can this frame go on this material (and at this size)? */
export function frameAvailability(substrate: Substrate, frame: Frame, size?: VacSize | null): Availability {
  if (!substrate.frames.includes(frame.key)) return { status: "unavailable", reason: substrate.noFrameReason };
  if (frame.kind === "custom") return { status: "quote", reason: "Custom frames are quoted by our framing team" };
  if (substrate.quoteFrames?.includes(frame.key)) return { status: "quote", reason: `${frame.label}s for ${substrate.label.toLowerCase()} are quoted` };
  if (size && frame.limits && (shortSide(size) > frame.limits.maxShort || longSide(size) > frame.limits.maxLong)) {
    return { status: "quote", reason: `${frame.label} frames are made up to ${fmtSize(frame.limits.maxShort, frame.limits.maxLong)} online; larger is quoted` };
  }
  return OK;
}

// ─── Prices (retail) ─────────────────────────────────────────────────────────

const cents = (n: number) => Math.round(n * 100) / 100;
/** 78.6 → 78.99, 25.2 → 24.99: whole dollars minus a cent. */
export const charm = (n: number) => cents(Math.max(1, Math.round(n)) - 0.01);

export const tierFor = (qty: number) => QTY_TIERS.find((t) => qty >= t.from && (t.to === null || qty <= t.to)) ?? QTY_TIERS[0];

/** One print, no frame, at the single-piece price. */
export const printPrice = (substrate: Substrate, size: VacSize) => charm(substrate.base + substrate.rate * sqFt(size));
/** One print at a quantity tier's price. */
export const tierPrintPrice = (substrate: Substrate, size: VacSize, pct: number) => {
  const one = printPrice(substrate, size);
  return pct ? charm(one * (1 - pct / 100)) : one;
};
/** The frame add-on for one piece of this size (0 for no frame and the quoted custom frame). */
export const framePrice = (frame: Frame, size: VacSize) => (frame.kind === "none" || frame.kind === "custom" ? 0 : charm(frame.base + frame.perFt * perimeterFt(size)));

// ─── Evaluate a selection ────────────────────────────────────────────────────

export type VacSelection = { size: string; substrate: SubstrateKey; frame: FrameKey; qty: number };

export type VacEvaluation = {
  /** cart: add to cart at `pricing`. quote: request a quote. invalid: can't be made as chosen. */
  mode: "cart" | "quote" | "invalid";
  reasons: string[];
  size: VacSize | null;
  substrate: Substrate | null;
  frame: Frame | null;
  qty: number;
  /** Set for cart mode; for quote mode when an estimate of the printable part exists. */
  pricing: { print: number; frame: number; discountPct: number; unit: number; total: number } | null;
  /** The product page price config (lib/pricing/product-price.ts PriceConfig) for cart mode. */
  priceConfig: { qty: number; size: string; stock: string; addons: string[] } | null;
};

export function evaluateSelection(sel: Partial<VacSelection>): VacEvaluation {
  const size = findSize(sel.size ?? null);
  const substrate = findSubstrate(sel.substrate ?? null);
  const frame = findFrame(sel.frame ?? "none");
  const qty = Math.max(1, Math.floor(Number(sel.qty) || 1));
  const base = { size, substrate, frame, qty, pricing: null, priceConfig: null };
  const missing = [!size && "Choose a size", !substrate && "Choose a material", !frame && "Choose a frame"].filter((x): x is string => !!x);
  if (!size || !substrate || !frame) return { ...base, mode: "invalid", reasons: missing };

  const fa = frameAvailability(substrate, frame, size);
  if (fa.status === "unavailable") return { ...base, mode: "invalid", reasons: [fa.reason ?? "That frame isn't available"] };
  const sa = sizeAvailability(substrate, size);

  const reasons = [sa, fa].filter((a) => a.status === "quote").map((a) => a.reason!).filter(Boolean);
  const tier = tierFor(qty);
  const print = tierPrintPrice(substrate, size, tier.pct);
  const fp = framePrice(frame, size);
  const unit = cents(print + fp);
  const pricing = { print, frame: fp, discountPct: tier.pct, unit, total: cents(unit * qty) };

  if (reasons.length) return { ...base, mode: "quote", reasons, pricing: sa.status === "ok" && frame.kind !== "custom" ? pricing : null };
  return {
    ...base,
    mode: "cart",
    reasons: [],
    pricing,
    priceConfig: { qty, size: size.label, stock: substrate.stock, addons: frame.addonKey ? [frame.addonKey] : [] },
  };
}

/**
 * Keep a selection valid after one choice changed: a frame the new material
 * can't take falls back to no frame. Returns the fixed selection and what moved.
 */
export function coerceSelection(sel: VacSelection): { selection: VacSelection; changed: string | null } {
  const substrate = findSubstrate(sel.substrate) ?? findSubstrate(DEFAULT_SUBSTRATE)!;
  const frame = findFrame(sel.frame) ?? findFrame(DEFAULT_FRAME)!;
  const size = findSize(sel.size) ?? findSize(DEFAULT_SIZE)!;
  const next: VacSelection = { size: size.key, substrate: substrate.key, frame: frame.key, qty: Math.max(1, Math.floor(Number(sel.qty) || 1)) };
  if (frameAvailability(substrate, frame).status === "unavailable") {
    next.frame = "none";
    return { selection: next, changed: `${substrate.noFrameReason}, so the frame was removed.` };
  }
  return { selection: next, changed: null };
}

// ─── Summary / quote text ────────────────────────────────────────────────────

/** "24" x 36" · Canvas · Float Frame" for cart summaries and quote requests. */
export function selectionSummary(ev: Pick<VacEvaluation, "size" | "substrate" | "frame">): string {
  return [ev.size?.label, ev.substrate?.label, ev.frame && ev.frame.kind !== "none" ? ev.frame.label : "No frame"].filter(Boolean).join(" · ");
}

// ─── Price lines for the database ────────────────────────────────────────────

export type VacAddon = { key: string; group: string; label: string; price: number; unit: "each" };
export type VacPriceLine = {
  size: string;
  stock: string;
  substrate: SubstrateKey;
  from: number;
  to: number | null;
  /** Retail price each for the print at this tier. */
  retail: number;
  /** Frames priced online for this material and size (retail, per piece). */
  addons: VacAddon[];
  turnaround: typeof TURNAROUNDS;
};

/**
 * Every combination that can be ordered online, one line per quantity tier.
 * Sizes outside a material's window and the custom frame have no line: they
 * are quote-only, so checkout can't sell them.
 */
export function priceLines(): VacPriceLine[] {
  const lines: VacPriceLine[] = [];
  for (const substrate of SUBSTRATES) {
    for (const size of VAC_SIZES) {
      if (sizeAvailability(substrate, size).status !== "ok") continue;
      const addons: VacAddon[] = FRAMES.filter((f) => f.addonKey && frameAvailability(substrate, f, size).status === "ok").map((f) => ({
        key: f.addonKey!,
        group: FRAME_GROUP,
        label: f.label,
        price: framePrice(f, size),
        unit: "each" as const,
      }));
      for (const t of QTY_TIERS) {
        lines.push({ size: size.label, stock: substrate.stock, substrate: substrate.key, from: t.from, to: t.to, retail: tierPrintPrice(substrate, size, t.pct), addons, turnaround: TURNAROUNDS });
      }
    }
  }
  return lines;
}
