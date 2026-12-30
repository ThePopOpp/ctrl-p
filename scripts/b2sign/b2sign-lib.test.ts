import { describe, expect, it } from "vitest";

// @ts-expect-error plain .mjs script module
import { fitOptionCost, qtyTiers, rateAndMinByQty, sizeLimitsOf, turnaroundsFrom } from "./b2sign-lib.mjs";

// Synthetic price differences shaped like vendor quotes (banner, adhesive vinyl);
// the top-edge-only case covers options charged along one edge.
const BANNER = [
  { w: 36, h: 72 },
  { w: 60, h: 120 },
  { w: 96, h: 24 },
];
const at = (ds: number[]) => BANNER.map((s, i) => ({ ...s, d: ds[i] }));

describe("fitOptionCost", () => {
  it("finds per-perimeter-foot webbing", () => {
    // 0.825/ft × perimeter 18, 30, 20 ft
    expect(fitOptionCost(at([14.85, 24.75, 16.5]))).toEqual({ unit: "lin_ft", price: 0.825, edges: { w: 2, h: 2 } });
  });
  it("finds an option that runs along the top edge only", () => {
    // 4.95/ft × width 3, 5, 8 ft
    expect(fitOptionCost(at([14.85, 24.75, 39.6]))).toEqual({ unit: "lin_ft", price: 4.95, edges: { w: 1 } });
  });
  it("finds per-sq-ft pole pockets and flat corners", () => {
    expect(fitOptionCost(at([1.56, 4.35, 1.39]))).toEqual({ unit: "sq_ft", price: 0.087 });
    expect(fitOptionCost(at([22, 22, 22]))).toEqual({ unit: "each", price: 22 });
    expect(fitOptionCost(at([0, 0, 0]))).toEqual({ unit: "none" });
  });
  it("gives up on prices no model explains", () => {
    expect(fitOptionCost(at([5, 9, 40])).unit).toBe("unknown");
  });
  it("can't tell a same-shaped pair apart, so it needs the third shape", () => {
    // 36×72 and 60×120: area 18/50, perimeter 18/30 — sq ft vs perimeter differ, but width vs perimeter don't.
    const two = fitOptionCost([{ w: 36, h: 72, d: 14.85 }, { w: 60, h: 120, d: 24.75 }]);
    expect(two.unit).toBe("lin_ft");
  });
});

describe("rate, minimum and quantity tiers", () => {
  // Small pieces have a minimum that falls with quantity.
  const q = (qty: number, unit: number) => ({ qty: [qty], subtotal: Math.round(unit * qty * 100) / 100 });
  const ladders = [
    { w: 12, h: 18, quotes: [q(1, 6.99), q(2, 5.25), q(5, 3.29), q(10, 2.64), q(25, 2.32), q(50, 2.21), q(100, 2.11), q(250, 2.11)] },
    { w: 48, h: 52, quotes: [1, 2, 5, 10, 25, 50, 100, 250].map((n) => q(n, 17.16)) },
  ];
  it("reads the rate from the big size and the floor from the small one", () => {
    const s = rateAndMinByQty(ladders);
    expect(s[0]).toEqual({ qty: 1, rate: 0.99, min: 6.99 });
    expect(s[6]).toEqual({ qty: 100, rate: 0.99, min: 2.11 });
  });
  it("collapses into tiers", () => {
    const t = qtyTiers(rateAndMinByQty(ladders));
    expect(t.map((x: { qty_from: number; qty_to: number | null; min: number | null }) => [x.qty_from, x.qty_to, x.min])).toEqual([
      [1, 1, 6.99], [2, 4, 5.25], [5, 9, 3.29], [10, 24, 2.64], [25, 49, 2.32], [50, 99, 2.21], [100, null, 2.11],
    ]);
  });
  it("keeps one tier when nothing changes with quantity", () => {
    const flat = [{ w: 24, h: 36, quotes: [q(1, 8), q(10, 8)] }, { w: 48, h: 96, quotes: [q(1, 25.28), q(10, 25.28)] }];
    expect(qtyTiers(rateAndMinByQty(flat))).toEqual([{ qty_from: 1, qty_to: null, rate: 0.79, min: 8 }]);
  });
});

describe("turnaround and size limits", () => {
  it("prices same day as a surcharge with B2Sign's limits", () => {
    const t = turnaroundsFrom(14.22, [{ turnaround: "v1", quotes: [{ subtotal: 14.22 }] }, { turnaround: "v0", quotes: [{ subtotal: 28.44 }] }], { sized: true });
    expect(t[1]).toEqual({ key: "same-day", label: "Same day (order by noon PT)", surcharge_pct: 100, max_qty: 10, max_sq_ft: 100 });
  });
  it("uses the shippable maximum", () => {
    const attr = { props: { max: [{ value: "96x48", match: [{ key: "_shipping", value: "storepickup" }] }, { value: "48x36", match: [{ key: "_shipping", value: "dropship" }] }], min: [{ value: "6x6", match: [] }] } };
    expect(sizeLimitsOf(attr)).toEqual({ min: [6, 6], max: [48, 36] });
  });
});
