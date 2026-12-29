import { describe, expect, it } from "vitest";

import { normalizeConstraints, normalizeSurfaces } from "@/lib/designer/designer-products";

describe("normalizeSurfaces", () => {
  it("keeps valid surfaces and drops broken ones", () => {
    const out = normalizeSurfaces([
      { key: "front", label: "Front", width: 24, height: 18, unit: "in", shape: "rect", min_width: 12, max_width: 96 },
      { key: "bad", width: 0, height: 10 },
      "nope",
    ]);
    expect(out).toEqual([{ key: "front", label: "Front", width: 24, height: 18, unit: "in", shape: "rect", min_width: 12, max_width: 96 }]);
  });
  it("converts units and fills keys and labels", () => {
    const [s] = normalizeSurfaces([{ w: 254, h: 127, unit: "mm", shape: "weird" }]);
    expect(s).toEqual({ key: "front", label: "Front", width: 10, height: 5, unit: "in" });
  });
  it("accepts a single object and rejects junk", () => {
    expect(normalizeSurfaces({ width: 2, height: 3 })).toHaveLength(1);
    expect(normalizeSurfaces(null)).toEqual([]);
    expect(normalizeSurfaces("x")).toEqual([]);
  });
});

describe("normalizeConstraints", () => {
  it("reads stored values", () => {
    expect(normalizeConstraints({ bleed_in: 0.25, safe_in: 0.5, min_dpi: 200 })).toEqual({ bleed_in: 0.25, safe_in: 0.5, min_dpi: 200 });
  });
  it("defaults by size", () => {
    expect(normalizeConstraints({}, [{ key: "f", label: "F", width: 3.5, height: 2, unit: "in" }])).toEqual({ bleed_in: 0.125, safe_in: 0.125, min_dpi: 300 });
    expect(normalizeConstraints(null, [{ key: "f", label: "F", width: 96, height: 36, unit: "in" }])).toEqual({ bleed_in: 0.125, safe_in: 1, min_dpi: 150 });
  });
});
