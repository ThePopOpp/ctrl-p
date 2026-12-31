import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import type { PricingProduct } from "@/lib/pricing/product-price";
import { loadPricing, PRICING_PRODUCT_COLUMNS } from "@/lib/products/pricing-server";
import { compareVendors } from "@/lib/products/vendor-compare";

export const dynamic = "force-dynamic";

const PRODUCT_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];
const COLUMNS = `${PRICING_PRODUCT_COLUMNS}, sku, slug, name, category, status, active, vendor, image_url, stock_status, attributes`;

type Row = PricingProduct & {
  sku: string;
  slug: string;
  name: string;
  category: string | null;
  status: string;
  active: boolean;
  vendor: string | null;
  image_url: string | null;
  stock_status: string | null;
  attributes: Record<string, unknown> | null;
};

const brief = (p: Row) => ({
  id: p.id, sku: p.sku, slug: p.slug, name: p.name, category: p.category, status: p.status, vendor: p.vendor,
  image_url: p.image_url, stock_status: p.stock_status, markup_pct: Number(p.markup_pct ?? 0),
});

// GET /api/admin/products/compare
// Every B2Sign product imported beside a product we already sell
// (attributes.compare_with_sku), priced side by side at the sizes and
// quantities both can make. Staff only: includes our costs.
export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request, PRODUCT_ROLES);
  if (verified.error) return verified.error;
  const db = verified.adminClient;

  try {
    const { data: b2, error } = await db
      .from("products")
      .select(COLUMNS)
      .eq("vendor", "b2sign")
      .not("attributes->>compare_with_sku", "is", null)
      .is("deleted_at", null)
      .order("category")
      .order("name");
    if (error) throw new Error(error.message);
    const theirs = (b2 ?? []) as unknown as Row[];
    const skus = [...new Set(theirs.map((p) => String(p.attributes?.compare_with_sku)))];
    const { data: mine, error: oursError } = skus.length
      ? await db.from("products").select(COLUMNS).in("sku", skus).is("deleted_at", null)
      : { data: [], error: null };
    if (oursError) throw new Error(oursError.message);
    const ours = (mine ?? []) as unknown as Row[];
    const bySku = new Map(ours.map((p) => [p.sku, p]));

    const pricing = await loadPricing(db, [...theirs, ...ours]);
    const pairs = theirs.map((b) => {
      const o = bySku.get(String(b.attributes?.compare_with_sku)) ?? null;
      const pb = pricing.get(b.id)!;
      const po = o ? pricing.get(o.id)! : null;
      const unpriced = !pb.retail.lines.length && !(Number(b.base_price) > 0);
      const result = o && po && !unpriced ? compareVendors(po, pb) : { rows: [], avg_diff_pct: null, note: !o ? "The product we sell now wasn't found." : "B2Sign can't price this right now (out of stock)." };
      return { theirs: brief(b), ours: o ? brief(o) : null, ...result };
    });

    return NextResponse.json({ pairs });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Couldn't build the comparison.", 500);
  }
}
