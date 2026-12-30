// Server-only: load a product's showcase (brand + style + headline) and turn it
// into photo art direction. Used by the admin generate-photo and showcase routes.

import type { SupabaseClient } from "@supabase/supabase-js";

import { productKind } from "@/lib/ai/design-prompts";
import { productLabel, showcaseArt, type BrandKit, type DesignStyle, type ShowcaseArt } from "@/lib/design/showcase";

export const BRAND_COLUMNS = "id, slug, name, tagline, industry, description, palette, fonts, phone, website, address, logo_url, logo_dark_url, accent_family, styles, kinds, samples, sort, active";
export const STYLE_COLUMNS = "id, slug, name, look, uses, kinds, palette, type_direction, prompt_recipe, fields, artwork_only, preview_url, sort, active";

export type ShowcaseRow = {
  product_id: string;
  brand_kit_id: string | null;
  style_id: string | null;
  headline: string | null;
  subline: string | null;
  source: "planner" | "staff";
  image_url: string | null;
  generated_at: string | null;
  updated_at: string;
};

export type LoadedShowcase = { row: ShowcaseRow; brand: BrandKit | null; style: DesignStyle | null };

export async function loadShowcase(db: SupabaseClient, productId: string): Promise<LoadedShowcase | null> {
  const row = await db.from("product_showcase").select("*").eq("product_id", productId).maybeSingle();
  if (row.error) throw new Error(row.error.message);
  if (!row.data) return null;
  const r = row.data as ShowcaseRow;
  const [brand, style] = await Promise.all([
    r.brand_kit_id ? db.from("brand_kits").select(BRAND_COLUMNS).eq("id", r.brand_kit_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    r.style_id ? db.from("design_styles").select(STYLE_COLUMNS).eq("id", r.style_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  return { row: r, brand: (brand.data as BrandKit | null) ?? null, style: (style.data as DesignStyle | null) ?? null };
}

/** Art direction for the product's photo, plus the logo to attach (light logo for light designs). */
export function showcasePhotoArt(
  loaded: LoadedShowcase,
  product: { name: string; category: string | null },
): { art: ShowcaseArt; logoUrl: string | null } | null {
  if (!loaded.style) return null;
  const kind = productKind({ category: product.category, productName: product.name });
  const art = showcaseArt({ brand: loaded.brand, style: loaded.style, productLabel: productLabel(product.name), kind, headline: loaded.row.headline, sub: loaded.row.subline });
  const logoUrl = loaded.brand && !loaded.style.artwork_only ? loaded.brand.logo_url ?? loaded.brand.logo_dark_url ?? null : null;
  return { art, logoUrl };
}
