import { describe, expect, it } from "vitest";

import { wallCartLine } from "@/lib/wall-studio/cart";
import { wallPoint } from "@/lib/wall-studio/editor-geometry";
import { computeInstall, DEFAULT_PRICING_RULES } from "@/lib/wall-studio/pricing";
import type { InstallFactors, WsProduct } from "@/lib/wall-studio/types";
import {
  activeWall,
  createDoc,
  DEFAULT_ADJUST,
  docReducer,
  makeWall,
  MAX_WALLS,
  quoteDoc,
  wallDims,
  wallSqft,
  type EditorDoc,
} from "@/lib/wall-studio/walls";

const RECT = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.1, y: 0.9 },
  { x: 0.9, y: 0.9 },
];

function product(id: string, price: number, category: WsProduct["category"] = "wallpaper"): WsProduct {
  return {
    id,
    slug: id,
    name: id,
    category,
    price_per_sqft: price,
    install_rate_per_sqft: 3,
    accent_hex: "#000000",
    blend_mode: "multiply",
    repeat_pattern: true,
    tile_url: null,
    tile_svg: "<svg/>",
    active: true,
  };
}

const FACTORS: InstallFactors = { location: "int", condition: "good", obstacles: 0, miles: 0, removal: false, cleaning: false, access: false, rush: false };

function doc(): EditorDoc {
  return createDoc({ kind: "room", roomId: "living-room" }, makeWall({ id: "w1", corners: RECT, designId: "p1", dims: { w: 20, h: 10 } }));
}

describe("walls", () => {
  it("scales the real size with the corners (area ratio)", () => {
    const d = docReducer(doc(), { type: "setCorner", id: "w1", index: 1, corner: { x: 0.5, y: 0.1 } });
    const w = activeWall(d);
    // A trapezoid with ¾ of the area → each side × √¾.
    expect(wallDims(w)).toEqual({ w: 17.3, h: 8.7 });
    expect(wallSqft(w)).toBe(150.5);
  });

  it("adds walls at the same real scale, with names, up to the limit", () => {
    let d = doc();
    d = docReducer(d, { type: "addWall", id: "w2" });
    expect(d.walls.map((w) => w.name)).toEqual(["Wall 1", "Wall 2"]);
    expect(d.activeId).toBe("w2");
    expect(activeWall(d).designId).toBe("p1");
    for (let i = 0; i < 10; i++) d = docReducer(d, { type: "addWall" });
    expect(d.walls.length).toBe(MAX_WALLS);
  });

  it("removes a wall with its measurements, but never the last one", () => {
    let d = docReducer(doc(), { type: "addWall", id: "w2" });
    d = docReducer(d, { type: "addLine", line: { id: "l1", wallId: "w2", a: RECT[0], b: RECT[1] } });
    d = docReducer(d, { type: "removeWall", id: "w2" });
    expect(d.walls.map((w) => w.id)).toEqual(["w1"]);
    expect(d.activeId).toBe("w1");
    expect(d.lines).toEqual([]);
    expect(docReducer(d, { type: "removeWall", id: "w1" })).toBe(d);
  });

  it("duplicates a wall next to the original", () => {
    const d = docReducer(doc(), { type: "duplicateWall", id: "w1", newId: "copy" });
    expect(d.walls[1].id).toBe("copy");
    expect(d.walls[1].designId).toBe("p1");
    expect(d.walls[1].corners[0].x).toBeGreaterThan(RECT[0].x);
  });

  it("fits a wall to new corners, with or without a known size", () => {
    const small = [
      { x: 0.2, y: 0.2 },
      { x: 0.6, y: 0.2 },
      { x: 0.2, y: 0.6 },
      { x: 0.6, y: 0.6 },
    ];
    let d = docReducer(doc(), { type: "fitWall", id: "w1", corners: small });
    // Same real scale: a quarter of the area → half of each side.
    expect(wallDims(activeWall(d))).toEqual({ w: 10, h: 5 });
    expect(activeWall(d).home).toEqual(small);
    d = docReducer(d, { type: "fitWall", id: "w1", corners: small, dims: { w: 12, h: 9 } });
    expect(wallDims(activeWall(d))).toEqual({ w: 12, h: 9 });
  });

  it("resets a wall to where it was fitted", () => {
    let d = docReducer(doc(), { type: "setCorner", id: "w1", index: 0, corner: { x: 0.3, y: 0.3 } });
    d = docReducer(d, { type: "resetWall", id: "w1" });
    expect(activeWall(d).corners).toEqual(RECT);
    expect(wallDims(activeWall(d))).toEqual({ w: 20, h: 10 });
  });

  it("takes a typed size for the wall as it is now", () => {
    let d = docReducer(doc(), { type: "setCorner", id: "w1", index: 1, corner: { x: 0.5, y: 0.1 } });
    d = docReducer(d, { type: "setDims", id: "w1", dims: { w: 8 } });
    expect(wallDims(activeWall(d)).w).toBe(8);
    d = docReducer(d, { type: "setDims", id: "w1", dims: { h: -4 } });
    expect(wallDims(activeWall(d)).h).toBeGreaterThan(0);
  });

  it("moves a wall with its cutouts", () => {
    let d = docReducer(doc(), { type: "addCutout", id: "w1", cutout: { pts: [RECT[0], RECT[1], RECT[3]] } });
    d = docReducer(d, { type: "moveWall", id: "w1", dx: 0.05, dy: 0 });
    expect(activeWall(d).corners[0].x).toBeCloseTo(0.15);
    expect(activeWall(d).cutouts[0].pts[0].x).toBeCloseTo(0.15);
    // Can't leave the photo.
    d = docReducer(d, { type: "moveWall", id: "w1", dx: 0.5, dy: 0 });
    expect(Math.max(...activeWall(d).corners.map((c) => c.x))).toBeCloseTo(1);
  });

  it("clamps design adjustments", () => {
    const d = docReducer(doc(), { type: "setAdjust", id: "w1", patch: { rotation: 400, opacity: 0.1, scale: Number.NaN } });
    expect(activeWall(d).adjust).toEqual({ ...DEFAULT_ADJUST, rotation: 180, opacity: 0.3 });
  });

  it("ignores cutouts with fewer than 3 points", () => {
    const d = doc();
    expect(docReducer(d, { type: "addCutout", id: "w1", cutout: { pts: [RECT[0], RECT[1]] } })).toBe(d);
  });

  it("calibrates from reference lines, at most two per wall", () => {
    let d = doc();
    const ref = (id: string, u0: number, v0: number, u1: number, v1: number, inches: number) => ({
      id,
      wallId: "w1",
      a: wallPoint(RECT, u0, v0),
      b: wallPoint(RECT, u1, v1),
      inches,
      preset: "custom",
    });
    d = docReducer(d, { type: "addRef", ref: ref("r1", 0.5, 0.2, 0.5, 0.8, 72) });
    d = docReducer(d, { type: "calibrate", id: "w1" });
    // 6 ft over 60% of the height → 10 ft tall, proportions kept (2:1).
    expect(wallDims(activeWall(d))).toEqual({ w: 20, h: 10 });
    d = docReducer(d, { type: "addRef", ref: ref("r2", 0.1, 0.5, 0.35, 0.5, 48) });
    d = docReducer(d, { type: "calibrate", id: "w1" });
    expect(wallDims(activeWall(d))).toEqual({ w: 16, h: 10 });
    d = docReducer(d, { type: "addRef", ref: ref("r3", 0.1, 0.5, 0.3, 0.5, 48) });
    expect(d.refs.map((r) => r.id)).toEqual(["r2", "r3"]);
  });

  it("replaces everything on a new scene", () => {
    let d = docReducer(doc(), { type: "addLine", line: { id: "l", wallId: "w1", a: RECT[0], b: RECT[1] } });
    const fresh = makeWall({ id: "n1", corners: RECT, dims: { w: 9, h: 8 } });
    d = docReducer(d, { type: "setScene", scene: { kind: "photo", photoId: "p" }, walls: [fresh] });
    expect(d.scene).toEqual({ kind: "photo", photoId: "p" });
    expect(d.activeId).toBe("n1");
    expect(d.lines).toEqual([]);
  });
});

