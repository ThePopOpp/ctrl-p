// Where the front print area sits on our blank apparel photos (garment colors'
// image / images, lib/products/garment-colors.ts). Every photo in a family is
// framed the same (trimmed to the family's alpha bounds), so one frame fits all
// its colors. Measured on the uploaded photos (artwork/products/apparel/…):
//
//   w, h    photo size in px
//   ppi     photo px per real inch (tee: the body is ~21" across under the
//           arms; caps: the front panels are ~7" seam to seam at the bill;
//           beanie: the cuff is ~8" across)
//   cx, cy  center of the front print area in photo px (tee: top of a 12×14
//           area ~3" under the collar; caps: centered on the front panels,
//           just above the bill; beanie: centered on the cuff)
//
// public/designer.html APPAREL_PHOTO_FRAMES / genPhotoFrame / genStyleFrontArea mirror this file.

export type PhotoFrame = { w: number; h: number; ppi: number; cx: number; cy: number };

export const APPAREL_PHOTO_FRAMES = {
  tee: { w: 1200, h: 1373, ppi: 30.5, cx: 598, cy: 494 },
  "flat-bill": { w: 1000, h: 850, ppi: 113, cx: 500, cy: 455 },
  "dad-hat": { w: 1000, h: 966, ppi: 118, cx: 500, cy: 478 },
  trucker: { w: 1000, h: 959, ppi: 113, cx: 500, cy: 470 },
  beanie: { w: 1000, h: 1114, ppi: 115, cx: 498, cy: 864 },
} satisfies Record<string, PhotoFrame>;

export type ApparelKind = "hat" | "garment";

/** The photo frame for a garment / hat style (hats default to the flat bill framing). */
export function photoFrame(kind: ApparelKind | null | undefined, style: string | null | undefined): PhotoFrame | null {
  if (!kind) return null;
  if (kind === "garment") return APPAREL_PHOTO_FRAMES.tee;
  const s = String(style ?? "");
  if (/beanie/i.test(s)) return APPAREL_PHOTO_FRAMES.beanie;
  if (/dad|unstructured/i.test(s)) return APPAREL_PHOTO_FRAMES["dad-hat"];
  if (/trucker|mesh/i.test(s)) return APPAREL_PHOTO_FRAMES.trucker;
  return APPAREL_PHOTO_FRAMES["flat-bill"];
}

/** A style whose front decoration area differs from the product's (beanie: the front cuff). */
export function styleFrontArea(kind: ApparelKind | null | undefined, style: string | null | undefined): { w: number; h: number; label: string } | null {
  if (kind === "hat" && /beanie/i.test(String(style ?? ""))) return { w: 4.5, h: 2, label: "Front cuff" };
  return null;
}

/** The print area (w × h inches) on the photo, as fractions of the photo's width and height. */
export function printRectOnPhoto(frame: PhotoFrame, w: number, h: number): { left: number; top: number; width: number; height: number } {
  const pw = w * frame.ppi, ph = h * frame.ppi;
  return { left: (frame.cx - pw / 2) / frame.w, top: (frame.cy - ph / 2) / frame.h, width: pw / frame.w, height: ph / frame.h };
}
