// ─── Wall Studio cart lines (pure) ───────────────────────────────────────────
//
// One line per wall: a design sized W × H ft, priced exactly as checkout
// re-prices it (app/api/checkout/order: billedSqft(w, h) × price_per_sqft,
// quantity 1). Each size gets its own line id so two walls with the same design
// are two lines, and adding the same wall again replaces its line.

import type { CartItem } from "@/lib/cart/cart-context";
import { billedSqft } from "@/lib/wall-studio/pricing";
import { colorMatchSvg, isColorMatchSlug, normalizeHex, paintedLineName } from "@/lib/wall-studio/color-match";
import { tileDataUri, tileSrc } from "@/lib/wall-studio/tiles";
import type { PricingRules, WsProduct } from "@/lib/wall-studio/types";

export function cleanFeet(v: number): number {
  return Number.isFinite(v) && v > 0 ? Math.min(250, Math.round(v * 10) / 10) : 1;
}

/**
 * `paint`: a custom colour for a color-match design (ignored for others). It
 * names the line, redraws its picture, and travels to the order's options.
 */
export function wallCartLine(
  product: WsProduct,
  wFt: number,
  hFt: number,
  rules: PricingRules,
  paint?: string | null,
): Omit<CartItem, "quantity"> & { quantity: number } {
  const w = cleanFeet(wFt);
  const h = cleanFeet(hFt);
  const sqft = billedSqft(w, h, rules);
  const materials = Number((sqft * product.price_per_sqft).toFixed(2));
  const color = isColorMatchSlug(product.slug) ? normalizeHex(paint) : null;
  return {
    product_id: product.id,
    line_id: `ws:${product.id}:${w}x${h}${color ? `:${color.slice(1)}` : ""}`,
    name: color ? paintedLineName(product.name, color, w, h) : `${product.name} — ${w}′ × ${h}′`,
    sku: `WS-${product.slug.toUpperCase()}`,
    unit_price: materials,
    quantity: 1,
    lock_quantity: true,
    image: color ? tileDataUri(colorMatchSvg(color)) : tileSrc(product) || null,
    wallStudio: { kind: "wall_design", wsProductId: product.id, category: product.category, w, h, sqft, ...(color ? { paint: color } : {}) },
  };
}
