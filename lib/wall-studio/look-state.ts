// ─── Saved looks: the editor scene inside ws_visualizations (pure) ───────────
//
// ws_visualizations has `corners jsonb not null` and `cutouts jsonb`. Rather
// than a schema change, a saved look keeps:
//   corners  the first wall's four corners (as before: a plain [TL,TR,BL,BR] array)
//   cutouts  a versioned envelope { v: 2, cutouts, scene, walls, lines, refs, measurements }
//            (`cutouts` inside it is the first wall's cutouts, what v1 stored there)
// v1 rows (a plain cutouts array) still load: their design on the default room.
//
// `sanitizeLookEnvelope` is the single gate for anything stored or loaded: the
// POST body comes from a guest, so every number is clamped and every list capped.

import { normalizeHex } from "@/lib/wall-studio/color-match";
import { clamp01 } from "@/lib/wall-studio/editor-geometry";
import {
  clampAdjust,
  makeWall,
  MAX_CUTOUTS,
  MAX_LINES,
  MAX_WALLS,
  quoteWall,
  uid,
  coveredDims,
  wallSqft,
  type EditorDoc,
  type SceneRef,
  type Wall,
  type WallAdjust,
} from "@/lib/wall-studio/walls";
import type { Corner, Cutout, PricingRules } from "@/lib/wall-studio/types";

export const LOOK_VERSION = 2;
export const MAX_LOOK_JSON = 64 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROOM_ID = /^[a-z0-9-]{1,40}$/;

export type SavedScene =
  | { kind: "room"; roomId: string }
  /** The shopper's photo, uploaded with the look (url set by the server), or not kept (null). */
  | { kind: "photo"; url: string | null; aspect: number | null };

export type SavedWall = {
  name: string;
  corners: Corner[];
  home: Corner[];
  designId: string | null;
  /** Custom colour for a color-match design (#rrggbb). Absent in older looks. */
  paint?: string | null;
  dims: { w: number; h: number };
  calibArea: number;
  cutouts: Cutout[];
  adjust: WallAdjust;
};

export type SavedLine = { wall: number; a: Corner; b: Corner };
export type SavedRef = SavedLine & { inches: number; preset: string };

export type LookEnvelope = {
  v: 2;
  cutouts: Cutout[];
  scene: SavedScene;
  active: number;
  walls: SavedWall[];
  lines: SavedLine[];
  refs: SavedRef[];
  /** A readable summary for people looking at the row. */
  measurements: { walls: { name: string; w: number; h: number; sqft: number }[]; total_sqft: number };
};

// ─── Sanitising ──────────────────────────────────────────────────────────────

const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

function num(v: unknown, lo: number, hi: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

function corner(v: unknown): Corner | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const x = Number(o.x);
  const y = Number(o.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: r5(clamp01(x)), y: r5(clamp01(y)) };
}

function corners4(v: unknown): Corner[] | null {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const pts = v.map(corner);
  return pts.every((p): p is Corner => p !== null) ? pts : null;
}

function cutoutList(v: unknown): Cutout[] {
  if (!Array.isArray(v)) return [];
  const out: Cutout[] = [];
  for (const c of v.slice(0, MAX_CUTOUTS)) {
    const pts = c && typeof c === "object" ? (c as Record<string, unknown>).pts : null;
    if (!Array.isArray(pts) || pts.length < 3 || pts.length > 64) continue;
    const clean = pts.map(corner);
    if (clean.every((p): p is Corner => p !== null)) out.push({ pts: clean });
  }
  return out;
}

function text(v: unknown, max: number, fallback: string): string {
  if (typeof v !== "string") return fallback;
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u001f\u007f<>]+/g, " ").trim().slice(0, max);
  return t || fallback;
}

