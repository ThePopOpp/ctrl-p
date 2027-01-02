import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";
import { normalizeConstraints, normalizeSurfaces } from "@/lib/designer/designer-products";
import { fromPrice, type PricingProduct } from "@/lib/pricing/product-price";
import { garmentColors } from "@/lib/products/garment-colors";
import { layeredMockup } from "@/lib/products/layered-mockups";
import { loadPricing, PRICING_PRODUCT_COLUMNS } from "@/lib/products/pricing-server";

// Public: every live product the online designer (public/designer.html) can
// customize, with its print surfaces in inches and its RETAIL price matrix.
// Vendor cost never leaves the server: only loadPricing's `retail` is sent.

const COLUMNS = `${PRICING_PRODUCT_COLUMNS}, slug, sku, name, category, sort_order, designer_key, designer_surfaces, designer_constraints, image_url, mockup_base_image_url, attributes`;

type Row = PricingProduct & {
  slug: string;
  sku: string;
  name: string;
  category: string | null;
  sort_order: number | null;
  designer_key: string | null;
  designer_surfaces: unknown;
  designer_constraints: unknown;
  image_url: string | null;
  mockup_base_image_url: string | null;
  attributes: unknown;
};

export async function GET() {
  const config = getServerSupabaseConfig();
  if (config.error) return config.error;
  const db = createClient(config.supabaseUrl, config.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

  try {
    const { data, error } = await db
      .from("products")
      .select(COLUMNS)
      .eq("active", true)
      .eq("customizer_enabled", true)
      .is("deleted_at", null)
      .order("category", { ascending: true })
      .order("sort_order", { ascending: true, nullsFirst: false })
      .order("name", { ascending: true });
    if (error) throw new Error(error.message);

    const rows = (data ?? []) as unknown as Row[];
    const pricing = await loadPricing(db, rows);

    const products = rows.map((p) => {
      const retail = pricing.get(p.id)?.retail ?? null;
      const surfaces = normalizeSurfaces(p.designer_surfaces);
      return {
        id: p.id,
        slug: p.slug,
        sku: p.sku,
        name: p.name,
        category: p.category,
        designer_key: p.designer_key,
        surfaces,
        constraints: normalizeConstraints(p.designer_constraints, surfaces),
        image_url: p.image_url,
        mockup_base_image_url: p.mockup_base_image_url,
        // Apparel: shirt / hat colors (products.attributes.garment_colors).
        garment_colors: garmentColors(p.attributes),
        // A layered mockup (all-over print tee): the designer draws it from its layer set.
        layered_mockup: layeredMockup(p.attributes),
        pricing: retail,
        from_price: retail ? fromPrice(retail) : null,
      };
    });

    return NextResponse.json({ products }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Could not load designer products.", 500);
  }
}
