// ─── Wall Studio measuring (pure) ────────────────────────────────────────────
//
// Calibration: the shopper draws a line over something of known length on the
// wall (a door, an outlet cover plate, or any length they type). The line's ends
// are mapped into the wall's own surface (wallUV), so perspective is taken into
// account, and the wall's real width and height are solved from it:
//
//   real length² = (Δu·W)² + (Δv·H)²
//
// One reference fixes the scale and keeps the wall's current proportions (W/H).
// Two references in different directions (e.g. a door's height and its width)
// solve W and H independently (least squares on W², H²).
//
// The measuring tape uses the same mapping to give the length of any line drawn
// on the wall.

import { wallUV } from "@/lib/wall-studio/editor-geometry";
import type { Corner } from "@/lib/wall-studio/types";

export type LengthUnit = "in" | "ft" | "cm";

export type ReferencePreset = { id: string; label: string; inches: number | null; hint: string };

export const REFERENCE_PRESETS: ReferencePreset[] = [
  { id: "door-height", label: "Standard door (height)", inches: 80, hint: "Draw from the floor to the top of the door frame opening: 80 in." },
  { id: "door-width", label: "Interior door (width)", inches: 32, hint: "Draw across the door itself: most interior doors are 32 in wide." },
  { id: "outlet", label: "Outlet or switch cover plate", inches: 4.5, hint: "Draw from the top to the bottom edge of a standard wall plate: 4½ in." },
  { id: "custom", label: "Something I measured", inches: null, hint: "Measure anything flat on the wall and type its length." },
];

export function toInches(value: number, unit: LengthUnit): number {
  if (!Number.isFinite(value)) return NaN;
  if (unit === "ft") return value * 12;
  if (unit === "cm") return value / 2.54;
  return value;
}

/** Length of a line drawn on the wall, in feet, for a wall whose current real size is `dims` (ft). */
export function lineLengthFt(corners: Corner[], dims: { w: number; h: number }, a: Corner, b: Corner): number {
  const A = wallUV(corners, a);
  const B = wallUV(corners, b);
  return Math.hypot((B.u - A.u) * dims.w, (B.v - A.v) * dims.h);
}

/**
 * The quad's width ÷ height as it appears in the photo (average of opposite
 * edges). A fair first guess at the wall's real proportions for a photo taken
 * roughly straight on. `imageAspect` = photo width ÷ height.
 */
export function estimateQuadAspect(corners: Corner[], imageAspect: number): number {
  const px = corners.map((c) => ({ x: c.x * imageAspect, y: c.y }));
  const d = (a: Corner, b: Corner) => Math.hypot(a.x - b.x, a.y - b.y);
  const w = (d(px[0], px[1]) + d(px[2], px[3])) / 2;
  const h = (d(px[0], px[2]) + d(px[1], px[3])) / 2;
  return h > 0 ? w / h : 1;
}

export type CalibrationRef = { a: Corner; b: Corner; inches: number };

const round1 = (n: number) => Math.round(n * 10) / 10;
const MIN_FT = 0.5;
const MAX_FT = 250;

/**
 * Real wall size (ft) from one or more reference lines on the wall. `ratio` is
 * the width ÷ height to keep when the references can't pin both down (one line,
 * or lines that all run the same way). Null when nothing usable was drawn.
 */
export function solveCalibration(corners: Corner[], refs: CalibrationRef[], ratio: number): { w: number; h: number } | null {
  const rows = refs
    .filter((r) => r.inches > 0 && Number.isFinite(r.inches))
    .map((r) => {
      const A = wallUV(corners, r.a);
      const B = wallUV(corners, r.b);
      return { du: B.u - A.u, dv: B.v - A.v, L: r.inches / 12 };
    })
    .filter((r) => Number.isFinite(r.du) && Number.isFinite(r.dv) && Math.hypot(r.du, r.dv) > 1e-4);
  if (!rows.length) return null;
  const r = ratio > 0 && Number.isFinite(ratio) ? ratio : 1;

  const bounded = (w: number, h: number) =>
    w >= MIN_FT && h >= MIN_FT && w <= MAX_FT && h <= MAX_FT ? { w: round1(w), h: round1(h) } : null;

  if (rows.length >= 2) {
    // Least squares for X = W², Y = H²:  du²·X + dv²·Y = L²
    let saa = 0, sab = 0, sbb = 0, sac = 0, sbc = 0;
    for (const { du, dv, L } of rows) {
      const a = du * du;
      const b = dv * dv;
      const c = L * L;
      saa += a * a;
      sab += a * b;
      sbb += b * b;
      sac += a * c;
      sbc += b * c;
    }
    const det = saa * sbb - sab * sab;
    // Well conditioned only when the lines run in clearly different directions.
    if (saa > 0 && sbb > 0 && det / (saa * sbb) > 0.05) {
      const X = (sac * sbb - sab * sbc) / det;
      const Y = (saa * sbc - sab * sac) / det;
      if (X > 0 && Y > 0) return bounded(Math.sqrt(X), Math.sqrt(Y));
    }
  }

  // Keep the proportions: H from each reference, averaged.
  const hs = rows.map(({ du, dv, L }) => L / Math.hypot(du * r, dv));
  const h = hs.reduce((s, v) => s + v, 0) / hs.length;
  return bounded(h * r, h);
}

/** 6.6667 → `6′ 8″`; under a foot → `4½″`. */
export function formatFeet(ft: number): string {
  if (!Number.isFinite(ft) || ft <= 0) return "0″";
  const totalIn = ft * 12;
  if (totalIn < 12) {
    const half = Math.round(totalIn * 2) / 2;
    const whole = Math.floor(half);
    return `${whole || ""}${half - whole ? "½" : whole ? "" : "0"}″`;
  }
  let f = Math.floor(totalIn / 12);
  let i = Math.round(totalIn - f * 12);
  if (i === 12) {
    f += 1;
    i = 0;
  }
  return i ? `${f}′ ${i}″` : `${f}′`;
}
