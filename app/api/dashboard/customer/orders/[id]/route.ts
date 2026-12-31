import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { UUID_RE, ownOrdersFilter, verifyCustomer } from "@/lib/customer-dashboard/server";

// One order for the customer's order detail page: items (with design previews
// and artwork), status history, payments, refunds, shipments and proofs.
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;
  const { db } = verified.customer;

  const { id } = await context.params;
  if (!UUID_RE.test(id)) return jsonError("Order not found.", 404);

  const orderResult = await db
    .from("orders")
    .select("id, order_number, user_id, status, production_status, payment_status, subtotal, shipping_cost, turnaround_fee, tax, discount_amount, total, company, customer_email, customer_phone, customer_notes, shipping_method, shipping_address, billing_address, turnaround, due_at, created_at, updated_at")
    .eq("id", id)
    .or(ownOrdersFilter(verified.customer))
    .maybeSingle();
  if (orderResult.error) return jsonError(orderResult.error.message, 400);
  if (!orderResult.data) return jsonError("Order not found.", 404);
  const order = orderResult.data;

  const [itemsResult, historyResult, paymentsResult, refundsResult, shipmentsResult, artworkResult] = await Promise.all([
    db
      .from("order_items")
      .select("id, order_id, product_id, quantity, unit_price, line_total, options, design_draft_id, artwork_file_id, proof_required, created_at, products!order_items_product_id_fkey(id, name, slug, category, image_url)")
      .eq("order_id", id)
      .order("created_at", { ascending: true }),
    db
      .from("order_status_history")
      .select("id, order_id, previous_status, new_status, previous_production_status, new_production_status, note, created_at")
      .eq("order_id", id)
      .order("created_at", { ascending: true })
      .limit(100),
    db
      .from("payments")
      .select("id, order_id, amount, balance_due, status, provider, method, currency, invoice_number, invoice_due_at, payment_link_url, received_at, created_at")
      .eq("order_id", id)
      .order("created_at", { ascending: false }),
    db
      .from("refunds")
      .select("id, order_id, amount, reason, status, created_at")
      .eq("order_id", id)
      .order("created_at", { ascending: false }),
    db
      .from("shipments")
      .select("id, order_id, carrier, tracking_number, tracking_url, status, shipped_at, estimated_delivery_at, delivered_at, created_at")
      .eq("order_id", id)
      .order("created_at", { ascending: false }),
    db
      .from("artwork_files")
      .select("id, order_id, order_item_id, filename, mime_type, file_size_bytes, thumbnail_url, review_status, created_at")
      .eq("order_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  if (itemsResult.error) return jsonError(itemsResult.error.message, 400);

  const items = itemsResult.data ?? [];
  const itemIds = items.map((i) => i.id);
  const draftIds = [...new Set(items.map((i) => i.design_draft_id).filter((v): v is string => !!v))];

  const [proofsResult, draftsResult] = await Promise.all([
    itemIds.length
      ? db
          .from("proofs")
          .select("id, order_item_id, proof_url, revision_number, status, customer_comments, admin_comments, sent_at, customer_approved_at, rejected_at, created_at")
          .in("order_item_id", itemIds)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    draftIds.length
      ? db
          .from("design_drafts")
          .select("id, title, status, preview_svg, preview_image_url, product_label")
          .in("id", draftIds)
          .eq("user_id", verified.customer.actorId)
      : Promise.resolve({ data: [], error: null }),
  ]);

  // Optional tables degrade to empty lists rather than failing the page.
  const soft = <T,>(r: { data: T[] | null; error: { message?: string; code?: string } | null }) => (r.error ? [] : r.data ?? []);

  return NextResponse.json({
    order,
    items,
    // Staff notes on status changes are internal.
    statusHistory: soft(historyResult).map((h) => ({ ...h, note: null })),
    payments: soft(paymentsResult),
    refunds: soft(refundsResult),
    shipments: soft(shipmentsResult),
    artwork: soft(artworkResult),
    proofs: soft(proofsResult),
    designDrafts: soft(draftsResult),
  });
}
