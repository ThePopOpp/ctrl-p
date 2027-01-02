// Layered mockups: products drawn in the online designer (public/designer.html,
// LAYERED_MOCKUPS) from a stack of aligned image layers instead of one blank
// garment photo. Set on the product as products.attributes.layered_mockup and
// sent to the designer by /api/designer/products.
//
//   "aop-tee": the all-over print (sublimation) tee. Art covers the whole shirt,
//   sleeves included, and is trimmed to the shirt on screen; the print file is
//   the shirt's full bounding box. Layers: public/designer/mockups/aop-tee/.

export const LAYERED_MOCKUPS = {
  "aop-tee": {
    /** Print area (in) = the shirt's bounding box on the mockup, at a size-L scale. */
    printArea: { width: 25.5, height: 29 },
    /** The mockup's frame (px) and the shirt's bounding box in it; mirrors the designer. */
    frame: { w: 1400, h: 1281 },
    shirt: { x0: 137, y0: 63, x1: 1125, y1: 1188 },
  },
} as const;

export type LayeredMockupKey = keyof typeof LAYERED_MOCKUPS;

/** The product's layered mockup key (attributes.layered_mockup), or null when unset or unknown. */
export function layeredMockup(attributes: unknown): LayeredMockupKey | null {
  if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) return null;
  const v = (attributes as Record<string, unknown>).layered_mockup;
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(LAYERED_MOCKUPS, v) ? (v as LayeredMockupKey) : null;
}