function scene(v: unknown): SavedScene {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  if (o.kind === "room" && typeof o.roomId === "string" && ROOM_ID.test(o.roomId)) return { kind: "room", roomId: o.roomId };
  const url = typeof o.url === "string" && /^https:\/\/[^\s"'<>]{1,500}$/.test(o.url) ? o.url : null;
  const aspect = Number(o.aspect);
  return { kind: "photo", url, aspect: Number.isFinite(aspect) && aspect > 0.2 && aspect < 5 ? aspect : null };
}

function wall(v: unknown, i: number): SavedWall | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const c = corners4(o.corners);
  if (!c) return null;
  const d = o.dims && typeof o.dims === "object" ? (o.dims as Record<string, unknown>) : {};
  return {
    name: text(o.name, 40, `Wall ${i + 1}`),
    corners: c,
    home: corners4(o.home) ?? c,
    designId: typeof o.designId === "string" && UUID.test(o.designId) ? o.designId : null,
    paint: normalizeHex(o.paint),
    dims: { w: num(d.w, 0.5, 250, 10), h: num(d.h, 0.5, 250, 8) },
    calibArea: num(o.calibArea, 1e-6, 1, 0.25),
    cutouts: cutoutList(o.cutouts),
    adjust: clampAdjust(o.adjust && typeof o.adjust === "object" ? (o.adjust as Partial<WallAdjust>) : {}),
  };
}

function lineList(v: unknown, walls: number, withRef: boolean): (SavedLine & Partial<SavedRef>)[] {
  if (!Array.isArray(v)) return [];
  const out: (SavedLine & Partial<SavedRef>)[] = [];
  for (const l of v.slice(0, MAX_LINES)) {
    if (!l || typeof l !== "object") continue;
    const o = l as Record<string, unknown>;
    const a = corner(o.a);
    const b = corner(o.b);
    const w = Number(o.wall);
    if (!a || !b || !Number.isInteger(w) || w < 0 || w >= walls) continue;
    if (withRef) {
      const inches = num(o.inches, 0.1, 2400, NaN);
      if (!Number.isFinite(inches)) continue;
      out.push({ wall: w, a, b, inches, preset: text(o.preset, 24, "custom") });
    } else out.push({ wall: w, a, b });
  }
  return out;
}

/** The stored envelope, cleaned; null when it isn't one (or has no usable wall). */
export function sanitizeLookEnvelope(raw: unknown): LookEnvelope | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (Number(o.v) !== LOOK_VERSION) return null;
  const walls = (Array.isArray(o.walls) ? o.walls.slice(0, MAX_WALLS) : []).map(wall).filter((w): w is SavedWall => w !== null);
  if (!walls.length) return null;
  const m = o.measurements && typeof o.measurements === "object" ? (o.measurements as Record<string, unknown>) : {};
  const mw = Array.isArray(m.walls) ? m.walls.slice(0, MAX_WALLS) : [];
  return {
    v: 2,
    cutouts: walls[0].cutouts,
    scene: scene(o.scene),
    active: Math.min(walls.length - 1, Math.max(0, Math.trunc(num(o.active, 0, MAX_WALLS, 0)))),
    walls,
    lines: lineList(o.lines, walls.length, false).map(({ wall: w, a, b }) => ({ wall: w, a, b })),
    refs: lineList(o.refs, walls.length, true) as SavedRef[],
    measurements: {
      walls: mw.map((x, i) => {
        const e = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
        return { name: text(e.name, 40, `Wall ${i + 1}`), w: num(e.w, 0, 250, 0), h: num(e.h, 0, 250, 0), sqft: num(e.sqft, 0, 62500, 0) };
      }),
      total_sqft: num(m.total_sqft, 0, 375000, 0),
    },
  };
}

// ─── Doc ⇄ envelope ──────────────────────────────────────────────────────────

