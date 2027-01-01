// ─── Snapshot export (textured-triangle canvas composite) ────────────────────
//
// Ported VERBATIM from the prototype's snapshot pipeline: backdrop frame +
// pattern surface projected through the homography as a 20×20 textured-triangle
// mesh, blend + opacity applied, cutout holes punched. Client-only (uses canvas).

import { SURFACE_H, SURFACE_W } from "@/lib/wall-studio/constants";
import { surfacePolysForCutouts } from "@/lib/wall-studio/cutouts";
import { muralRect, patternLayout } from "@/lib/wall-studio/editor-geometry";
import { muralCoverSize } from "@/lib/wall-studio/geometry";
import { projection, projectPoint } from "@/lib/wall-studio/homography";
import { applyBrightness } from "@/lib/wall-studio/lighting";
import { tileSrc } from "@/lib/wall-studio/tiles";
import type { Corner, Cutout, WsProduct } from "@/lib/wall-studio/types";
import type { WallAdjust } from "@/lib/wall-studio/walls";

export function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  x0: number, y0: number,
  x1: number, y1: number,
  x2: number, y2: number,
  u0: number, v0: number,
  u1: number, v1: number,
  u2: number, v2: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.closePath();
  ctx.clip();
  const den = u0 * (v2 - v1) - u1 * v2 + u2 * v1 + (u1 - u2) * v0;
  if (!den) {
    ctx.restore();
    return;
  }
  const m11 = -(v0 * (x2 - x1) - v1 * x2 + v2 * x1 + (v1 - v2) * x0) / den;
  const m12 = (v1 * y2 + v0 * (y1 - y2) - v2 * y1 + (v2 - v1) * y0) / den;
  const m21 = (u0 * (x2 - x1) - u1 * x2 + u2 * x1 + (u1 - u2) * x0) / den;
  const m22 = -(u1 * y2 + u0 * (y1 - y2) - u2 * y1 + (u2 - u1) * y0) / den;
  const dx = (u0 * (v2 * x1 - v1 * x2) + v0 * (u1 * x2 - u2 * x1) + (u2 * v1 - u1 * v2) * x0) / den;
  const dy = (u0 * (v2 * y1 - v1 * y2) + v0 * (u1 * y2 - u2 * y1) + (u2 * v1 - u1 * v2) * y0) / den;
  ctx.transform(m11, m12, m21, m22, dx, dy);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.crossOrigin = "anonymous"; // Storage tiles: keep the canvas exportable
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });
}

export type SnapshotOptions = {
  backdrop: HTMLImageElement | HTMLVideoElement;
  product: WsProduct;
  corners: Corner[];
  scale: number;
  opacity: number;
  cutouts: Cutout[];
  /** Layers drawn over the design, full frame (a sample room's shadow pass and furniture). */
  overlays?: { img: HTMLImageElement; blend: "source-over" | "multiply" }[];
  /** The wall's real width / height: a mural keeps its proportions on it (cropped to cover). */
  wallAspect?: number;
};

