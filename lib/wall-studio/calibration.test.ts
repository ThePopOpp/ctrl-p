import { describe, expect, it } from "vitest";

import {
  estimateQuadAspect,
  formatFeet,
  lineLengthFt,
  REFERENCE_PRESETS,
  solveCalibration,
  toInches,
} from "@/lib/wall-studio/calibration";
import { wallPoint } from "@/lib/wall-studio/editor-geometry";

const RECT = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.1, y: 0.9 },
  { x: 0.9, y: 0.9 },
];
const PERSPECTIVE = [
  { x: 0.05, y: 0.05 },
  { x: 0.7, y: 0.22 },
  { x: 0.05, y: 0.95 },
  { x: 0.7, y: 0.78 },
];

describe("lineLengthFt", () => {
  it("measures across a square-on wall", () => {
    const dims = { w: 20, h: 10 };
    expect(lineLengthFt(RECT, dims, { x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 })).toBeCloseTo(20);
    expect(lineLengthFt(RECT, dims, { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.9 })).toBeCloseTo(10);
    expect(lineLengthFt(RECT, dims, { x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 })).toBeCloseTo(Math.hypot(20, 10));
  });

  it("accounts for perspective: equal real lengths at the near and far ends", () => {
    const dims = { w: 16, h: 9 };
    const near = lineLengthFt(PERSPECTIVE, dims, wallPoint(PERSPECTIVE, 0.1, 0.2), wallPoint(PERSPECTIVE, 0.1, 0.7));
    const far = lineLengthFt(PERSPECTIVE, dims, wallPoint(PERSPECTIVE, 0.9, 0.2), wallPoint(PERSPECTIVE, 0.9, 0.7));
    expect(near).toBeCloseTo(4.5);
    expect(far).toBeCloseTo(4.5);
  });
});

describe("solveCalibration", () => {
  it("solves the wall from a door's height, keeping the proportions", () => {
    const door = { a: wallPoint(PERSPECTIVE, 0.5, 0.3), b: wallPoint(PERSPECTIVE, 0.5, 0.9), inches: 80 };
    const s = solveCalibration(PERSPECTIVE, [door], 2)!;
    // 80 in = 6.667 ft over 60% of the height.
    expect(s.h).toBeCloseTo(11.1, 1);
    expect(s.w).toBeCloseTo(22.2, 1);
  });

  it("solves width and height independently from two references", () => {
    const height = { a: wallPoint(PERSPECTIVE, 0.2, 0.3), b: wallPoint(PERSPECTIVE, 0.2, 0.9), inches: 80 };
    const width = { a: wallPoint(PERSPECTIVE, 0.6, 0.5), b: wallPoint(PERSPECTIVE, 0.7, 0.5), inches: 32 };
    const s = solveCalibration(PERSPECTIVE, [height, width], 1)!;
    expect(s.h).toBeCloseTo(11.1, 1);
    expect(s.w).toBeCloseTo(26.7, 1);
  });

  it("falls back to the proportions when both references run the same way", () => {
    const a = { a: wallPoint(RECT, 0.2, 0.2), b: wallPoint(RECT, 0.2, 0.8), inches: 72 };
    const b = { a: wallPoint(RECT, 0.6, 0.1), b: wallPoint(RECT, 0.6, 0.7), inches: 72 };
    const s = solveCalibration(RECT, [a, b], 2)!;
    expect(s.h).toBeCloseTo(10, 1);
    expect(s.w).toBeCloseTo(20, 1);
  });

  it("returns null when nothing usable was drawn", () => {
    expect(solveCalibration(RECT, [], 1)).toBeNull();
    expect(solveCalibration(RECT, [{ a: { x: 0.5, y: 0.5 }, b: { x: 0.5, y: 0.5 }, inches: 80 }], 1)).toBeNull();
    expect(solveCalibration(RECT, [{ a: { x: 0.2, y: 0.2 }, b: { x: 0.2, y: 0.5 }, inches: 0 }], 1)).toBeNull();
    // Absurd result (a 4.5 in plate spanning the whole wall → under half a foot).
    expect(solveCalibration(RECT, [{ a: { x: 0.5, y: 0.1 }, b: { x: 0.5, y: 0.9 }, inches: 4.5 }], 1)).toBeNull();
  });
});

describe("helpers", () => {
  it("estimates the wall's proportions from the photo", () => {
    expect(estimateQuadAspect(RECT, 16 / 9)).toBeCloseTo(16 / 9);
    expect(estimateQuadAspect(RECT, 1)).toBeCloseTo(1);
  });

  it("converts units", () => {
    expect(toInches(2, "ft")).toBe(24);
    expect(toInches(2.54, "cm")).toBeCloseTo(1);
    expect(toInches(80, "in")).toBe(80);
  });

  it("formats feet and inches", () => {
    expect(formatFeet(80 / 12)).toBe("6′ 8″");
    expect(formatFeet(10)).toBe("10′");
    expect(formatFeet(5.99)).toBe("6′");
    expect(formatFeet(4.5 / 12)).toBe("4½″");
    expect(formatFeet(0)).toBe("0″");
  });

  it("has the door and outlet presets", () => {
    expect(REFERENCE_PRESETS.find((p) => p.id === "door-height")?.inches).toBe(80);
    expect(REFERENCE_PRESETS.find((p) => p.id === "outlet")?.inches).toBe(4.5);
    expect(REFERENCE_PRESETS.find((p) => p.id === "custom")?.inches).toBeNull();
  });
});
