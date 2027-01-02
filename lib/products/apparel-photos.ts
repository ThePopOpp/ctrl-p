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
  // Long Sleeve Tee photos share the tee's collar, hem, scale and print center;
  // the canvas is taller so the cuffs (which hang below the hem) aren't cut off.
  "long-sleeve-tee": { w: 1200, h: 1442, ppi: 30.5, cx: 598, cy: 494 },
  "flat-bill": { w: 1000, h: 850, ppi: 113, cx: 500, cy: 455 },
  "dad-hat": { w: 1000, h: 966, ppi: 118, cx: 500, cy: 478 },
  trucker: { w: 1000, h: 959, ppi: 113, cx: 500, cy: 470 },
  beanie: { w: 1000, h: 1114, ppi: 115, cx: 498, cy: 864 },
} satisfies Record<string, PhotoFrame>;

export type ApparelKind = "hat" | "garment";

/** The photo frame for a garment / hat style (hats default to the flat bill framing). */
export function photoFrame(kind: ApparelKind | null | undefined, style: string | null | undefined): PhotoFrame | null {
  if (!kind) return null;
  if (kind === "garment") return /long sleeve/i.test(String(style ?? "")) ? APPAREL_PHOTO_FRAMES["long-sleeve-tee"] : APPAREL_PHOTO_FRAMES.tee;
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

/**
 * The print area (w × h inches) on the photo, as fractions of the photo's width
 * and height. dx / dy move its center from the frame's print center, in inches
 * (a left-chest logo, an oversize print that grows down from the same top edge).
 */
export function printRectOnPhoto(frame: PhotoFrame, w: number, h: number, dx = 0, dy = 0): { left: number; top: number; width: number; height: number } {
  const pw = w * frame.ppi, ph = h * frame.ppi;
  const cx = frame.cx + dx * frame.ppi, cy = frame.cy + dy * frame.ppi;
  return { left: (cx - pw / 2) / frame.w, top: (cy - ph / 2) / frame.h, width: pw / frame.w, height: ph / frame.h };
}

// ─── T-shirt print locations ────────────────────────────────────────────────
//
// A tee price line's add-ons can carry a print area ({ location, w, h, spot },
// scripts/seed-apparel-pricing.mjs): the front size, a back print, sleeves, the
// bottom of the shirt… Where each location sits on the shirt, in photo inches
// from the tee frame's print center (cx, cy above; x right, y down, as seen on
// the front photo; back locations on the back of the same silhouette):
//
//   align "top"    y is the TOP edge: bigger prints grow down from it
//   align "below"  y is the gap under the front print (front zone 2 follows the front size)
//   otherwise      (x, y) is the center
//
// Sleeves and the neck label are designed on their own close-up views; their
// x / y mark them on the front photo. public/designer.html TEE_LOCATIONS /
// TEE_CHEST_SPOTS / genTeeLocationCenter mirror this (apparel-photos.test.ts checks).

export type TeeLocationKey = "front" | "front-bottom" | "front-zone-2" | "left-sleeve" | "right-sleeve" | "back-top" | "back" | "back-bottom" | "neck";
export type TeeLocation = { label: string; view: "front" | "back" | "sleeve" | "neck"; x: number; y: number; align?: "top" | "below" };

export const TEE_LOCATIONS: Record<TeeLocationKey, TeeLocation> = {
  "front": { label: "Front", view: "front", x: 0, y: -7, align: "top" },
  "front-bottom": { label: "Front bottom", view: "front", x: 0, y: 22 },
  "front-zone-2": { label: "Front zone 2", view: "front", x: 0, y: 1.5, align: "below" },
  "left-sleeve": { label: "Left sleeve", view: "sleeve", x: 14.2, y: -3.1 },
  "right-sleeve": { label: "Right sleeve", view: "sleeve", x: -14.2, y: -3.1 },
  "back-top": { label: "Back top", view: "back", x: 0, y: -11 },
  "back": { label: "Back", view: "back", x: 0, y: -8, align: "top" },
  "back-bottom": { label: "Back bottom", view: "back", x: 0, y: 22 },
  "neck": { label: "Neck label", view: "neck", x: 0, y: 0 },
};

/** Chest logo spots (centers). The wearer's left chest is on the right of the front photo. */
export const TEE_CHEST_SPOTS: Record<"left-chest" | "right-chest", { x: number; y: number }> = {
  "left-chest": { x: 4, y: -4.5 },
  "right-chest": { x: -4, y: -4.5 },
};

/** A print area as stored on a price add-on. */
export type PrintAreaSpec = { location: string; w: number; h: number; spot?: string | null };

export const isTeeLocation = (k: string): k is TeeLocationKey => Object.prototype.hasOwnProperty.call(TEE_LOCATIONS, k);

/**
 * Center of a print area on the tee, in inches from the frame's print center.
 * `front` is the front print's area (front zone 2 sits under it); default 12×14.
 */
export function teeLocationCenter(area: PrintAreaSpec, front: PrintAreaSpec | null = null): { x: number; y: number } {
  const spot = area.spot && Object.prototype.hasOwnProperty.call(TEE_CHEST_SPOTS, area.spot) ? TEE_CHEST_SPOTS[area.spot as keyof typeof TEE_CHEST_SPOTS] : null;
  if (spot) return { ...spot };
  const loc = isTeeLocation(area.location) ? TEE_LOCATIONS[area.location] : null;
  if (!loc) return { x: 0, y: 0 };
  if (loc.align === "top") return { x: loc.x, y: loc.y + area.h / 2 };
  if (loc.align === "below") {
    const f = front ?? { location: "front", w: 12, h: 14 };
    const fc = teeLocationCenter(f);
    return { x: loc.x, y: fc.y + f.h / 2 + loc.y + area.h / 2 };
  }
  return { x: loc.x, y: loc.y };
}

/** "Left chest", "Back", "Front zone 2": a print area's name. */
export function teeAreaLabel(area: Pick<PrintAreaSpec, "location" | "spot">): string {
  if (area.spot === "left-chest") return "Left chest";
  if (area.spot === "right-chest") return "Right chest";
  return isTeeLocation(area.location) ? TEE_LOCATIONS[area.location].label : area.location;
}

/** Read a price add-on's print area (null when it has none or it's malformed). */
export function readPrintArea(raw: unknown): PrintAreaSpec | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const w = Number(o.w), h = Number(o.h);
  if (typeof o.location !== "string" || !o.location || !(w > 0) || !(h > 0)) return null;
  return { location: o.location, w, h, spot: typeof o.spot === "string" ? o.spot : null };
}
