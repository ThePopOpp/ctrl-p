import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DocumentViewer } from "@/components/documents/document-viewer";

export const metadata: Metadata = {
  title: "Your document | Ctrl+P",
  robots: { index: false, follow: false },
};

// /documents/invoice/<paymentId>[?kind=receipt][&autoprint=1]
// /documents/quote/<orderId>[?autoprint=1]
// Sign-in gate for invoices, receipts and quotes. Sessions live in the browser,
// so this page checks for one (sending people to /login and back if needed),
// then loads the document from the API with the session token.
export default async function DocumentPage({ params }: { params: Promise<{ type: string; id: string }> }) {
  const { type, id } = await params;
  if (type !== "invoice" && type !== "quote") notFound();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const apiPath = type === "invoice" ? `/api/payments/${id}/document` : `/api/quotes/${id}/document`;
  return <DocumentViewer apiPath={apiPath} label={type === "invoice" ? "invoice" : "quote"} />;
}
