import { describe, expect, it } from "vitest";

import { addonLinearFeet, buildRetailMatrix, cleanSizeQty, costMatrix, fromPrice, fullPrintConflict, garmentSizes, quoteProductPrice, type PricingProduct, type VendorPriceRow } from "./product-price";

const product = (over: Partial<PricingProduct> = {}): PricingProduct => ({
  id: "p1",
  pricing_method: "sq_in",
  markup_pct: 75,
  rounding_rule: "charm_99",
  base_price: 0,
  ...over,
});

const row = (over: Partial<VendorPriceRow>): VendorPriceRow => ({
  id: "r1",
  product_id: "p1",
  stock: "4mm White Coroplast",
  colorspec: "4/0",
  other_specs: null,
  pricing_method: "sq_in",
  fixed_size_label: null,
  width_min: 6,
  width_max: 36,
  height_min: 6,
  height_max: 46,
  size_step: 1,
  qty_from: 1,
  qty_to: 5,
  rate_sq_in: 0.012847,
  price_each: null,
  run_qty: null,
  run_total: null,
  max_qty: null,
  turnaround: [{ key: "next-day", label: "Next Business Day", surcharge_pct: 50, max_qty: 300 }],
  addons: [{ key: "h-stakes", group: "H-Stakes", label: "Yes", price: 1.14, unit: "each" }],
  ...over,
});

// 4over wholesale CSV: 4mm Coroplast, 4/0, qty 1-5, 0.012847/sq in, 24x36 = 11.10
describe("sq_in pricing", () => {
  const rows = [row({}), row({ id: "r2", qty_from: 6, qty_to: 25, rate_sq_in: 0.0095 })];

  it("matches the vendor example at cost", () => {
    const q = quoteProductPrice(costMatrix(rows, product()), { qty: 1, width: 24, height: 36 });
    expect(q.ok && q.unit).toBeCloseTo(11.1, 1);
  });

  it("applies 75% markup and rounds up to .99", () => {
    const q = quoteProductPrice(buildRetailMatrix(rows, product()), { qty: 1, width: 24, height: 36 });
    // 11.0999 × 1.75 = 19.42 → 19.99
    expect(q.ok && q.unit).toBe(19.99);
  });

  it("accepts either orientation and picks the qty tier", () => {
    const q = quoteProductPrice(buildRetailMatrix(rows, product()), { qty: 10, width: 36, height: 24 });
    expect(q.ok && q.breakdown.line_id).toBe("r2");
  });

  it("gives a from price at a typical 12×18 size, first tier", () => {
    // 216 sq in × 0.012847 × 1.75 = 4.86 → 4.99
    expect(fromPrice(buildRetailMatrix(rows, product()))).toBe(4.99);
  });

  it("rejects out-of-range sizes", () => {
    const q = quoteProductPrice(buildRetailMatrix(rows, product()), { qty: 1, width: 60, height: 60 });
    expect(q.ok).toBe(false);
  });

  it("adds add-ons and turnaround surcharges", () => {
    const m = buildRetailMatrix(rows, product());
    const q = quoteProductPrice(m, { qty: 2, width: 24, height: 36, addons: ["h-stakes"], turnaround: "next-day" });
    if (!q.ok) throw new Error(q.error);
    // base 2 × 19.99 = 39.98; stakes 1.14 × 1.75 = 2.00 (rounded to cents) × 2 = 3.99..4.00; +50%
    expect(q.breakdown.base).toBe(39.98);
    expect(q.breakdown.addons[0].amount).toBeCloseTo(3.99, 1);
    expect(q.breakdown.turnaround?.amount).toBeCloseTo((39.98 + q.breakdown.addons[0].amount) * 0.5, 1);
  });

  it("rejects unknown add-ons", () => {
    const q = quoteProductPrice(buildRetailMatrix(rows, product()), { qty: 1, width: 24, height: 36, addons: ["nope"] });
    expect(q.ok).toBe(false);
  });
});

