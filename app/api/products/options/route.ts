import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";
import { legacyPackTotal } from "@/lib/pricing/legacy-packs";

// Public: a product's legacy options (e.g. business-card quantity packs).
// cost_delta is a cost, so it never leaves the server: each option carries the
// retail pack_total checkout charges instead.
export async function GET(request: Request) {
  const config = getServerSupabaseConfig();
  if (config.error) return config.error;

  const db = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const url = new URL(request.url);
  const productId = url.searchParams.get("product_id");
  const group = url.searchParams.get("group");

  if (!productId) return jsonError("product_id is required.", 400);

  const productResult = await db.from("products").select("base_price").eq("id", productId).eq("active", true).maybeSingle();
  if (productResult.error) return jsonError(productResult.error.message, 400);
  if (!productResult.data) return jsonError("Product not found.", 404);
  const basePrice = Number(productResult.data.base_price) || 0;

  let query = db
    .from("product_options")
    .select("id, option_group, option_key, label, cost_delta, sort_order")
    .eq("product_id", productId)
    .eq("active", true)
    .order("sort_order", { ascending: true });

  if (group) query = query.eq("option_group", group);

  const result = await query;
  if (result.error) return jsonError(result.error.message, 400);

  const options = (result.data ?? []).map(({ cost_delta, ...option }) => ({
    ...option,
    pack_total: legacyPackTotal(basePrice, Number(cost_delta) || 0),
  }));

  return NextResponse.json({ options });
}
