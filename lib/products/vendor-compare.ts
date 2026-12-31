// Side-by-side prices for the same product from two vendors (4over vs B2Sign):
// the configurations both can make, each priced through the shop's own engine
// (retail = what the customer pays, cost = what we pay). Pure: the admin
// compare route feeds it matrices from lib/products/pricing-server.ts.

import { quoteProductPrice, type PriceConfig, type RetailLine, type RetailMatrix } from "@/lib/pricing/product-price";

export type CompareSide = { retail: number; cost: number | null; detail: string };
export type CompareRow = {
  /** "24×36 in", "33\" x 81\"", "Base price" */
  label: string;
  qty: number;
  ours: CompareSide | null;
  theirs: CompareSide | null;
  /** theirs − ours, per piece (negative = the other vendor is cheaper for the customer). */
  diff: number | null;
  diff_pct: number | null;
};
export type CompareResult = {
  rows: CompareRow[];
  /** Average diff_pct over rows both vendors priced. */
  avg_diff_pct: number | null;
  /** Why fewer rows than usual (sizes don't line up, etc.). */
  note: string | null;
};

type Pricing = { retail: RetailMatrix; cost: RetailMatrix };

const cents = (n: number) => Math.round(n * 100) / 100;
const STANDARD_SIZES: [number, number][] = [[24, 36], [36, 72], [48, 96]];
const QTYS = [1, 10];

