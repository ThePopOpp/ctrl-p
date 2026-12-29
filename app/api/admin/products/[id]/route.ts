import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { buildRetailMatrix, type PricingProduct, type VendorPriceRow } from "@/lib/pricing/product-price";
import { ADMIN_PRODUCT_COLUMNS } from "@/lib/products/admin-types";

const PRODUCT_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/admin/products/:id — everything the product editor needs in one
// request: the row, its wholesale vendor cost lines (staff only: this is the
// one admin route that returns COST), the latest price history, the retail
// matrix, and the category list for the combobox.
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const verified = await verifyAdminRequest(request, PRODUCT_ROLES);
  if (verified.error) return verified.error;
  const db = verified.adminClient;

  const { id } = await context.params;
  // "new": just the lookups the empty editor needs.
  if (id === "new") return NextResponse.json({ product: null, vendor_prices: [], history: [], retail: null, ...(await lookups(db)), warnings: [] });
  if (!UUID.test(id)) return jsonError("Product not found.", 404);

  const productResult = await db.from("products").select(ADMIN_PRODUCT_COLUMNS).eq("id", id).maybeSingle();
  if (productResult.error) return jsonError(productResult.error.message, 400);
  if (!productResult.data) return jsonError("Product not found.", 404);
  const product = productResult.data as unknown as Record<string, unknown> & PricingProduct;

  const warnings: string[] = [];

  const [vendorResult, historyResult, lists] = await Promise.all([
    loadAllVendorPrices(db, id),
    db.from("product_price_history").select("id, source, old_values, new_values, note, changed_by, created_at").eq("product_id", id).order("created_at", { ascending: false }).limit(20),
    lookups(db),
  ]);

  if (vendorResult.error) warnings.push(`Vendor prices unavailable: ${vendorResult.error.message}`);
  if (historyResult.error) warnings.push(`Price history unavailable: ${historyResult.error.message}`);

  const vendorPrices = (vendorResult.data ?? []) as unknown as VendorPriceRow[];
  const retail = buildRetailMatrix(vendorPrices, product);

  return NextResponse.json({
    product,
    vendor_prices: vendorPrices,
    history: historyResult.data ?? [],
    retail,
    ...lists,
    warnings,
  });
}

/** Categories (the managed list first, then free-text values in use) and product types. */
async function lookups(db: SupabaseClient) {
  const [categoryResult, usedResult] = await Promise.all([
    db.from("product_categories").select("name, slug, active").order("sort_order", { ascending: true }),
    db.from("products").select("category, product_type").is("deleted_at", null).limit(5000),
  ]);
  const categories = new Map<string, string>();
  for (const row of (categoryResult.data ?? []) as { name: string; slug: string; active: boolean }[]) {
    if (row.active !== false) categories.set(row.slug, row.name);
  }
  const productTypes = new Set<string>();
  for (const row of (usedResult.data ?? []) as { category: string | null; product_type: string | null }[]) {
    if (row.category && !categories.has(row.category)) categories.set(row.category, row.category);
    if (row.product_type) productTypes.add(row.product_type);
  }
  return {
    categories: [...categories].map(([value, label]) => ({ value, label })),
    product_types: [...productTypes].sort(),
  };
}

/** Every vendor price row (PostgREST caps a request at 1000 rows; run-size products have more). */
async function loadAllVendorPrices(db: SupabaseClient, productId: string) {
  const data: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await db
      .from("product_vendor_prices")
      .select("*")
      .eq("product_id", productId)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (page.error) return { data: null, error: page.error };
    data.push(...((page.data ?? []) as Record<string, unknown>[]));
    if (!page.data || page.data.length < 1000) break;
  }
  return { data, error: null };
}
