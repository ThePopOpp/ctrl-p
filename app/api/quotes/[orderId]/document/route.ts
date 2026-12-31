import { NextResponse } from "next/server";

import { renderPaymentDocumentHtml } from "@/lib/admin/payment-documents";
import { jsonError } from "@/lib/admin/server-auth";
import { loadQuoteDocument } from "@/lib/admin/quote-documents";
import { canViewDocument, redirectBrowserToViewer, verifyDocumentViewer } from "@/lib/documents/access";

// Quote HTML for an order. Requires a signed-in viewer (bearer token): staff,
// the order's owner, or the customer whose confirmed email is on the order or
// its pipeline opportunity. People open it through /documents/quote/[orderId],
// which signs them in first and attaches the token. Only quotes render.
export async function GET(request: Request, context: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return jsonError("Quote not found.", 404);
  const redirect = redirectBrowserToViewer(request, `/documents/quote/${orderId}`);
  if (redirect) return redirect;

  const verified = await verifyDocumentViewer(request);
  if (verified.error) return verified.error;
  const autoPrint = new URL(request.url).searchParams.get("autoprint") === "1";

  const quote = await loadQuoteDocument(verified.db, orderId);
  if (!quote) return jsonError("Quote not found.", 404);

  const doc = quote.document as any;
  const order = Array.isArray(doc.orders) ? doc.orders[0] : doc.orders;
  const contact = quote.pipelineQuote?.pipeline_opportunities ?? null;
  const allowed = canViewDocument(verified.viewer, {
    userIds: [doc.user_id],
    emails: [order?.customer_email, contact?.contact_email],
  });
  if (!allowed) return jsonError("This quote belongs to a different account.", 403);

  return new NextResponse(renderPaymentDocumentHtml(quote.document, "quote", autoPrint), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
}
