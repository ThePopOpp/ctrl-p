// Server-only: everything the second homepage option (/home-2) shows, from the
// live catalog. Nothing here is invented: product names, photos and "from"
// prices are the shop's own (lib/products/slot-resolver), the price builder
// gets the same retail matrices the product pages use (never cost), Wall
// Studio designs and their per-sq-ft prices come from ws_products, the design
// styles and brand showcase from the /templates gallery, and reviews are the
// shop's published ones. Any piece that fails to load comes back empty and its
// section hides or falls back, so the page still renders.

import { loadHomeCatalog, type HomeCategory, type HomeProduct } from "@/lib/home/home-catalog";
import { loadTemplatesGallery, type GalleryShowcase } from "@/lib/design/templates-gallery";
import { normalizeSurfaces } from "@/lib/designer/designer-products";
import { garmentColors, type GarmentColor } from "@/lib/products/garment-colors";
import { loadRetailMatrix } from "@/lib/products/pricing-server";
import { adminDb } from "@/lib/products/queries";
import { loadPublicProductsById } from "@/lib/products/slot-resolver";
import type { RetailMatrix } from "@/lib/pricing/product-price";
import { loadBusinessReviews } from "@/lib/reviews/public";
import type { PublicReview } from "@/lib/reviews/review-input";
import { loadStudioCatalog } from "@/lib/wall-studio/server";
import { tileDataUri } from "@/lib/wall-studio/tiles";
import type { WsProduct } from "@/lib/wall-studio/types";
import { WALL_SCENE_EXTRAS } from "@/components/home-v2/wall-scene-extras";

export type V2Product = {
  slug: string;
  name: string;
  href: string;
  /** Opens the online designer on this product, when the product has a design surface. */
  designHref: string | null;
  image: string | null;
  /** Retail "from" unit price, or null when the product has none. */
  price: number | null;
};

export type V2Popular = HomeProduct & { designHref: string | null };

/**
 * A design for the wall scene. "studio" designs are live Wall Studio products
 * with their own per-sq-ft price; "sample" ones are the in-code extras
 * (components/home-v2/wall-scene-extras) priced "from" the lowest live price
 * of their kind, or null when there is none.
 */
export type V2WallDesign = {
  slug: string;
  name: string;
  kind: "wallpaper" | "wrap";
  source: "studio" | "sample";
  pricePerSqft: number | null;
  tile: string;
  repeat: boolean;
  /** The pattern tile's own width in px (from the SVG), to scale it on the wall. */
  tileWidth: number | null;
};

export type V2Style = { slug: string; name: string; look: string; image: string; href: string | null };

export type V2Builder = {
  tee: { slug: string; matrix: RetailMatrix; colors: GarmentColor[] } | null;
  sign: { slug: string; matrix: RetailMatrix } | null;
  banner: { slug: string; matrix: RetailMatrix } | null;
};

export type HomeV2Data = {
  categories: HomeCategory[];
  popular: V2Popular[];
  /** Products by slug: hero slides, occasions. */
  products: Record<string, V2Product>;
  builder: V2Builder;
  wall: V2WallDesign[];
  styles: V2Style[];
  showcase: GalleryShowcase[];
  reviews: PublicReview[];
};

/** Hero slideshow, in order (the vehicle-wrap slide is a fixed service slide). */
export const HERO_SLUGS = ["yard-signs", "business-cards", "vinyl-banners", "custom-t-shirts"] as const;

/** "I'm getting ready for…" picks. Merchandising only: names/photos/prices are live. */
export const OCCASIONS: { key: string; label: string; slugs: string[]; cta: { label: string; href: string } }[] = [
  { key: "grand-opening", label: "A grand opening", slugs: ["event-tents", "flags", "vinyl-banners"], cta: { label: "Shop displays & tents", href: "/shop?category=displays" } },
  { key: "open-house", label: "An open house", slugs: ["yard-signs", "a-frame-signs", "real-estate-rider-signs"], cta: { label: "Shop signs", href: "/shop?category=signage" } },
  { key: "trade-show", label: "A trade show", slugs: ["retractable-banner-stands", "tension-fabric-display", "table-runners"], cta: { label: "Shop displays", href: "/shop?category=displays" } },
  { key: "new-crew", label: "A new crew", slugs: ["custom-t-shirts", "custom-hats", "business-cards"], cta: { label: "Shop apparel & merch", href: "/shop?category=custom-merch" } },
  { key: "storefront", label: "A busy storefront", slugs: ["perforated-window-film", "a-frame-signs", "aluminum-composite-signs"], cta: { label: "Shop window graphics", href: "/shop?category=window-graphics" } },
];

