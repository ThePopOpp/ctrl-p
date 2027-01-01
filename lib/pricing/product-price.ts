// Product pricing from a vendor cost matrix (4over and friends).
//
// The database holds wholesale COST in product_vendor_prices. The browser only
// ever sees a RetailMatrix (cost × (1 + markup), rounded) built on the server
// by buildRetailMatrix. quoteProductPrice runs the same way in the browser
// (product page, designer) and on the server (checkout), so the price a
// customer sees is the price they are charged.
//
// To get COST for a configuration (order_items.unit_cost), build a matrix with
// markup 0 and rounding "none" and quote that: costMatrix() does exactly this.

import { applyRounding } from "@/lib/pricing/calculate";
import type { RoundingRule } from "@/lib/pricing/types";

export type PricingMethod = "flat" | "sq_in" | "fixed" | "run_size";

/** An add-on as stored on a vendor price row (cost) or in a matrix (retail). */
export type PriceAddon = {
  /** Stable key, e.g. "grommets-all-4-corners". */
  key: string;
  /** Option group, e.g. "Grommets", "H-Stakes", "Finishing". */
  group: string;
  label: string;
  price: number;
  /**
   * each: per piece; sq_ft: per square foot per piece; order: once per line;
   * lin_ft: per linear foot of the edges in `edges`, per piece (rope, webbing, hems).
   */
  unit: "each" | "sq_ft" | "order" | "lin_ft";
  /** lin_ft only: how many width-long and height-long edges it runs along (perimeter = {w:2,h:2}). */
  edges?: { w?: number; h?: number } | null;
  /**
   * Apparel: the print area this option adds or sizes, in inches (a tee's front
   * size, back print, sleeve…). The designer gives each location its own
   * canvas; lib/products/apparel-photos.ts places it on the shirt.
   */
  area?: { location: string; w: number; h: number; spot?: string | null } | null;
  /** Retired option: still priced (carts that already have it), no longer offered. */
  hidden?: boolean | null;
};

/** Linear feet an edge add-on covers on one w×h (inches) piece. */
export function addonLinearFeet(edges: PriceAddon["edges"], width: number, height: number): number {
  const e = edges ?? { w: 2, h: 2 };
  return ((e.w ?? 0) * width + (e.h ?? 0) * height) / 12;
}

/** A turnaround choice. surcharge_pct applies to the base + add-ons subtotal. */
export type PriceTurnaround = {
  key: string;
  label: string;
  surcharge_pct: number;
  /** Only available up to this quantity (inclusive), when set. */
  max_qty?: number | null;
  /** Only available up to this size per piece (custom-size products), when set. */
  max_sq_ft?: number | null;
};

/** One row of product_vendor_prices (wholesale cost). */
export type VendorPriceRow = {
  id: string;
  product_id: string;
  stock: string | null;
  colorspec: string | null;
  other_specs: string | null;
  pricing_method: Exclude<PricingMethod, "flat">;
  fixed_size_label: string | null;
  width_min: number | string | null;
  width_max: number | string | null;
  height_min: number | string | null;
  height_max: number | string | null;
  size_step: number | string | null;
  qty_from: number | null;
  qty_to: number | null;
  rate_sq_in: number | string | null;
  /** sq_in: the least one piece costs, whatever its size (vendor minimums). */
  min_each?: number | string | null;
  price_each: number | string | null;
  run_qty: number | null;
  run_total: number | string | null;
  max_qty: number | null;
  turnaround: PriceTurnaround[] | null;
  addons: PriceAddon[] | null;
  sort_order?: number | null;
  /** "in_house" lines can be edited in the admin; vendor imports can't. */
  vendor?: string | null;
};

/** The product fields pricing needs. */
export type PricingProduct = {
  id: string;
  pricing_method: PricingMethod | null;
  markup_pct: number | string | null;
  rounding_rule: RoundingRule | string | null;
  base_price: number | string | null;
  sale_price?: number | string | null;
  sale_pct?: number | string | null;
  sale_starts_at?: string | null;
  sale_ends_at?: string | null;
};

