import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { loadPublicCardBySlug, publicDb } from "@/lib/products/queries";
import { loadPublicProductBySlug, resolveSlotPlacements } from "@/lib/products/slot-resolver";

export const dynamic = "force-dynamic";

// GET /api/shop/products/:slug — PUBLIC product detail, plus the related and
// upsell slots for that product resolved in the same round trip. A published
// legacy card wins (same rule as /shop/[slug]); otherwise the live product.
// Retail only: the product shape carries no cost, markup or vendor field.
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  try {
    const card = await loadPublicCardBySlug(publicDb(), slug).catch(() => null);
    const product = card ?? (await loadPublicProductBySlug(slug));
    if (!product) return jsonError("Product not found.", 404);

    const [related, upsell] = await Promise.all([
      resolveSlotPlacements("product_related", product.id),
      resolveSlotPlacements("product_upsell", product.id),
    ]);

    return NextResponse.json({ product, source: card ? "card" : "product", related, upsell });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not load product.", 500);
  }
}
