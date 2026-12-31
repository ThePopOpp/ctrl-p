import { NextResponse } from "next/server";

import { loadPaymentDocument, renderPaymentDocumentHtml, type PaymentDocumentKind } from "@/lib/admin/payment-documents";
import { jsonError } from "@/lib/admin/server-auth";
import { canViewDocument, redirectBrowserToViewer, verifyDocumentViewer } from "@/lib/documents/access";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Invoice or receipt HTML for one payment. Requires a signed-in viewer (bearer
// token): staff, the order's owner, or the guest-checkout customer with a
// confirmed matching email. People open it through /documents/invoice/[id],
// which signs them in first and attaches the token.
export async function GET(
  request: Request,
  context: { params: Promise<{ paymentId: string }> },
) {
  const { paymentId } = await context.params;
  if (!UUID_RE.test(paymentId)) return jsonError("Document not found.", 404);
  const redirect = redirectBrowserToViewer(request, `/documents/invoice/${paymentId}`);
  if (redirect) return redirect;

  const verified = await verifyDocumentViewer(request);
  if (verified.error) return verified.error;
  const url = new URL(request.url);
  const kind = (url.searchParams.get("kind") === "receipt" ? "receipt" : "invoice") as PaymentDocumentKind;
  const autoPrint = url.searchParams.get("autoprint") === "1";

  const paymentResult = await loadPaymentDocument(verified.db, paymentId);
  if (paymentResult.error || !paymentResult.data) return jsonError("Document not found.", 404);

  const payment = paymentResult.data as any;
  const order = Array.isArray(payment.orders) ? payment.orders[0] : payment.orders;
  const billingCustomer = payment.billing_contact && typeof payment.billing_contact === "object" ? payment.billing_contact.customer : null;
  const allowed = canViewDocument(verified.viewer, {
    userIds: [payment.user_id, order?.user_id],
    emails: [order?.customer_email, billingCustomer && typeof billingCustomer === "object" ? billingCustomer.email : null],
  });
  if (!allowed) return jsonError("This document belongs to a different account.", 403);

  const html = renderPaymentDocumentHtml(payment, kind, autoPrint);
  if (verified.viewer.isStaff) {
    await verified.db.from("payments").update({ document_status: "generated" }).eq("id", paymentId);
  }

  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
