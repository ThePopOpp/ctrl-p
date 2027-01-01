// ─── Wall Studio editor geometry (pure) ──────────────────────────────────────
//
// Helpers behind the full-screen editor: where a photo point sits on a wall
// (in the wall's own 0..1 surface coordinates), quad ordering and sanity
// checks (used to validate AI answers), snapping corners, and the pattern
// layout that keeps a design's proportions true on a wall of any real size.
//
// Corners are always [TL, TR, BL, BR] in stage fractions (0..1 of the photo).

import { adj, projection, projectPoint } from "@/lib/wall-studio/homography";
import type { Corner } from "@/lib/wall-studio/types";

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Where photo point `p` falls on the wall, as (u, v) in the wall's own surface
 * (u 0→1 left→right, v 0→1 top→bottom). Works in fraction space: an affine
 * change of the photo's coordinates (its pixel size) doesn't change (u, v).
 */
export function wallUV(corners: Corner[], p: Corner): { u: number; v: number } {
  const H = projection(1, 1, corners);
  const q = projectPoint(adj(H), p.x, p.y);
  return { u: q.x, v: q.y };
}

/** Photo point for a wall surface point (u, v). */
export function wallPoint(corners: Corner[], u: number, v: number): Corner {
  return projectPoint(projection(1, 1, corners), u, v);
}

/** Ray-cast point-in-polygon. */
export function pointInPolygon(p: Corner, poly: Corner[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-12) + a.x) inside = !inside;
  }
  return inside;
}

/** The quad drawn in order (TL, TR, BR, BL) — for outlines and hit tests. */
export function quadOutline(c: Corner[]): Corner[] {
  return [c[0], c[1], c[3], c[2]];
}

/** Whether photo point `p` is inside the wall quad. */
export function pointInQuad(p: Corner, corners: Corner[]): boolean {
  return pointInPolygon(p, quadOutline(corners));
}

/**
 * Any 4 points → [TL, TR, BL, BR]. Sorts them clockwise around their centroid
 * (screen y points down) and starts at the one nearest the top-left.
 */
export function orderQuad(points: Corner[]): Corner[] {
  if (points.length !== 4) throw new Error("orderQuad needs 4 points");
  const cx = points.reduce((s, p) => s + p.x, 0) / 4;
  const cy = points.reduce((s, p) => s + p.y, 0) / 4;
  const cw = [...points].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let start = 0;
  for (let i = 1; i < 4; i++) if (cw[i].x + cw[i].y < cw[start].x + cw[start].y) start = i;
  const [tl, tr, br, bl] = [0, 1, 2, 3].map((k) => cw[(start + k) % 4]);
  return [tl, tr, bl, br];
}

