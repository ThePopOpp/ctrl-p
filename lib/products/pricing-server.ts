// Server-only: load a product's vendor cost rows and turn them into the retail
// matrix (lib/pricing/product-price.ts). Uses a service-role client, so never
// return VendorPriceRow data to a browser — only RetailMatrix.

import type { SupabaseClient } from "@supabase/supabase-js";

import { buildRetailMatrix, costMatrix, type PricingProduct, type RetailMatrix, type VendorPriceRow } from "@/lib/pricing/product-price";

export const PRICING_PRODUCT_COLUMNS =
  "id, pricing_method, markup_pct, rounding_rule, base_price, sale_price, sale_pct, sale_starts_at, sale_ends_at";

const VENDOR_PRICE_COLUMNS =
  "id, product_id, stock, colorspec, other_specs, pricing_method, fixed_size_label, width_min, width_max, height_min, height_max, size_step, qty_from, qty_to, rate_sq_in, min_each, price_each, run_qty, run_total, max_qty, turnaround, addons, sort_order";

/** Vendor cost rows for many products at once, grouped by product id. */
export async function loadVendorRows(db: SupabaseClient, productIds: string[]): Promise<Map<string, VendorPriceRow[]>> {
  const out = new Map<string, VendorPriceRow[]>();
  if (!productIds.length) return out;
  // Run-size products can have hundreds of rows; page through.
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db
      .from("product_vendor_prices")
      .select(VENDOR_PRICE_COLUMNS)
      .in("product_id", productIds)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true }) // unique tiebreaker: OFFSET paging needs a total order
      .range(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as VendorPriceRow[]) {
      const list = out.get(row.product_id) ?? [];
      list.push(row);
      out.set(row.product_id, list);
    }
    if (!data || data.length < pageSize) break;
  }
  return out;
}

/** Retail (and cost) matrices for a set of products. */
export async function loadPricing(
  db: SupabaseClient,
  products: PricingProduct[],
): Promise<Map<string, { retail: RetailMatrix; cost: RetailMatrix }>> {
  const rows = await loadVendorRows(db, products.map((p) => p.id));
  const out = new Map<string, { retail: RetailMatrix; cost: RetailMatrix }>();
  for (const p of products) {
    const r = rows.get(p.id) ?? [];
    out.set(p.id, { retail: buildRetailMatrix(r, p), cost: costMatrix(r, p) });
  }
  return out;
}

/** The retail matrix for one product id or slug, or null when not found/not live. */
export async function loadRetailMatrix(db: SupabaseClient, idOrSlug: string, opts: { includeInactive?: boolean } = {}) {
  const isUuid = /^[0-9a-f-]{36}$/i.test(idOrSlug);
  let query = db.from("products").select(PRICING_PRODUCT_COLUMNS).eq(isUuid ? "id" : "slug", idOrSlug).is("deleted_at", null);
  if (!opts.includeInactive) query = query.eq("active", true);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const product = data as PricingProduct;
  const rows = (await loadVendorRows(db, [product.id])).get(product.id) ?? [];
  return buildRetailMatrix(rows, product);
}