/** The editor doc as a saved envelope. Custom AI patterns aren't catalog designs, so they're not kept. */
export function docToEnvelope(doc: EditorDoc, rules?: PricingRules): LookEnvelope {
  const index = new Map(doc.walls.map((w, i) => [w.id, i]));
  const walls: SavedWall[] = doc.walls.map((w) => ({
    name: w.name,
    corners: w.corners,
    home: w.home,
    designId: w.designId && UUID.test(w.designId) ? w.designId : null,
    paint: w.paint ?? null,
    dims: w.dims,
    calibArea: w.calibArea,
    cutouts: w.cutouts,
    adjust: w.adjust,
  }));
  const summary = doc.walls.map((w) => {
    const d = coveredDims(w);
    const sqft = rules ? quoteWall(w, null, rules).sqft : wallSqft(w);
    return { name: w.name, w: d.w, h: d.h, sqft };
  });
  const sc = doc.scene;
  return {
    v: 2,
    cutouts: walls[0]?.cutouts ?? [],
    scene:
      sc.kind === "room"
        ? { kind: "room", roomId: sc.roomId }
        : { kind: "photo", url: sc.kind === "remote" ? sc.url : sc.url ?? null, aspect: sc.aspect ?? null },
    active: Math.max(0, doc.walls.findIndex((w) => w.id === doc.activeId)),
    walls,
    lines: doc.lines.filter((l) => index.has(l.wallId)).map((l) => ({ wall: index.get(l.wallId)!, a: l.a, b: l.b })),
    refs: doc.refs
      .filter((r) => index.has(r.wallId))
      .map((r) => ({ wall: index.get(r.wallId)!, a: r.a, b: r.b, inches: r.inches, preset: r.preset })),
    measurements: {
      walls: summary,
      total_sqft: Math.round(summary.reduce((s, x) => s + x.sqft, 0) * 10) / 10,
    },
  };
}

/**
 * A saved envelope as an editor doc (fresh ids). `fallbackScene` is used when
 * the look's own photo wasn't kept.
 */
export function envelopeToDoc(env: LookEnvelope, fallbackScene: SceneRef): EditorDoc {
  const walls: Wall[] = env.walls.map((w) => ({
    ...makeWall({ corners: w.corners, name: w.name, designId: w.designId, paint: w.paint ?? null, dims: w.dims, adjust: w.adjust, cutouts: w.cutouts }),
    home: w.home,
    calibArea: w.calibArea,
  }));
  const s = env.scene;
  const sceneRef: SceneRef =
    s.kind === "room" ? { kind: "room", roomId: s.roomId } : s.url ? { kind: "remote", url: s.url, aspect: s.aspect ?? undefined } : fallbackScene;
  return {
    scene: sceneRef,
    walls,
    activeId: walls[Math.min(env.active, walls.length - 1)].id,
    lines: env.lines.map((l) => ({ id: uid("l"), wallId: walls[l.wall].id, a: l.a, b: l.b })),
    refs: env.refs.map((r) => ({ id: uid("r"), wallId: walls[r.wall].id, a: r.a, b: r.b, inches: r.inches, preset: r.preset })),
  };
}

/** A row's `corners` / `cutouts` columns → envelope, upgrading a v1 row. */
export function lookFromRow(row: {
  corners: unknown;
  cutouts: unknown;
  product_id?: string | null;
  wall_w_ft?: number | null;
  wall_h_ft?: number | null;
  pattern_scale?: number | null;
  opacity?: number | null;
}): LookEnvelope | null {
  const v2 = sanitizeLookEnvelope(row.cutouts);
  if (v2) return v2;
  const c = corners4(row.corners);
  if (!c) return null;
  return sanitizeLookEnvelope({
    v: 2,
    scene: { kind: "photo", url: null },
    walls: [
      {
        name: "Wall 1",
        corners: c,
        designId: row.product_id ?? null,
        dims: { w: row.wall_w_ft ?? 10, h: row.wall_h_ft ?? 8 },
        calibArea: cornersArea(c),
        cutouts: row.cutouts,
        adjust: { scale: row.pattern_scale ?? undefined, opacity: row.opacity ?? undefined },
      },
    ],
  });
}

function cornersArea(c: Corner[]): number {
  const o = [c[0], c[1], c[3], c[2]];
  let a = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    a += o[i].x * o[j].y - o[j].x * o[i].y;
  }
  return Math.max(1e-6, Math.abs(a / 2));
}
