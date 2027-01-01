// ─── Wall Studio editor document (pure) ──────────────────────────────────────
//
// Everything the shopper builds in the editor, as one plain object that the
// undo history, the autosave and saved looks all share:
//   scene   the photo behind the walls (a sample room, their own photo, a saved one)
//   walls   one or more surfaces, each with its own corners, design, real size,
//           cutouts and design adjustments
//   lines   measuring-tape lines; refs: calibration lines of known length
//
// Real size follows the existing visualizer model: `dims` is the wall's real
// size (ft) when its quad had area `calibArea`; dragging corners scales it by
// the area ratio (geometry.estimatedDims), so the price moves with the quad.

import { solveCalibration } from "@/lib/wall-studio/calibration";
import { estimatedDims, quadArea } from "@/lib/wall-studio/geometry";
import { newWallCorners, translatePoints, wallPoint } from "@/lib/wall-studio/editor-geometry";
import { billedSqft, computeInstall, rawSqft } from "@/lib/wall-studio/pricing";
import { normalizeHex } from "@/lib/wall-studio/color-match";
import { REAL_SIZE_SCALE } from "@/lib/wall-studio/tiles";
import type { Corner, Cutout, InstallFactors, PricingRules, WsProduct } from "@/lib/wall-studio/types";

export type WallAdjust = {
  /** Repeat tile width on the pattern surface (px). */
  scale: number;
  /** One-piece mural zoom (1 = just covers the wall). */
  zoom: number;
  /** Degrees. */
  rotation: number;
  /** Design offset (inner pattern px). */
  offsetX: number;
  offsetY: number;
  /** Blend strength. */
  opacity: number;
  /** −0.5 … 0.5 */
  brightness: number;
  /** "Match room lighting" strength, 0 … 1. */
  lighting: number;
  /** Share of the wall's height the design covers, up from the floor (1 = the whole wall; ½ = wainscot). */
  cover: number;
};

export const DEFAULT_ADJUST: WallAdjust = {
  scale: REAL_SIZE_SCALE,
  zoom: 1,
  rotation: 0,
  offsetX: 0,
  offsetY: 0,
  opacity: 0.92,
  brightness: 0,
  lighting: 0,
  cover: 1,
};

export const ADJUST_LIMITS: Record<keyof WallAdjust, [number, number]> = {
  scale: [60, 600],
  zoom: [1, 3],
  rotation: [-180, 180],
  offsetX: [-3000, 3000],
  offsetY: [-3000, 3000],
  opacity: [0.3, 1],
  brightness: [-0.5, 0.5],
  lighting: [0, 1],
  cover: [0.1, 1],
};

export function clampAdjust(a: Partial<WallAdjust>, base: WallAdjust = DEFAULT_ADJUST): WallAdjust {
  const out = { ...base };
  for (const key of Object.keys(ADJUST_LIMITS) as (keyof WallAdjust)[]) {
    const v = a[key];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    const [lo, hi] = ADJUST_LIMITS[key];
    out[key] = Math.min(hi, Math.max(lo, v));
  }
  return out;
}

export type Wall = {
  id: string;
  name: string;
  /** [TL, TR, BL, BR], stage fractions. */
  corners: Corner[];
  /** Corners it was last fitted to (sample room, AI, typed size): Reset returns here. */
  home: Corner[];
  /** A ws_products id, an "ai:…" custom pattern (preview only), or none. */
  designId: string | null;
  /** Custom paint colour (#rrggbb) for a color-match design; null = the design's own colour. */
  paint: string | null;
  /** Real size (ft) when the quad's area was `calibArea`. */
  dims: { w: number; h: number };
  calibArea: number;
  cutouts: Cutout[];
  adjust: WallAdjust;
};

export type MeasureLine = { id: string; wallId: string; a: Corner; b: Corner };
export type CalibrationLine = MeasureLine & { inches: number; preset: string };

