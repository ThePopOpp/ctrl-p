import type { SupabaseClient } from "@supabase/supabase-js";

import type { PaymentRecord } from "@/lib/admin/payment-documents";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type QuoteLine = { product_id: string | null; description: string; quantity: number; unit_price: number; line_total: number };

type OrderRow = {
  id: string;
  order_number: string;
  status: string;
  user_id: string | null;
  company: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  customer_notes: string | null;
  subtotal: number | string | null;
  tax: number | string | null;
  discount_amount: number | string | null;
  total: number | string | null;
  created_at: string;
  users: { full_name: string | null; company: string | null } | null;
};

type PipelineQuoteRow = {
  id: string;
  opportunity_id: string;
  version: number;
  status: string;
  expires_at: string | null;
  sent_at: string | null;
  pipeline_opportunities: { contact_name: string | null; contact_email: string | null; contact_phone: string | null; company: string | null } | null;
};

/** The base URL customers open documents on. */
export function publicSiteUrl() {
  const configured = process.env.MCP_SITE_URL || "https://controlp.io";
  return (/^https?:\/\//.test(configured) ? configured : `https://${configured}`).replace(/\/$/, "");
}

export const quoteDocumentUrl = (orderId: string) => `${publicSiteUrl()}/api/quotes/${orderId}/document`;

/** An order's items as document lines (product name, or the custom description). */
export async function loadOrderLines(client: SupabaseClient, orderId: string): Promise<QuoteLine[]> {
  const itemsResult = await client
    .from("order_items")
    .select("product_id, quantity, unit_price, line_total, options, products!order_items_product_id_fkey(name)")
    .eq("order_id", orderId)
    .order("created_at", { ascending: true });
  return ((itemsResult.data ?? []) as unknown as Array<{
    product_id: string | null;
    quantity: number;
    unit_price: number | string;
    line_total: number | string;
    options: Record<string, unknown> | null;
    products: { name: string | null } | null;
  }>).map((item) => {
    const options = item.options && typeof item.options === "object" ? item.options : {};
    const base = String(options.description || item.products?.name || "Line item");
    const details = options.details ? ` (${String(options.details)})` : "";
    return {
      product_id: item.product_id,
      description: `${base}${details}`,
      quantity: Number(item.quantity) || 1,
      unit_price: Number(item.unit_price) || 0,
      line_total: Number(item.line_total) || 0,
    };
  });
}

/**
 * Loads an order as a quote document. Returns null unless the order is a quote:
 * status quote_requested, or linked as a quote version on a pipeline opportunity.
 */
export async function loadQuoteDocument(client: SupabaseClient, orderId: string) {
  if (!UUID_RE.test(orderId)) return null;

  const orderResult = await client
    .from("orders")
    .select("id, order_number, status, user_id, company, customer_email, customer_phone, customer_notes, subtotal, tax, discount_amount, total, created_at, users!orders_user_id_fkey(full_name, company)")
    .eq("id", orderId)
    .maybeSingle();
  const order = orderResult.data as unknown as OrderRow | null;
  if (!order) return null;

  const pqResult = await client
    .from("pipeline_opportunity_quotes")
    .select("id, opportunity_id, version, status, expires_at, sent_at, pipeline_opportunities(contact_name, contact_email, contact_phone, company)")
    .eq("order_id", orderId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  const pipelineQuote = pqResult.data as unknown as PipelineQuoteRow | null;
  if (order.status !== "quote_requested" && !pipelineQuote) return null;

  const lines = await loadOrderLines(client, orderId);

  const contact = pipelineQuote?.pipeline_opportunities ?? null;
  const document: PaymentRecord = {
    id: order.id,
    order_id: order.id,
    user_id: order.user_id,
    amount: order.total,
    status: pipelineQuote?.status ?? "draft",
    provider: null,
    method: null,
    notes: order.customer_notes,
    invoice_number: pipelineQuote && pipelineQuote.version > 1 ? `${order.order_number}-v${pipelineQuote.version}` : order.order_number,
    invoice_due_at: pipelineQuote?.expires_at ?? null,
    invoice_terms: null,
    billing_contact: {
      customer: {
        name: order.users?.full_name || contact?.contact_name || "",
        company: order.company || contact?.company || order.users?.company || "",
        email: order.customer_email || contact?.contact_email || "",
        phone: order.customer_phone || contact?.contact_phone || "",
      },
    },
    line_items: lines,
    subtotal: order.subtotal,
    tax_amount: order.tax,
    discount_amount: order.discount_amount,
    created_at: order.created_at,
    orders: { order_number: order.order_number, company: order.company, customer_email: order.customer_email, customer_phone: order.customer_phone, total: order.total, users: order.users },
  };

  return { order, lines, pipelineQuote, document };
}
