import type { WsProduct } from "@/lib/wall-studio/types";

/** Inline SVG string → a data: URI usable as an <img> src or CSS url(). */
export function tileDataUri(svg: string): string {
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

/** CSS `background-image` value for a design's pattern tile (Storage url or inline SVG). */
export function tileBackgroundImage(p: Pick<WsProduct, "tile_url" | "tile_svg">): string {
  if (p.tile_url) return `url("${p.tile_url}")`;
  if (p.tile_svg) return `url("${tileDataUri(p.tile_svg)}")`;
  return "none";
}

/** A design's image as a plain URL (Storage image first, else the inline SVG), or "" when it has neither. */
export function tileSrc(p: Pick<WsProduct, "tile_url" | "tile_svg">): string {
  if (p.tile_url) return p.tile_url;
  if (p.tile_svg) return tileDataUri(p.tile_svg);
  return "";
}

// ─── Real-world tile size ───────────────────────────────────────────────────
//
// A design can say how wide one repeat tile is in real life with a
// data-tile-in="24" attribute on its <svg> root (slat, fluted and tambour
// panels do: their slats have a fixed real width). Those designs are drawn
// true to the wall's measured width, so slats look the same size on a 10 ft
// wall as on a 30 ft one. The Pattern scale slider then reads as a multiplier:
// the default scale (REAL_SIZE_SCALE) is true size.
// Designs without the attribute keep the plain pixel tile size.

/** The adjust.scale value that means "true size" (walls.ts DEFAULT_ADJUST.scale). */
export const REAL_SIZE_SCALE = 220;

/** One repeat tile's real width in inches, from the SVG's data-tile-in, or null. */
export function tileInches(svg: string | null | undefined): number | null {
  const m = svg?.match(/<svg\b[^>]*?\sdata-tile-in="([\d.]+)"/);
  const v = m ? Number(m[1]) : NaN;
  return Number.isFinite(v) && v > 0 && v <= 600 ? v : null;
}

/** The tile's drawn width on the pattern surface (px) for a wall `wallWidthFt` wide. */
export function drawnTilePx(scale: number, inches: number | null | undefined, wallWidthFt: number, surfaceW: number): number {
  if (!inches || !(wallWidthFt > 0)) return scale;
  return Math.max(4, (inches / (wallWidthFt * 12)) * surfaceW * (scale / REAL_SIZE_SCALE));
}
