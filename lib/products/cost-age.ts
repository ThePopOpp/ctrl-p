// Cost age: how many days since a product's wholesale cost was last refreshed.
// The retired Product Cards screen showed this per card; for `products` the
// source is the newest product_vendor_prices.imported_at (every vendor import
// and extension capture writes those lines), falling back to the newest
// product_price_history entry for flat-priced products with no vendor lines.
//
// Pure: the admin route gathers the timestamps, the UI calls costAgeDays.

import { COST_STALE_AFTER_DAYS } from "@/lib/products/types";

export { COST_STALE_AFTER_DAYS };

const DAY_MS = 24 * 60 * 60 * 1000;

export type CostAgeSource = {
  /** Newest vendor price line imported_at (or the precomputed latest cost date). */
  latest_cost_at?: string | null;
  /** Raw vendor price lines, if the caller has them. */
  vendor_prices?: Array<{ imported_at?: string | null }> | null;
  /** Fallback: price history timestamps. */
  price_history?: Array<{ created_at?: string | null }> | null;
};

const toTime = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : null;
};

/** The newest cost timestamp (ISO), or null when the product has no recorded cost. */
export function latestCostAt(product: CostAgeSource): string | null {
  const fromVendor = [toTime(product.latest_cost_at), ...(product.vendor_prices ?? []).map((v) => toTime(v.imported_at))].filter((t): t is number => t !== null);
  const times = fromVendor.length ? fromVendor : (product.price_history ?? []).map((h) => toTime(h.created_at)).filter((t): t is number => t !== null);
  return times.length ? new Date(Math.max(...times)).toISOString() : null;
}

/** Whole days since the latest cost (0 = today), or null when unknown. Never negative. */
export function costAgeDays(product: CostAgeSource, now: Date = new Date()): number | null {
  const latest = toTime(latestCostAt(product));
  if (latest === null) return null;
  return Math.max(0, Math.floor((now.getTime() - latest) / DAY_MS));
}

export function isCostStale(days: number | null, staleAfter = COST_STALE_AFTER_DAYS): boolean {
  return days !== null && days > staleAfter;
}

/** "today", "3d", "5w", "4mo", "2y". */
export function formatCostAge(days: number | null): string {
  if (days === null) return "—";
  if (days === 0) return "today";
  if (days < 14) return `${days}d`;
  if (days < 60) return `${Math.floor(days / 7)}w`;
  if (days < 730) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}
