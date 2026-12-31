// Browser only: draws a builder design (builder-design.ts elements) onto a
// canvas for the cart thumbnail, the same way public/designer.html lays the
// layers out (arched text on the designer's parabola, text middles on the
// x-height). T-shirts go on the garment photo when it can be read; otherwise
// on a plain panel in the garment color.

import { xMid, type HomeDesign, type HomeElement, type HomeTextElement } from "@/components/home-v2/builder-design";

/** Designer family → the CSS font-family the page loaded it under (next/font names). */
export type FontMap = Record<string, string>;

export type PreviewOptions = {
  fonts: FontMap;
  /** T-shirt: the garment photo and where the print area sits on it (fractions of the photo width). */
  garment?: { src: string | null; hex: string; aspect: number; box: { left: number; top: number; width: number } };
  /** Longest side of the image, px. */
  size?: number;
};

const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T) => Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const fontCss = (el: HomeTextElement, size: number, fonts: FontMap) => `${el.weight ?? 400} ${size}px ${fonts[el.font] || `"${el.font}", sans-serif`}`;

type Box = { x: number; y: number; w: number; h: number };

function drawText(ctx: CanvasRenderingContext2D, el: HomeTextElement, box: Box, fonts: FontMap) {
  const fs = el.sizer * box.w;
  const sp = (el.tracking ?? 0) * fs;
  const text = el.uppercase ? el.text.toUpperCase() : el.text;
  ctx.font = fontCss(el, fs, fonts);
  ctx.fillStyle = el.color;
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  const x = box.x + el.xr * box.w;
  const y = box.y + el.yr * box.h;
  const lift = xMid(el.font) * fs; // the designer centres text on the x-height
  ctx.save();
  ctx.translate(x, y);
  if (el.rot) ctx.rotate((el.rot * Math.PI) / 180);
  if (el.arch) {
    // The designer's arc: a quadratic from (-h, 0) to (h, 0), control point (0, ∓bend).
    const chars = text.replace(/\n/g, " ");
    const n = chars.length;
    const wf = (el.weight ?? 400) >= 700 ? 0.68 : 0.58;
    const measured = Math.max(fs * 3, n * (fs * wf + sp));
    const content = el.archW ? el.archW * box.w : measured;
    const h = Math.max(fs * 2, n * fs * 0.32, (content / 2) * 0.9);
    const ctrl = (el.arch === "over" ? -1 : 1) * (el.bend ?? 1) * fs;
    const pts: [number, number][] = [];
    for (let i = 0; i <= 160; i++) {
      const t = i / 160;
      pts.push([h * (2 * t - 1), 2 * t * (1 - t) * ctrl]);
    }
    const lens = [0];
    for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = lens[lens.length - 1];
    const adv = [...chars].map((ch) => ctx.measureText(ch).width + sp);
    let s = (total - adv.reduce((a, b) => a + b, 0) + sp) / 2;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    [...chars].forEach((ch, i) => {
      const at = s + (adv[i] - sp) / 2;
      s += adv[i];
      if (at < 0 || at > total) return;
      let k = 1;
      while (k < lens.length - 1 && lens[k] < at) k++;
      const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
      const f = (at - lens[k - 1]) / (lens[k] - lens[k - 1] || 1);
      ctx.save();
      ctx.translate(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
      ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
      ctx.fillText(ch, 0, lift);
      ctx.restore();
    });
  } else {
    if ("letterSpacing" in c) c.letterSpacing = `${sp}px`;
    ctx.textAlign = el.align === "left" ? "left" : el.align === "right" ? "right" : "center";
    ctx.textBaseline = "alphabetic";
    text.split("\n").forEach((line, i) => ctx.fillText(line, 0, lift + i * fs * (el.lineHeight ?? 1.2)));
    if ("letterSpacing" in c) c.letterSpacing = "0px";
  }
  ctx.restore();
}

function drawElement(ctx: CanvasRenderingContext2D, el: HomeElement, box: Box, fonts: FontMap) {
  if (el.type === "text") return drawText(ctx, el, box, fonts);
  const w = el.wr * box.w, h = el.hr * box.h;
  const left = box.x + el.xr * box.w - w / 2, top = box.y + el.yr * box.h - h / 2;
  ctx.save();
  ctx.fillStyle = el.color;
  if (el.type === "rect") ctx.fillRect(left, top, w, h);
  else {
    ctx.globalAlpha = el.opacity ?? 1;
    ctx.translate(left, top);
    ctx.scale(w / 100, h / 100);
    ctx.fill(new Path2D(el.d), el.evenodd ? "evenodd" : "nonzero");
  }
  ctx.restore();
}

/** A JPEG data URL of the design (on the garment for T-shirts), or null when the browser can't draw it. */
export async function renderBuilderPreview(design: HomeDesign, opts: PreviewOptions): Promise<string | null> {
  if (typeof document === "undefined") return null;
  const size = opts.size ?? 360;
  const texts = design.elements.filter((e): e is HomeTextElement => e.type === "text");
  if (document.fonts?.load) {
    await withTimeout(Promise.all(texts.map((t) => document.fonts.load(fontCss(t, 40, opts.fonts), t.text).catch(() => []))), 2500, []);
  }
  const g = opts.garment;
  const photo = g?.src ? await withTimeout(loadImage(g.src), 4000, null) : null;

  const draw = (withPhoto: boolean) => {
    const canvas = document.createElement("canvas");
    let W: number, H: number, box: Box;
    const onPhoto = !!(g && withPhoto && photo);
    if (g && onPhoto) {
      W = size;
      H = Math.round(size / g.aspect);
      const bw = g.box.width * W;
      box = { x: g.box.left * W, y: g.box.top * H, w: bw, h: bw / design.ar };
    } else if (g) {
      // No photo: the print on a panel of the garment color.
      W = size;
      const bw = W * 0.8;
      H = Math.round(bw / design.ar / 0.8);
      box = { x: W * 0.1, y: H * 0.1, w: bw, h: bw / design.ar };
    } else {
      [W, H] = design.ar >= 1 ? [size, Math.round(size / design.ar)] : [Math.round(size * design.ar), size];
      box = { x: 0, y: 0, w: W, h: H };
    }
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = g && !onPhoto ? g.hex : "#ffffff";
    ctx.fillRect(0, 0, W, H);
    if (onPhoto && photo) ctx.drawImage(photo, 0, 0, W, H);
    for (const el of design.elements) drawElement(ctx, el, box, opts.fonts);
    return canvas.toDataURL("image/jpeg", 0.85);
  };

  try {
    return draw(true);
  } catch {
    // A photo served without CORS taints the canvas: draw without it.
    try { return draw(false); } catch { return null; }
  }
}