/** True when [TL, TR, BL, BR] forms a convex, non-degenerate quad. */
export function isConvexQuad(c: Corner[]): boolean {
  const o = quadOutline(c);
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = o[i];
    const b = o[(i + 1) % 4];
    const d = o[(i + 2) % 4];
    const cross = (b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    const s = Math.sign(cross);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

export type SnapResult = Corner & { snapped: boolean };

/**
 * Snap a dragged corner: to another wall's corner when close on both axes,
 * otherwise each axis to a nearby corner's line or to the photo's edge.
 * Tolerances are in stage fractions (px tolerance ÷ stage size).
 */
export function snapPoint(
  p: Corner,
  opts: { targets?: Corner[]; tolX: number; tolY: number; edges?: boolean },
): SnapResult {
  const { targets = [], tolX, tolY, edges = true } = opts;
  let best: Corner | null = null;
  let bestD = Infinity;
  for (const t of targets) {
    const dx = Math.abs(t.x - p.x);
    const dy = Math.abs(t.y - p.y);
    if (dx <= tolX && dy <= tolY) {
      const d = Math.hypot(dx / tolX, dy / tolY);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
  }
  if (best) return { x: best.x, y: best.y, snapped: true };

  let x = p.x;
  let y = p.y;
  let snapped = false;
  const xs = [...(edges ? [0, 1] : []), ...targets.map((t) => t.x)];
  const ys = [...(edges ? [0, 1] : []), ...targets.map((t) => t.y)];
  let bx = tolX;
  for (const v of xs) {
    if (Math.abs(v - p.x) <= bx) {
      bx = Math.abs(v - p.x);
      x = v;
      snapped = true;
    }
  }
  let by = tolY;
  for (const v of ys) {
    if (Math.abs(v - p.y) <= by) {
      by = Math.abs(v - p.y);
      y = v;
      snapped = true;
    }
  }
  return { x: clamp01(x), y: clamp01(y), snapped };
}

/** A fresh rectangle for an added wall, stepped so it doesn't sit on the last one. */
export function newWallCorners(index: number): Corner[] {
  const step = (index % 5) * 0.06;
  const l = clamp01(0.3 + step);
  const t = clamp01(0.25 + step * 0.5);
  const r = clamp01(l + 0.32);
  const b = clamp01(t + 0.45);
  return [
    { x: l, y: t },
    { x: r, y: t },
    { x: l, y: b },
    { x: r, y: b },
  ];
}

/** Move every point by (dx, dy), keeping the whole shape inside the photo. */
export function translatePoints(pts: Corner[], dx: number, dy: number): Corner[] {
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const ddx = Math.min(1 - maxX, Math.max(-minX, dx));
  const ddy = Math.min(1 - maxY, Math.max(-minY, dy));
  return pts.map((p) => ({ x: p.x + ddx, y: p.y + ddy }));
}

// ─── Pattern layout ──────────────────────────────────────────────────────────
//
// The pattern surface (SURFACE_W × SURFACE_H px) is stretched onto the wall by
// the homography, so on a wall whose real aspect isn't SURFACE_W:SURFACE_H a
// square tile would land stretched. The design is drawn on an inner square of
// side `size`, centred on the surface, rotated by the design rotation and then
// scaled by (1, scaleY): that keeps tiles square in real life at any rotation.
// In CSS: transform `scale(1, scaleY) rotate(θ)` about the inner square's centre.

export type PatternLayout = { scaleY: number; size: number; rectW: number; rectH: number };

export function patternLayout(wallAspect: number, surfaceW: number, surfaceH: number): PatternLayout {
  const a = wallAspect > 0 && Number.isFinite(wallAspect) ? (wallAspect * surfaceH) / surfaceW : 1;
  const rectW = surfaceW;
  const rectH = surfaceH / a;
  const size = Math.min(20000, Math.ceil(Math.hypot(rectW, rectH)) + 2);
  return { scaleY: a, size, rectW, rectH };
}

/** Size of a one-piece mural covering the (isotropic) wall rect, times `zoom`. */
export function muralRect(imgAspect: number, rectW: number, rectH: number, zoom = 1): { w: number; h: number } {
  if (!(imgAspect > 0) || !(rectW > 0) || !(rectH > 0)) return { w: rectW * zoom, h: rectH * zoom };
  const z = zoom > 0 ? zoom : 1;
  if (imgAspect > rectW / rectH) return { w: rectH * imgAspect * z, h: rectH * z };
  return { w: rectW * z, h: (rectW / imgAspect) * z };
}

/** A drag on the surface (surface px) → the design offset change (inner px). */
export function surfaceDeltaToOffset(dx: number, dy: number, rotationDeg: number, scaleY: number): { x: number; y: number } {
  const sy = dy / (scaleY || 1);
  const t = (-rotationDeg * Math.PI) / 180;
  return { x: dx * Math.cos(t) - sy * Math.sin(t), y: dx * Math.sin(t) + sy * Math.cos(t) };
}

/** Real width of one repeat tile, in inches, for a tile drawn `tilePx` wide on the surface. */
export function tileWidthInches(tilePx: number, wallWidthFt: number, surfaceW: number): number {
  return Math.round(((tilePx * wallWidthFt) / surfaceW) * 12 * 10) / 10;
}

/**
 * A rectangle drawn ON the wall (perspective-correct) between two photo points:
 * the points are taken into the wall's surface, boxed there and mapped back.
 * Returned in drawn order (TL, TR, BR, BL), clamped to the photo.
 */
export function rectOnWall(corners: Corner[], a: Corner, b: Corner): Corner[] {
  const A = wallUV(corners, a);
  const B = wallUV(corners, b);
  const u0 = Math.min(A.u, B.u);
  const u1 = Math.max(A.u, B.u);
  const v0 = Math.min(A.v, B.v);
  const v1 = Math.max(A.v, B.v);
  return [wallPoint(corners, u0, v0), wallPoint(corners, u1, v0), wallPoint(corners, u1, v1), wallPoint(corners, u0, v1)].map((p) => ({
    x: clamp01(p.x),
    y: clamp01(p.y),
  }));
}
