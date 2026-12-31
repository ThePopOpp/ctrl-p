import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { UUID_RE, verifyCustomer } from "@/lib/customer-dashboard/server";

const LIST_SELECT = "id, user_id, product_id, product_key, product_label, title, status, preview_svg, preview_image_url, order_id, order_item_id, notes, last_saved_at, created_at, updated_at, products(id, name, slug, category)";

// Rename a saved design. (The designer's POST /api/dashboard/customer/design-drafts
// rewrites the whole draft, including its canvas state, so a title-only change
// goes through here instead.)
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;

  const { id } = await context.params;
  if (!UUID_RE.test(id)) return jsonError("Design not found.", 404);

  const body = (await request.json().catch(() => ({}))) as { title?: unknown };
  const title = String(body.title ?? "").trim().slice(0, 120);
  if (!title) return jsonError("Give your design a name.");

  const result = await verified.customer.db
    .from("design_drafts")
    .update({ title })
    .eq("id", id)
    .eq("user_id", verified.customer.actorId)
    .select(LIST_SELECT)
    .maybeSingle();
  if (result.error) return jsonError(result.error.message, 400);
  if (!result.data) return jsonError("Design not found.", 404);
  return NextResponse.json({ draft: result.data });
}