export type SceneRef =
  | { kind: "room"; roomId: string }
  /** The shopper's own photo, kept in this browser (IndexedDB id). `url` once uploaded with a saved look. */
  | { kind: "photo"; photoId: string; url?: string | null; aspect?: number }
  /** A photo from a saved look, reopened from its public URL. */
  | { kind: "remote"; url: string; aspect?: number };

export type EditorDoc = {
  scene: SceneRef;
  walls: Wall[];
  activeId: string;
  lines: MeasureLine[];
  refs: CalibrationLine[];
};

export const MAX_WALLS = 6;
export const MAX_CUTOUTS = 24;
export const MAX_LINES = 20;

let seq = 0;
export function uid(prefix = "w"): string {
  seq = (seq + 1) % 1e6;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function makeWall(init: {
  id?: string;
  name?: string;
  corners: Corner[];
  designId?: string | null;
  paint?: string | null;
  dims: { w: number; h: number };
  adjust?: Partial<WallAdjust>;
  cutouts?: Cutout[];
}): Wall {
  return {
    id: init.id ?? uid(),
    name: init.name ?? "Wall 1",
    corners: init.corners,
    home: init.corners,
    designId: init.designId ?? null,
    paint: normalizeHex(init.paint) ?? null,
    dims: init.dims,
    calibArea: quadArea(init.corners) || 1,
    cutouts: init.cutouts ?? [],
    adjust: clampAdjust(init.adjust ?? {}),
  };
}

export function createDoc(scene: SceneRef, wall: Wall): EditorDoc {
  return { scene, walls: [wall], activeId: wall.id, lines: [], refs: [] };
}

export function activeWall(doc: EditorDoc): Wall {
  return doc.walls.find((w) => w.id === doc.activeId) ?? doc.walls[0];
}

/** The wall's real size now (ft), following its corners. */
export function wallDims(wall: Wall): { w: number; h: number } {
  return estimatedDims(quadArea(wall.corners), wall.calibArea, wall.dims);
}

/** Cover presets shown in the editor (share of the wall's height, up from the floor). */
export const COVER_PRESETS: Array<{ value: number; label: string }> = [
  { value: 1, label: "Full" },
  { value: 2 / 3, label: "⅔" },
  { value: 1 / 2, label: "½" },
  { value: 1 / 3, label: "⅓" },
];

const coverOf = (wall: Wall) => (wall.adjust.cover > 0 && wall.adjust.cover < 1 ? wall.adjust.cover : 1);

/**
 * The part of the wall the design covers: the full quad, or its lower share
 * when the design only runs partway up (perspective-correct, on the wall's own plane).
 */
export function coveredCorners(wall: Wall): Corner[] {
  const cover = coverOf(wall);
  if (cover === 1) return wall.corners;
  const c = wall.corners;
  return [wallPoint(c, 0, 1 - cover), wallPoint(c, 1, 1 - cover), c[2], c[3]];
}

/** Real size of the covered part (ft): full width × the covered share of the height (0.1 ft). */
export function coveredDims(wall: Wall): { w: number; h: number } {
  const d = wallDims(wall);
  const cover = coverOf(wall);
  return cover === 1 ? d : { w: d.w, h: Math.max(0.1, Math.round(d.h * cover * 10) / 10) };
}

/**
 * Real sq ft now: width × covered height (each rounded to 0.1 ft), exactly what the
 * cart and checkout bill for this wall (before the per-panel minimum).
 */
export function wallSqft(wall: Wall): number {
  const d = coveredDims(wall);
  return rawSqft(d.w, d.h);
}

function nextWallName(walls: Wall[]): string {
  const used = new Set(walls.map((w) => w.name));
  for (let i = walls.length + 1; i < 100; i++) if (!used.has(`Wall ${i}`)) return `Wall ${i}`;
  return `Wall ${walls.length + 1}`;
}

// ─── Actions ─────────────────────────────────────────────────────────────────

export type DocAction =
  | { type: "select"; id: string }
  | { type: "addWall"; id?: string; corners?: Corner[]; designId?: string | null; dims?: { w: number; h: number } }
  | { type: "duplicateWall"; id: string; newId?: string }
  | { type: "removeWall"; id: string }
  | { type: "renameWall"; id: string; name: string }
  | { type: "setCorner"; id: string; index: number; corner: Corner }
  | { type: "setCorners"; id: string; corners: Corner[] }
  /** Fit a wall: new corners become its home; optionally a known real size. */
  | { type: "fitWall"; id: string; corners: Corner[]; dims?: { w: number; h: number } }
  | { type: "moveWall"; id: string; dx: number; dy: number }
  | { type: "resetWall"; id: string }
  | { type: "setDesign"; id: string; designId: string | null }
  /** Custom colour for a color-match design (null = the design's own). */
  | { type: "setPaint"; id: string; paint: string | null }
  | { type: "setAdjust"; id: string; patch: Partial<WallAdjust> }
  /** Typed or calibrated real size of the wall as it is now. */
  | { type: "setDims"; id: string; dims: { w?: number; h?: number } }
  | { type: "addCutout"; id: string; cutout: Cutout }
  | { type: "setCutouts"; id: string; cutouts: Cutout[] }
  | { type: "removeCutout"; id: string; index: number }
  | { type: "addLine"; line: MeasureLine }
  | { type: "updateLine"; line: MeasureLine }
  | { type: "removeLine"; lineId: string }
  | { type: "clearLines" }
  | { type: "addRef"; ref: CalibrationLine }
  | { type: "updateRef"; ref: CalibrationLine }
  | { type: "removeRef"; refId: string }
  | { type: "clearRefs" }
  /** Re-solve the wall's real size from its calibration lines (no-op without any). */
  | { type: "calibrate"; id: string }
  /** New backdrop: replaces the walls (fitted to it) and clears measurements. */
  | { type: "setScene"; scene: SceneRef; walls: Wall[] }
  | { type: "load"; doc: EditorDoc };

function mapWall(doc: EditorDoc, id: string, fn: (w: Wall) => Wall): EditorDoc {
  let changed = false;
  const walls = doc.walls.map((w) => {
    if (w.id !== id) return w;
    const next = fn(w);
    if (next !== w) changed = true;
    return next;
  });
  return changed ? { ...doc, walls } : doc;
}

const sameCorners = (a: Corner[], b: Corner[]) => a.length === b.length && a.every((p, i) => p.x === b[i].x && p.y === b[i].y);

export function docReducer(doc: EditorDoc, action: DocAction): EditorDoc {
  switch (action.type) {
    case "select":
      return doc.walls.some((w) => w.id === action.id) && doc.activeId !== action.id ? { ...doc, activeId: action.id } : doc;

    case "addWall": {
      if (doc.walls.length >= MAX_WALLS) return doc;
      const from = activeWall(doc);
      const corners = action.corners ?? newWallCorners(doc.walls.length);
      const wall = makeWall({
        id: action.id,
        name: nextWallName(doc.walls),
        corners,
        designId: action.designId !== undefined ? action.designId : from?.designId ?? null,
        // Same real scale as the active wall: feet per unit of quad area.
        dims: action.dims ?? scaledDims(from, corners),
        adjust: from?.adjust,
      });
      return { ...doc, walls: [...doc.walls, wall], activeId: wall.id };
    }

    case "duplicateWall": {
      if (doc.walls.length >= MAX_WALLS) return doc;
      const src = doc.walls.find((w) => w.id === action.id);
      if (!src) return doc;
      const corners = translatePoints(src.corners, 0.04, 0.04);
      const wall: Wall = {
        ...src,
        id: action.newId ?? uid(),
        name: nextWallName(doc.walls),
        corners,
        home: corners,
        cutouts: src.cutouts.map((c) => ({ pts: translatePoints(c.pts, 0.04, 0.04) })),
      };
      return { ...doc, walls: [...doc.walls, wall], activeId: wall.id };
    }

    case "removeWall": {
      if (doc.walls.length <= 1 || !doc.walls.some((w) => w.id === action.id)) return doc;
      const idx = doc.walls.findIndex((w) => w.id === action.id);
      const walls = doc.walls.filter((w) => w.id !== action.id);
      const activeId = doc.activeId === action.id ? walls[Math.max(0, idx - 1)].id : doc.activeId;
      return {
        ...doc,
        walls,
        activeId,
        lines: doc.lines.filter((l) => l.wallId !== action.id),
        refs: doc.refs.filter((r) => r.wallId !== action.id),
      };
    }

    case "renameWall": {
      const name = action.name.trim().slice(0, 40);
      return name ? mapWall(doc, action.id, (w) => (w.name === name ? w : { ...w, name })) : doc;
    }

    case "setCorner":
      if (action.index < 0 || action.index > 3) return doc;
      return mapWall(doc, action.id, (w) => {
        const c = w.corners[action.index];
        if (c.x === action.corner.x && c.y === action.corner.y) return w;
        return { ...w, corners: w.corners.map((p, i) => (i === action.index ? action.corner : p)) };
      });

    case "setCorners":
      return mapWall(doc, action.id, (w) => (sameCorners(w.corners, action.corners) ? w : { ...w, corners: action.corners }));

    case "fitWall":
      return mapWall(doc, action.id, (w) => {
        const area = quadArea(action.corners) || 1;
        // Without a known size, keep the wall's current real scale (ft per area).
        const dims = action.dims ?? estimatedDims(area, w.calibArea, w.dims);
        return { ...w, corners: action.corners, home: action.corners, dims, calibArea: area };
      });

    case "moveWall":
      return mapWall(doc, action.id, (w) => {
        const corners = translatePoints(w.corners, action.dx, action.dy);
        if (sameCorners(corners, w.corners)) return w;
        const ddx = corners[0].x - w.corners[0].x;
        const ddy = corners[0].y - w.corners[0].y;
        return { ...w, corners, cutouts: w.cutouts.map((c) => ({ pts: c.pts.map((p) => ({ x: p.x + ddx, y: p.y + ddy })) })) };
      });

    case "resetWall":
      return mapWall(doc, action.id, (w) => (sameCorners(w.corners, w.home) ? w : { ...w, corners: w.home }));

    case "setDesign":
      // A new design starts in its own colour.
      return mapWall(doc, action.id, (w) => (w.designId === action.designId ? w : { ...w, designId: action.designId, paint: null }));

    case "setPaint": {
      const paint = action.paint === null ? null : normalizeHex(action.paint);
      if (action.paint !== null && !paint) return doc;
      return mapWall(doc, action.id, (w) => (w.paint === paint ? w : { ...w, paint }));
    }

    case "setAdjust":
      return mapWall(doc, action.id, (w) => ({ ...w, adjust: clampAdjust(action.patch, w.adjust) }));

    case "setDims":
      return mapWall(doc, action.id, (w) => {
        const cur = wallDims(w);
        const clean = (v: number | undefined, fallback: number) =>
          typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(250, v) : fallback;
        const dims = { w: clean(action.dims.w, cur.w), h: clean(action.dims.h, cur.h) };
        return { ...w, dims, calibArea: quadArea(w.corners) || 1 };
      });

    case "addCutout":
      if (action.cutout.pts.length < 3) return doc;
      return mapWall(doc, action.id, (w) => (w.cutouts.length >= MAX_CUTOUTS ? w : { ...w, cutouts: [...w.cutouts, action.cutout] }));

    case "setCutouts":
      return mapWall(doc, action.id, (w) => ({ ...w, cutouts: action.cutouts.filter((c) => c.pts.length >= 3).slice(0, MAX_CUTOUTS) }));

    case "removeCutout":
      return mapWall(doc, action.id, (w) =>
        action.index < 0 || action.index >= w.cutouts.length ? w : { ...w, cutouts: w.cutouts.filter((_, i) => i !== action.index) },
      );

    case "addLine":
      return doc.lines.length >= MAX_LINES ? doc : { ...doc, lines: [...doc.lines, action.line] };
    case "updateLine":
      return { ...doc, lines: doc.lines.map((l) => (l.id === action.line.id ? action.line : l)) };
    case "removeLine":
      return { ...doc, lines: doc.lines.filter((l) => l.id !== action.lineId) };
    case "clearLines":
      return doc.lines.length ? { ...doc, lines: [] } : doc;

    case "addRef":
      // At most two references per wall (height + width); a third replaces the oldest.
      return {
        ...doc,
        refs: [...doc.refs.filter((r) => r.wallId === action.ref.wallId).slice(-1), ...doc.refs.filter((r) => r.wallId !== action.ref.wallId), action.ref],
      };
    case "updateRef":
      return { ...doc, refs: doc.refs.map((r) => (r.id === action.ref.id ? action.ref : r)) };
    case "removeRef":
      return { ...doc, refs: doc.refs.filter((r) => r.id !== action.refId) };
    case "clearRefs":
      return doc.refs.length ? { ...doc, refs: [] } : doc;

    case "calibrate":
      return mapWall(doc, action.id, (w) => {
        const refs = doc.refs.filter((r) => r.wallId === w.id);
        const cur = wallDims(w);
        const solved = solveCalibration(w.corners, refs, cur.h > 0 ? cur.w / cur.h : 1);
        if (!solved) return w;
        return { ...w, dims: solved, calibArea: quadArea(w.corners) || 1 };
      });

    case "setScene": {
      if (!action.walls.length) return doc;
      return { scene: action.scene, walls: action.walls.slice(0, MAX_WALLS), activeId: action.walls[0].id, lines: [], refs: [] };
    }

    case "load":
      return action.doc;
  }
}

/** Real size for new corners at the same real scale (ft per quad area) as `from`. */
function scaledDims(from: Wall | undefined, corners: Corner[]): { w: number; h: number } {
  if (!from) return { w: 10, h: 8 };
  return estimatedDims(quadArea(corners), from.calibArea, from.dims);
}

// ─── Pricing the scene ───────────────────────────────────────────────────────

export type WallQuote = {
  wallId: string;
  name: string;
  product: WsProduct | null;
  w: number;
  h: number;
  sqft: number;
  billed: number;
  materials: number;
};

export type DocQuote = { walls: WallQuote[]; sqft: number; materials: number; install: number };

export function quoteWall(wall: Wall, product: WsProduct | null, rules: PricingRules): WallQuote {
  const d = coveredDims(wall);
  const sqft = rawSqft(d.w, d.h);
  const billed = billedSqft(d.w, d.h, rules);
  return {
    wallId: wall.id,
    name: wall.name,
    product,
    w: d.w,
    h: d.h,
    sqft,
    billed,
    materials: product ? billed * product.price_per_sqft : 0,
  };
}

/**
 * Every wall that has a catalog design, priced: materials per wall (25 sq ft
 * minimum each, as in the cart) and one install estimate for the lot
 * (sqft-weighted base rate, tallest wall), like the cart's install quote.
 */
export function quoteDoc(
  doc: EditorDoc,
  productsById: Record<string, WsProduct>,
  rules: PricingRules,
  factors: InstallFactors,
): DocQuote {
  const walls = doc.walls.map((w) => quoteWall(w, (w.designId && productsById[w.designId]) || null, rules));
  const priced = walls.filter((q) => q.product);
  const sqft = priced.reduce((s, q) => s + q.billed, 0);
  const materials = priced.reduce((s, q) => s + q.materials, 0);
  let install = 0;
  if (priced.length) {
    const rate = priced.reduce((s, q) => s + q.billed * rules.installBaseRates[q.product!.category], 0) / sqft;
    const maxH = Math.max(...priced.map((q) => q.h));
    install = computeInstall({ sqft: Math.round(sqft * 10) / 10, maxHeightFt: maxH, blendedBaseRate: rate, factors }, rules).total;
  }
  return { walls, sqft: Math.round(sqft * 10) / 10, materials, install };
}
