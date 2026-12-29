/**
 * Legacy quantity packs (business cards and other flat "print" products priced
 * from product_options in the quantity group): the pack total is
 * base_price + cost_delta / 0.34, rounded to 5 cents. Server-only inputs
 * (cost_delta is a cost); the browser only ever receives the resulting total.
 * Used by /api/products/options and the checkout route, so they always agree.
 */
export function legacyPackTotal(basePrice: number, costDelta: number) {
  return Number((Math.round((basePrice + costDelta / 0.34) / 0.05) * 0.05).toFixed(2));
}
