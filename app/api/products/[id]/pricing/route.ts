import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";
import { fromPrice } from "@/lib/pricing/product-price";
import { loadRetailMatrix } from "@/lib/products/pricing-server";

// Public: the retail price matrix for a product (id or slug). Never includes
// vendor cost — that stays in product_vendor_prices behind the service role.
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const config = getServerSupabaseConfig();
  if (config.error) return config.error;
  const { id } = await context.params;
  const db = createClient(config.supabaseUrl, config.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

  try {
    const matrix = await loadRetailMatrix(db, id);
    if (!matrix) return jsonError("Product not found.", 404);
    return NextResponse.json({ pricing: matrix, from_price: fromPrice(matrix) }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Could not load pricing.", 500);
  }
}
