import { describe, expect, it } from "vitest";

import { docToEnvelope, envelopeToDoc, sanitizeLookEnvelope } from "@/lib/wall-studio/look-state";
import { DEFAULT_PRICING_RULES } from "@/lib/wall-studio/pricing";
import type { WsProduct } from "@/lib/wall-studio/types";
import {
  activeWall,
  bandPatch,
  clampAdjust,
  COVER_SNAP_LEVELS,
  coverAnchor,
  coverBand,
  coveredCorners,
  coveredDims,
  coverLabel,
  createDoc,
  docReducer,
  isPartialCover,
  makeWall,
  moveCoverEdge,
  presetBand,
  quoteDoc,
  quoteWall,
  wallDims,
  wallSqft,
  type EditorDoc,
  type WallAdjust,
} from "@/lib/wall-studio/walls";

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

const doc = (cover?: number, coverFrom?: number): EditorDoc => {
  const d = createDoc(SCENE, makeWall({ id: "w1", corners: RECT, designId: P1, dims: { w: 20, h: 9 } }));
  if (cover === undefined && coverFrom === undefined) return d;
  const patch: Partial<WallAdjust> = {};
  if (cover !== undefined) patch.cover = cover;
  if (coverFrom !== undefined) patch.coverFrom = coverFrom;
  return docReducer(d, { type: "setAdjust", id: "w1", patch });
};
const FACTORS = { location: "int", condition: "good", obstacles: 0, miles: 0, removal: false, cleaning: false, access: false, rush: false } as const;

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
    expect(quoteDoc(doc(0.5), { [P1]: slat }, DEFAULT_PRICING_RULES, FACTORS).sqft).toBe(90);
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

