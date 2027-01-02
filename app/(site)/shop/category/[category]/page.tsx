import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { Slot } from "@/components/placements/slot";
import { ProductCardGrid } from "@/components/shop/product-card-grid";
import { ShopClosingCta } from "@/components/shop/shop-closing-cta";
import { categoryHref, categoryRedirect, isShopCategoryKey, resolveCategoryFilter } from "@/components/shop/shop-categories";
import { loadShopProducts } from "@/components/shop/shop-data";
import { ShopView } from "@/components/shop/shop-view";
import { loadPublicCategories, publicDb } from "@/lib/products/queries";

// Spec §13 lists this as `app/shop/[category]/page.tsx`, which cannot coexist
// with `app/shop/[slug]/page.tsx` — Next.js allows one dynamic segment per
// level. The static `category` segment keeps both routes, and the slug route
// stays the canonical product URL.
//
// <category> is a shop department or category key (components/shop/
// shop-categories.ts: signage, rigid-signs, displays, …) and renders the shop
// listing for it. Old names redirect (yard-signs → rigid-signs). Anything else
// falls back to the product-card catalog's own categories (product_categories).

export const revalidate = 60;

type SearchParams = Record<string, string | string[] | undefined>;

async function findCardCategory(slug: string) {
  try {
    const categories = await loadPublicCategories(publicDb());
    return categories.find((category) => category.slug === slug) ?? null;
  } catch {
    return null;
  }
}

async function isShopKey(key: string) {
  const products = await loadShopProducts();
  return isShopCategoryKey(key, (products ?? []).map((p) => p.category));
}

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const { category: slug } = await params;
  if (categoryRedirect(slug) === null && (await isShopKey(slug))) {
    const filter = resolveCategoryFilter(slug);
    return {
      title: `${filter.heading} — ControlP.io`,
      description: filter.blurb,
      alternates: { canonical: categoryHref(filter.key) },
    };
  }

  const category = await findCardCategory(slug);
  if (!category) return {};
  return {
    title: `${category.name} — ControlP.io`,
    description: `${category.name} from ControlP.io — priced and ready to order.`,
    alternates: { canonical: `/shop/category/${category.slug}` },
  };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ category: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { category: slug } = await params;

  const target = categoryRedirect(slug);
  if (target !== null) {
    const sp = await searchParams;
    const rest = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (v === undefined) continue;
      for (const value of Array.isArray(v) ? v : [v]) rest.append(k, value);
    }
    const qs = rest.toString();
    permanentRedirect(`${categoryHref(target)}${qs ? `?${qs}` : ""}`);
  }

  const products = await loadShopProducts();
  if (isShopCategoryKey(slug, (products ?? []).map((p) => p.category))) {
    return (
      <>
        <ShopView categoryKey={slug} products={products} />
        <ShopClosingCta />
      </>
    );
  }

  const category = await findCardCategory(slug);
  if (!category) notFound();

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-10 px-6 py-10">
      <Slot slotKey="category_spotlight" contextId={category.id} heading={`Featured in ${category.name}`} />
      <ProductCardGrid categorySlug={category.slug} heading={category.name} showCategoryNav limit={48} />
    </div>
  );
}
