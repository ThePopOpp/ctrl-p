// Server-only: the AI design styles from the database (each linked to a fitting
// product in the designer), used by the homepage, and the strip of showcase
// product photos printed with real client brands, used there and on /templates.

import { createClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig } from "@/lib/admin/server-auth";
import { productKind } from "@/lib/ai/design-prompts";
import { normalizeSurfaces } from "@/lib/designer/designer-products";

export type GalleryStyle = { slug: string; name: string; look: string | null; uses: string | null; kinds: string[]; preview_url: string | null; artwork_only: boolean; href: string | null };
export type GalleryShowcase = { image_url: string; product_name: string; product_slug: string; brand_name: string | null };
export type TemplatesGallery = { styles: GalleryStyle[]; showcase: GalleryShowcase[] };

type ProductRow = { id: string; slug: string; name: string; category: string | null; featured: boolean | null; designer_surfaces: unknown };

/** The first product of each kind that opens in the designer (featured first, then by name). */
export function productsByKind(products: ProductRow[]): Map<string, string> {
  const sorted = [...products].sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || a.name.localeCompare(b.name));
  const out = new Map<string, string>();
  for (const p of sorted) {
    if (!normalizeSurfaces(p.designer_surfaces).length) continue;
    const kind = productKind({ category: p.category, productName: p.name });
    if (kind && !out.has(kind)) out.set(kind, p.slug);
  }
  return out;
}

/** A service-role client for the public gallery pages (null without config). */
export function galleryDb() {
  const config = getServerSupabaseConfig();
  if (config.error) return null;
  return createClient(config.supabaseUrl, config.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
}

export type GalleryDb = NonNullable<ReturnType<typeof galleryDb>>;
export type GalleryProduct = ProductRow;

/** Active products, with the fields the galleries need. */
export async function loadGalleryProducts(db: GalleryDb): Promise<ProductRow[]> {
  const { data } = await db.from("products").select("id, slug, name, category, featured, designer_surfaces").eq("active", true).is("deleted_at", null);
  return (data ?? []) as ProductRow[];
}

/** Showcase strip: up to 8 product photos made for client brands, one per brand where possible, live products only. */
export async function loadShowcaseStrip(db: GalleryDb, productRows: ProductRow[]): Promise<GalleryShowcase[]> {
  const showcase = await db.from("product_showcase").select("product_id, image_url, brand_kit_id, generated_at").not("image_url", "is", null).order("generated_at", { ascending: false }).limit(40);
  const rows = (showcase.data ?? []) as { product_id: string; image_url: string; brand_kit_id: string | null }[];
  const brandIds = [...new Set(rows.map((r) => r.brand_kit_id).filter((id): id is string => !!id))];
  const brands = brandIds.length ? await db.from("brand_kits").select("id, name, active").in("id", brandIds) : { data: [] };
  const brandName = new Map(((brands.data ?? []) as { id: string; name: string; active: boolean }[]).filter((b) => b.active).map((b) => [b.id, b.name]));
  const productById = new Map(productRows.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const strip: GalleryShowcase[] = [];
  for (const pass of [true, false]) {
    for (const r of rows) {
      const p = productById.get(r.product_id);
      if (!p || strip.some((s) => s.product_slug === p.slug)) continue;
      const brand = r.brand_kit_id ? brandName.get(r.brand_kit_id) ?? null : null;
      if (r.brand_kit_id && !brand) continue;
      if (pass && brand && seen.has(brand)) continue;
      if (brand) seen.add(brand);
      strip.push({ image_url: r.image_url, product_name: p.name, product_slug: p.slug, brand_name: brand });
      if (strip.length >= 8) break;
    }
    if (strip.length >= 8) break;
  }
  return strip;
}

export async function loadTemplatesGallery(): Promise<TemplatesGallery> {
  const db = galleryDb();
  if (!db) return { styles: [], showcase: [] };

  const [styles, productRows] = await Promise.all([
    db.from("design_styles").select("slug, name, look, uses, kinds, preview_url, artwork_only, sort").eq("active", true).order("sort").order("name"),
    loadGalleryProducts(db),
  ]);

  const byKind = productsByKind(productRows);
  const gallery: GalleryStyle[] = ((styles.data ?? []) as (Omit<GalleryStyle, "href"> & { sort: number })[]).map((s) => {
    const kinds = s.kinds ?? [];
    const slug = kinds.map((k) => byKind.get(k)).find(Boolean);
    return {
      slug: s.slug,
      name: s.name,
      look: s.look,
      uses: s.uses,
      kinds,
      preview_url: s.preview_url,
      artwork_only: !!s.artwork_only,
      href: slug ? `/designer.html?product=${encodeURIComponent(slug)}&style=${encodeURIComponent(s.slug)}` : null,
    };
  });

  return { styles: gallery, showcase: await loadShowcaseStrip(db, productRows) };
}