const BUILDER_SLUGS = { tee: "custom-t-shirts", sign: "yard-signs", banner: "vinyl-banners" } as const;

/** Swatches per group (wall wraps, wallpaper) in the wall scene: live designs first, then samples. */
const WALL_PER_KIND = 8;

/** The Wall Art tile, which the shared homepage catalog doesn't carry. */
const WALL_ART_TILE = { key: "wall-art", title: "Wall Art", categories: ["wall-art", "canvas"], href: "/shop?category=wall-art", cover: ["wall-art", "canvas-prints"] };

const designerHref = (slug: string) => `/designer.html?product=${encodeURIComponent(slug)}`;

type Row = { id: string; slug: string; category: string | null; status: string | null; designer_surfaces: unknown; attributes: unknown };

async function settle<T>(p: Promise<T>, fallback: T, label: string): Promise<T> {
  try {
    return await p;
  } catch (e) {
    console.error(`Home v2: ${label} failed to load:`, e instanceof Error ? e.message : e);
    return fallback;
  }
}

async function loadProducts(): Promise<{ products: Record<string, V2Product>; designable: Set<string>; wallArt: HomeCategory | null; teeColors: GarmentColor[] }> {
  const db = adminDb();
  const { data, error } = await db
    .from("products")
    .select("id, slug, category, status, designer_surfaces, attributes")
    .eq("active", true)
    .is("deleted_at", null);
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as Row[]).filter((r) => !r.status || r.status === "active");
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const designable = new Set(rows.filter((r) => normalizeSurfaces(r.designer_surfaces).length).map((r) => r.slug));

  const wanted = new Set<string>([...HERO_SLUGS, ...OCCASIONS.flatMap((o) => o.slugs), ...WALL_ART_TILE.cover]);
  const ids = [...wanted].map((s) => bySlug.get(s)?.id).filter((id): id is string => !!id);
  const cards = await loadPublicProductsById(ids, db);

  const products: Record<string, V2Product> = {};
  for (const slug of wanted) {
    const row = bySlug.get(slug);
    const card = row ? cards.get(row.id) : undefined;
    if (!row || !card) continue;
    products[slug] = {
      slug,
      name: card.title,
      href: `/shop/${slug}`,
      designHref: designable.has(slug) ? designerHref(slug) : null,
      image: card.featuredImage?.url ?? null,
      price: card.startingAtRetail ?? card.variants[0]?.unitRetail ?? null,
    };
  }

  const wallArtCount = rows.filter((r) => WALL_ART_TILE.categories.includes(r.category ?? "")).length;
  const wallArtCover = WALL_ART_TILE.cover.map((s) => products[s]).find((p) => p?.image);
  const wallArt: HomeCategory | null = wallArtCount
    ? { key: WALL_ART_TILE.key, title: WALL_ART_TILE.title, desc: `${wallArtCount} product${wallArtCount === 1 ? "" : "s"}`, href: WALL_ART_TILE.href, image: wallArtCover?.image ?? null, count: wallArtCount }
    : null;

  const teeColors = garmentColors(bySlug.get(BUILDER_SLUGS.tee)?.attributes);
  return { products, designable, wallArt, teeColors };
}

async function loadBuilder(teeColors: GarmentColor[]): Promise<V2Builder> {
  const db = adminDb();
  const [tee, sign, banner] = await Promise.all(
    [BUILDER_SLUGS.tee, BUILDER_SLUGS.sign, BUILDER_SLUGS.banner].map((slug) => settle(loadRetailMatrix(db, slug), null, `${slug} pricing`)),
  );
  return {
    tee: tee && tee.lines.length ? { slug: BUILDER_SLUGS.tee, matrix: tee, colors: teeColors } : null,
    sign: sign && sign.lines.length ? { slug: BUILDER_SLUGS.sign, matrix: sign } : null,
    banner: banner && banner.lines.length ? { slug: BUILDER_SLUGS.banner, matrix: banner } : null,
  };
}