/** A retail price line: same shape as a vendor row, prices already marked up. */
export type RetailLine = {
  id: string;
  method: Exclude<PricingMethod, "flat">;
  stock: string | null;
  colorspec: string | null;
  other_specs: string | null;
  size_label: string | null;
  width_min: number | null;
  width_max: number | null;
  height_min: number | null;
  height_max: number | null;
  size_step: number | null;
  qty_from: number;
  qty_to: number | null;
  /** sq_in: retail rate per square inch, unrounded (the unit price is rounded). */
  rate_sq_in: number | null;
  /** sq_in: retail minimum per piece, rounded (null = none). */
  min_each?: number | null;
  /** fixed: retail price per piece, rounded. */
  price_each: number | null;
  /** run_size: package quantity and retail package total, rounded. */
  run_qty: number | null;
  run_total: number | null;
  max_qty: number | null;
  turnaround: PriceTurnaround[];
  addons: PriceAddon[];
};

export type SaleInfo = { kind: "price"; price: number } | { kind: "pct"; pct: number };

export type RetailMatrix = {
  product_id: string;
  method: PricingMethod;
  rounding_rule: RoundingRule;
  /** flat products: the unit price before any sale. */
  base_price: number;
  sale: SaleInfo | null;
  lines: RetailLine[];
  /** Distinct choices, for building pickers. */
  stocks: string[];
  colorspecs: string[];
  sizes: string[];
};

export type PriceConfig = {
  qty: number;
  /** sq_in: inches. */
  width?: number | null;
  height?: number | null;
  stock?: string | null;
  colorspec?: string | null;
  /** fixed / run_size: the size label of the line ("24\"x18\""). */
  size?: string | null;
  /** Add-on keys. */
  addons?: string[] | null;
  /** Turnaround key. */
  turnaround?: string | null;
  /** Apparel garment color name (lib/products/garment-colors). Doesn't change the price. */
  color?: string | null;
  /**
   * Apparel: pieces per garment size ({ M: 10, "2XL": 2 }), for fixed-price
   * products whose sizes are garment sizes or bands ("S – XL"). `qty` must be
   * the sum. Quantity breaks use the combined total; each size is charged its
   * own band's price.
   */
  size_qty?: Record<string, number> | null;
};

const GARMENT_SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"];
const normGarmentSize = (s: string) => {
  const t = s.trim().toUpperCase().replace(/\s+/g, "");
  const x = /^(X{2,6})L$/.exec(t);
  return x ? `${x[1].length}XL` : t;
};

/**
 * Garment sizes offered by a matrix's size labels, in size order, each with the
 * label it's priced under: ["S – XL", "2XL"] → S, M, L, XL (band "S – XL"), 2XL.
 * Null when the labels aren't garment sizes (signs, banners, hats).
 */
export function garmentSizes(labels: string[]): { size: string; band: string }[] | null {
  if (!labels.length) return null;
  const out: { size: string; band: string }[] = [];
  for (const label of labels) {
    const range = /^(.+?)\s*[–—-]\s*(.+)$/.exec(label);
    const ends = range ? [normGarmentSize(range[1]), normGarmentSize(range[2])] : [normGarmentSize(label), normGarmentSize(label)];
    const a = GARMENT_SIZE_ORDER.indexOf(ends[0]);
    const b = GARMENT_SIZE_ORDER.indexOf(ends[1]);
    if (a < 0 || b < 0 || b < a) return null;
    for (const size of GARMENT_SIZE_ORDER.slice(a, b + 1)) if (!out.some((o) => o.size === size)) out.push({ size, band: label });
  }
  return out.sort((x, y) => GARMENT_SIZE_ORDER.indexOf(x.size) - GARMENT_SIZE_ORDER.indexOf(y.size));
}

/** Keep positive whole quantities for known sizes; null when nothing's left. */
export function cleanSizeQty(raw: unknown, sizes: { size: string }[] | null): Record<string, number> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !sizes) return null;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const size = sizes.find((s) => s.size === normGarmentSize(k))?.size;
    const n = Math.floor(Number(v));
    if (size && Number.isFinite(n) && n > 0) out[size] = Math.min(n, 100_000);
  }
  return Object.keys(out).length ? out : null;
}

export type PriceQuote =
  | {
      ok: true;
      unit: number;
      total: number;
      breakdown: {
        base: number;
        addons: { key: string; label: string; amount: number }[];
        turnaround: { key: string; label: string; amount: number } | null;
        discount: number;
        line_id: string | null;
        sq_ft: number | null;
      };
    }
  | { ok: false; error: string };

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const cents = (v: number) => Math.round(v * 100) / 100;
const ROUNDING: RoundingRule[] = ["none", "nearest_dollar", "nearest_five", "charm_99", "charm_95", "round_up_dollar"];
const asRounding = (v: unknown): RoundingRule => (ROUNDING.includes(v as RoundingRule) ? (v as RoundingRule) : "charm_99");

