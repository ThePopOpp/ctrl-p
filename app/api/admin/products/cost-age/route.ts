import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";

export const dynamic = "force-dynamic";

const PRODUCT_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];
const MAX_IDS = 500;
const CHUNK = 100;
const PAGE = 1000;

// GET /api/admin/products/cost-age?ids=a,b,c  →  { latest: { [product_id]: iso | null } }
// Newest vendor price line per product, falling back to the newest price
// history entry. Staff only; returns timestamps, never costs.
export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request, PRODUCT_ROLES);
  if (verified.error) return verified.error;

  const ids = [...new Set((new URL(request.url).searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s)))].slice(0, MAX_IDS);
  if (!ids.length) return NextResponse.json({ latest: {} });

  const db = verified.adminClient;
  const latest: Record<string, string | null> = Object.fromEntries(ids.map((id) => [id, null]));
  const bump = (id: string, at: string | null) => {
    if (at && (!latest[id] || at > (latest[id] as string))) latest[id] = at;
  };

  try {
    for (let i = 0; i < ids.length; i += CHUNK) {
      const chunk = ids.slice(i, i + CHUNK);
      for (let from = 0; from < 50 * PAGE; from += PAGE) {
        const { data, error } = await db
          .from("product_vendor_prices")
          .select("product_id, imported_at")
          .in("product_id", chunk)
          .order("imported_at", { ascending: false })
          .order("id", { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) {
          // Table not there yet (products overhaul migration pending): no vendor ages.
          if (/product_vendor_prices/i.test(error.message)) break;
          throw new Error(error.message);
        }
        for (const row of (data ?? []) as Array<{ product_id: string; imported_at: string | null }>) bump(row.product_id, row.imported_at);
        if (!data || data.length < PAGE) break;
        // Rows come newest first, so once every product has a date we're done.
        if (chunk.every((id) => latest[id])) break;
      }
    }

    const missing = ids.filter((id) => !latest[id]);
    for (let i = 0; i < missing.length; i += CHUNK) {
      const { data, error } = await db
        .from("product_price_history")
        .select("product_id, created_at")
        .in("product_id", missing.slice(i, i + CHUNK))
        .order("created_at", { ascending: false })
        .limit(PAGE);
      if (error) break;
      for (const row of (data ?? []) as Array<{ product_id: string; created_at: string | null }>) bump(row.product_id, row.created_at);
    }

    return NextResponse.json({ latest });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Couldn't load cost ages.", 500);
  }
}
