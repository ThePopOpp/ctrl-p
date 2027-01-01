// ─── "Match room lighting" (pure) ────────────────────────────────────────────
//
// Two parts, both read from the photo behind the wall:
//  1. a shade map: the photo's brightness relative to the wall's average, as a
//     grey layer multiplied over the design (clipped to the wall), so shadows,
//     corners and light fall-off in the photo land on the design too. It's built
//     at full strength; the editor sets its opacity to the lighting strength
//     (multiply at opacity s = design × (1 − s·(1 − grey))).
//  2. a brightness nudge so a design doesn't glow in a dim photo.

import { pointInPolygon } from "@/lib/wall-studio/editor-geometry";
import type { Corner } from "@/lib/wall-studio/types";

/** Relative luminance (0..1) of an sRGB byte triple, Rec. 709 weights. */
export function luma(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * Average luminance of RGBA pixel data inside `polygon` (stage fractions), or
 * of every pixel when no polygon is given. Null when no pixel is inside.
 */
export function averageLuminance(
  data: ArrayLike<number>,
  width: number,
  height: number,
  polygon?: Corner[],
): number | null {
  let sum = 0;
  let n = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (polygon && !pointInPolygon({ x: (x + 0.5) / width, y: (y + 0.5) / height }, polygon)) continue;
      const i = (y * width + x) * 4;
      sum += luma(data[i], data[i + 1], data[i + 2]);
      n++;
    }
  }
  return n ? sum / n : null;
}

/** Grey level (0..1) of the shade map for a pixel of luminance `lum` on a wall averaging `avg`. */
export function shadeValue(lum: number, avg: number): number {
  if (!(avg > 0)) return 1;
  const rel = lum / avg;
  // Brighter than average stays white (multiply can't lighten); darker falls
  // off gently so noise in the photo doesn't turn into dirt on the design.
  return Math.max(0.25, Math.min(1, 0.15 + 0.85 * rel));
}

/** RGBA shade map (opaque grey) from RGBA photo pixels. */
export function buildShadeMap(data: ArrayLike<number>, width: number, height: number, avg: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const j = i * 4;
    const g = Math.round(shadeValue(luma(data[j], data[j + 1], data[j + 2]), avg) * 255);
    out[j] = g;
    out[j + 1] = g;
    out[j + 2] = g;
    out[j + 3] = 255;
  }
  return out;
}

/**
 * Brightness adjustment (−0.45 … +0.1) that suits a wall averaging `avg`
 * luminance: a well-lit wall (≈0.72) needs none, a dim one darkens the design.
 */
export function matchBrightness(avg: number | null): number {
  if (avg == null || !Number.isFinite(avg)) return 0;
  const v = avg / 0.72 - 1;
  return Math.round(Math.max(-0.45, Math.min(0.1, v)) * 100) / 100;
}

/** Apply a brightness adjustment (−1…1) to RGBA pixels in place (used by the PNG export). */
export function applyBrightness(data: Uint8ClampedArray, amount: number): void {
  if (!amount) return;
  const k = 1 + amount;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i] * k;
    data[i + 1] = data[i + 1] * k;
    data[i + 2] = data[i + 2] * k;
  }
}
