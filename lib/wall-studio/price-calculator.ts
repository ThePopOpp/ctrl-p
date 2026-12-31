// ─── Wall Studio price-per-sq-ft calculator ──────────────────────────────────
//
// Pure helpers behind the admin "Price calculator": turn production costs into
// a selling price per square foot. Installation is priced separately by the
// install rules (pricing.ts), so nothing here includes install labor.
//
// Cost figures are entered by staff in the admin and kept in their browser;
// none are stored in code.

export type PriceCalcInputs = {
  /** Printable media (vinyl, fabric, paper), $ per sq ft. */
  media: number;
  /** Laminate or clear coat, $ per sq ft. */
  laminate: number;
  /** Ink, $ per sq ft. */
  ink: number;
  /** Anything else per sq ft: adhesive, application tape, packaging. */
  otherMaterials: number;
  /** Material waste and reprints, % added to materials. */
  wastePct: number;
  /** Production labor, $ per hour (print, laminate, trim, panel). */
  laborPerHour: number;
  /** Production throughput, sq ft per labor hour. */
  sqftPerHour: number;
  /** Design or artwork license, $ per sq ft. */
  designPerSqft: number;
  /** Shipping and handling, $ per sq ft. */
  shippingPerSqft: number;
  /** Overhead, % added to the direct cost. */
  overheadPct: number;
  /** Target profit margin, % of the selling price (0–95). */
  marginPct: number;
  /** Round the price up to this step ($). 0 = no rounding. */
  roundTo: number;
};

export const EMPTY_PRICE_CALC: PriceCalcInputs = {
  media: 0,
  laminate: 0,
  ink: 0,
  otherMaterials: 0,
  wastePct: 10,
  laborPerHour: 0,
  sqftPerHour: 0,
  designPerSqft: 0,
  shippingPerSqft: 0,
  overheadPct: 0,
  marginPct: 50,
  roundTo: 0.25,
};

export const ROUND_STEPS = [0, 0.05, 0.25, 0.5, 1] as const;

export type PriceCalcResult = {
  materials: number;
  waste: number;
  labor: number;
  design: number;
  shipping: number;
  direct: number;
  overhead: number;
  /** Full cost per sq ft. */
  cost: number;
  /** Price before rounding. */
  rawPrice: number;
  /** Suggested selling price per sq ft. */
  price: number;
  profit: number;
  /** Margin at the rounded price, %. */
  marginPct: number;
  /** Markup over cost at the rounded price, %. */
  markupPct: number;
};

const cents = (n: number) => Math.round(n * 100) / 100;
const nonNeg = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

/** Round up to the next step, ignoring float noise (9.750000001 stays 9.75). */
export function roundUpTo(value: number, step: number): number {
  if (!(step > 0)) return cents(value);
  const steps = Math.ceil(cents(value / step) - 1e-9);
  return cents(steps * step);
}

/** Margin (% of price) earned when selling at `price` with `cost`. */
export function marginAt(price: number, cost: number): number {
  if (!(price > 0)) return 0;
  return Math.round(((price - cost) / price) * 1000) / 10;
}

export function calcPricePerSqft(input: PriceCalcInputs): PriceCalcResult {
  const materials = nonNeg(input.media) + nonNeg(input.laminate) + nonNeg(input.ink) + nonNeg(input.otherMaterials);
  const waste = materials * (nonNeg(input.wastePct) / 100);
  const labor = input.sqftPerHour > 0 ? nonNeg(input.laborPerHour) / input.sqftPerHour : 0;
  const design = nonNeg(input.designPerSqft);
  const shipping = nonNeg(input.shippingPerSqft);
  const direct = materials + waste + labor + design + shipping;
  const overhead = direct * (nonNeg(input.overheadPct) / 100);
  const cost = direct + overhead;
  const margin = Math.min(95, nonNeg(input.marginPct)) / 100;
  const rawPrice = cost / (1 - margin);
  const price = roundUpTo(rawPrice, input.roundTo);
  const profit = price - cost;
  return {
    materials: cents(materials),
    waste: cents(waste),
    labor: cents(labor),
    design: cents(design),
    shipping: cents(shipping),
    direct: cents(direct),
    overhead: cents(overhead),
    cost: cents(cost),
    rawPrice: cents(rawPrice),
    price,
    profit: cents(profit),
    marginPct: marginAt(price, cost),
    markupPct: cost > 0 ? Math.round((profit / cost) * 1000) / 10 : 0,
  };
}

/** Read saved inputs, keeping defaults for anything missing or not a number. */
export function parsePriceCalc(raw: unknown): PriceCalcInputs {
  const out: PriceCalcInputs = { ...EMPTY_PRICE_CALC };
  if (!raw || typeof raw !== "object") return out;
  for (const key of Object.keys(out) as (keyof PriceCalcInputs)[]) {
    const v = Number((raw as Record<string, unknown>)[key]);
    if (Number.isFinite(v) && v >= 0) out[key] = v;
  }
  return out;
}
