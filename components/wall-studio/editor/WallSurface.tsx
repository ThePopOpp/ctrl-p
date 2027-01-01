"use client";

import { memo, useMemo, type CSSProperties } from "react";

import type { Design } from "@/components/wall-studio/editor/use-wall-editor";
import { SURFACE_H, SURFACE_W } from "@/lib/wall-studio/constants";
import { buildMaskUrl } from "@/lib/wall-studio/cutouts";
import { muralRect, patternLayout, quadOutline } from "@/lib/wall-studio/editor-geometry";
import { matrix3dString, projection } from "@/lib/wall-studio/homography";
import { drawnTilePx } from "@/lib/wall-studio/tiles";
import { coveredCorners, coveredDims, type Wall } from "@/lib/wall-studio/walls";

/**
 * One wall's design, live: a SURFACE_W × SURFACE_H surface projected onto the
 * wall's corners (CSS matrix3d), with an inner square that carries the pattern,
 * rotated and squashed so tiles stay true to the wall's real proportions
 * (lib/wall-studio/editor-geometry patternLayout). The PNG export draws the same
 * thing on canvas (lib/wall-studio/snapshot renderWallSurface).
 */
export const WallSurface = memo(function WallSurface({
  wall,
  design,
  W,
  H,
  muralAspect,
}: {
  wall: Wall;
  design: Design;
  W: number;
  H: number;
  muralAspect?: number;
}) {
  // A design that only runs partway up (cladding, wainscot) is drawn on the covered part alone.
  const corners = useMemo(() => coveredCorners(wall), [wall]);
  const Hm = useMemo(() => projection(SURFACE_W, SURFACE_H, corners.map((c) => ({ x: c.x * W, y: c.y * H }))), [corners, W, H]);
  const mask = useMemo(() => buildMaskUrl(Hm, W, H, wall.cutouts), [Hm, W, H, wall.cutouts]);
  const dims = coveredDims(wall);
  const L = patternLayout(dims.h > 0 ? dims.w / dims.h : 1, SURFACE_W, SURFACE_H);
  const a = wall.adjust;

  const inner: CSSProperties = {
    position: "absolute",
    left: (SURFACE_W - L.size) / 2,
    top: (SURFACE_H - L.size) / 2,
    width: L.size,
    height: L.size,
    transformOrigin: "50% 50%",
    transform: `scale(1, ${L.scaleY}) rotate(${a.rotation}deg)`,
    backgroundImage: `url("${design.src}")`,
  };
  if (design.repeat) {
    inner.backgroundRepeat = "repeat";
    // Designs with a real tile size are drawn true to the wall's measured width.
    inner.backgroundSize = `${drawnTilePx(a.scale, design.tileInches, dims.w, SURFACE_W)}px auto`;
    inner.backgroundPosition = `${a.offsetX}px ${a.offsetY}px`;
  } else {
    const m = muralAspect ? muralRect(muralAspect, L.rectW, L.rectH, a.zoom) : { w: L.rectW * a.zoom, h: L.rectH * a.zoom };
    inner.backgroundRepeat = "no-repeat";
    inner.backgroundSize = `${m.w}px ${m.h}px`;
    inner.backgroundPosition = `calc(50% + ${a.offsetX}px) calc(50% + ${a.offsetY}px)`;
  }

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute left-0 top-0"
      style={{
        width: SURFACE_W,
        height: SURFACE_H,
        transformOrigin: "0 0",
        transform: matrix3dString(Hm),
        overflow: "hidden",
        mixBlendMode: design.blend,
        opacity: a.opacity,
        filter: a.brightness ? `brightness(${1 + a.brightness})` : undefined,
        maskImage: mask ?? undefined,
        WebkitMaskImage: mask ?? undefined,
        maskSize: mask ? "100% 100%" : undefined,
        WebkitMaskSize: mask ? "100% 100%" : undefined,
      }}
    >
      <div style={inner} />
    </div>
  );
});

/** Stage-px SVG path of the wall minus its cutouts (for clip-path: path(evenodd, …)). */
export function wallClipPath(wall: Wall, W: number, H: number): string {
  const poly = (pts: { x: number; y: number }[]) =>
    "M" + pts.map((p) => `${(p.x * W).toFixed(1)} ${(p.y * H).toFixed(1)}`).join(" L") + " Z";
  return [poly(quadOutline(coveredCorners(wall))), ...wall.cutouts.map((c) => poly(c.pts))].join(" ");
}

/** "Match room lighting": the photo's own shading multiplied over the wall. */
export function LightingOverlay({ wall, url, W, H }: { wall: Wall; url: string; W: number; H: number }) {
  if (wall.adjust.lighting <= 0) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- generated data URL
    <img
      src={url}
      alt=""
      aria-hidden
      draggable={false}
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ mixBlendMode: "multiply", opacity: wall.adjust.lighting, clipPath: `path(evenodd, "${wallClipPath(wall, W, H)}")` }}
    />
  );
}
