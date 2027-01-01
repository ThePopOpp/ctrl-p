import { describe, expect, it } from "vitest";

import { docToEnvelope, envelopeToDoc, sanitizeLookEnvelope } from "@/lib/wall-studio/look-state";
import { DEFAULT_PRICING_RULES } from "@/lib/wall-studio/pricing";
import type { WsProduct } from "@/lib/wall-studio/types";
import { activeWall, coveredCorners, coveredDims, createDoc, docReducer, makeWall, quoteDoc, quoteWall, wallDims, wallSqft, type EditorDoc } from "@/lib/wall-studio/walls";

const RECT = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.1, y: 0.9 },
  { x: 0.9, y: 0.9 },
];
const SCENE = { kind: "room" as const, roomId: "living-room" };
const P1 = "11111111-1111-4111-8111-111111111111";
const slat: WsProduct = {
  id: P1,
  slug: "wp-slat-oak",
  name: "Acoustic Slat · Oak",
  category: "wall_panel",
  price_per_sqft: 22,
  install_rate_per_sqft: 6,
  accent_hex: "#8a6a4a",
  blend_mode: "normal",
  repeat_pattern: true,
  tile_url: null,
  tile_svg: "<svg/>",
  active: true,
};

const doc = (cover?: number): EditorDoc => {
  const d = createDoc(SCENE, makeWall({ id: "w1", corners: RECT, designId: P1, dims: { w: 20, h: 9 } }));
  return cover === undefined ? d : docReducer(d, { type: "setAdjust", id: "w1", patch: { cover } });
};

describe("design height on the wall (cover)", () => {
  it("defaults to the full wall", () => {
    const w = activeWall(doc());
    expect(w.adjust.cover).toBe(1);
    expect(coveredCorners(w)).toBe(w.corners);
    expect(coveredDims(w)).toEqual({ w: 20, h: 9 });
  });

  it("prices only the covered part, up from the floor", () => {
    const w = activeWall(doc(0.5));
    expect(wallDims(w)).toEqual({ w: 20, h: 9 });
    expect(coveredDims(w)).toEqual({ w: 20, h: 4.5 });
    expect(wallSqft(w)).toBe(90);
    const q = quoteWall(w, slat, DEFAULT_PRICING_RULES);
    expect(q.h).toBe(4.5);
    expect(q.materials).toBeCloseTo(90 * 22);
    expect(quoteDoc(doc(0.5), { [P1]: slat }, DEFAULT_PRICING_RULES, { location: "int", condition: "good", obstacles: 0, miles: 0, removal: false, cleaning: false, access: false, rush: false }).sqft).toBe(90);
  });

  it("keeps the bottom corners and moves the top edge down the wall", () => {
    const c = coveredCorners(activeWall(doc(1 / 3)));
    expect(c[2]).toEqual(RECT[2]);
    expect(c[3]).toEqual(RECT[3]);
    expect(c[0].x).toBeCloseTo(0.1);
    expect(c[0].y).toBeCloseTo(0.9 - 0.8 / 3);
    expect(c[1].y).toBeCloseTo(c[0].y);
  });

  it("clamps silly values and survives saved looks", () => {
    expect(activeWall(doc(0)).adjust.cover).toBe(0.1);
    expect(activeWall(doc(4)).adjust.cover).toBe(1);
    const env = sanitizeLookEnvelope(JSON.parse(JSON.stringify(docToEnvelope(doc(0.5)))))!;
    expect(envelopeToDoc(env, SCENE).walls[0].adjust.cover).toBe(0.5);
    // Looks saved before this feature have no cover: full height.
    const old = JSON.parse(JSON.stringify(docToEnvelope(doc())));
    delete old.walls[0].adjust.cover;
    expect(envelopeToDoc(sanitizeLookEnvelope(old)!, SCENE).walls[0].adjust.cover).toBe(1);
  });
});
