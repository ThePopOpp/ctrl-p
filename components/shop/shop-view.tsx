// Server component shared by /shop and /shop/category/<key>: the animated hero
// over the category, then the listing (filters, grid, pagination). `children`
// render between the two (e.g. the /shop promoted slot).

import type { ReactNode } from "react";

import { categoryCrumbs, inCategory, resolveCategoryFilter } from "@/components/shop/shop-categories";
import { loadShopProducts } from "@/components/shop/shop-data";
import { ShopHero } from "@/components/shop/shop-hero";
import { ShopPage } from "@/components/shop/shop-page";
import { featuredOrder, productPhoto } from "@/components/shop/shop-ranking";
import type { ShopProduct } from "@/components/shop/shop-filters";

export async function ShopView({
  categoryKey = "all",
  products: preloaded,
  children,
}: {
  categoryKey?: string;
  /** Pass when the page already loaded them (saves nothing but a cache hit otherwise). */
  products?: ShopProduct[] | null;
  children?: ReactNode;
}) {
  const products = preloaded !== undefined ? preloaded : await loadShopProducts();
  const filter = resolveCategoryFilter(categoryKey);
  const inScope = (products ?? []).filter((p) => inCategory(filter, p.category));
  const photos = featuredOrder(inScope)
    .map((p) => ({ src: productPhoto(p), alt: p.name }))
    .filter((p): p is { src: string; alt: string } => !!p.src)
    .slice(0, 4);

  return (
    <>
      <ShopHero heading={filter.heading} blurb={filter.blurb} count={inScope.length} crumbs={categoryCrumbs(filter)} photos={photos} />
      {children}
      <ShopPage products={products} categoryKey={filter.key} />
    </>
  );
}
