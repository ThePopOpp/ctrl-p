import { describe, expect, it } from "vitest";

import { docToEnvelope, envelopeToDoc, lookFromRow, MAX_LOOK_JSON, sanitizeLookEnvelope } from "@/lib/wall-studio/look-state";
import { DEFAULT_PRICING_RULES } from "@/lib/wall-studio/pricing";
import { createDoc, docReducer, makeWall, MAX_WALLS, wallDims, type EditorDoc } from "@/lib/wall-studio/walls";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const RECT = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.1, y: 0.9 },
  { x: 0.9, y: 0.9 },
];

function sampleDoc(): EditorDoc {
  let d = createDoc({ kind: "room", roomId: "gym" }, makeWall({ id: "a", corners: RECT, designId: P1, dims: { w: 20, h: 10 } }));
  d = docReducer(d, { type: "addWall", id: "b", designId: P2 });
  d = docReducer(d, { type: "addWall", id: "c", designId: "ai:pattern-1" });
  d = docReducer(d, { type: "addCutout", id: "a", cutout: { pts: [RECT[0], RECT[1], RECT[3]] } });
  d = docReducer(d, { type: "setAdjust", id: "b", patch: { rotation: 45, lighting: 0.5 } });
  d = docReducer(d, { type: "addLine", line: { id: "l", wallId: "b", a: RECT[0], b: RECT[1] } });
  d = docReducer(d, { type: "addRef", ref: { id: "r", wallId: "a", a: RECT[0], b: RECT[2], inches: 80, preset: "door-height" } });
  d = docReducer(d, { type: "select", id: "b" });
  return d;
}

describe("saved looks", () => {
  it("round-trips the editor scene through the stored envelope", () => {
    const doc = sampleDoc();
    const env = sanitizeLookEnvelope(JSON.parse(JSON.stringify(docToEnvelope(doc, DEFAULT_PRICING_RULES))))!;
    expect(env).not.toBeNull();
    expect(env.scene).toEqual({ kind: "room", roomId: "gym" });
    expect(env.walls.map((w) => w.designId)).toEqual([P1, P2, null]); // AI patterns aren't kept
    expect(env.cutouts).toEqual(env.walls[0].cutouts);
    expect(env.active).toBe(1);
    expect(env.lines).toEqual([{ wall: 1, a: RECT[0], b: RECT[1] }]);
    expect(env.refs[0]).toMatchObject({ wall: 0, inches: 80, preset: "door-height" });
    expect(env.measurements.walls[0]).toEqual({ name: "Wall 1", w: 20, h: 10, sqft: 200 });

    const back = envelopeToDoc(env, { kind: "room", roomId: "living-room" });
    expect(back.scene).toEqual({ kind: "room", roomId: "gym" });
    const r5 = (cs: { x: number; y: number }[]) => cs.map((c) => ({ x: Math.round(c.x * 1e5) / 1e5, y: Math.round(c.y * 1e5) / 1e5 }));
    expect(back.walls.map((w) => w.corners)).toEqual(doc.walls.map((w) => r5(w.corners)));
    expect(back.walls[1].adjust.rotation).toBe(45);
    expect(wallDims(back.walls[0])).toEqual(wallDims(doc.walls[0]));
    expect(back.activeId).toBe(back.walls[1].id);
    expect(back.lines[0].wallId).toBe(back.walls[1].id);
    expect(back.refs[0].wallId).toBe(back.walls[0].id);
  });

  it("keeps a photo scene's URL only when it's https", () => {
    const doc = { ...sampleDoc(), scene: { kind: "remote" as const, url: "https://x.supabase.co/storage/v1/object/public/artwork/wall-studio/backdrops/a.jpg", aspect: 1.5 } };
    const env = sanitizeLookEnvelope(docToEnvelope(doc))!;
    expect(env.scene).toEqual({ kind: "photo", url: doc.scene.url, aspect: 1.5 });
    const bad = sanitizeLookEnvelope({ ...env, scene: { kind: "photo", url: "javascript:alert(1)" } })!;
    expect(bad.scene).toEqual({ kind: "photo", url: null, aspect: null });
    // Without its photo, the look falls back to the given scene.
    expect(envelopeToDoc(bad, { kind: "room", roomId: "cafe" }).scene).toEqual({ kind: "room", roomId: "cafe" });
  });

  it("clamps and caps whatever a guest sends", () => {
    const env = sanitizeLookEnvelope({
      v: 2,
      scene: { kind: "room", roomId: "<script>" },
      active: 99,
      walls: [
        ...Array.from({ length: 10 }, () => ({
          name: "<b>x</b>",
          corners: [
            { x: -5, y: 0 },
            { x: 2, y: 0 },
            { x: 0, y: 1 },
            { x: 1, y: 1 },
          ],
          designId: "not-a-uuid",
          dims: { w: 1e9, h: -1 },
          calibArea: 0,
          adjust: { opacity: 50 },
          cutouts: [{ pts: [{ x: 0, y: 0 }] }, { pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: "a", y: 1 }] }],
        })),
        { corners: "nope" },
      ],
      lines: [{ wall: 42, a: { x: 0, y: 0 }, b: { x: 1, y: 1 } }],
    })!;
    expect(env.walls.length).toBe(MAX_WALLS);
    expect(env.walls[0].corners[0]).toEqual({ x: 0, y: 0 });
    expect(env.walls[0].corners[1]).toEqual({ x: 1, y: 0 });
    expect(env.walls[0].name).toBe("b x /b");
    expect(env.walls[0].designId).toBeNull();
    expect(env.walls[0].dims).toEqual({ w: 250, h: 0.5 });
    expect(env.walls[0].adjust.opacity).toBe(1);
    expect(env.walls[0].cutouts).toEqual([]);
    expect(env.active).toBe(MAX_WALLS - 1);
    expect(env.lines).toEqual([]);
    expect(env.scene).toEqual({ kind: "photo", url: null, aspect: null });
  });

  it("rejects anything that isn't a v2 envelope with a wall", () => {
    expect(sanitizeLookEnvelope(null)).toBeNull();
    expect(sanitizeLookEnvelope([])).toBeNull();
    expect(sanitizeLookEnvelope({ v: 1, walls: [] })).toBeNull();
    expect(sanitizeLookEnvelope({ v: 2, walls: [] })).toBeNull();
  });

  it("fits comfortably under the stored JSON cap", () => {
    expect(JSON.stringify(docToEnvelope(sampleDoc())).length).toBeLessThan(MAX_LOOK_JSON / 4);
  });

  it("upgrades a look saved before the editor (v1 row)", () => {
    const env = lookFromRow({
      corners: RECT,
      cutouts: [{ pts: [RECT[0], RECT[1], RECT[3]] }],
      product_id: P1,
      wall_w_ft: 12,
      wall_h_ft: 9,
      pattern_scale: 300,
      opacity: 0.8,
    })!;
    expect(env.walls).toHaveLength(1);
    expect(env.walls[0]).toMatchObject({ designId: P1, dims: { w: 12, h: 9 }, corners: RECT });
    expect(env.walls[0].adjust).toMatchObject({ scale: 300, opacity: 0.8 });
    expect(env.walls[0].cutouts).toHaveLength(1);
    expect(env.scene).toEqual({ kind: "photo", url: null, aspect: null });
    expect(lookFromRow({ corners: null, cutouts: [] })).toBeNull();
  });
});
