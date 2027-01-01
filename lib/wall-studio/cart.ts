// ─── Wall Studio cart lines (pure) ───────────────────────────────────────────
//
// One line per wall: a design sized W × H ft, priced exactly as checkout
// re-prices it (app/api/checkout/order: billedSqft(w, h) × price_per_sqft,
// quantity 1). Each size gets its own line id so two walls with the same design
// are two lines, and adding the same wall again replaces its line.

import type { CartItem } from "@/lib/cart/cart-context";
import { billedSqft } from "@/lib/wall-studio/pricing";
import { tileSrc } from "@/lib/wall-studio/tiles";
import type { PricingRules, WsProduct } from "@/lib/wall-studio/types";

export function cleanFeet(v: number): number {
  return Number.isFinite(v) && v > 0 ? Math.min(250, Math.round(v * 10) / 10) : 1;
}

export function wallCartLine(product: WsProduct, wFt: number, hFt: number, rules: PricingRules): Omit<CartItem, "quantity"> & { quantity: number } {
  const w = cleanFeet(wFt);
  const h = cleanFeet(hFt);
  const sqft = billedSqft(w, h, rules);
  const materials = Number((sqft * product.price_per_sqft).toFixed(2));
  return {
    product_id: product.id,
    line_id: `ws:${product.id}:${w}x${h}`,
    name: `${product.name} — ${w}′ × ${h}′`,
    sku: `WS-${product.slug.toUpperCase()}`,
    unit_price: materials,
    quantity: 1,
    lock_quantity: true,
    image: tileSrc(product) || null,
    wallStudio: { kind: "wall_design", wsProductId: product.id, category: product.category, w, h, sqft },
  };
}
