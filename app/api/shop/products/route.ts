import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { loadPublicCards, loadPublicCategories, publicDb } from "@/lib/products/queries";
import { loadPublicProducts } from "@/lib/products/slot-resolver";

export const dynamic = "force-dynamic";

// GET /api/shop/products — PUBLIC. Retail only, live only.
//
// One catalog: live `products` (shaped by publicCardFromProduct, which has no
// cost, markup or vendor field) followed by any published legacy cards. Cards
// still go through the publishable key, so card RLS and the column-level
// GRANTs apply to them; see lib/products/shape.test.ts and
// lib/products/product-placements.test.ts for the no-leak assertions.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const filters = {
    categorySlug: url.searchParams.get("category") ?? undefined,
    search: url.searchParams.get("search") ?? undefined,
    limit: Number(url.searchParams.get("limit") ?? 48),
    offset: Number(url.searchParams.get("offset") ?? 0),
  };

  try {
    const db = publicDb();
    const [products, cards, categories] = await Promise.all([
      loadPublicProducts(filters),
      loadPublicCards(db, filters).catch(() => []),
      loadPublicCategories(db),
    ]);

    const seen = new Set(products.map((p) => p.slug).filter(Boolean));
    return NextResponse.json({ products: [...products, ...cards.filter((c) => !c.slug || !seen.has(c.slug))], categories });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not load products.", 500);
  }
}
