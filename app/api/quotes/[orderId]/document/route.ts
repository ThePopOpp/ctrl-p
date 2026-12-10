import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { renderPaymentDocumentHtml } from "@/lib/admin/payment-documents";
import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";
import { loadQuoteDocument } from "@/lib/admin/quote-documents";

// Customer-facing quote for an order, linked by its id like invoices are
// (/api/payments/[paymentId]/document). Only orders that are quotes render.
export async function GET(request: Request, context: { params: Promise<{ orderId: string }> }) {
  const config = getServerSupabaseConfig();
  if (config.error) return config.error;

  const { orderId } = await context.params;
  const autoPrint = new URL(request.url).searchParams.get("autoprint") === "1";
  const adminClient = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const quote = await loadQuoteDocument(adminClient, orderId);
  if (!quote) return jsonError("Quote not found.", 404);

  return new NextResponse(renderPaymentDocumentHtml(quote.document, "quote", autoPrint), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
