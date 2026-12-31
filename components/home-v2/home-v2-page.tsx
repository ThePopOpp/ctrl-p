// The homepage (/): an e-commerce-first layout from the
// owner's mockup (docs/homepage-moo-style). Section order follows the mockup;
// all products, photos, prices and reviews are live (lib/home/home-v2.ts).

import { AccountBand } from "@/components/home-v2/account";
import { AiDesign } from "@/components/home-v2/ai-design";
import { BrandsAndReviews } from "@/components/home-v2/brands-and-reviews";
import { DesignLibrary } from "@/components/home-v2/design-library";
import { CategoryGrid, TrustStrip, type CategoryTile } from "@/components/home-v2/categories";
import { FinalCta, MobileOrderBar } from "@/components/home-v2/final-cta";
import { HeroV2, type HeroSlide } from "@/components/home-v2/hero";
import { BEST_SELLER_PHOTOS, HERO_PHOTOS, OCCASION_PHOTOS, PROOF_PHOTO, TILE_PHOTOS } from "@/components/home-v2/photos";
import { Occasions, type Occasion } from "@/components/home-v2/occasions";
import { PopularProducts } from "@/components/home-v2/popular-products";
import { PriceBuilder } from "@/components/home-v2/price-builder";
import { WRAP_PHOTO, money } from "@/components/home-v2/ui";
import { WallPreview } from "@/components/home-v2/wall-preview";
import { WrapsBand } from "@/components/home-v2/wraps";
import { HERO_SLUGS, OCCASIONS, type HomeV2Data } from "@/lib/home/home-v2";

const HERO_COPY: Record<(typeof HERO_SLUGS)[number], { tab: string; title: string; cta: string }> = {
  "yard-signs": { tab: "Yard signs", title: "Yard signs", cta: "Shop yard signs" },
  "business-cards": { tab: "Cards", title: "Business cards", cta: "Shop business cards" },
  "vinyl-banners": { tab: "Banners", title: "Vinyl banners", cta: "Shop banners" },
  "custom-t-shirts": { tab: "Apparel", title: "Custom T-shirts", cta: "Shop apparel" },
};

/** Mockup order for the bento; vehicle wraps is a quoted service, so its tile is fixed. */
const TILE_ORDER = ["signs", "banners", "cards", "wraps", "displays", "apparel", "windows", "flags", "wall-art"];

const BEST_SELLER_ORDER = ["yard-signs", "vinyl-banners", "business-cards", "custom-hats", "a-frame-signs", "retractable-banner-stands", "die-cut-business-cards", "custom-t-shirts"];

export function HomeV2Page({ data }: { data: HomeV2Data }) {
  const productSlides: HeroSlide[] = HERO_SLUGS.flatMap((slug) => {
    const p = data.products[slug];
    if (!p) return [];
    const copy = HERO_COPY[slug];
    return [{ key: slug, tab: copy.tab, title: copy.title, note: p.price !== null ? `From ${money(p.price)}` : "", image: HERO_PHOTOS[slug] ?? p.image, cta: { label: copy.cta, href: p.href } }];
  });
  const wrapSlide: HeroSlide = { key: "wraps", tab: "Wraps", title: "Vehicle wraps", note: "Free quote", image: WRAP_PHOTO, cta: { label: "Get a wrap quote", href: "#vehicle-wraps" } };
  // Wraps sits fourth, as in the mockup's tabs.
  const slides = [...productSlides.slice(0, 3), wrapSlide, ...productSlides.slice(3)];

  const tiles: CategoryTile[] = [
    ...data.categories.map((c) => ({ key: c.key, title: c.title, href: c.href, image: TILE_PHOTOS[c.key] ?? c.image })),
    { key: "wraps", title: "Vehicle Wraps", href: "#vehicle-wraps", image: WRAP_PHOTO },
  ].sort((a, b) => TILE_ORDER.indexOf(a.key) - TILE_ORDER.indexOf(b.key));

  const occasions: Occasion[] = OCCASIONS.map((o) => ({
    key: o.key,
    label: o.label,
    cta: o.cta,
    products: o.slugs.map((s) => data.products[s]).filter((p): p is NonNullable<typeof p> => !!p).map((p) => ({ ...p, image: OCCASION_PHOTOS[p.slug] ?? p.image })),
  })).filter((o) => o.products.length > 0);

  // Design order first; anything else staff mark Featured follows.
  const rank = (slug: string) => { const i = BEST_SELLER_ORDER.indexOf(slug); return i < 0 ? BEST_SELLER_ORDER.length : i; };
  const bestSellers = [...data.popular].sort((a, b) => rank(a.slug) - rank(b.slug)).map((p) => ({ ...p, image: BEST_SELLER_PHOTOS[p.slug] ?? p.image }));

  return (
    <div className="bg-white text-[16px] leading-normal text-zinc-900 antialiased dark:bg-zinc-950 dark:text-zinc-100 [&_:focus-visible]:outline [&_:focus-visible]:outline-[3px] [&_:focus-visible]:outline-offset-[3px] [&_:focus-visible]:outline-[#5f9e00]">
      <HeroV2 slides={slides} />
      <TrustStrip />
      <CategoryGrid tiles={tiles} />
      <PriceBuilder builder={data.builder} />
      <AiDesign />
      <DesignLibrary library={data.library} />
      <PopularProducts products={bestSellers} />
      <WallPreview designs={data.wall} />
      <WrapsBand />
      <Occasions occasions={occasions} />
      <AccountBand proofImage={PROOF_PHOTO} />
      <BrandsAndReviews showcase={data.showcase} reviews={data.reviews} />
      <FinalCta />
      <MobileOrderBar />
    </div>
  );
}
