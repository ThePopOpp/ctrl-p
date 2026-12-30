// Quote-only products (channel letters, laser-cut metal signs, …) have no online
// price: every job is sized and engineered by hand. The product page shows a
// quote request form instead of the configurator, the shop grid shows
// "Request a quote" instead of a price, and checkout refuses them.
//
// Flag: products.attributes.quote_only === true (set by scripts/import-b2sign.mjs).

export function isQuoteOnly(attributes: unknown): boolean {
  let a = attributes;
  if (typeof a === "string") {
    try {
      a = JSON.parse(a);
    } catch {
      return false;
    }
  }
  return !!a && typeof a === "object" && !Array.isArray(a) && (a as Record<string, unknown>).quote_only === true;
}

export type QuoteRequestDetails = {
  product: string;
  sku?: string | null;
  url?: string | null;
  wording?: string;
  size?: string;
  quantity?: string;
  location?: string;
  neededBy?: string;
  notes?: string;
};

/** The inquiry message staff see in Inquiries and on /admin/pipeline ("New from inquiry"). */
export function quoteRequestMessage(d: QuoteRequestDetails): string {
  const line = (label: string, v?: string | null) => (v && v.trim() ? `${label}: ${v.trim()}` : null);
  return [
    `Quote request for ${d.product}${d.sku ? ` (SKU ${d.sku.toUpperCase()})` : ""}`,
    line("Product page", d.url),
    "",
    line("Wording / design", d.wording),
    line("Approximate size", d.size),
    line("Quantity", d.quantity),
    line("Install location", d.location),
    line("Needed by", d.neededBy),
    d.notes?.trim() ? `\n${d.notes.trim()}` : null,
  ]
    .filter((v) => v !== null)
    .join("\n")
    .trim();
}
