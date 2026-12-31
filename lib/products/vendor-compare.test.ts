import { describe, expect, it } from "vitest";

import { buildRetailMatrix, costMatrix, type PricingProduct, type VendorPriceRow } from "@/lib/pricing/product-price";
import { compareVendors, labelDims } from "@/lib/products/vendor-compare";

const product = (id: string, method: PricingProduct["pricing_method"], markup = 50): PricingProduct => ({
  id, pricing_method: method, markup_pct: markup, rounding_rule: "none", base_price: 0,
});
let n = 0;
const row = (over: Partial<VendorPriceRow>): VendorPriceRow => ({
  id: `r${n++}`, product_id: "p", stock: "Vinyl", colorspec: null, other_specs: null, pricing_method: "fixed", fixed_size_label: null,
  width_min: null, width_max: null, height_min: null, height_max: null, size_step: null, qty_from: 1, qty_to: null,
  rate_sq_in: null, min_each: null, price_each: null, run_qty: null, run_total: null, max_qty: null, turnaround: [], addons: [], sort_order: 0,
  ...over,
});
const pricing = (p: PricingProduct, rows: VendorPriceRow[]) => ({ retail: buildRetailMatrix(rows, p), cost: costMatrix(rows, p) });

describe("labelDims", () => {
  it("reads inch, foot and decorated labels", () => {
    expect(labelDims('24" x 36"')).toEqual({ w: 24, h: 36 });
    expect(labelDims("33\" x 81\" · Silver")).toEqual({ w: 33, h: 81 });
    expect(labelDims("10' W x 8' H")).toEqual({ w: 120, h: 96 });
    expect(labelDims("8ft")).toBeNull();
  });
});

describe("compareVendors", () => {
  it("compares two custom-size products at standard sizes, quantities 1 and 10", () => {
    const sq = { pricing_method: "sq_in" as const, width_min: 1, width_max: 120, height_min: 1, height_max: 120 };
    const ours = pricing(product("a", "sq_in", 100), [row({ ...sq, rate_sq_in: 0.01 })]);
    const theirs = pricing(product("b", "sq_in", 50), [row({ ...sq, rate_sq_in: 0.01 })]);
    const r = compareVendors(ours, theirs);
    expect(r.rows.map((x) => `${x.label}@${x.qty}`)).toEqual(["24×36 in@1", "24×36 in@10", "36×72 in@1", "36×72 in@10", "48×96 in@1", "48×96 in@10"]);
    // Same cost, 100% vs 50% markup: B2Sign side 25% cheaper.
    expect(r.rows[0].ours?.retail).toBeCloseTo(17.28);
    expect(r.rows[0].theirs?.retail).toBeCloseTo(12.96);
    expect(r.rows[0].ours?.cost).toBeCloseTo(8.64);
    expect(r.rows[0].diff_pct).toBe(-25);
    expect(r.avg_diff_pct).toBe(-25);
    expect(r.note).toBeNull();
  });

  it("matches fixed sizes by dimensions, ignoring label wording and orientation", () => {
    const ours = pricing(product("a", "fixed"), [row({ fixed_size_label: '33" x 81" · Silver', price_each: 100 })]);
    const theirs = pricing(product("b", "fixed"), [row({ fixed_size_label: "81x33", price_each: 80 }), row({ fixed_size_label: '48" x 81"', price_each: 120 })]);
    const r = compareVendors(ours, theirs);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0].label).toBe('33" x 81" · Silver');
    expect(r.rows[0].theirs?.retail).toBe(120);
    expect(r.rows[0].diff).toBe(-30);
  });

  it("pairs near sizes (33×80 vs 33×81) and says so", () => {
    const ours = pricing(product("a", "fixed"), [row({ fixed_size_label: '33" x 80"', price_each: 100 })]);
    const theirs = pricing(product("b", "fixed"), [row({ fixed_size_label: '33" x 81" Single Sided', price_each: 80 })]);
    const r = compareVendors(ours, theirs);
    expect(r.rows[0].label).toBe('33" x 80" ≈ 33" x 81" Single Sided');
    expect(r.note).toMatch(/within 2 in/);
  });

  it("skips shared sizes one side can't price and keeps the ones both can", () => {
    const sq = { pricing_method: "sq_in" as const, width_min: 24, width_max: 24, height_min: 72, height_max: 90, size_step: 1 };
    const ours = pricing(product("a", "fixed"), [row({ fixed_size_label: '24" x 120"', price_each: 50 }), row({ fixed_size_label: '24" x 84"', price_each: 40 })]);
    const theirs = pricing(product("b", "sq_in"), [row({ ...sq, rate_sq_in: 0.01 })]);
    const r = compareVendors(ours, theirs);
    expect(r.rows.map((x) => x.label)).toEqual(['24" x 84"', '24" x 84"']);
  });

  it("prices a fixed size against a custom-size product", () => {
    const ours = pricing(product("a", "fixed"), [row({ fixed_size_label: '24" x 18"', price_each: 10 })]);
    const theirs = pricing(product("b", "sq_in"), [row({ pricing_method: "sq_in", width_min: 6, width_max: 48, height_min: 6, height_max: 36, rate_sq_in: 0.02 })]);
    const r = compareVendors(ours, theirs);
    expect(r.rows[0].theirs?.detail).toContain("24×18 in");
    expect(r.rows[0].theirs?.retail).toBeCloseTo(12.96);
  });

  it("falls back to each side's smallest size when nothing lines up", () => {
    const ours = pricing(product("a", "fixed"), [row({ fixed_size_label: '12" x 12"', price_each: 10 })]);
    const theirs = pricing(product("b", "fixed"), [row({ fixed_size_label: '20" x 20"', price_each: 10 })]);
    const r = compareVendors(ours, theirs);
    expect(r.rows[0].label).toBe("Smallest size each");
    expect(r.note).toMatch(/No size in common/);
  });
});
