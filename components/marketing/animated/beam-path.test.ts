import { describe, expect, it } from "vitest";

import {
  beamEndpoints,
  boxCenter,
  controlPoint,
  curvedPath,
  edgePoint,
  pulseKeyframes,
  pulseShare,
  quadLength,
  relativeBox,
  travelPercent,
} from "./beam-path";

const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });

describe("boxCenter / relativeBox", () => {
  it("finds the middle of a box", () => {
    expect(boxCenter(box(10, 20, 40, 60))).toEqual({ x: 30, y: 50 });
  });

  it("makes a box relative to its container and undoes the container's scale", () => {
    const rel = relativeBox(box(150, 240, 50, 50), box(100, 200, 400, 400), { x: 0.5, y: 0.5 });
    expect(rel).toEqual({ left: 100, top: 80, width: 100, height: 100 });
  });

  it("treats a zero scale as 1", () => {
    expect(relativeBox(box(10, 10, 5, 5), box(0, 0, 10, 10), { x: 0, y: 0 })).toEqual(box(10, 10, 5, 5));
  });
});

describe("edgePoint", () => {
  const b = box(0, 0, 40, 20); // center (20, 10)

  it("leaves through the right side toward a target on the right", () => {
    expect(edgePoint(b, { x: 100, y: 10 })).toEqual({ x: 40, y: 10 });
  });

  it("leaves through the bottom toward a target below", () => {
    expect(edgePoint(b, { x: 20, y: 100 })).toEqual({ x: 20, y: 20 });
  });

  it("adds the gap along the ray", () => {
    expect(edgePoint(b, { x: 100, y: 10 }, 6)).toEqual({ x: 46, y: 10 });
  });

  it("returns the center for a target inside the box or at the center", () => {
    expect(edgePoint(b, { x: 25, y: 12 })).toEqual({ x: 20, y: 10 });
    expect(edgePoint(b, { x: 20, y: 10 })).toEqual({ x: 20, y: 10 });
  });

  it("hits a corner on the diagonal", () => {
    const sq = box(0, 0, 20, 20);
    const p = edgePoint(sq, { x: 110, y: 110 });
    expect(p.x).toBeCloseTo(20);
    expect(p.y).toBeCloseTo(20);
  });
});

describe("beamEndpoints", () => {
  const a = box(0, 0, 20, 20);
  const b = box(100, 0, 20, 20);

  it("runs edge to edge with a gap by default", () => {
    expect(beamEndpoints(a, b)).toEqual({ start: { x: 24, y: 10 }, end: { x: 96, y: 10 } });
  });

  it("can start and end at the centers, with offsets", () => {
    expect(
      beamEndpoints(a, b, { fromAnchor: "center", toAnchor: "center", fromOffset: { x: 0, y: 5 }, toOffset: { x: -1, y: 0 } }),
    ).toEqual({ start: { x: 10, y: 15 }, end: { x: 109, y: 10 } });
  });
});

describe("controlPoint / curvedPath", () => {
  it("bows a left-to-right beam upward for positive curvature", () => {
    expect(controlPoint({ x: 0, y: 0 }, { x: 100, y: 0 }, 30)).toEqual({ x: 50, y: -30 });
    expect(controlPoint({ x: 0, y: 0 }, { x: 100, y: 0 }, -30)).toEqual({ x: 50, y: 30 });
  });

  it("is the midpoint for a straight beam or zero-length chord", () => {
    expect(controlPoint({ x: 0, y: 0 }, { x: 0, y: 80 }, 0)).toEqual({ x: 0, y: 40 });
    expect(controlPoint({ x: 5, y: 5 }, { x: 5, y: 5 }, 40)).toEqual({ x: 5, y: 5 });
  });

  it("writes rounded SVG path data", () => {
    expect(curvedPath({ x: 0, y: 0 }, { x: 100.123, y: 0 }, 20)).toBe("M 0,0 Q 50.06,-20 100.12,0");
  });
});

describe("quadLength", () => {
  it("is the chord for a straight curve", () => {
    expect(quadLength({ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 })).toBeCloseTo(100, 5);
  });

  it("is longer than the chord for a bowed curve", () => {
    const len = quadLength({ x: 0, y: 0 }, { x: 50, y: -50 }, { x: 100, y: 0 });
    expect(len).toBeGreaterThan(100);
    expect(len).toBeLessThan(150);
  });
});

describe("pulseShare / travelPercent", () => {
  it("turns a pixel pulse into a clamped whole percent of the path", () => {
    expect(pulseShare(50, 200)).toBe(25);
    expect(pulseShare(1, 1000)).toBe(4);
    expect(pulseShare(900, 1000)).toBe(60);
    expect(pulseShare(50, 0)).toBe(20);
  });

  it("splits the cycle between travel and wait", () => {
    expect(travelPercent(2)).toBe(100);
    expect(travelPercent(2, 2)).toBe(50);
    expect(travelPercent(1, 3)).toBe(25);
    expect(travelPercent(0, 0)).toBe(100);
    expect(travelPercent(0.001, 100)).toBe(1);
  });
});

describe("pulseKeyframes", () => {
  it("moves the dash from before the start to past the end, then holds", () => {
    const k = pulseKeyframes(10, 30, 50);
    expect(k.name).toBe("ak-pulse-10-30-50");
    expect(k.css).toBe("@keyframes ak-pulse-10-30-50{0%{stroke-dashoffset:10}50%{stroke-dashoffset:-120} 100%{stroke-dashoffset:-120}}");
  });

  it("keeps every layer's head together (offset minus dash length is the same)", () => {
    const head = (len: number, offset: number) => len - offset;
    expect(head(10, 10)).toBe(head(30, 30));
    expect(head(10, 10 - 100 - 30)).toBe(head(30, 30 - 100 - 30));
  });

  it("has no hold step when the pulse travels the whole cycle", () => {
    expect(pulseKeyframes(20, 20, 100).css).toBe("@keyframes ak-pulse-20-20-100{0%{stroke-dashoffset:20}100%{stroke-dashoffset:-100}}");
  });
});