// Modeled on the B2Sign 13oz banner (sampled 2026-12-30): $0.79/sq ft, $8 minimum per piece,
// webbing $0.825 per perimeter ft, reinforced corners $22 a pair, same day +100% (only up to
// 100 sq ft a piece). "rope-top" is a made-up top-edge-only option to exercise edges {w:1}.
describe("vendor minimums, edge add-ons and size-capped turnarounds", () => {
  const banner = row({
    stock: "13oz Matte Vinyl", colorspec: "4/0", width_min: 6, width_max: 1800, height_min: 6, height_max: 600,
    qty_from: 1, qty_to: null, rate_sq_in: 0.79 / 144, min_each: 8,
    turnaround: [
      { key: "next-day", label: "Next Day", surcharge_pct: 0 },
      { key: "same-day", label: "Same Day", surcharge_pct: 100, max_sq_ft: 100 },
    ],
    addons: [
      { key: "webbing", group: "Webbing", label: "1\" webbing", price: 0.825, unit: "lin_ft", edges: { w: 2, h: 2 } },
      { key: "rope-top", group: "Rope", label: "3/16\" top", price: 4.95, unit: "lin_ft", edges: { w: 1 } },
      { key: "corners-top", group: "Corners", label: "Reinforce top", price: 22, unit: "each" },
    ],
  });
  const cost = costMatrix([banner], product({ rounding_rule: "none" }));

  it("charges the per-piece minimum on small pieces and area above it", () => {
    const small = quoteProductPrice(cost, { qty: 3, width: 24, height: 36 });
    expect(small.ok && small.breakdown.base).toBe(24); // 6 sq ft × 0.79 = 4.74 → $8 each
    const big = quoteProductPrice(cost, { qty: 1, width: 48, height: 96 });
    expect(big.ok && big.unit).toBeCloseTo(25.28, 2);
  });

  it("matches sampled B2Sign totals for edge add-ons", () => {
    const at = (addons: string[], w: number, h: number) => {
      const q = quoteProductPrice(cost, { qty: 1, width: w, height: h, addons });
      return q.ok ? q.total : null;
    };
    expect(at(["webbing"], 36, 72)).toBeCloseTo(29.07, 2);
    expect(at(["webbing"], 60, 120)).toBeCloseTo(64.25, 2);
    expect(at(["rope-top"], 36, 72)).toBeCloseTo(29.07, 2);
    expect(at(["rope-top"], 60, 120)).toBeCloseTo(64.25, 2);
    expect(at(["corners-top"], 36, 72)).toBeCloseTo(36.22, 2);
  });

  it("measures edges from width and height", () => {
    expect(addonLinearFeet({ w: 2, h: 2 }, 36, 72)).toBe(18);
    expect(addonLinearFeet({ w: 1 }, 60, 120)).toBe(5);
    expect(addonLinearFeet(null, 12, 12)).toBe(4); // perimeter by default
  });

  it("offers size-capped turnarounds only when the piece fits", () => {
    const ok = quoteProductPrice(cost, { qty: 1, width: 36, height: 72, turnaround: "same-day" });
    expect(ok.ok && ok.total).toBeCloseTo(28.44, 2);
    const tooBig = quoteProductPrice(cost, { qty: 1, width: 120, height: 144, turnaround: "same-day" });
    expect(tooBig.ok).toBe(false);
  });

  it("marks the minimum up and rounds it like any price", () => {
    const retail = buildRetailMatrix([banner], product({ markup_pct: 50, rounding_rule: "charm_99" }));
    expect(retail.lines[0].min_each).toBe(12.99); // 8 × 1.5 = 12 → rounds up to .99
    const q = quoteProductPrice(retail, { qty: 1, width: 12, height: 12 });
    expect(q.ok && q.unit).toBe(12.99);
    expect(fromPrice(retail)).toBe(12.99);
  });
});

describe("run_size pricing", () => {
  const rows = [
    row({ id: "a", pricing_method: "run_size", fixed_size_label: '24"x18"', rate_sq_in: null, run_qty: 500, run_total: 1300, qty_from: 500, qty_to: 500 }),
    row({ id: "b", pricing_method: "run_size", fixed_size_label: '24"x18"', rate_sq_in: null, run_qty: 550, run_total: 1430, qty_from: 550, qty_to: 550 }),
  ];
  const m = buildRetailMatrix(rows, product({ pricing_method: "run_size" }));

  it("prices whole packages", () => {
    const q = quoteProductPrice(m, { qty: 500, size: '24"x18"' });
    // 1300 × 1.75 = 2275 → charm 2275.99
    expect(q.ok && q.total).toBe(2275.99);
  });

  it("explains valid run sizes", () => {
    const q = quoteProductPrice(m, { qty: 520, size: '24"x18"' });
    expect(!q.ok && q.error).toMatch(/500, 550/);
  });
});

describe("fixed pricing and sales", () => {
  const rows = [
    row({ id: "f1", pricing_method: "fixed", fixed_size_label: '6"x24"', rate_sq_in: null, price_each: 4.35, qty_from: 1, qty_to: 10 }),
    row({ id: "f2", pricing_method: "fixed", fixed_size_label: '6"x24"', rate_sq_in: null, price_each: 3.75, qty_from: 11, qty_to: 20 }),
  ];

  it("uses the quantity tier", () => {
    const q = quoteProductPrice(buildRetailMatrix(rows, product({ pricing_method: "fixed" })), { qty: 12, size: '6"x24"' });
    // 3.75 × 1.75 = 6.5625 → 6.99
    expect(q.ok && q.unit).toBe(6.99);
  });

  it("applies a percent sale inside its window only", () => {
    const now = new Date("2026-12-29T12:00:00Z");
    const live = buildRetailMatrix(rows, product({ pricing_method: "fixed", sale_pct: 10, sale_starts_at: "2026-12-01T00:00:00Z", sale_ends_at: "2027-01-01T00:00:00Z" }), now);
    const over = buildRetailMatrix(rows, product({ pricing_method: "fixed", sale_pct: 10, sale_ends_at: "2026-12-01T00:00:00Z" }), now);
    const a = quoteProductPrice(live, { qty: 1, size: '6"x24"' });
    const b = quoteProductPrice(over, { qty: 1, size: '6"x24"' });
    expect(a.ok && a.total).toBe(7.19); // 7.99 − 0.80
    expect(b.ok && b.total).toBe(7.99);
  });

  it("gives a from price at the first quantity tier", () => {
    // 4.35 × 1.75 = 7.61 → 7.99 (the 11+ tier is a bulk price, not a "from")
    expect(fromPrice(buildRetailMatrix(rows, product({ pricing_method: "fixed" })))).toBe(7.99);
  });
});

