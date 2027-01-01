"use client";

// Browser-only image helpers for the editor: decode a photo, downscale it,
// make thumbnails and small JPEGs for the AI tools.

export function loadImage(src: string, cors = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed to load"));
    img.src = src;
  });
}

export async function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    if (img.decode) await img.decode().catch(() => undefined);
    return img;
  } finally {
    // Safe once decoded: the element keeps its pixels.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

type Source = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;

export function sourceSize(src: Source): { w: number; h: number } {
  if (src instanceof HTMLVideoElement) return { w: src.videoWidth, h: src.videoHeight };
  if (src instanceof HTMLImageElement) return { w: src.naturalWidth, h: src.naturalHeight };
  return { w: src.width, h: src.height };
}

/** Draw `layers` (first one sets the size) into a canvas no bigger than `maxSide`. */
export function drawScaled(layers: Source[], maxSide: number): HTMLCanvasElement | null {
  const first = layers[0];
  if (!first) return null;
  const { w, h } = sourceSize(first);
  if (!w || !h) return null;
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  for (const layer of layers) {
    if (layer instanceof HTMLImageElement && (!layer.complete || !layer.naturalWidth)) continue;
    ctx.drawImage(layer, 0, 0, c.width, c.height);
  }
  return c;
}

export function canvasToBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => c.toBlob((b) => resolve(b), type, quality));
}

/** A photo as a JPEG no bigger than `maxSide`, plus a small thumbnail. */
export async function preparePhoto(img: HTMLImageElement, maxSide = 2400): Promise<{ blob: Blob; width: number; height: number; thumb: string } | null> {
  const c = drawScaled([img], maxSide);
  if (!c) return null;
  const blob = await canvasToBlob(c, "image/jpeg", 0.88);
  if (!blob) return null;
  const t = drawScaled([c], 240);
  return { blob, width: c.width, height: c.height, thumb: t ? t.toDataURL("image/jpeg", 0.7) : "" };
}

/** A contain-fit box of `aspect` inside w × h. */
export function containSize(aspect: number, w: number, h: number): { w: number; h: number } {
  if (!(aspect > 0) || w <= 0 || h <= 0) return { w: Math.max(0, w), h: Math.max(0, h) };
  return w / h > aspect ? { w: h * aspect, h } : { w, h: w / aspect };
}
