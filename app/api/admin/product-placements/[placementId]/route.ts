import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import {
  PLACEMENTS_MIGRATION_PENDING,
  cleanPlacementPatch,
  isMissingProductIdColumn,
  productPlacementBlocker,
  type ProductPlacementRow,
  type PublicProductRow,
} from "@/lib/products/product-placements";
import { loadSlots } from "@/lib/products/queries";
import { placementSchedule, validateDisplayMode } from "@/lib/products/shape";
import type { PlacementRow } from "@/lib/products/types";

export const dynamic = "force-dynamic";

const PRODUCT_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];

// PATCH /api/admin/product-placements/:placementId — display mode, overrides,
// schedule, active. Product placements only (card placements keep
// /api/placements/:id).
export async function PATCH(request: Request, { params }: { params: Promise<{ placementId: string }> }) {
  const verified = await verifyAdminRequest(request, PRODUCT_ROLES);
  if (verified.error) return verified.error;

  const { placementId } = await params;
  const db = verified.adminClient;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError("Invalid JSON body.");
  const cleaned = cleanPlacementPatch(body);
  if ("error" in cleaned) return jsonError(cleaned.error);
  const update: Record<string, unknown> = { ...cleaned.patch };
  if (!Object.keys(update).length) return jsonError("Nothing to update.");

  const existing = await db.from("card_placements").select("*").eq("id", placementId).maybeSingle();
  if (existing.error) return jsonError(existing.error.message, 400);
  const placement = existing.data as ProductPlacementRow | null;
  if (!placement) return jsonError("Placement not found.", 404);
  if (!placement.product_id) return jsonError("That placement shows a product card, not a product.", 400);

  const slot = (await loadSlots(db)).find((s) => s.id === placement.slot_id);
  if (!slot) return jsonError("The slot this placement points at no longer exists.", 409);

  if (update.display_mode !== undefined) {
    const violation = validateDisplayMode(slot, update.display_mode as PlacementRow["display_mode"]);
    if (violation) return NextResponse.json({ error: violation.message, violations: [violation] }, { status: 422 });
  }
  if (!slot.supports_scheduling && (update.starts_at || update.ends_at)) {
    return jsonError(`${slot.label} doesn't support scheduled placements.`);
  }
  const startsAt = (update.starts_at !== undefined ? update.starts_at : placement.starts_at) as string | null;
  const endsAt = (update.ends_at !== undefined ? update.ends_at : placement.ends_at) as string | null;
  if (startsAt && endsAt && endsAt <= startsAt) return jsonError("The end of the schedule window must come after its start.");

  // Reactivating re-checks the product and the slot's capacity.
  if (update.is_active === true && !placement.is_active) {
    const { data: product } = await db.from("products").select("active, deleted_at, status").eq("id", placement.product_id).maybeSingle();
    if (!product) return jsonError("Product not found.", 404);
    const blocker = productPlacementBlocker(slot, product as Pick<PublicProductRow, "active" | "deleted_at" | "status">);
    if (blocker) return NextResponse.json({ error: blocker.message, violations: [blocker] }, { status: 422 });

    let countQuery = db.from("card_placements").select("id", { count: "exact", head: true }).eq("slot_id", slot.id).eq("is_active", true);
    countQuery = placement.context_id === null ? countQuery.is("context_id", null) : countQuery.eq("context_id", placement.context_id);
    const { count } = await countQuery;
    if ((count ?? 0) >= slot.max_items) {
      return NextResponse.json({ error: `${slot.label} holds ${slot.max_items} item${slot.max_items === 1 ? "" : "s"} and is full. Remove one first.` }, { status: 422 });
    }
  }

  update.updated_at = new Date().toISOString();
  const result = await db.from("card_placements").update(update).eq("id", placementId).select("*").maybeSingle();
  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ placement: { ...result.data, schedule: placementSchedule(result.data as PlacementRow) }, slot });
}

// DELETE /api/admin/product-placements/:placementId — take the product out of
// the slot. The product itself is untouched.
export async function DELETE(request: Request, { params }: { params: Promise<{ placementId: string }> }) {
  const verified = await verifyAdminRequest(request, PRODUCT_ROLES);
  if (verified.error) return verified.error;

  const { placementId } = await params;
  const result = await verified.adminClient
    .from("card_placements")
    .delete()
    .eq("id", placementId)
    .not("product_id", "is", null)
    .select("id, product_id, slot_id")
    .maybeSingle();

  if (isMissingProductIdColumn(result.error)) return jsonError(PLACEMENTS_MIGRATION_PENDING, 409);
  if (result.error) return jsonError(result.error.message, 400);
  if (!result.data) return jsonError("Placement not found.", 404);
  return NextResponse.json({ removed: result.data });
}