/** cost × (1 + markup%), rounded by the rule. */
export function retailFromCost(cost: number, markupPct: number, rule: RoundingRule): number {
  return applyRounding(cost * (1 + markupPct / 100), rule);
}

/** The sale in force at `now`, or null. sale_price wins over sale_pct. */
export function activeSale(product: PricingProduct, now: Date = new Date()): SaleInfo | null {
  const starts = product.sale_starts_at ? new Date(product.sale_starts_at) : null;
  const ends = product.sale_ends_at ? new Date(product.sale_ends_at) : null;
  if (starts && now < starts) return null;
  if (ends && now > ends) return null;
  const price = num(product.sale_price);
  if (price !== null && price > 0) return { kind: "price", price };
  const pct = num(product.sale_pct);
  if (pct !== null && pct > 0 && pct < 100) return { kind: "pct", pct };
  return null;
}

/** Turn wholesale vendor rows into the retail matrix the browser may see. */
export function buildRetailMatrix(rows: VendorPriceRow[], product: PricingProduct, now: Date = new Date()): RetailMatrix {
  const markup = num(product.markup_pct) ?? 75;
  const rule = asRounding(product.rounding_rule);
  const factor = 1 + markup / 100;
  const sorted = [...rows].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  const lines: RetailLine[] = sorted.map((r) => {
    const each = num(r.price_each);
    const run = num(r.run_total);
    const rate = num(r.rate_sq_in);
    const minEach = num(r.min_each);
    return {
      id: r.id,
      method: r.pricing_method,
      stock: r.stock,
      colorspec: r.colorspec,
      other_specs: r.other_specs,
      size_label: r.fixed_size_label,
      width_min: num(r.width_min),
      width_max: num(r.width_max),
      height_min: num(r.height_min),
      height_max: num(r.height_max),
      size_step: num(r.size_step),
      qty_from: r.qty_from ?? 1,
      qty_to: r.qty_to,
      rate_sq_in: rate === null ? null : rate * factor,
      min_each: minEach === null || minEach <= 0 ? null : applyRounding(minEach * factor, rule),
      price_each: each === null ? null : applyRounding(each * factor, rule),
      run_qty: r.run_qty,
      run_total: run === null ? null : applyRounding(run * factor, rule),
      max_qty: r.max_qty,
      turnaround: (r.turnaround ?? []).map((t) => ({ ...t })),
      // Rates (per sq ft / per linear ft) keep 4 decimals: $0.825/ft webbing would
      // drift by cents per foot if rounded here. Per-piece prices round to cents.
      addons: (r.addons ?? []).map((a) => ({
        ...a,
        price: a.unit === "sq_ft" || a.unit === "lin_ft" ? Math.round(a.price * factor * 10000) / 10000 : cents(a.price * factor),
      })),
    };
  });

  const uniq = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => !!v))];
  const method: PricingMethod = lines.length ? (product.pricing_method && product.pricing_method !== "flat" ? product.pricing_method : lines[0].method) : "flat";

  return {
    product_id: product.id,
    method,
    rounding_rule: rule,
    base_price: num(product.base_price) ?? 0,
    sale: activeSale(product, now),
    lines,
    stocks: uniq(lines.map((l) => l.stock)),
    colorspecs: uniq(lines.map((l) => l.colorspec)),
    sizes: uniq(lines.map((l) => l.size_label)),
  };
}

/** A cost-only matrix (markup 0, no rounding): quote it to get unit_cost. */
export function costMatrix(rows: VendorPriceRow[], product: PricingProduct): RetailMatrix {
  const m = buildRetailMatrix(rows, { ...product, markup_pct: 0, rounding_rule: "none", sale_price: null, sale_pct: null });
  return { ...m, sale: null };
}

const matches = (want: string | null | undefined, have: string | null) => !want || !have || want === have;
const inQty = (l: RetailLine, qty: number) => qty >= l.qty_from && (l.qty_to === null || qty <= l.qty_to);

function fitsSize(l: RetailLine, w: number, h: number): boolean {
  const ok = (x: number, y: number) =>
    (l.width_min === null || x >= l.width_min) &&
    (l.width_max === null || x <= l.width_max) &&
    (l.height_min === null || y >= l.height_min) &&
    (l.height_max === null || y <= l.height_max);
  // A 36×24 sign is the same job as 24×36: accept either orientation.
  return ok(w, h) || ok(h, w);
}