/** Compose the on-screen preview into a PNG blob. */
export async function composeSnapshot(opts: SnapshotOptions): Promise<Blob | null> {
  const { backdrop, product, corners, scale, opacity, cutouts, overlays = [], wallAspect } = opts;

  // 1. base frame
  const isVideo = backdrop instanceof HTMLVideoElement;
  const baseW = isVideo ? backdrop.videoWidth || 1200 : (backdrop as HTMLImageElement).naturalWidth || 1200;
  const baseH = isVideo ? backdrop.videoHeight || 900 : (backdrop as HTMLImageElement).naturalHeight || 900;
  const cv = document.createElement("canvas");
  cv.width = baseW;
  cv.height = baseH;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(backdrop, 0, 0, baseW, baseH);

  // 2. pattern surface canvas
  const tileImg = await loadImage(tileSrc(product));
  const pc = document.createElement("canvas");
  pc.width = SURFACE_W;
  pc.height = SURFACE_H;
  const pctx = pc.getContext("2d");
  if (!pctx) return null;
  if (product.repeat_pattern) {
    const s = scale;
    const scaled = document.createElement("canvas");
    scaled.width = s;
    scaled.height = s * (tileImg.height / tileImg.width);
    scaled.getContext("2d")?.drawImage(tileImg, 0, 0, scaled.width, scaled.height);
    const pattern = pctx.createPattern(scaled, "repeat");
    if (pattern) {
      pctx.fillStyle = pattern;
      pctx.fillRect(0, 0, SURFACE_W, SURFACE_H);
    }
  } else if (wallAspect && tileImg.naturalHeight) {
    const m = muralCoverSize(tileImg.naturalWidth / tileImg.naturalHeight, wallAspect, SURFACE_W, SURFACE_H);
    pctx.drawImage(tileImg, (SURFACE_W - m.w) / 2, (SURFACE_H - m.h) / 2, m.w, m.h);
  } else {
    pctx.drawImage(tileImg, 0, 0, SURFACE_W, SURFACE_H);
  }

  // 3. project onto the base via the homography (stage fractions -> base px)
  const pts = corners.map((c) => ({ x: c.x * baseW, y: c.y * baseH }));
  const H = projection(SURFACE_W, SURFACE_H, pts);

  // punch cutout holes in the pattern (surface space) so they render clear
  if (cutouts.length) {
    const polys = surfacePolysForCutouts(H, baseW, baseH, cutouts);
    pctx.globalCompositeOperation = "destination-out";
    pctx.fillStyle = "#000";
    polys.forEach((poly) => {
      pctx.beginPath();
      pctx.moveTo(poly[0].x, poly[0].y);
      for (let k = 1; k < poly.length; k++) pctx.lineTo(poly[k].x, poly[k].y);
      pctx.closePath();
      pctx.fill();
    });
    pctx.globalCompositeOperation = "source-over";
  }

  ctx.globalAlpha = opacity;
  ctx.globalCompositeOperation = product.blend_mode === "multiply" ? "multiply" : "source-over";
  const N = 20;
  for (let gy = 0; gy < N; gy++) {
    for (let gx = 0; gx < N; gx++) {
      const u0 = (gx / N) * SURFACE_W;
      const v0 = (gy / N) * SURFACE_H;
      const u1 = ((gx + 1) / N) * SURFACE_W;
      const v1 = ((gy + 1) / N) * SURFACE_H;
      const A = projectPoint(H, u0, v0);
      const B = projectPoint(H, u1, v0);
      const C = projectPoint(H, u0, v1);
      const D = projectPoint(H, u1, v1);
      drawTexturedTriangle(ctx, pc, A.x, A.y, B.x, B.y, C.x, C.y, u0, v0, u1, v0, u0, v1);
      drawTexturedTriangle(ctx, pc, D.x, D.y, B.x, B.y, C.x, C.y, u1, v1, u1, v0, u0, v1);
    }
  }
  ctx.globalAlpha = 1;
  for (const o of overlays) {
    if (!o.img.complete || !o.img.naturalWidth) continue;
    ctx.globalCompositeOperation = o.blend;
    ctx.drawImage(o.img, 0, 0, baseW, baseH);
  }
  ctx.globalCompositeOperation = "source-over";

  return new Promise((resolve) => cv.toBlob((b) => resolve(b), "image/png"));
}

// ─── Multi-wall scene export (the full-screen editor) ───────────────────────

export type SceneWallLayer = {
  /** The design's image, loaded (same-origin or CORS-enabled). */
  image: HTMLImageElement;
  repeat: boolean;
  blend: "multiply" | "normal";
  corners: Corner[];
  cutouts: Cutout[];
  adjust: WallAdjust;
  /** The wall's real width / height, so tiles and murals keep their proportions. */
  wallAspect: number;
  /** Full-strength shade map for "match room lighting" (any size; stretched to the frame). */
  shade?: CanvasImageSource | null;
};

/** The design for one wall on its SURFACE_W × SURFACE_H pattern canvas (before projection). */
export function renderWallSurface(layer: SceneWallLayer): HTMLCanvasElement | null {
  const { image, repeat, adjust, wallAspect } = layer;
  const pc = document.createElement("canvas");
  pc.width = SURFACE_W;
  pc.height = SURFACE_H;
  const pctx = pc.getContext("2d");
  if (!pctx) return null;
  const L = patternLayout(wallAspect, SURFACE_W, SURFACE_H);
  pctx.save();
  pctx.translate(SURFACE_W / 2, SURFACE_H / 2);
  pctx.scale(1, L.scaleY);
  pctx.rotate((adjust.rotation * Math.PI) / 180);
  pctx.translate(-L.size / 2, -L.size / 2);
  pctx.beginPath();
  pctx.rect(0, 0, L.size, L.size);
  pctx.clip();
  const iw = image.naturalWidth || image.width;
  const ih = image.naturalHeight || image.height;
  if (repeat && iw && ih) {
    const tile = document.createElement("canvas");
    tile.width = Math.max(1, Math.round(adjust.scale));
    tile.height = Math.max(1, Math.round(adjust.scale * (ih / iw)));
    tile.getContext("2d")?.drawImage(image, 0, 0, tile.width, tile.height);
    const pattern = pctx.createPattern(tile, "repeat");
    if (pattern) {
      pctx.translate(adjust.offsetX, adjust.offsetY);
      pctx.fillStyle = pattern;
      pctx.fillRect(-adjust.offsetX, -adjust.offsetY, L.size, L.size);
    }
  } else if (iw && ih) {
    const m = muralRect(iw / ih, L.rectW, L.rectH, adjust.zoom);
    pctx.drawImage(image, L.size / 2 - m.w / 2 + adjust.offsetX, L.size / 2 - m.h / 2 + adjust.offsetY, m.w, m.h);
  }
  pctx.restore();
  if (adjust.brightness) {
    const img = pctx.getImageData(0, 0, SURFACE_W, SURFACE_H);
    applyBrightness(img.data, adjust.brightness);
    pctx.putImageData(img, 0, 0);
  }
  return pc;
}

