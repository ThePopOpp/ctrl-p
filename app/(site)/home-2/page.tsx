import type { Metadata } from "next";
import { Inter } from "next/font/google";

import { HomeV2Page } from "@/components/home-v2/home-v2-page";
import { loadHomeV2 } from "@/lib/home/home-v2";

// A second homepage option for the owner to compare with the current one (/).
// Not linked from the site and kept out of search engines.
export const metadata: Metadata = {
  title: "ControlP.io — Prints, signs, wraps & designs",
  description: "Design it online, see your price as you go, and we print, ship or install it from our shop in Chandler, Arizona.",
  robots: { index: false, follow: false },
};

// Catalog, prices and reviews come from the database: same ISR window as the homepage.
export const revalidate = 60;

// The mockup is set in Inter (heavy weights for the headlines); scoped to this page.
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], display: "swap" });

export default async function Page() {
  const data = await loadHomeV2();
  return (
    <div className={inter.className}>
      <HomeV2Page data={data} />
    </div>
  );
}