describe("quoteDoc", () => {
  const rules = DEFAULT_PRICING_RULES;
  const products = { p1: product("p1", 6.5), p2: product("p2", 9, "wall_wrap") };

  it("prices each wall like the cart (min sq ft per wall) and installs them together", () => {
    let d = doc();
    d = docReducer(d, { type: "addWall", id: "w2", designId: "p2", corners: [RECT[0], { x: 0.2, y: 0.1 }, RECT[2], { x: 0.2, y: 0.9 }] });
    const q = quoteDoc(d, products, rules, FACTORS);
    expect(q.walls[0].billed).toBe(200);
    expect(q.walls[0].materials).toBeCloseTo(200 * 6.5);
    // 2.5 ft × 10 ft = 25 → at the minimum.
    expect(q.walls[1].billed).toBe(25);
    expect(q.materials).toBeCloseTo(1300 + 25 * 9);
    const rate = (200 * 3.25 + 25 * 4) / 225;
    expect(q.install).toBe(computeInstall({ sqft: 225, maxHeightFt: 10, blendedBaseRate: rate, factors: FACTORS }, rules).total);
    // The editor's price matches the cart line it will add.
    const w1 = activeWall(docReducer(d, { type: "select", id: "w1" }));
    const dims = wallDims(w1);
    expect(wallCartLine(products.p1, dims.w, dims.h, rules).unit_price).toBeCloseTo(q.walls[0].materials, 2);
  });

  it("leaves out walls without a catalog design", () => {
    const d = docReducer(doc(), { type: "setDesign", id: "w1", designId: "ai:1" });
    const q = quoteDoc(d, products, rules, FACTORS);
    expect(q.materials).toBe(0);
    expect(q.install).toBe(0);
    expect(q.walls[0].product).toBeNull();
  });
});