/** Width × height in inches from a size label: `24" x 36"`, `24x36`, `10' W x 8' H`, `33" x 81" · Silver`. */
export function labelDims(label: string | null | undefined): { w: number; h: number } | null {
  if (!label) return null;
  const head = label.split(" · ")[0];
  const m = /(\d+(?:\.\d+)?)\s*(["'″′]|in|ft)?\s*(?:W\s*)?[x×]\s*(\d+(?:\.\d+)?)\s*(["'″′]|in|ft)?/i.exec(head);
  if (!m) return null;
  const unit = (u: string | undefined, fallback: string | undefined) => (/^('|′|ft)$/i.test(u ?? fallback ?? "") ? 12 : 1);
  return { w: Number(m[1]) * unit(m[2], m[4]), h: Number(m[3]) * unit(m[4], m[2]) };
}

type Dims = { w: number; h: number };
const near = (x: number, y: number, inches: number, share: number) => Math.abs(x - y) <= Math.max(inches, Math.max(x, y) * share);
const matchDims = (a: Dims, b: Dims, inches: number, share: number) =>
  (near(a.w, b.w, inches, share) && near(a.h, b.h, inches, share)) || (near(a.w, b.h, inches, share) && near(a.h, b.w, inches, share));
/** Exactly the same size (half an inch of rounding). */
const sameDims = (a: Dims, b: Dims) => matchDims(a, b, 0.5, 0);
/** Close enough to compare (33×80 vs 33×81 retractables): 2 in or 6%. */
const nearDims = (a: Dims, b: Dims) => matchDims(a, b, 2, 0.06);

function sqRange(m: RetailMatrix) {
  const lines = m.lines.filter((l) => l.method === "sq_in");
  if (!lines.length) return null;
  return {
    wmin: Math.min(...lines.map((l) => l.width_min ?? 0)),
    wmax: Math.max(...lines.map((l) => l.width_max ?? l.width_min ?? 0)),
    hmin: Math.min(...lines.map((l) => l.height_min ?? 0)),
    hmax: Math.max(...lines.map((l) => l.height_max ?? l.height_min ?? 0)),
  };
}

const fits = (r: NonNullable<ReturnType<typeof sqRange>>, w: number, h: number) =>
  (w >= r.wmin && w <= r.wmax && h >= r.hmin && h <= r.hmax) || (h >= r.wmin && h <= r.wmax && w >= r.hmin && w <= r.hmax);

/** Fixed sizes with their dimensions (first label per physical size). */
function fixedSizes(m: RetailMatrix) {
  const out: { label: string; dims: { w: number; h: number } }[] = [];
  for (const label of m.sizes) {
    const dims = labelDims(label);
    if (dims && !out.some((s) => sameDims(s.dims, dims))) out.push({ label, dims });
  }
  return out.sort((a, b) => a.dims.w * a.dims.h - b.dims.w * b.dims.h);
}

/** One shared size, expressed in each vendor's own terms. */
type Probe = { label: string; ours: Partial<PriceConfig>; theirs: Partial<PriceConfig> };

function sizeFor(m: RetailMatrix, dims: Dims): Partial<PriceConfig> | null {
  if (m.method === "sq_in") {
    const r = sqRange(m);
    if (!r) return null;
    if (fits(r, dims.w, dims.h)) return r.wmin <= dims.w && dims.w <= r.wmax && r.hmin <= dims.h && dims.h <= r.hmax ? { width: dims.w, height: dims.h } : { width: dims.h, height: dims.w };
    return null;
  }
  if (m.method === "flat" || !m.lines.length) return {};
  const sizes = fixedSizes(m);
  const hit = sizes.find((s) => sameDims(s.dims, dims)) ?? sizes.find((s) => nearDims(s.dims, dims));
  return hit ? { size: hit.label } : null;
}

function probes(ours: RetailMatrix, theirs: RetailMatrix): { list: Probe[]; fallback: Probe | null; note: string | null } {
  const flat = (m: RetailMatrix) => m.method === "flat" || !m.lines.length;
  if (flat(ours) || flat(theirs)) return { list: [{ label: "Base price", ours: {}, theirs: {} }], fallback: null, note: flat(ours) && flat(theirs) ? null : "One side has a single price; compared at its base price." };

  const candidates: Dims[] = [];
  if (ours.method === "sq_in" && theirs.method === "sq_in") candidates.push(...STANDARD_SIZES.map(([w, h]) => ({ w, h })));
  for (const m of [ours, theirs]) if (m.method !== "sq_in") candidates.push(...fixedSizes(m).map((s) => s.dims));

  const list: Probe[] = [];
  for (const dims of candidates) {
    const a = sizeFor(ours, dims);
    const b = sizeFor(theirs, dims);
    if (!a || !b) continue;
    const exact = !a.size || !b.size || sameDims(labelDims(a.size)!, labelDims(b.size)!);
    const label = exact ? a.size ?? b.size ?? `${dims.w}×${dims.h} in` : `${a.size} ≈ ${b.size}`;
    if (list.some((p) => p.label === label)) continue;
    list.push({ label, ours: a, theirs: b });
  }
  if (list.length) return { list, fallback: fallbackProbe(ours, theirs), note: null };
  return { list: [], fallback: fallbackProbe(ours, theirs), note: null };
}

/** No size in common: each vendor's smallest size, so there's still a reference. */
function fallbackProbe(ours: RetailMatrix, theirs: RetailMatrix): Probe {
  const smallest = (m: RetailMatrix): Partial<PriceConfig> => {
    if (m.method === "sq_in") {
      const r = sqRange(m)!;
      const [w, h] = STANDARD_SIZES.find(([w, h]) => fits(r, w, h)) ?? [r.wmin, r.hmin];
      return { width: w, height: h };
    }
    return { size: fixedSizes(m)[0]?.label ?? m.sizes[0] ?? null };
  };
  return { label: "Smallest size each", ours: smallest(ours), theirs: smallest(theirs) };
}

function lineOf(m: RetailMatrix, id: string | null): RetailLine | undefined {
  return id ? m.lines.find((l) => l.id === id) : undefined;
}

function priceSide(p: Pricing, config: Partial<PriceConfig>, qty: number): CompareSide | null {
  // run_size products are sold in runs: use the smallest run instead of 1 / 10.
  const runs = p.retail.lines.map((l) => l.run_qty).filter((n): n is number => Boolean(n)).sort((a, b) => a - b);
  const used = p.retail.method === "run_size" ? runs.find((r) => r >= qty) ?? runs.at(-1) ?? qty : qty;
  const retail = quoteProductPrice(p.retail, { ...config, qty: used });
  if (!retail.ok) return null;
  const c = quoteProductPrice(p.cost, { ...config, qty: used });
  const line = lineOf(p.retail, retail.breakdown.line_id);
  const size = config.width && config.height ? `${config.width}×${config.height} in` : config.size ?? null;
  const detail = [line?.stock, size, used !== qty ? `run of ${used}` : null].filter(Boolean).join(" · ");
  return { retail: retail.unit, cost: c.ok ? c.unit : null, detail };
}

export function compareVendors(ours: Pricing, theirs: Pricing): CompareResult {
  const { list, fallback, note: baseNote } = probes(ours.retail, theirs.retail);
  // Keep the first three shared sizes both vendors can actually price.
  let chosen = list.filter((p) => priceSide(ours, p.ours, 1) && priceSide(theirs, p.theirs, 1)).slice(0, 3);
  let note = baseNote;
  if (!chosen.length && fallback) {
    chosen = [fallback];
    note = "No size in common; compared each vendor's smallest size.";
  } else if (!chosen.length) chosen = list.slice(0, 1);
  if (chosen.some((p) => p.label.includes("≈"))) note = [note, "≈ marks sizes within 2 in of each other."].filter(Boolean).join(" ");
  const rows: CompareRow[] = [];
  for (const probe of chosen) {
    for (const qty of QTYS) {
      const a = priceSide(ours, probe.ours, qty);
      const b = priceSide(theirs, probe.theirs, qty);
      const diff = a && b ? cents(b.retail - a.retail) : null;
      rows.push({ label: probe.label, qty, ours: a, theirs: b, diff, diff_pct: a && b && a.retail ? Math.round(((b.retail - a.retail) / a.retail) * 1000) / 10 : null });
    }
  }
  const both = rows.filter((r) => r.diff_pct !== null);
  const avg = both.length ? Math.round((both.reduce((s, r) => s + (r.diff_pct ?? 0), 0) / both.length) * 10) / 10 : null;
  return { rows, avg_diff_pct: avg, note: both.length ? note : note ?? "Couldn't price a matching configuration on both sides." };
}
