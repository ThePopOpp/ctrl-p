import type { Metadata } from "next";
import { Alfa_Slab_One, Anton, Inter, Pacifico } from "next/font/google";

import { HomeV2Page } from "@/components/home-v2/home-v2-page";
import { Slot } from "@/components/placements/slot";
import { loadHomeV2 } from "@/lib/home/home-v2";

export const metadata: Metadata = {
  title: "ControlP.io — Prints, signs, wraps & designs",
  description: "Design it online, see your price as you go, and we print, ship or install it from our shop in Chandler, Arizona.",
};

// Catalog, prices, reviews and slot contents come from the database, so this
// page can't be frozen at build time. ISR picks up changes within the minute.
export const revalidate = 60;

// The page is set in Inter (heavy weights for the headlines); scoped to the homepage.
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], display: "swap" });
// Lettering for the T-shirt prints in the price builder.
const alfa = Alfa_Slab_One({ subsets: ["latin"], weight: "400", variable: "--font-alfa", display: "swap", preload: false });
const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-anton", display: "swap", preload: false });
const pacifico = Pacifico({ subsets: ["latin"], weight: "400", variable: "--font-pacifico", display: "swap", preload: false });

// The merchandising slots (/admin placements) render nothing until staff place
// a card in them.
export default async function Page() {
  const data = await loadHomeV2();
  return (
    <>
      <div className="mx-auto w-full max-w-7xl space-y-10 px-4 pt-8 empty:hidden sm:px-6 lg:px-8">
        <Slot slotKey="home_hero" />
        <Slot slotKey="home_featured" heading="Featured products" />
      </div>
      <div className={`${inter.className} ${alfa.variable} ${anton.variable} ${pacifico.variable}`}>
        <HomeV2Page data={data} />
      </div>
    </>
  );
}
