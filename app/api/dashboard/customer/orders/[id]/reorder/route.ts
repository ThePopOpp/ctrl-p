import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { buildReorderLines, type ReorderProduct, type ReorderQuote, type ReorderSourceItem } from "@/lib/customer-dashboard/reorder";
import { UUID_RE, ownOrdersFilter, verifyCustomer } from "@/lib/customer-dashboard/server";
import { legacyPackTotal } from "@/lib/pricing/legacy-packs";
import { cleanSizeQty, garmentSizes, quoteProductPrice, type PriceConfig, type PricingProduct } from "@/lib/pricing/product-price";
import { loadPricing, PRICING_PRODUCT_COLUMNS } from "@/lib/products/pricing-server";
import { isQuoteOnly } from "@/lib/products/quote-only";

// Cart lines for "Reorder": the order's items re-priced at today's prices with
// the same pricing code checkout uses (checkout re-prices them again anyway).
// Read-only: nothing is written; the browser adds the lines to its cart.

function toConfig(raw: unknown, qty: number): PriceConfig {
  const c = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : null);
  const n = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    qty,
    width: n(c.width),
    height: n(c.height),
    stock: str(c.stock),
    colorspec: str(c.colorspec),
    size: str(c.size),
    addons: Array.isArray(c.addons) ? c.addons.filter((a): a is string => typeof a === "string").slice(0, 50) : [],
    turnaround: str(c.turnaround),
    color: str(c.color),
    size_qty: c.size_qty && typeof c.size_qty === "object" && !Array.isArray(c.size_qty) ? (c.size_qty as Record<string, number>) : null,
  };
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;
  const { db } = verified.customer;

  const { id } = await context.params;
  if (!UUID_RE.test(id)) return jsonError("Order not found.", 404);

  const orderResult = await db.from("orders").select("id, order_number").eq("id", id).or(ownOrdersFilter(verified.customer)).maybeSingle();
  if (orderResult.error) return jsonError(orderResult.error.message, 400);
  if (!orderResult.data) return jsonError("Order not found.", 404);

  const itemsResult = await db
    .from("order_items")
    .select("id, product_id, quantity, unit_price, options, design_draft_id")
    .eq("order_id", id)
    .order("created_at", { ascending: true });
  if (itemsResult.error) return jsonError(itemsResult.error.message, 400);
  const items = (itemsResult.data ?? []) as ReorderSourceItem[];

  // Only keep a design link if the draft is still the customer's.
  const draftIds = [...new Set(items.map((i) => i.design_draft_id).filter((v): v is string => !!v))];
  const ownedDrafts = new Set<string>();
  if (draftIds.length) {
    const drafts = await db.from("design_drafts").select("id").in("id", draftIds).eq("user_id", verified.customer.actorId);
    for (const d of (drafts.data ?? []) as { id: string }[]) ownedDrafts.add(d.id);
  }
  for (const item of items) if (item.design_draft_id && !ownedDrafts.has(item.design_draft_id)) item.design_draft_id = null;

  const productIds = [...new Set(items.map((i) => String(i.product_id || "")).filter((v) => UUID_RE.test(v)))];
  type Row = PricingProduct & {
    name: string; sku: string | null; slug: string | null; image_url: string | null; category: string | null;
    status: string | null; active: boolean | null; deleted_at: string | null; stock_status: string | null; attributes: unknown;
  };
  const productsResult = productIds.length
    ? await db.from("products").select(`${PRICING_PRODUCT_COLUMNS}, name, sku, slug, image_url, category, status, active, deleted_at, stock_status, attributes`).in("id", productIds)
    : { data: [], error: null };
  if (productsResult.error) return jsonError("We couldn't load these products. Please try again.", 500);
  const rows = (productsResult.data ?? []) as unknown as Row[];

  const products = new Map<string, ReorderProduct>();
  for (const p of rows) {
    products.set(p.id, {
      id: p.id,
      name: p.name,
      sku: p.sku,
      slug: p.slug,
      image_url: p.image_url,
      available: !p.deleted_at && p.active !== false && p.status === "active" && p.stock_status !== "out_of_stock",
      quote_only: isQuoteOnly(p.attributes),
    });
  }

  const quotes = new Map<string, ReorderQuote>();
  const priceable = rows.filter((p) => products.get(p.id)?.available && !products.get(p.id)?.quote_only);
  if (priceable.length) {
    let pricing: Awaited<ReturnType<typeof loadPricing>>;
    try {
      pricing = await loadPricing(db, priceable);
    } catch {
      return jsonError("We couldn't price this order right now. Please try again in a moment.", 500);
    }

    // Legacy quantity packs for flat "print" products (business cards), as checkout does.
    const packIds = priceable.filter((p) => p.category === "print" && pricing.get(p.id)?.retail.method === "flat").map((p) => p.id);
    const packs = new Map<string, { option_key: string; cost_delta: number }[]>();
    if (packIds.length) {
      const packResult = await db.from("product_options").select("product_id, option_key, cost_delta").eq("option_group", "quantity").eq("active", true).in("product_id", packIds);
      if (packResult.error) return jsonError("We couldn't load pack prices. Please try again.", 500);
      for (const o of (packResult.data ?? []) as { product_id: string; option_key: string; cost_delta: number | string }[]) {
        packs.set(o.product_id, [...(packs.get(o.product_id) ?? []), { option_key: o.option_key, cost_delta: Number(o.cost_delta) || 0 }]);
      }
    }

    const byId = new Map(priceable.map((p) => [p.id, p]));
    for (const item of items) {
      const product = item.product_id ? byId.get(item.product_id) : undefined;
      const matrices = product ? pricing.get(product.id) : undefined;
      if (!product || !matrices) continue;
      const qty = Math.max(1, Math.round(Number(item.quantity || 1)));
      const options = (item.options ?? {}) as Record<string, unknown>;
      const productPacks = packs.get(product.id);
      if (productPacks?.length) {
        const pack = productPacks.find((p) => Number(p.option_key) === qty);
        const total = pack ? legacyPackTotal(Number(product.base_price) || 0, pack.cost_delta) : 0;
        quotes.set(item.id, total ? { ok: true, total, lockQuantity: true } : { ok: false, error: `${product.name} no longer comes in packs of ${qty}.` });
        continue;
      }
      const config = toConfig(options.config, qty);
      if (config.size_qty) config.size_qty = cleanSizeQty(config.size_qty, garmentSizes(matrices.retail.sizes));
      const quote = quoteProductPrice(matrices.retail, config);
      if (!quote.ok) quotes.set(item.id, { ok: false, error: quote.error });
      else if (!quote.total) quotes.set(item.id, { ok: false, error: `${product.name} doesn't have an online price right now.` });
      else quotes.set(item.id, { ok: true, total: quote.total, lockQuantity: matrices.retail.method === "run_size" });
    }
  }

  const ref = `#${orderResult.data.order_number || id.slice(0, 8)}`;
  return NextResponse.json(buildReorderLines(ref, items, products, quotes));
}
