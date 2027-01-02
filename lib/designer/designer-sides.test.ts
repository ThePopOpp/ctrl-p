// The designer's "Copy to back" math (public/designer/js/sides.js): where a
// layer lands on the other side of a double-sided item.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

type Area = { ax: number; ay: number; aw: number; ah: number };
type Placed = { x: number; y: number; scaleX: number; scaleY: number; scale: number };
type SideMath = {
  mapLayerToArea: (layer: Record<string, unknown>, from: Area, to: Area) => Placed;
  mirrorLocation: (key: string) => string;
};

const window: { dnSideCopyMath?: SideMath } = {};
runInNewContext(readFileSync(join(process.cwd(), "public/designer/js/sides.js"), "utf8"), { window });
const math = window.dnSideCopyMath as SideMath;

describe("mapLayerToArea", () => {
  it("keeps the layer where it was when both sides are the same", () => {
    const a = { ax: 40, ay: 30, aw: 240, ah: 180 };
    expect(math.mapLayerToArea({ x: 100, y: 90, scaleX: 1.5, scaleY: 0.5 }, a, a)).toEqual({ x: 100, y: 90, scaleX: 1.5, scaleY: 0.5, scale: Math.sqrt(0.75) });
  });

  it("moves with the print area and keeps its offset from the centre", () => {
    const out = math.mapLayerToArea({ x: 150, y: 100, scale: 2 }, { ax: 0, ay: 0, aw: 200, ah: 100 }, { ax: 50, ay: 20, aw: 200, ah: 100 });
    expect(out).toMatchObject({ x: 200, y: 120, scaleX: 2, scaleY: 2, scale: 2 });
  });

  it("scales evenly to fit a smaller or bigger side", () => {
    // Back half the width, same height: k = 0.5 (the design still fits).
    const out = math.mapLayerToArea({ x: 150, y: 75, scaleX: 1, scaleY: 1 }, { ax: 0, ay: 0, aw: 200, ah: 100 }, { ax: 0, ay: 0, aw: 100, ah: 100 });
    expect(out.x).toBeCloseTo(50 + 50 * 0.5);
    expect(out.y).toBeCloseTo(50 + 25 * 0.5);
    expect(out.scaleX).toBeCloseTo(0.5);
    expect(out.scaleY).toBeCloseTo(0.5);
    const up = math.mapLayerToArea({ x: 0, y: 0 }, { ax: -10, ay: -10, aw: 20, ah: 20 }, { ax: -20, ay: -20, aw: 40, ah: 40 });
    expect(up).toMatchObject({ x: 0, y: 0, scaleX: 2, scaleY: 2, scale: 2 });
  });

  it("leaves the scale alone when an area has no size", () => {
    const out = math.mapLayerToArea({ x: 5, y: 5 }, { ax: 0, ay: 0, aw: 0, ah: 0 }, { ax: 0, ay: 0, aw: 10, ah: 10 });
    expect(out.scaleX).toBe(1);
    expect(Number.isFinite(out.x) && Number.isFinite(out.y)).toBe(true);
  });
});

describe("mirrorLocation", () => {
  it("swaps front and back in a print location key", () => {
    expect(math.mirrorLocation("front")).toBe("back");
    expect(math.mirrorLocation("full-back")).toBe("full-front");
    expect(math.mirrorLocation("back-top")).toBe("front-top");
    expect(math.mirrorLocation("left-sleeve")).toBe("left-sleeve");
  });
});