describe("design band: ceiling down or in between (coverFrom)", () => {
  it("defaults to floor-up, and old data (cover only) still means floor-up", () => {
    expect(activeWall(doc()).adjust.coverFrom).toBe(0);
    expect(coverBand({ cover: 0.5, coverFrom: undefined as unknown as number })).toEqual({ bottom: 0, top: 0.5 });
    const w = activeWall(doc(0.5));
    expect(coverAnchor(coverBand(w.adjust))).toBe("floor");
    expect(coverLabel(w)).toBe("4′ 6″ up");
    expect(coverLabel(activeWall(doc()))).toBeNull();
  });

  it("runs down from the ceiling: keeps the top corners, lifts the bottom edge", () => {
    const w = activeWall(doc(1 / 3, 2 / 3));
    const band = coverBand(w.adjust);
    expect(coverAnchor(band)).toBe("ceiling");
    expect(isPartialCover(w)).toBe(true);
    const c = coveredCorners(w);
    expect(c[0]).toEqual(RECT[0]);
    expect(c[1]).toEqual(RECT[1]);
    expect(c[2].x).toBeCloseTo(0.1);
    expect(c[2].y).toBeCloseTo(0.1 + 0.8 / 3);
    expect(c[3].y).toBeCloseTo(c[2].y);
    expect(coveredDims(w)).toEqual({ w: 20, h: 3 });
    expect(coverLabel(w)).toBe("top 3′");
  });

  it("covers a band in between and prices only the band", () => {
    const w = activeWall(doc(0.5, 0.25));
    const c = coveredCorners(w);
    expect(c[0].y).toBeCloseTo(0.9 - 0.8 * 0.75);
    expect(c[2].y).toBeCloseTo(0.9 - 0.8 * 0.25);
    expect(coverAnchor(coverBand(w.adjust))).toBe("band");
    expect(coveredDims(w)).toEqual({ w: 20, h: 4.5 });
    expect(wallSqft(w)).toBe(90);
    const q = quoteWall(w, slat, DEFAULT_PRICING_RULES);
    expect(q.h).toBe(4.5);
    expect(q.materials).toBeCloseTo(90 * 22);
    expect(quoteDoc(doc(0.5, 0.25), { [P1]: slat }, DEFAULT_PRICING_RULES, FACTORS).sqft).toBe(90);
    expect(coverLabel(w)).toBe("band 2′ 3″–6′ 9″");
  });

  it("prices a ceiling band the same as the same height from the floor", () => {
    const up = quoteWall(activeWall(doc(1 / 3)), slat, DEFAULT_PRICING_RULES);
    const down = quoteWall(activeWall(doc(1 / 3, 2 / 3)), slat, DEFAULT_PRICING_RULES);
    expect(down.sqft).toBe(up.sqft);
    expect(down.materials).toBe(up.materials);
  });

  it("keeps the band on the wall", () => {
    // A new start keeps its place; the height gives way.
    expect(clampAdjust({ coverFrom: 0.7 }, { ...activeWall(doc()).adjust })).toMatchObject({ coverFrom: 0.7, cover: expect.closeTo(0.3) });
    // A new height keeps its size; the band slides down.
    expect(clampAdjust({ cover: 0.8 }, { ...activeWall(doc(0.3, 0.7)).adjust })).toMatchObject({ cover: 0.8, coverFrom: expect.closeTo(0.2) });
    // "Full" is the whole wall wherever the band was.
    expect(activeWall(docReducer(doc(0.3, 0.5), { type: "setAdjust", id: "w1", patch: { cover: 1 } })).adjust).toMatchObject({ cover: 1, coverFrom: 0 });
    expect(activeWall(doc(0.5, 4)).adjust.coverFrom).toBe(0.5);
    expect(activeWall(doc(0.5, -1)).adjust.coverFrom).toBe(0);
    expect(coverBand({ cover: 0.5, coverFrom: 0.9 })).toEqual({ bottom: 0.5, top: 1 });
  });

  it("moves one edge at a time, snapping and keeping a minimum height", () => {
    const full = { bottom: 0, top: 1 };
    expect(moveCoverEdge(full, "bottom", 0.51, 0.03)).toEqual({ bottom: 0.5, top: 1 });
    expect(moveCoverEdge(full, "bottom", 0.51, 0)).toEqual({ bottom: 0.51, top: 1 });
    expect(moveCoverEdge(full, "top", 0.35, 0.03).top).toBeCloseTo(1 / 3);
    expect(moveCoverEdge({ bottom: 0.4, top: 0.8 }, "top", 0.1)).toEqual({ bottom: 0.4, top: 0.5 });
    const lifted = moveCoverEdge({ bottom: 0.4, top: 0.8 }, "bottom", 0.95);
    expect(lifted.bottom).toBeCloseTo(0.7);
    expect(lifted.top).toBe(0.8);
    expect(moveCoverEdge({ bottom: 0.2, top: 0.8 }, "bottom", -1)).toEqual({ bottom: 0, top: 0.8 });
    expect(moveCoverEdge(full, "top", Number.NaN)).toBe(full);
    expect(COVER_SNAP_LEVELS.map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 0.333, 0.5, 0.667, 1]);
  });

  it("anchors presets to the floor or the ceiling", () => {
    expect(presetBand(1 / 3, "floor")).toEqual({ bottom: 0, top: 1 / 3 });
    expect(presetBand(1 / 3, "ceiling")).toEqual({ bottom: 1 - 1 / 3, top: 1 });
    expect(bandPatch(presetBand(1 / 2, "ceiling"))).toEqual({ cover: 0.5, coverFrom: 0.5 });
    expect(presetBand(1, "ceiling")).toEqual({ bottom: 0, top: 1 });
  });

  it("survives saved looks, and old looks without coverFrom load floor-up", () => {
    const env = sanitizeLookEnvelope(JSON.parse(JSON.stringify(docToEnvelope(doc(0.5, 0.5)))))!;
    expect(envelopeToDoc(env, SCENE).walls[0].adjust).toMatchObject({ cover: 0.5, coverFrom: 0.5 });
    expect(env.measurements.walls[0]).toMatchObject({ h: 4.5, sqft: 90 });
    const old = JSON.parse(JSON.stringify(docToEnvelope(doc(0.5))));
    delete old.walls[0].adjust.coverFrom;
    const back = envelopeToDoc(sanitizeLookEnvelope(old)!, SCENE).walls[0];
    expect(back.adjust).toMatchObject({ cover: 0.5, coverFrom: 0 });
    expect(coveredCorners(back)[2]).toEqual(RECT[2]);
    // A tampered envelope can't push the band off the wall.
    const bad = JSON.parse(JSON.stringify(docToEnvelope(doc(0.5))));
    bad.walls[0].adjust.coverFrom = 0.8;
    expect(envelopeToDoc(sanitizeLookEnvelope(bad)!, SCENE).walls[0].adjust).toMatchObject({ cover: 0.5, coverFrom: 0.5 });
  });
});
