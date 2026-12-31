import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { UUID_RE, verifyCustomer } from "@/lib/customer-dashboard/server";

const LIST_SELECT = "id, user_id, product_id, product_key, product_label, title, status, preview_svg, preview_image_url, order_id, order_item_id, notes, last_saved_at, created_at, updated_at, products(id, name, slug, category)";

// Copy one of the customer's saved designs into a new draft (not linked to any order).
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;
  const { db, actorId } = verified.customer;

  const { id } = await context.params;
  if (!UUID_RE.test(id)) return jsonError("Design not found.", 404);

  const source = await db
    .from("design_drafts")
    .select("product_id, product_key, product_label, title, state, artwork_file_id, preview_svg, preview_image_url, notes")
    .eq("id", id)
    .eq("user_id", actorId)
    .maybeSingle();
  if (source.error) return jsonError(source.error.message, 400);
  if (!source.data) return jsonError("Design not found.", 404);

  const now = new Date().toISOString();
  const baseTitle = String(source.data.title || "Untitled design").replace(/ \(copy( \d+)?\)$/, "");
  const insert = await db
    .from("design_drafts")
    .insert({
      ...source.data,
      user_id: actorId,
      title: `${baseTitle} (copy)`.slice(0, 120),
      status: "draft",
      order_id: null,
      order_item_id: null,
      last_saved_at: now,
    })
    .select(LIST_SELECT)
    .single();
  if (insert.error) return jsonError(insert.error.message, 400);
  return NextResponse.json({ draft: insert.data });
}
