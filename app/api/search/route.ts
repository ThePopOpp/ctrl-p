import { NextResponse } from "next/server";

import { loadSearchCatalog, searchCatalog } from "@/lib/site-search-server";
import { searchTab } from "@/lib/site-search";

export const dynamic = "force-dynamic";

// GET /api/search?q=&tab= — PUBLIC. Live products only, retail-safe columns
// only (name, category, tagline, image): no price, cost or vendor field.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").slice(0, 120);
  const tab = searchTab(url.searchParams.get("tab"));
  try {
    const catalog = await loadSearchCatalog();
    return NextResponse.json(searchCatalog(catalog, q, tab.id), {
      headers: { "Cache-Control": "public, max-age=30" },
    });
  } catch {
    return NextResponse.json({ error: "Search isn't available right now." }, { status: 503 });
  }
}
