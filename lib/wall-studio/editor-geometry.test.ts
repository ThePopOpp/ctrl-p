import { describe, expect, it } from "vitest";

import {
  isConvexQuad,
  muralRect,
  newWallCorners,
  orderQuad,
  patternLayout,
  pointInQuad,
  rectOnWall,
  snapPoint,
  surfaceDeltaToOffset,
  tileWidthInches,
  translatePoints,
  wallPoint,
  wallUV,
} from "@/lib/wall-studio/editor-geometry";

const RECT = [
  { x: 0.1, y: 0.2 },
  { x: 0.9, y: 0.2 },
  { x: 0.1, y: 0.8 },
  { x: 0.9, y: 0.8 },
];
// A wall seen at an angle: the right side is further away.
const PERSPECTIVE = [
  { x: 0.1, y: 0.1 },
  { x: 0.8, y: 0.25 },
  { x: 0.1, y: 0.9 },
  { x: 0.8, y: 0.75 },
];

const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe("wallUV / wallPoint", () => {
  it("maps the corners to the unit square", () => {
    for (const [i, [u, v]] of [[0, 0], [1, 0], [0, 1], [1, 1]].entries()) {
      const q = wallUV(PERSPECTIVE, PERSPECTIVE[i]);
      close(q.u, u);
      close(q.v, v);
    }
  });

  it("is the inverse of wallPoint, in perspective", () => {
    const p = wallPoint(PERSPECTIVE, 0.3, 0.7);
    const q = wallUV(PERSPECTIVE, p);
    close(q.u, 0.3);
    close(q.v, 0.7);
  });

  it("puts a rectangle's centre at (0.5, 0.5)", () => {
    const q = wallUV(RECT, { x: 0.5, y: 0.5 });
    close(q.u, 0.5);
    close(q.v, 0.5);
  });
});

describe("quads", () => {
  it("tests points against the quad", () => {
    expect(pointInQuad({ x: 0.5, y: 0.5 }, RECT)).toBe(true);
    expect(pointInQuad({ x: 0.95, y: 0.5 }, RECT)).toBe(false);
    expect(pointInQuad({ x: 0.75, y: 0.2 }, PERSPECTIVE)).toBe(false);
  });

  it("orders any 4 points as TL, TR, BL, BR", () => {
    const shuffled = [PERSPECTIVE[3], PERSPECTIVE[0], PERSPECTIVE[2], PERSPECTIVE[1]];
    expect(orderQuad(shuffled)).toEqual(PERSPECTIVE);
    expect(() => orderQuad(PERSPECTIVE.slice(0, 3))).toThrow();
  });

  it("knows convex quads from twisted or collapsed ones", () => {
    expect(isConvexQuad(RECT)).toBe(true);
    expect(isConvexQuad(PERSPECTIVE)).toBe(true);
    // TR and BR swapped: a bow-tie.
    expect(isConvexQuad([RECT[0], RECT[3], RECT[2], RECT[1]])).toBe(false);
    // A dent: one corner pulled inside.
    expect(isConvexQuad([RECT[0], RECT[1], RECT[2], { x: 0.3, y: 0.4 }])).toBe(false);
    expect(isConvexQuad([RECT[0], RECT[0], RECT[2], RECT[3]])).toBe(false);
  });

  it("steps new walls so they don't overlap exactly and stay in the photo", () => {
    const a = newWallCorners(1);
    const b = newWallCorners(2);
    expect(a).not.toEqual(b);
    for (const c of [...a, ...b]) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x).toBeLessThanOrEqual(1);
    }
  });

  it("translates a shape without leaving the photo", () => {
    const moved = translatePoints(RECT, 0.5, -0.5);
    expect(Math.max(...moved.map((p) => p.x))).toBeCloseTo(1);
    expect(Math.min(...moved.map((p) => p.y))).toBeCloseTo(0);
    // Shape kept.
    expect(moved[1].x - moved[0].x).toBeCloseTo(0.8);
  });
});

