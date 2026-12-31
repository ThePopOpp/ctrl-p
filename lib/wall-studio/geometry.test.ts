import { describe, expect, it } from "vitest";

import { estimatedDims, estimatedSqft, muralCoverSize, quadArea } from "@/lib/wall-studio/geometry";
import type { Corner } from "@/lib/wall-studio/types";

// A unit square as [TL, TR, BL, BR].
const unit: Corner[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: 1, y: 1 },
];

describe("quadArea", () => {
  it("computes the area of a unit square as 1", () => {
    expect(quadArea(unit)).toBeCloseTo(1, 6);
  });
  it("scales with a half-size quad", () => {
    const half: Corner[] = [
      { x: 0, y: 0 },
      { x: 0.5, y: 0 },
      { x: 0, y: 0.5 },
      { x: 0.5, y: 0.5 },
    ];
    expect(quadArea(half)).toBeCloseTo(0.25, 6);
  });
});

describe("estimatedSqft", () => {
  it("returns dims product when area equals the calibration area", () => {
    const area = quadArea(unit);
    expect(estimatedSqft(area, area, { w: 20, h: 10 })).toBe(200);
  });
  it("scales linearly with the area ratio", () => {
    const calib = quadArea(unit); // 1
    const half: Corner[] = [
      { x: 0, y: 0 },
      { x: 0.5, y: 0 },
      { x: 0, y: 1 },
      { x: 0.5, y: 1 },
    ];
    expect(estimatedSqft(quadArea(half), calib, { w: 20, h: 10 })).toBe(100); // area 0.5 -> half
  });
});

describe("estimatedDims", () => {
  it("scales W and H by sqrt of the area ratio", () => {
    const calib = quadArea(unit); // 1
    const quarter: Corner[] = [
      { x: 0, y: 0 },
      { x: 0.5, y: 0 },
      { x: 0, y: 0.5 },
      { x: 0.5, y: 0.5 },
    ]; // area 0.25 -> sqrt 0.5
    expect(estimatedDims(quadArea(quarter), calib, { w: 20, h: 10 })).toEqual({ w: 10, h: 5 });
  });
});

describe("muralCoverSize", () => {
  it("fills the surface exactly when the mural and wall share a shape", () => {
    expect(muralCoverSize(2, 2, 1200, 900)).toEqual({ w: 1200, h: 900 });
  });
  it("overflows the height for a wide wall, keeping the mural's proportions on it", () => {
    // 16:9 mural on a 20×9.5 ft wall: wider wall → the mural is cropped top and bottom.
    const s = muralCoverSize(16 / 9, 20 / 9.5, 1200, 900);
    expect(s.w).toBe(1200);
    expect(s.h).toBeGreaterThan(900);
    expect(((s.w / 1200) * (20 / 9.5)) / (s.h / 900)).toBeCloseTo(16 / 9);
  });
  it("overflows the width for a tall wall", () => {
    const s = muralCoverSize(16 / 9, 1, 1200, 900);
    expect(s.h).toBe(900);
    expect(s.w).toBeGreaterThan(1200);
    expect(((s.w / 1200) * 1) / (s.h / 900)).toBeCloseTo(16 / 9);
  });
  it("falls back to the whole surface without sizes", () => {
    expect(muralCoverSize(0, 2, 1200, 900)).toEqual({ w: 1200, h: 900 });
  });
});