describe("flat pricing", () => {
  it("uses base price and a sale price", () => {
    const m = buildRetailMatrix([], product({ pricing_method: "flat", base_price: 49, sale_price: 39 }));
    const q = quoteProductPrice(m, { qty: 2 });
    expect(q.ok && q.total).toBe(78);
  });
});

describe("apparel sizes", () => {
  it("expands size bands into garment sizes", () => {
    expect(garmentSizes(["S – XL", "2XL", "3XL"])).toEqual([
      { size: "S", band: "S – XL" }, { size: "M", band: "S – XL" }, { size: "L", band: "S – XL" },
      { size: "XL", band: "S – XL" }, { size: "2XL", band: "2XL" }, { size: "3XL", band: "3XL" },
    ]);
    expect(garmentSizes(["XXL", "S-M"])?.map((s) => s.size)).toEqual(["S", "M", "2XL"]);
    expect(garmentSizes(['24"x18"', "2XL"])).toBeNull();
    expect(garmentSizes([])).toBeNull();
  });

  it("cleans size quantities", () => {
    const sizes = garmentSizes(["S – XL", "2XL"]);
    expect(cleanSizeQty({ m: 3, "2xl": 1.7, XS: 4, L: 0, S: -2 }, sizes)).toEqual({ M: 3, "2XL": 1 });
    expect(cleanSizeQty({ L: 0 }, sizes)).toBeNull();
    expect(cleanSizeQty({ M: 2 }, null)).toBeNull();
  });

  const tee = (id: string, size: string, from: number, to: number | null, each: number): VendorPriceRow =>
    row({ id, pricing_method: "fixed", fixed_size_label: size, stock: "Tee", colorspec: "DTG", width_min: null, width_max: null, height_min: null, height_max: null, rate_sq_in: null, qty_from: from, qty_to: to, price_each: each, turnaround: [], addons: [{ key: "back", group: "Back Print", label: "Yes", price: 2, unit: "each" }] });
  const rows = [
    tee("a1", "S – XL", 1, 5, 10), tee("a2", "S – XL", 6, null, 8),
    tee("b1", "2XL", 1, 5, 12), tee("b2", "2XL", 6, null, 10),
  ];
  const m = buildRetailMatrix(rows, product({ pricing_method: "fixed", markup_pct: 0, rounding_rule: "none" }));

  it("prices each size in its band at the combined quantity's tier", () => {
    // 4 M + 2 2XL = 6 → second tier: 4×8 + 2×10 = 52, plus back print 6×2.
    const q = quoteProductPrice(m, { qty: 6, stock: "Tee", colorspec: "DTG", size: "S – XL", size_qty: { M: 4, "2XL": 2 }, addons: ["back"] });
    expect(q.ok && q.breakdown.base).toBe(52);
    expect(q.ok && q.total).toBe(64);
  });

  it("rejects breakdowns that don't match the quantity or the sizes", () => {
    expect(quoteProductPrice(m, { qty: 5, stock: "Tee", colorspec: "DTG", size_qty: { M: 4, "2XL": 2 } }).ok).toBe(false);
    expect(quoteProductPrice(m, { qty: 2, stock: "Tee", colorspec: "DTG", size_qty: { "5XL": 2 } }).ok).toBe(false);
  });
});

describe("fullPrintConflict", () => {
  const a = (group: string, location: string, spot: string | null = null) => ({ group, area: { location, w: 10, h: 4, spot } });
  it("refuses a covered zone on the same side", () => {
    expect(fullPrintConflict([a("Front Print", "front", "full-front"), a("Front Bottom", "front-bottom")])).toMatch(/Front Bottom is already covered/);
    expect(fullPrintConflict([a("Back Print", "back", "full-back"), a("Back Top", "back-top")])).toMatch(/full back/);
  });
  it("allows the other side, sleeves and the neck label", () => {
    expect(fullPrintConflict([a("Front Print", "front", "full-front"), a("Back Top", "back-top"), a("Left Sleeve", "left-sleeve"), a("Neck Label", "neck")])).toBeNull();
    expect(fullPrintConflict([a("Front Print", "front", "full-front"), a("Back Print", "back", "full-back")])).toBeNull();
  });
});
