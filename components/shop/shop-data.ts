// Server-only: the shop listing's products, read once per minute and handed to
// the client listing as props, so /shop and /shop/category/<key> render their
// grid on the server and moving between categories needs no client refetch.
//
// Same rows as the public /api/products route (active, not deleted), trimmed to
// what the listing uses. Never select base_cost: this data goes to the browser.

import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig } from "@/lib/admin/server-auth";
import { isQuoteOnly } from "@/lib/products/quote-only";
import { extractMaterials, type ShopProduct } from "@/components/shop/shop-filters";
import { productPhoto } from "@/components/shop/shop-ranking";

const COLUMNS =
  "id, sku, slug, name, category, tagline, image_url, photo_gallery, base_price, sale_price, sale_pct, sale_starts_at, sale_ends_at, pricing_method, featured, stock_status, materials, customizer_enabled, attributes";

type Row = ShopProduct & { photo_gallery?: unknown };

const cachedProducts = unstable_cache(
  async (): Promise<ShopProduct[]> => {
    const config = getServerSupabaseConfig();
    if (config.error) throw new Error("Supabase is not configured.");
    const db = createClient(config.supabaseUrl, config.serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await db
      .from("products")
      .select(COLUMNS)
      .eq("active", true)
      .is("deleted_at", null)
      .order("featured", { ascending: false })
      .order("name", { ascending: true })
      .limit(1000);
    if (error) throw new Error(error.message);
    return ((data ?? []) as Row[]).map((p) => ({
      ...p,
      // One photo is all a card needs; the full gallery stays on the product page.
      image_url: productPhoto(p),
      photo_gallery: null,
      // Only the material names the Material filter knows, and the quote-only flag.
      materials: extractMaterials(p),
      attributes: isQuoteOnly(p.attributes) ? { quote_only: true } : null,
    }));
  },
  ["shop-listing-products-v1"],
  { revalidate: 60, tags: ["products"] },
);

/** The shop's products, or null when they could not be loaded. */
export async function loadShopProducts(): Promise<ShopProduct[] | null> {
  try {
    return await cachedProducts();
  } catch {
    return null;
  }
}
