// Turns a past order's items into cart lines (lib/cart/cart-context.tsx
// CartItem shape) at today's prices. Pure: the API route
// (app/api/dashboard/customer/orders/[id]/reorder) loads products and prices
// each line, then hands the results here.

import type { PriceConfig } from "@/lib/pricing/product-price";

export type ReorderSourceItem = {
  id: string;
  product_id: string | null;
  quantity: number | null;
  unit_price?: number | string | null;
  options?: Record<string, unknown> | null;
  design_draft_id?: string | null;
};

export type ReorderProduct = {
  id: string;
  name: string;
  sku: string | null;
  slug?: string | null;
  image_url?: string | null;
  /** False when the product is archived, inactive, deleted or out of stock. */
  available: boolean;
  /** Quote-only products have no online price. */
  quote_only?: boolean;
};

/** Today's price for one item, computed server-side. */
export type ReorderQuote = { ok: true; total: number; lockQuantity?: boolean } | { ok: false; error: string };

export type ReorderCartLine = {
  product_id: string;
  name: string;
  sku: string;
  unit_price: number;
  quantity: number;
  image?: string | null;
  line_id: string;
  config?: PriceConfig;
  summary?: string;
  design_draft_id?: string | null;
  mockup_url?: string | null;
  lock_quantity?: boolean;
  project_name?: string;
  shipping_pref?: string;
};

export type ReorderSkipped = { item_id: string; name: string; reason: string; href?: string };

export type ReorderResult = {
  lines: ReorderCartLine[];
  skipped: ReorderSkipped[];
  /** Today's total for the lines that could be re-added. */
  total: number;
  /** What the same lines cost on the original order. */
  originalTotal: number;
};

function str(v: unknown, max = 300): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/**
 * Build cart lines for a reorder. Items that can't be re-added online (Wall
 * Studio measurements, unavailable or quote-only products, lines that no
 * longer price) are returned in `skipped` with a reason the UI can show.
 */
export function buildReorderLines(
  orderRef: string,
  items: ReorderSourceItem[],
  products: Map<string, ReorderProduct>,
  quotes: Map<string, ReorderQuote>,
): ReorderResult {
  const lines: ReorderCartLine[] = [];
  const skipped: ReorderSkipped[] = [];
  let total = 0;
  let originalTotal = 0;

  for (const item of items) {
    const options = (item.options && typeof item.options === "object" ? item.options : {}) as Record<string, unknown>;
    const product = item.product_id ? products.get(item.product_id) : undefined;
    const name = product?.name || str(options.summary) || "Item";

    const kind = str(options.kind);
    if (kind === "wall_design" || kind === "wall_install") {
      skipped.push({ item_id: item.id, name: kind === "wall_install" ? "Wall installation" : name, reason: "Wall Studio items are priced from fresh measurements. Open Wall Studio to reorder.", href: "/studio" });
      continue;
    }
    if (!product) {
      skipped.push({ item_id: item.id, name, reason: "This product is no longer in our catalog." });
      continue;
    }
    const productHref = product.slug ? `/shop/${product.slug}` : undefined;
    if (!product.available) {
      skipped.push({ item_id: item.id, name, reason: "This product isn't available to order online right now.", href: productHref });
      continue;
    }
    if (product.quote_only) {
      skipped.push({ item_id: item.id, name, reason: "This product is priced by quote. Request a new quote from its product page.", href: productHref });
      continue;
    }
    const quote = quotes.get(item.id);
    if (!quote || !quote.ok) {
      skipped.push({ item_id: item.id, name, reason: quote && !quote.ok ? quote.error : "We couldn't price this item today.", href: productHref });
      continue;
    }

    const quantity = Math.max(1, Math.round(Number(item.quantity || 1)));
    const unit = round2(quote.total / quantity);
    const config = options.config && typeof options.config === "object" ? (options.config as Record<string, unknown>) : undefined;
    const summary = str(options.summary);
    const projectName = str(options.project_name, 120);
    const mockup = str(options.mockup_url, 1000);

    lines.push({
      product_id: product.id,
      name: product.name,
      sku: product.sku || product.slug?.toUpperCase() || product.id.slice(0, 8),
      unit_price: unit,
      quantity,
      image: mockup || product.image_url || null,
      // One line per original item, so reordering twice doesn't merge into a
      // different configuration.
      line_id: `reorder:${item.id}`,
      ...(config ? { config: { ...config, qty: quantity } as PriceConfig } : {}),
      ...(summary ? { summary } : {}),
      ...(item.design_draft_id ? { design_draft_id: item.design_draft_id } : {}),
      ...(mockup ? { mockup_url: mockup } : {}),
      ...(quote.lockQuantity ? { lock_quantity: true } : {}),
      project_name: projectName ? `${projectName} (reorder ${orderRef})` : `Reorder of ${orderRef}`,
      ...(str(options.shipping_pref, 40) ? { shipping_pref: str(options.shipping_pref, 40) } : {}),
    });
    total += quote.total;
    originalTotal += Number(item.unit_price || 0) * quantity;
  }

  return { lines, skipped, total: round2(total), originalTotal: round2(originalTotal) };
}