/** The cheapest valid line for the config, or an explanation. */
function pickLine(matrix: RetailMatrix, c: PriceConfig): RetailLine | string {
  const candidates = matrix.lines.filter((l) => matches(c.stock, l.stock) && matches(c.colorspec, l.colorspec));
  if (!candidates.length) return "That material and print combination isn't available.";

  if (matrix.method === "sq_in") {
    const w = num(c.width);
    const h = num(c.height);
    if (!w || !h || w <= 0 || h <= 0) return "Enter a width and height.";
    const sized = candidates.filter((l) => fitsSize(l, w, h));
    if (!sized.length) return "That size is outside the range we can print for this material.";
    const tier = sized.find((l) => inQty(l, c.qty));
    return tier ?? "That quantity isn't available for this size.";
  }

  const sized = candidates.filter((l) => matches(c.size, l.size_label));
  if (!sized.length) return "That size isn't available.";

  if (matrix.method === "run_size") {
    const exact = sized.find((l) => l.run_qty === c.qty);
    if (exact) return exact;
    const runs = sized.map((l) => l.run_qty).filter((q): q is number => q !== null).sort((a, b) => a - b);
    return runs.length ? `This product comes in runs of ${runs.slice(0, 6).join(", ")}${runs.length > 6 ? "…" : ""}.` : "No run sizes are available.";
  }

  return sized.find((l) => inQty(l, c.qty)) ?? "That quantity isn't available.";
}

/** Price a configuration. Same answer in the browser and on the server. */
export function quoteProductPrice(matrix: RetailMatrix, config: PriceConfig): PriceQuote {
  const qty = Math.floor(Number(config.qty));
  if (!Number.isFinite(qty) || qty < 1) return { ok: false, error: "Quantity must be at least 1." };

  let base: number;
  let line: RetailLine | null = null;
  let sqFt: number | null = null;

  if (matrix.method === "flat" || !matrix.lines.length) {
    base = cents(matrix.base_price * qty);
  } else {
    const picked = pickLine(matrix, config);
    if (typeof picked === "string") return { ok: false, error: picked };
    line = picked;
    if (line.max_qty && qty > line.max_qty) return { ok: false, error: `The most we can make in one set is ${line.max_qty}.` };
    if (line.method === "sq_in") {
      const w = Number(config.width);
      const h = Number(config.height);
      sqFt = (w * h) / 144;
      const unit = Math.max(applyRounding((line.rate_sq_in ?? 0) * w * h, matrix.rounding_rule), line.min_each ?? 0);
      base = cents(unit * qty);
    } else if (line.method === "run_size") {
      base = line.run_total ?? 0;
    } else if (config.size_qty) {
      // Per-size breakdown: every size at the combined quantity's tier, in its own band.
      const sizes = garmentSizes(matrix.sizes);
      const split = cleanSizeQty(config.size_qty, sizes);
      if (!sizes || !split) return { ok: false, error: "Choose at least one size." };
      if (Object.values(split).reduce((s, n) => s + n, 0) !== qty) return { ok: false, error: "The size quantities don't add up to the total." };
      base = 0;
      for (const [size, n] of Object.entries(split)) {
        const band = sizes.find((s) => s.size === size)!.band;
        const l = pickLine(matrix, { ...config, size: band, qty });
        if (typeof l === "string") return { ok: false, error: `${size}: ${l}` };
        base += (l.price_each ?? 0) * n;
      }
      base = cents(base);
    } else {
      base = cents((line.price_each ?? 0) * qty);
    }
  }

  const addons: { key: string; label: string; amount: number }[] = [];
  const chosenAddons: PriceAddon[] = [];
  for (const key of config.addons ?? []) {
    const addon = line?.addons.find((a) => a.key === key);
    if (!addon) return { ok: false, error: "One of the selected options isn't available." };
    const amount =
      addon.unit === "order"
        ? addon.price
        : addon.unit === "sq_ft"
          ? addon.price * (sqFt ?? 0) * qty
          : addon.unit === "lin_ft"
            ? sqFt === null
              ? 0
              : addon.price * addonLinearFeet(addon.edges, Number(config.width), Number(config.height)) * qty
            : addon.price * qty;
    addons.push({ key, label: `${addon.group}: ${addon.label}`, amount: cents(amount) });
    chosenAddons.push(addon);
  }
  const covered = fullPrintConflict(chosenAddons);
  if (covered) return { ok: false, error: covered };
  const addonTotal = addons.reduce((s, a) => s + a.amount, 0);

  let turnaround: { key: string; label: string; amount: number } | null = null;
  if (config.turnaround) {
    const t = line?.turnaround.find((x) => x.key === config.turnaround);
    if (!t) return { ok: false, error: "That turnaround isn't available." };
    if (t.max_qty && qty > t.max_qty) return { ok: false, error: `${t.label} is only available up to ${t.max_qty} pieces.` };
    if (t.max_sq_ft && sqFt !== null && sqFt > t.max_sq_ft) return { ok: false, error: `${t.label} is only available up to ${t.max_sq_ft} sq ft per piece.` };
    turnaround = { key: t.key, label: t.label, amount: cents((base + addonTotal) * (t.surcharge_pct / 100)) };
  }

  let total = cents(base + addonTotal + (turnaround?.amount ?? 0));
  let discount = 0;
  if (matrix.sale) {
    if (matrix.sale.kind === "pct") {
      discount = cents(total * (matrix.sale.pct / 100));
    } else if (matrix.method === "flat" || !matrix.lines.length) {
      // A sale price replaces the flat unit price.
      discount = Math.max(0, cents(base - matrix.sale.price * qty));
    }
    total = cents(total - discount);
  }

  return {
    ok: true,
    unit: cents(total / qty),
    total,
    breakdown: { base, addons, turnaround, discount, line_id: line?.id ?? null, sq_ft: sqFt === null ? null : cents(sqFt) },
  };
}

