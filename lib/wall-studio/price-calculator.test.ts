import { describe, expect, it } from "vitest";

import { EMPTY_PRICE_CALC, calcPricePerSqft, marginAt, parsePriceCalc, roundUpTo } from "@/lib/wall-studio/price-calculator";

// Made-up round numbers, not real costs.
const sample = {
  ...EMPTY_PRICE_CALC,
  media: 1,
  laminate: 0.5,
  ink: 0.5,
  otherMaterials: 0,
  wastePct: 10,
  laborPerHour: 40,
  sqftPerHour: 20,
  designPerSqft: 1,
  shippingPerSqft: 0.3,
  overheadPct: 20,
  marginPct: 50,
  roundTo: 0.25,
};

describe("calcPricePerSqft", () => {
  it("adds materials, waste, labor, design, shipping and overhead", () => {
    const r = calcPricePerSqft(sample);
    expect(r.materials).toBe(2);
    expect(r.waste).toBe(0.2);
    expect(r.labor).toBe(2);
    expect(r.direct).toBe(5.5);
    expect(r.overhead).toBe(1.1);
    expect(r.cost).toBe(6.6);
    expect(r.rawPrice).toBe(13.2);
    expect(r.price).toBe(13.25);
    expect(r.profit).toBe(6.65);
    expect(r.marginPct).toBe(50.2);
    expect(r.markupPct).toBe(100.8);
  });

  it("skips labor when throughput is empty and ignores negatives", () => {
    const r = calcPricePerSqft({ ...sample, sqftPerHour: 0, media: -5 });
    expect(r.labor).toBe(0);
    expect(r.materials).toBe(1);
  });

  it("caps the margin so the price stays finite", () => {
    expect(Number.isFinite(calcPricePerSqft({ ...sample, marginPct: 100 }).price)).toBe(true);
  });

  it("leaves the price unrounded when the step is 0", () => {
    expect(calcPricePerSqft({ ...sample, roundTo: 0 }).price).toBe(13.2);
  });
});

describe("helpers", () => {
  it("rounds up to the step without float noise", () => {
    expect(roundUpTo(9.75, 0.25)).toBe(9.75);
    expect(roundUpTo(9.76, 0.25)).toBe(10);
    expect(roundUpTo(12.01, 1)).toBe(13);
    expect(roundUpTo(0.1 + 0.2, 0.05)).toBe(0.3);
  });

  it("computes margin at a given price", () => {
    expect(marginAt(20, 8)).toBe(60);
    expect(marginAt(0, 8)).toBe(0);
  });

  it("parses saved inputs and falls back to defaults", () => {
    const p = parsePriceCalc({ media: "2.5", marginPct: -1, junk: 4 });
    expect(p.media).toBe(2.5);
    expect(p.marginPct).toBe(EMPTY_PRICE_CALC.marginPct);
    expect(parsePriceCalc(null)).toEqual(EMPTY_PRICE_CALC);
  });
});