describe("rectOnWall", () => {
  it("draws a rectangle in the wall's own plane", () => {
    const r = rectOnWall(PERSPECTIVE, wallPoint(PERSPECTIVE, 0.6, 0.7), wallPoint(PERSPECTIVE, 0.2, 0.3));
    const uv = r.map((p) => wallUV(PERSPECTIVE, p));
    close(uv[0].u, 0.2);
    close(uv[0].v, 0.3);
    close(uv[2].u, 0.6);
    close(uv[2].v, 0.7);
    close(uv[1].u, 0.6);
    close(uv[3].v, 0.7);
  });
  it("is just the box on a square-on wall", () => {
    const r = rectOnWall(RECT, { x: 0.3, y: 0.3 }, { x: 0.5, y: 0.6 });
    close(r[0].x, 0.3);
    close(r[2].y, 0.6);
  });
});

describe("snapPoint", () => {
  const tol = { tolX: 0.02, tolY: 0.02 };
  it("snaps to a nearby corner of another wall", () => {
    expect(snapPoint({ x: 0.505, y: 0.31 }, { ...tol, targets: [{ x: 0.5, y: 0.3 }] })).toEqual({ x: 0.5, y: 0.3, snapped: true });
  });
  it("snaps each axis to the photo's edge", () => {
    expect(snapPoint({ x: 0.01, y: 0.995 }, tol)).toEqual({ x: 0, y: 1, snapped: true });
  });
  it("lines up with another corner on one axis", () => {
    const s = snapPoint({ x: 0.41, y: 0.6 }, { ...tol, targets: [{ x: 0.4, y: 0.2 }] });
    expect(s).toEqual({ x: 0.4, y: 0.6, snapped: true });
  });
  it("leaves a free point alone", () => {
    expect(snapPoint({ x: 0.5, y: 0.5 }, { ...tol, targets: [{ x: 0.2, y: 0.2 }] })).toEqual({ x: 0.5, y: 0.5, snapped: false });
  });
  it("can ignore the edges", () => {
    expect(snapPoint({ x: 0.01, y: 0.5 }, { ...tol, edges: false }).snapped).toBe(false);
  });
});

describe("pattern layout", () => {
  it("needs no correction when the wall has the surface's shape", () => {
    const L = patternLayout(4 / 3, 1200, 900);
    close(L.scaleY, 1);
    expect(L.size).toBeGreaterThanOrEqual(1500);
    close(L.rectH, 900);
  });

  it("squashes tiles back to square on a long wall", () => {
    const L = patternLayout(20 / 9, 1200, 900);
    close(L.scaleY, (20 / 9) * 0.75);
    // The isotropic rect has the wall's real proportions.
    close(L.rectW / L.rectH, 20 / 9);
    // The rotated square still covers the surface at any angle.
    expect(L.size).toBeGreaterThanOrEqual(Math.hypot(L.rectW, L.rectH));
  });

  it("falls back to no correction for a bad aspect", () => {
    expect(patternLayout(NaN, 1200, 900).scaleY).toBe(1);
  });

  it("covers the wall with a mural, keeping its proportions", () => {
    expect(muralRect(2, 1200, 540)).toEqual({ w: 1200, h: 600 });
    expect(muralRect(3, 1200, 300)).toEqual({ w: 1200, h: 400 });
    expect(muralRect(1, 1200, 600)).toEqual({ w: 1200, h: 1200 });
    expect(muralRect(4, 1200, 600)).toEqual({ w: 2400, h: 600 });
    expect(muralRect(2, 1200, 600, 1.5)).toEqual({ w: 1800, h: 900 });
  });

  it("turns a surface drag into a design offset", () => {
    const a = surfaceDeltaToOffset(10, 10, 0, 2);
    close(a.x, 10);
    close(a.y, 5);
    const b = surfaceDeltaToOffset(10, 0, 90, 1);
    close(b.x, 0);
    close(b.y, -10);
  });

  it("gives the real tile width", () => {
    expect(tileWidthInches(220, 20, 1200)).toBe(44);
  });
});