/** Reference size for "from" prices on custom-size products (a typical small sign). */
export const FROM_PRICE_REF_SIZE = { width: 12, height: 18 };

const clampTo = (v: number, min: number | null, max: number | null) => Math.min(max ?? v, Math.max(min ?? v, v));

/**
 * The unit price to show as "from $X": the first quantity tier (what one
 * customer ordering a few pieces pays), at a typical 12×18 in size for
 * custom-size products (clamped to the material's range), the cheapest fixed
 * size, or the cheapest per-piece run. Bulk tiers and postage-stamp sizes would
 * advertise prices nobody actually sees.
 * scripts/import-4over-lib.mjs fromPriceOf() mirrors this — keep them in sync.
 */
export function fromPrice(matrix: RetailMatrix): number | null {
  if (matrix.method === "flat" || !matrix.lines.length) {
    const q = quoteProductPrice(matrix, { qty: 1 });
    return q.ok ? q.unit : null;
  }
  const minFrom = Math.min(...matrix.lines.filter((l) => l.method !== "run_size").map((l) => l.qty_from), Infinity);
  let best: number | null = null;
  for (const l of matrix.lines) {
    let unit: number | null = null;
    if (l.method === "sq_in" && l.rate_sq_in !== null && l.qty_from === minFrom) {
      const w = clampTo(FROM_PRICE_REF_SIZE.width, l.width_min, l.width_max);
      const h = clampTo(FROM_PRICE_REF_SIZE.height, l.height_min, l.height_max);
      unit = Math.max(applyRounding(l.rate_sq_in * w * h, matrix.rounding_rule), l.min_each ?? 0);
    } else if (l.method === "fixed" && l.qty_from === minFrom) {
      unit = l.price_each;
    } else if (l.method === "run_size" && l.run_total !== null && l.run_qty) {
      unit = cents(l.run_total / l.run_qty);
    }
    if (unit !== null && (best === null || unit < best)) best = unit;
  }
  if (best !== null && matrix.sale?.kind === "pct") best = cents(best * (1 - matrix.sale.pct / 100));
  return best;
}

const FULL_PRINT_SIDES: Record<string, "front" | "back"> = { "full-front": "front", "full-back": "back" };

/**
 * A full front / full back print covers every other print area on that side of
 * the shirt (front bottom, zone 2, back top…). The product page deselects them;
 * this refuses a cart that still has both, so nobody pays twice for one area.
 */
export function fullPrintConflict(chosen: Pick<PriceAddon, "group" | "area">[]): string | null {
  for (const full of chosen) {
    const side = full.area?.spot ? FULL_PRINT_SIDES[full.area.spot] : undefined;
    if (!side) continue;
    const clash = chosen.find(
      (o) => o !== full && o.group !== full.group && o.area && !FULL_PRINT_SIDES[o.area.spot ?? ""] && o.area.location.startsWith(side),
    );
    if (clash) return `${clash.group} is already covered by the full ${side} print. Remove one of them.`;
  }
  return null;
}
