import { describe, expect, it } from "vitest";

import { buildRetailMatrix, costMatrix, fromPrice, quoteProductPrice, type PricingProduct, type VendorPriceRow } from "./product-price";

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
