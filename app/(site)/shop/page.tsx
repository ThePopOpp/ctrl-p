import { redirect } from "next/navigation";

import { Slot } from "@/components/placements/slot";
import { ProductCardGrid } from "@/components/shop/product-card-grid";
import { ShopClosingCta } from "@/components/shop/shop-closing-cta";
import { canonicalCategoryKey, categoryHref } from "@/components/shop/shop-categories";
import { ShopView } from "@/components/shop/shop-view";

export const metadata = {
  title: "Print Shop — ControlP.io",
  description: "Custom print products — banners, signs, business cards, apparel and more.",
  alternates: { canonical: "/shop" },
};

// Slot and catalog contents come from the database, so this page cannot be
// frozen at build time — a newly published card would never appear. The
// product list itself is cached for 60s (components/shop/shop-data.ts).
export const revalidate = 60;

type SearchParams = Record<string, string | string[] | undefined>;

// The promoted band and the product-card grid both render nothing until staff
// place or publish something, so this page is unchanged for customers until the
// catalog is populated.
export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;

  // Category views live at /shop/category/<key>. The nav and older links still
  // say /shop?category=<key> (or an old name like yard-signs): send them on,
  // keeping any other filters.
  const category = typeof sp.category === "string" ? sp.category : null;
  if (category !== null) {
    const rest = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (k === "category" || v === undefined) continue;
      for (const value of Array.isArray(v) ? v : [v]) rest.append(k, value);
    }
    const qs = rest.toString();
    redirect(`${categoryHref(canonicalCategoryKey(category))}${qs ? `?${qs}` : ""}`);
  }

  return (
    <>
      <ShopView>
        <div className="mx-auto w-full max-w-[1280px] space-y-10 px-6 pt-8 empty:hidden">
          <Slot slotKey="shop_promoted" heading="Featured right now" />
          <ProductCardGrid heading="Catalog" description="Priced and ready to order." limit={24} />
        </div>
      </ShopView>
      {/* A clear end to the catalog before the site footer (the footer itself is in app/(site)/layout.tsx). */}
      <ShopClosingCta />
    </>
  );
}
