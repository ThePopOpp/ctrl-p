import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";
import { productKind } from "@/lib/ai/design-prompts";

// Public: the active design styles for the designer's Styles tool
// (public/designer.html) and the /templates gallery. Pass ?category=&name= (the
// product's) to get its kind and each style's `fits` flag; fitting styles come first.

const COLUMNS = "slug, name, look, uses, kinds, fields, artwork_only, preview_url, sort";

type StyleRow = { slug: string; name: string; look: string | null; uses: string | null; kinds: string[] | null; fields: string[] | null; artwork_only: boolean; preview_url: string | null; sort: number };

export async function GET(request: Request) {
  const config = getServerSupabaseConfig();
  if (config.error) return config.error;
  const db = createClient(config.supabaseUrl, config.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

  const url = new URL(request.url);
  const name = (url.searchParams.get("name") || "").slice(0, 200);
  const category = (url.searchParams.get("category") || "").slice(0, 100) || null;
  const kind = name || category ? productKind({ productName: name || "product", category }) : null;

  const result = await db.from("design_styles").select(COLUMNS).eq("active", true).order("sort").order("name");
  if (result.error) return jsonError(result.error.message, 500);

  const styles = ((result.data ?? []) as StyleRow[]).map((s) => ({ ...s, fits: !!kind && (s.kinds ?? []).includes(kind) }));
  // Fitting styles first; artwork-only styles only suit art products.
  const usable = styles.filter((s) => !s.artwork_only || kind === "art" || !kind);
  usable.sort((a, b) => Number(b.fits) - Number(a.fits) || a.sort - b.sort);

  return NextResponse.json({ kind, styles: usable }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
}