function tracePolygon(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]) {
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
  ctx.closePath();
}

/** Project one wall's design onto the frame (blend, opacity, cutouts, lighting). */
export function drawWallLayer(ctx: CanvasRenderingContext2D, baseW: number, baseH: number, layer: SceneWallLayer): void {
  const pc = renderWallSurface(layer);
  if (!pc) return;
  const pctx = pc.getContext("2d");
  const pts = layer.corners.map((c) => ({ x: c.x * baseW, y: c.y * baseH }));
  const H = projection(SURFACE_W, SURFACE_H, pts);

  if (layer.cutouts.length && pctx) {
    const polys = surfacePolysForCutouts(H, baseW, baseH, layer.cutouts);
    pctx.globalCompositeOperation = "destination-out";
    pctx.fillStyle = "#000";
    polys.forEach((poly) => {
      pctx.beginPath();
      tracePolygon(pctx, poly);
      pctx.fill();
    });
    pctx.globalCompositeOperation = "source-over";
  }

  ctx.save();
  ctx.globalAlpha = layer.adjust.opacity;
  ctx.globalCompositeOperation = layer.blend === "multiply" ? "multiply" : "source-over";
  const N = 20;
  for (let gy = 0; gy < N; gy++) {
    for (let gx = 0; gx < N; gx++) {
      const u0 = (gx / N) * SURFACE_W;
      const v0 = (gy / N) * SURFACE_H;
      const u1 = ((gx + 1) / N) * SURFACE_W;
      const v1 = ((gy + 1) / N) * SURFACE_H;
      const A = projectPoint(H, u0, v0);
      const B = projectPoint(H, u1, v0);
      const C = projectPoint(H, u0, v1);
      const D = projectPoint(H, u1, v1);
      drawTexturedTriangle(ctx, pc, A.x, A.y, B.x, B.y, C.x, C.y, u0, v0, u1, v0, u0, v1);
      drawTexturedTriangle(ctx, pc, D.x, D.y, B.x, B.y, C.x, C.y, u1, v1, u1, v0, u0, v1);
    }
  }
  ctx.restore();

  // Match room lighting: the photo's own shading, multiplied over the wall.
  if (layer.shade && layer.adjust.lighting > 0) {
    const lc = document.createElement("canvas");
    lc.width = baseW;
    lc.height = baseH;
    const lctx = lc.getContext("2d");
    if (lctx) {
      lctx.drawImage(layer.shade, 0, 0, baseW, baseH);
      lctx.globalCompositeOperation = "destination-in";
      lctx.beginPath();
      tracePolygon(lctx, [pts[0], pts[1], pts[3], pts[2]]);
      lctx.fill();
      lctx.globalCompositeOperation = "destination-out";
      for (const c of layer.cutouts) {
        lctx.beginPath();
        tracePolygon(lctx, c.pts.map((p) => ({ x: p.x * baseW, y: p.y * baseH })));
        lctx.fill();
      }
      ctx.save();
      ctx.globalAlpha = layer.adjust.lighting;
      ctx.globalCompositeOperation = "multiply";
      ctx.drawImage(lc, 0, 0);
      ctx.restore();
    }
  }
}

/** Compose the editor's scene (every wall) into a PNG blob. */
export async function composeSceneSnapshot(opts: {
  backdrop: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;
  walls: SceneWallLayer[];
  overlays?: { img: HTMLImageElement; blend: "source-over" | "multiply" }[];
  /** Longest side of the PNG, px (keeps saved looks under the upload cap). */
  maxSide?: number;
}): Promise<Blob | null> {
  const { backdrop, walls, overlays = [], maxSide = 2400 } = opts;
  const srcW =
    backdrop instanceof HTMLVideoElement ? backdrop.videoWidth : backdrop instanceof HTMLImageElement ? backdrop.naturalWidth : backdrop.width;
  const srcH =
    backdrop instanceof HTMLVideoElement ? backdrop.videoHeight : backdrop instanceof HTMLImageElement ? backdrop.naturalHeight : backdrop.height;
  if (!srcW || !srcH) return null;
  const k = Math.min(1, maxSide / Math.max(srcW, srcH));
  const baseW = Math.round(srcW * k);
  const baseH = Math.round(srcH * k);
  const cv = document.createElement("canvas");
  cv.width = baseW;
  cv.height = baseH;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(backdrop, 0, 0, baseW, baseH);
  for (const w of walls) drawWallLayer(ctx, baseW, baseH, w);
  for (const o of overlays) {
    if (!o.img.complete || !o.img.naturalWidth) continue;
    ctx.globalCompositeOperation = o.blend;
    ctx.drawImage(o.img, 0, 0, baseW, baseH);
  }
  ctx.globalCompositeOperation = "source-over";
  return new Promise((resolve) => cv.toBlob((b) => resolve(b), "image/png"));
}

/** Load an image for export (CORS-enabled so the canvas stays exportable). */
export function loadExportImage(src: string): Promise<HTMLImageElement> {
  return loadImage(src);
}
