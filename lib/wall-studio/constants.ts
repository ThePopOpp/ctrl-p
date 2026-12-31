import type { Corner } from "@/lib/wall-studio/types";

/** Pattern-surface working space (the prototype's #patternSurface is 1200×900). */
export const SURFACE_W = 1200;
export const SURFACE_H = 900;

/** Default quad corners as stage fractions: TL, TR, BL, BR. */
export const DEFAULT_CORNERS: Corner[] = [
  { x: 0.18, y: 0.22 },
  { x: 0.62, y: 0.2 },
  { x: 0.18, y: 0.8 },
  { x: 0.62, y: 0.82 },
];
