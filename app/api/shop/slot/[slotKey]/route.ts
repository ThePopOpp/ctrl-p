import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { resolveSlotPlacements } from "@/lib/products/slot-resolver";

export const dynamic = "force-dynamic";

// GET /api/shop/slot/:slotKey?contextId=… — PUBLIC. Resolved placements with
// overrides applied. Placements may point at products (the one catalog) or
// legacy product cards; both come back in the same retail-only shape. Used by
// client components; server components resolve directly through <Slot>.
export async function GET(request: Request, { params }: { params: Promise<{ slotKey: string }> }) {
  const { slotKey } = await params;
  const contextId = new URL(request.url).searchParams.get("contextId");

  try {
    const placements = await resolveSlotPlacements(slotKey, contextId);
    return NextResponse.json({ slotKey, contextId, placements });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not resolve slot.", 500);
  }
}
