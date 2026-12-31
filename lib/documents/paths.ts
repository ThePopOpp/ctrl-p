// Links to the sign-in document viewer (app/documents/[type]/[id]). Safe for
// client and server code. The raw /api/... document routes need a bearer token,
// so links shown or sent to people must use these pages.

/** Same-site viewer page for an invoice or receipt (asks for sign-in first). */
export function invoicePagePath(paymentId: string, kind: "invoice" | "receipt" | "quote" = "invoice", autoPrint = false) {
  const qs = new URLSearchParams();
  if (kind !== "invoice") qs.set("kind", kind);
  if (autoPrint) qs.set("autoprint", "1");
  const query = qs.toString();
  return `/documents/invoice/${encodeURIComponent(paymentId)}${query ? `?${query}` : ""}`;
}

/** Same-site viewer page for a quote (asks for sign-in first). */
export function quotePagePath(orderId: string, autoPrint = false) {
  return `/documents/quote/${encodeURIComponent(orderId)}${autoPrint ? "?autoprint=1" : ""}`;
}