/** Three showcase photos of different kinds of product, branded ones first. */
function pickShowcase(items: GalleryShowcase[]): GalleryShowcase[] {
  const family = (slug: string) => slug.replace(/-standard-sizes$/, "").split("-").pop() ?? slug;
  const out: GalleryShowcase[] = [];
  for (const s of [...items].sort((a, b) => Number(!!b.brand_name) - Number(!!a.brand_name))) {
    if (out.some((o) => family(o.product_slug) === family(s.product_slug))) continue;
    out.push(s);
    if (out.length === 3) break;
  }
  return out;
}

/** An SVG's own width attribute, or null (Storage images, unitless/percent widths). */
function svgWidth(svg: string | null): number | null {
  const m = svg?.match(/<svg\b[^>]*?\swidth="(\d+(?:\.\d+)?)(?:px)?"/);
  const w = m ? Number(m[1]) : NaN;
  return w > 0 ? w : null;
}

/**
 * Wall scene swatches: every live Wall Studio wall design (window film is
 * left out; it goes on glass, not walls), grouped by Wall Studio's own
 * category, then the in-code samples to fill each group up to WALL_PER_KIND.
 * Samples are priced "from" the cheapest live design of the same kind.
 */
export function wallScene(studio: WsProduct[]): V2WallDesign[] {
  const live = studio.flatMap<V2WallDesign>((p) => {
    if (!p.active || p.category === "window_film") return [];
    const tile = p.tile_svg ? tileDataUri(p.tile_svg) : p.tile_url;
    if (!tile) return [];
    const kind = p.category === "wall_wrap" ? "wrap" : "wallpaper";
    return [{ slug: p.slug, name: p.name, kind, source: "studio", pricePerSqft: p.price_per_sqft, tile, repeat: p.repeat_pattern, tileWidth: svgWidth(p.tile_svg) }];
  });

  const out: V2WallDesign[] = [];
  for (const kind of ["wrap", "wallpaper"] as const) {
    const own = live.filter((d) => d.kind === kind);
    const prices = own.map((d) => d.pricePerSqft).filter((n): n is number => n != null && Number.isFinite(n) && n > 0);
    const from = prices.length ? Math.min(...prices) : null;
    const samples = WALL_SCENE_EXTRAS.filter((x) => x.kind === kind && !own.some((d) => d.slug === x.slug)).map<V2WallDesign>((x) => ({
      slug: x.slug,
      name: x.name,
      kind,
      source: "sample",
      pricePerSqft: from,
      tile: tileDataUri(x.svg),
      repeat: x.repeat,
      tileWidth: svgWidth(x.svg),
    }));
    out.push(...[...own, ...samples].slice(0, WALL_PER_KIND));
  }
  return out;
}

export async function loadHomeV2(): Promise<HomeV2Data> {
  const [catalog, extra, studio, gallery, reviews] = await Promise.all([
    loadHomeCatalog(),
    settle(loadProducts(), { products: {}, designable: new Set<string>(), wallArt: null, teeColors: [] }, "products"),
    settle(loadStudioCatalog().then((c) => c.products), [], "Wall Studio"),
    settle(loadTemplatesGallery(), { styles: [], showcase: [] }, "design styles"),
    loadBusinessReviews(),
  ]);
  const builder = await settle(loadBuilder(extra.teeColors), { tee: null, sign: null, banner: null }, "price builder");

  const wall = wallScene(studio);

  // Sign styles first (the section's examples are signs), then the rest in gallery order.
  const signRank = (kinds: string[]) => (kinds[0] === "sign" ? 2 : kinds.includes("sign") ? 1 : 0);
  const styles: V2Style[] = [...gallery.styles]
    .filter((s) => s.preview_url && s.look)
    .sort((a, b) => signRank(b.kinds) - signRank(a.kinds))
    .slice(0, 3)
    .map((s) => ({ slug: s.slug, name: s.name, look: s.look!, image: s.preview_url!, href: s.href }));

  return {
    categories: extra.wallArt ? [...catalog.categories, extra.wallArt] : catalog.categories,
    popular: catalog.products.map((p) => ({ ...p, designHref: extra.designable.has(p.slug) ? designerHref(p.slug) : null })),
    products: extra.products,
    builder,
    wall,
    styles,
    showcase: pickShowcase(gallery.showcase),
    reviews,
  };
}
