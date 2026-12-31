// Approve or reject a vendor's staged edits to a live product
// (lib/vendor/product-review.ts). POST { action: "approve" | "reject", note? }.
// Catalog staff can approve text edits; edits that touch a price need an admin.

import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { CATALOG_ROLES, FINANCE_ROLES, roleIn } from "@/lib/rbac/roles";
import { approvePendingChanges, hasPendingChanges, isPriceField, pendingChangesOf, rejectPendingChanges } from "@/lib/vendor/product-review";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminRequest(request, CATALOG_ROLES);
  if (auth.error) return auth.error;
  const db = auth.adminClient;
  const { id } = await context.params;
  if (!UUID.test(id)) return jsonError("Product not found.", 404);

  const body = (await request.json().catch(() => null)) as { action?: unknown; note?: unknown } | null;
  const action = body?.action;
  if (action !== "approve" && action !== "reject") return jsonError('action must be "approve" or "reject".');
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : "";

  const existing = await db.from("products").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (existing.error) return jsonError(existing.error.message, 500);
  if (!existing.data) return jsonError("Product not found.", 404);
  const product = existing.data as Record<string, unknown>;
  if (!hasPendingChanges(product)) return jsonError("This product has no vendor edits waiting for review.", 409);

  const changed = Object.keys(pendingChangesOf(product));
  if (action === "approve" && changed.some(isPriceField) && !roleIn(auth.actor.role, FINANCE_ROLES)) {
    return jsonError("These edits change a price. Only an admin can approve them.", 403);
  }

  const now = new Date().toISOString();
  const row =
    action === "approve"
      ? approvePendingChanges(product, { reviewerId: auth.actorId, now }).row
      : rejectPendingChanges(product, { reviewerId: auth.actorId, now, note: note || undefined }).row;

  const result = await db.from("products").update(row).eq("id", id).select("id, name, status, active, meta").single();
  if (result.error) return jsonError(result.error.message, 400);

  await db.from("activity_logs").insert({
    actor_id: auth.actorId,
    action: action === "approve" ? "vendor_changes_approved" : "vendor_changes_rejected",
    entity_type: "product",
    entity_id: id,
    details: { fields: changed, note: note || null },
  });

  return NextResponse.json({ product: result.data, fields: changed });
}
