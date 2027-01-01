import { describe, expect, it } from "vitest";

import { applyBrightness, averageLuminance, buildShadeMap, luma, matchBrightness, shadeValue } from "@/lib/wall-studio/lighting";

/** w×h RGBA, left half grey `a`, right half grey `b`. */
function halves(w: number, h: number, a: number, b: number) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const v = x < w / 2 ? a : b;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
  return d;
}

describe("lighting", () => {
  it("computes luma", () => {
    expect(luma(255, 255, 255)).toBeCloseTo(1);
    expect(luma(0, 0, 0)).toBe(0);
    expect(luma(0, 255, 0)).toBeCloseTo(0.7152);
  });

  it("averages the whole frame or just the wall", () => {
    const d = halves(10, 4, 0, 255);
    expect(averageLuminance(d, 10, 4)).toBeCloseTo(0.5);
    const rightHalf = [
      { x: 0.5, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0.5, y: 1 },
    ];
    expect(averageLuminance(d, 10, 4, rightHalf)).toBeCloseTo(1);
    const outside = [
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
    ];
    expect(averageLuminance(d, 10, 4, outside)).toBeNull();
  });

  it("shades darker-than-average areas only, within bounds", () => {
    expect(shadeValue(0.8, 0.5)).toBe(1);
    expect(shadeValue(0.5, 0.5)).toBe(1);
    expect(shadeValue(0.25, 0.5)).toBeCloseTo(0.575);
    expect(shadeValue(0, 0.5)).toBe(0.25);
    expect(shadeValue(0.3, 0)).toBe(1);
  });

  it("builds an opaque grey shade map", () => {
    const map = buildShadeMap(halves(4, 1, 64, 255), 4, 1, luma(160, 160, 160));
    expect(map[3]).toBe(255);
    expect(map[0]).toBe(map[1]);
    expect(map[0]).toBeLessThan(255); // dark half is shaded
    expect(map[8]).toBe(255); // bright half isn't
  });

  it("matches brightness to the room", () => {
    expect(matchBrightness(0.72)).toBe(0);
    expect(matchBrightness(0.36)).toBe(-0.45);
    expect(matchBrightness(0.5)).toBeCloseTo(-0.31, 2);
    expect(matchBrightness(1)).toBe(0.1);
    expect(matchBrightness(null)).toBe(0);
  });

  it("applies brightness to pixels", () => {
    const d = new Uint8ClampedArray([100, 100, 100, 255]);
    applyBrightness(d, -0.5);
    expect(Array.from(d)).toEqual([50, 50, 50, 255]);
    applyBrightness(d, 0);
    expect(d[0]).toBe(50);
  });
});
