import type { Metadata } from "next";

import { StudioApp } from "@/components/wall-studio/StudioApp";
import { buildFamilies } from "@/components/wall-studio/landing/families";
import { StudioFamilies } from "@/components/wall-studio/landing/StudioFamilies";
import { StudioFinalCta } from "@/components/wall-studio/landing/StudioFinalCta";
import { StudioGoodToKnow } from "@/components/wall-studio/landing/StudioGoodToKnow";
import { StudioHero } from "@/components/wall-studio/landing/StudioHero";
import { StudioHowItWorks } from "@/components/wall-studio/landing/StudioHowItWorks";
import { StudioInstall } from "@/components/wall-studio/landing/StudioInstall";
import { CartProvider } from "@/lib/cart/cart-context";
import { loadStudioCatalog } from "@/lib/wall-studio/server";
import { WallStudioProvider } from "@/lib/wall-studio/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Wall Studio — Ctrl+P",
  description:
    "Preview wallpaper, wall wraps, wall panels, Roman clay, Venetian plaster, cladding and window film on your own wall in real perspective, price it live, and book installation.",
};

export default async function StudioPage() {
  const { products, rules } = await loadStudioCatalog();
  const families = buildFamilies(products, rules);
  // The landing sections are server components; StudioApp (client) places them
  // around the hero and the design gallery, inside its accent-color scope.
  // StudioHero (client) is the animated "how it works" hero.
  return (
    <CartProvider>
      <WallStudioProvider initialProducts={products} initialRules={rules}>
        <StudioApp
          hero={<StudioHero />}
          afterHero={
            <>
              <StudioFamilies families={families} />
              <StudioHowItWorks />
            </>
          }
        >
          {families.length > 0 && <StudioInstall families={families} rules={rules} />}
          <StudioGoodToKnow rules={rules} />
          <StudioFinalCta families={families} />
        </StudioApp>
      </WallStudioProvider>
    </CartProvider>
  );
}
