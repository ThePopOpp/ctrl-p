import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { legacyPackTotal } from "@/lib/pricing/legacy-packs";
import { getServerSupabaseConfig, jsonError, serverEnv } from "@/lib/admin/server-auth";
import { sendOrderConfirmation } from "@/lib/email/order-emails";
import { publicRecordOwner } from "@/lib/security/public-ownership";
import { cleanSizeQty, garmentSizes, quoteProductPrice, type PriceConfig, type PricingProduct } from "@/lib/pricing/product-price";
import { colorsForStyle, garmentColors } from "@/lib/products/garment-colors";
import { loadPricing, PRICING_PRODUCT_COLUMNS } from "@/lib/products/pricing-server";
import { isQuoteOnly } from "@/lib/products/quote-only";
import { isColorMatchSlug, normalizeHex, paintedLineName, paintLabel } from "@/lib/wall-studio/color-match";
import { billedSqft, computeInstall, pricingRulesFromRows } from "@/lib/wall-studio/pricing";
import type { InstallFactors, WsCategory } from "@/lib/wall-studio/types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


/** Only the fields a PriceConfig may carry; anything else from the client is dropped. */
function cleanConfig(raw: unknown, qty: number): PriceConfig {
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
    // Validated against the product's sizes once its matrix is loaded.
    size_qty: c.size_qty && typeof c.size_qty === "object" && !Array.isArray(c.size_qty) ? (c.size_qty as Record<string, number>) : null,
  };
}

type SquarePaymentLinkResponse = {
  payment_link?: { id?: string; url?: string; order_id?: string };
  errors?: Array<{ detail?: string; code?: string }>;
};

function squareConfig() {
  const environment = serverEnv("SQUARE_ENVIRONMENT").toLowerCase() === "production" ? "production" : "sandbox";
  const accessToken = environment === "production"
    ? serverEnv("SQUARE_PRODUCTION_ACCESS_TOKEN")
    : serverEnv("SQUARE_SANDBOX_ACCESS_TOKEN");
  const locationId = environment === "production"
    ? serverEnv("SQUARE_PRODUCTION_LOCATION_ID") || serverEnv("SQUARE_LOCATION_ID")
    : serverEnv("SQUARE_SANDBOX_LOCATION_ID") || serverEnv("SQUARE_LOCATION_ID");
  const applicationId = environment === "production"
    ? serverEnv("SQUARE_PRODUCTION_APPLICATION_ID")
    : serverEnv("SQUARE_SANDBOX_APPLICATION_ID");
  const currency = (serverEnv("SQUARE_CURRENCY") || "USD").toUpperCase();
  const apiVersion = serverEnv("SQUARE_API_VERSION") || "2026-01-22";
  const baseUrl = environment === "production" ? "https://connect.squareup.com" : "https://connect.squareupsandbox.com";
  return { accessToken, locationId, applicationId, currency, apiVersion, baseUrl, environment };
}

function toCents(amount: number) {
  return Math.round(amount * 100);
}

export async function POST(request: Request) {
  const config = getServerSupabaseConfig();
  if (config.error) return config.error;

  const body = await request.json().catch(() => null) as {
    items?: Array<{
      product_id: string;
      quantity: number;
      unit_price: number;
      name: string;
      line_id?: string;
      config?: PriceConfig;
      summary?: string;
      design_draft_id?: string | null;
      mockup_url?: string | null;
      /** Product page (components/shop/configurator): project name / P.O. */
      project_name?: string;
      /** Artwork uploaded on the product page (artwork_files ids, app/api/shop/artwork). */
      artwork?: Array<{ side?: string; artwork_file_id?: string; filename?: string }>;
      artwork_mode?: string;
      shipping_pref?: string;
      print_coverage?: string;
      wallStudio?:
        | { kind: "wall_design"; wsProductId: string; category: WsCategory; w: number; h: number; sqft: number; paint?: string }
        | { kind: "wall_install"; factors: InstallFactors };
    }>;
    coupon_code?: string;
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: string;
    company?: string;
    shipping_method?: string;
    customer_notes?: string;
  } | null;

  if (!body?.items?.length) return jsonError("At least one item is required.");

  const email = String(body.email || "").trim().toLowerCase();
  if (!email) return jsonError("Email address is required.");

  const firstName = String(body.first_name || "").trim();
  const lastName = String(body.last_name || "").trim();
  if (!firstName || !lastName) return jsonError("First and last name are required.");

  const db = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Split into normal catalog lines and Wall Studio lines (designs / installation).
  const normalItems = body.items.filter((i) => !i.wallStudio);
  const wallDesignItems = body.items.filter((i) => i.wallStudio?.kind === "wall_design");
  const wallInstallItems = body.items.filter((i) => i.wallStudio?.kind === "wall_install");

  const lineItems: {
    product_id: string | null;
    name: string;
    sku?: string;
    quantity: number;
    unit_price: number;
    unit_cost?: number;
    line_total: number;
    options?: Record<string, unknown>;
    design_draft_id?: string | null;
    /** Front artwork; every file of the line is linked to the order after insert. */
    artwork_file_id?: string | null;
    artwork_file_ids?: string[];
  }[] = [];
  let subtotal = 0;

  // The signed-in customer, when the browser sends a session token: the order is
  // linked to this account (and its saved designer drafts); checkout works without it.
  let authUserId: string | null = null;
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (bearer) {
    const authResult = await createClient(config.supabaseUrl, config.publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    }).auth.getUser(bearer).catch(() => null);
    authUserId = authResult?.data.user?.id ?? null;
  }

  // ── Normal catalog items: every line is re-priced here from the product's
  //    retail matrix (lib/pricing/product-price.ts). The browser's unit_price is
  //    ignored; the price the customer saw on the product page comes from the
  //    same quoteProductPrice(), so they match. ──
  if (normalItems.length) {
    const productIds = [...new Set(normalItems.map((item) => String(item.product_id || "")))].filter((id) => UUID_RE.test(id));
    const productsResult = productIds.length
      ? await db
          .from("products")
          .select(`${PRICING_PRODUCT_COLUMNS}, name, sku, category, base_cost, status, active, deleted_at, stock_status, attributes`)
          .in("id", productIds)
      : { data: [], error: null };
    if (productsResult.error) return jsonError("We couldn't load the products in your cart. Please try again.", 500);
    type CheckoutProduct = PricingProduct & {
      name: string;
      sku: string;
      category: string | null;
      base_cost: number | string | null;
      status: string | null;
      active: boolean | null;
      deleted_at: string | null;
      stock_status: string | null;
    };
    const products = (productsResult.data ?? []) as unknown as CheckoutProduct[];
    const productMap = new Map(products.map((p) => [p.id, p]));

    let pricing: Awaited<ReturnType<typeof loadPricing>>;
    try {
      pricing = await loadPricing(db, products);
    } catch {
      return jsonError("We couldn't price your cart right now. Please try again in a moment.", 500);
    }

    // Legacy quantity packs for flat "print" products (business cards).
    const packProductIds = products
      .filter((p) => p.category === "print" && pricing.get(p.id)?.retail.method === "flat")
      .map((p) => p.id);
    const packs = new Map<string, { option_key: string; cost_delta: number }[]>();
    if (packProductIds.length) {
      const packResult = await db
        .from("product_options")
        .select("product_id, option_key, cost_delta")
        .eq("option_group", "quantity")
        .eq("active", true)
        .in("product_id", packProductIds);
      // Never fall through to flat pricing on a failed lookup: that would bill base_price × 500.
      if (packResult.error) return jsonError("We couldn't load pack prices. Please try again.", 500);
      for (const o of (packResult.data ?? []) as { product_id: string; option_key: string; cost_delta: number | string }[]) {
        packs.set(o.product_id, [...(packs.get(o.product_id) ?? []), { option_key: o.option_key, cost_delta: Number(o.cost_delta) || 0 }]);
      }
    }

    // Saved designs: only drafts that belong to the signed-in customer are linked.
    const draftIds = [...new Set(normalItems.map((i) => String(i.design_draft_id || "")).filter((id) => UUID_RE.test(id)))];
    const ownedDrafts = new Set<string>();
    if (draftIds.length && authUserId) {
      const draftResult = await db.from("design_drafts").select("id").in("id", draftIds).eq("user_id", authUserId);
      for (const d of (draftResult.data ?? []) as { id: string }[]) ownedDrafts.add(d.id);
    }

    // Uploaded artwork: only the signed-in customer's own files that aren't on an order yet are linked.
    const artworkIds = [...new Set(normalItems.flatMap((i) => (Array.isArray(i.artwork) ? i.artwork : []).map((a) => String(a?.artwork_file_id || ""))).filter((id) => UUID_RE.test(id)))].slice(0, 100);
    const ownedArtwork = new Set<string>();
    if (artworkIds.length && authUserId) {
      const artResult = await db.from("artwork_files").select("id").in("id", artworkIds).eq("user_id", authUserId).is("order_id", null);
      for (const a of (artResult.data ?? []) as { id: string }[]) ownedArtwork.add(a.id);
    }

    for (const item of normalItems) {
      const label = String(item.name || "An item in your cart").slice(0, 120);
      const product = productMap.get(String(item.product_id || ""));
      if (!product || product.deleted_at || product.active === false || product.status !== "active") {
        return jsonError(`${product?.name ?? label} is no longer available. Please remove it from your cart and try again.`, 400);
      }
      if (product.stock_status === "out_of_stock") return jsonError(`${product.name} is out of stock.`, 409);
      // Quote-only products (channel letters, …) have no online price: they are quoted by hand.
      if (isQuoteOnly((product as { attributes?: unknown }).attributes)) {
        return jsonError(`${product.name} is priced by quote. Please remove it from your cart and request a quote on its product page.`, 400);
      }

      const quantity = Math.max(1, Math.round(Number(item.quantity || 1)));
      const matrices = pricing.get(product.id);
      if (!matrices) return jsonError(`We couldn't price ${product.name}. Please try again.`, 400);
      const priceConfig = cleanConfig(item.config, quantity);
      // Apparel color: must be one the product offers for this garment / hat style.
      const colors = garmentColors((product as { attributes?: unknown }).attributes);
      if (colors.length) {
        const offered = colorsForStyle(colors, priceConfig.stock).find((c) => c.name.toLowerCase() === (priceConfig.color ?? "").toLowerCase());
        if (priceConfig.color && !offered) return jsonError(`${priceConfig.color} isn't available for ${product.name}${priceConfig.stock ? ` (${priceConfig.stock})` : ""}. Please choose another color.`, 400);
        priceConfig.color = offered?.name ?? null;
      } else {
        priceConfig.color = null;
      }
      // Apparel size breakdown: only sizes this product offers; recorded in canonical form.
      if (priceConfig.size_qty) {
        priceConfig.size_qty = cleanSizeQty(priceConfig.size_qty, garmentSizes(matrices.retail.sizes));
        if (!priceConfig.size_qty) return jsonError(`${product.name}: choose at least one size.`, 400);
      }
      const summary = typeof item.summary === "string" ? item.summary.slice(0, 300) : null;

      let lineTotal: number;
      let unitCostTotal: number;
      let breakdown: unknown = null;
      const productPacks = packs.get(product.id);
      if (productPacks?.length) {
        const pack = productPacks.find((p) => Number(p.option_key) === quantity);
        if (!pack) {
          const choices = productPacks.map((p) => Number(p.option_key)).filter(Boolean).sort((a, b) => a - b);
          return jsonError(`${product.name} comes in packs of ${choices.join(", ")}. Please choose one of those quantities.`, 400);
        }
        lineTotal = legacyPackTotal(Number(product.base_price) || 0, pack.cost_delta);
        if (!lineTotal) return jsonError(`${product.name} doesn't have a price yet. Please contact us to order it.`, 400);
        unitCostTotal = (Number(product.base_cost) || 0) + pack.cost_delta;
        breakdown = { pack: quantity };
      } else {
        const quote = quoteProductPrice(matrices.retail, priceConfig);
        if (!quote.ok) return jsonError(`${product.name}: ${quote.error}`, 400);
        if (!quote.total) return jsonError(`${product.name} doesn't have a price yet. Please contact us to order it.`, 400);
        lineTotal = quote.total;
        breakdown = quote.breakdown;
        if (matrices.retail.method === "flat") {
          unitCostTotal = (Number(product.base_cost) || 0) * quantity;
        } else {
          const cost = quoteProductPrice(matrices.cost, priceConfig);
          unitCostTotal = cost.ok ? cost.total : 0;
        }
      }

      const draftId = item.design_draft_id && UUID_RE.test(item.design_draft_id) ? item.design_draft_id : null;
      const linkedDraft = draftId && ownedDrafts.has(draftId) ? draftId : null;
      const mockupUrl = typeof item.mockup_url === "string" && /^https?:\/\//i.test(item.mockup_url) ? item.mockup_url.slice(0, 1000) : null;
      const projectName = typeof item.project_name === "string" ? item.project_name.trim().slice(0, 120) : "";
      const artworkRefs = (Array.isArray(item.artwork) ? item.artwork : [])
        .filter((a) => a && UUID_RE.test(String(a.artwork_file_id || "")))
        .slice(0, 4)
        .map((a) => ({ side: a.side === "back" ? "back" : "front", artwork_file_id: String(a.artwork_file_id), filename: String(a.filename || "").slice(0, 200) }));
      const linkedArtwork = artworkRefs.filter((a) => ownedArtwork.has(a.artwork_file_id));
      const unlinkedArtwork = artworkRefs.filter((a) => !ownedArtwork.has(a.artwork_file_id)).map((a) => a.artwork_file_id);
      const artworkMode = ["upload", "later", "design", "hire"].includes(String(item.artwork_mode)) ? String(item.artwork_mode) : null;
      const shippingPref = typeof item.shipping_pref === "string" ? item.shipping_pref.slice(0, 40) : null;

      lineItems.push({
        product_id: product.id,
        name: summary ? `${product.name} (${summary})`.slice(0, 250) : product.name,
        sku: product.sku,
        quantity,
        unit_price: Number((lineTotal / quantity).toFixed(2)),
        unit_cost: Number((unitCostTotal / quantity).toFixed(2)),
        line_total: lineTotal,
        options: {
          config: priceConfig,
          summary,
          breakdown,
          mockup_url: mockupUrl,
          ...(item.line_id ? { line_id: String(item.line_id).slice(0, 120) } : {}),
          ...(draftId && !linkedDraft ? { unlinked_design_draft_id: draftId } : {}),
          ...(projectName ? { project_name: projectName } : {}),
          ...(linkedArtwork.length ? { artwork: linkedArtwork } : {}),
          ...(unlinkedArtwork.length ? { unlinked_artwork_file_ids: unlinkedArtwork } : {}),
          ...(artworkMode ? { artwork_mode: artworkMode } : {}),
          ...(shippingPref ? { shipping_pref: shippingPref } : {}),
          ...(item.print_coverage === "full" ? { print_coverage: "full" } : {}),
        },
        design_draft_id: linkedDraft,
        artwork_file_id: (linkedArtwork.find((a) => a.side === "front") ?? linkedArtwork[0])?.artwork_file_id ?? null,
        artwork_file_ids: linkedArtwork.map((a) => a.artwork_file_id),
      });
      subtotal += lineTotal;
    }
  }

  // ── Wall Studio lines (recomputed from ws_products + ws_pricing_rules) ──
  if (wallDesignItems.length || wallInstallItems.length) {
    const rulesResult = await db.from("ws_pricing_rules").select("key, value");
    const rules = pricingRulesFromRows(rulesResult.data ?? []);

    const wsIds = wallDesignItems.map((i) => (i.wallStudio as { wsProductId: string }).wsProductId);
    const wsResult = await db.from("ws_products").select("id, name, slug, price_per_sqft, category").in("id", wsIds);
    if (wsResult.error) return jsonError(wsResult.error.message, 400);
    const wsMap = new Map((wsResult.data ?? []).map((p) => [p.id, p]));

    const wallForInstall: { category: WsCategory; sqft: number; h: number }[] = [];

    for (const item of wallDesignItems) {
      const meta = item.wallStudio as { wsProductId: string; w: number; h: number; paint?: unknown };
      const p = wsMap.get(meta.wsProductId);
      if (!p) return jsonError(`Wall design not found: ${meta.wsProductId}`, 404);

      const paint = isColorMatchSlug(String(p.slug)) ? normalizeHex(meta.paint) : null;
      const billed = billedSqft(meta.w, meta.h, rules);
      const materials = Number((billed * Number(p.price_per_sqft)).toFixed(2));
      if (Math.abs(materials - Number(item.unit_price)) > 0.01) {
        return jsonError("Wall pricing changed — please review your cart.", 409);
      }
      lineItems.push({
        product_id: null,
        // Painted lines are named here so the exact colour code is always on the order.
        name: paint ? paintedLineName(String(p.name), paint, meta.w, meta.h) : item.name || p.name,
        sku: `WS-${String(p.slug).toUpperCase()}`,
        quantity: 1,
        unit_price: materials,
        line_total: materials,
        options: {
          kind: "wall_design",
          ws_product_id: p.id,
          w: meta.w,
          h: meta.h,
          sqft: billed,
          category: p.category,
          // Color-match designs: the shopper's paint colour (the shop confirms the match).
          ...(paint ? { paint, paint_name: paintLabel(paint), summary: `Paint ${paintLabel(paint)}` } : {}),
        },
      });
      subtotal += materials;
      wallForInstall.push({ category: p.category as WsCategory, sqft: billed, h: meta.h });
    }

    for (const item of wallInstallItems) {
      if (!wallForInstall.length) return jsonError("Installation requires at least one wall design.", 400);
      let sqft = 0;
      let maxHeightFt = 0;
      let rateWeighted = 0;
      for (const w of wallForInstall) {
        sqft += w.sqft;
        maxHeightFt = Math.max(maxHeightFt, w.h);
        rateWeighted += w.sqft * rules.installBaseRates[w.category];
      }
      const factors = (item.wallStudio as { factors: InstallFactors }).factors;
      const est = computeInstall({ sqft, maxHeightFt, blendedBaseRate: sqft ? rateWeighted / sqft : 0, factors }, rules);
      if (Math.abs(est.total - Number(item.unit_price)) > 0.01) {
        return jsonError("Installation total changed — please reopen the Installation quote.", 409);
      }
      lineItems.push({
        product_id: null,
        name: "Professional installation",
        sku: "WS-INSTALL",
        quantity: 1,
        unit_price: est.total,
        line_total: est.total,
        options: { kind: "wall_install", factors, lines: est.lines },
      });
      subtotal += est.total;
    }
  }

  if (!lineItems.length) return jsonError("At least one item is required.");
  subtotal = Number(subtotal.toFixed(2));

  // Validate and apply coupon
  let couponId: string | null = null;
  let discountAmount = 0;

  if (body.coupon_code) {
    const couponCode = String(body.coupon_code).trim().toUpperCase();
    const couponResult = await db
      .from("coupons")
      .select("id, discount_type, discount_value, min_order_total, max_uses, uses_count, expires_at, active")
      .eq("code", couponCode)
      .eq("active", true)
      .maybeSingle();

    if (!couponResult.data) return jsonError("Coupon code is not valid or expired.", 422);

    const coupon = couponResult.data;
    if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) return jsonError("This coupon has expired.", 422);
    if (coupon.max_uses !== null && coupon.uses_count >= coupon.max_uses) return jsonError("This coupon has reached its usage limit.", 422);
    if (coupon.min_order_total !== null && subtotal < Number(coupon.min_order_total)) {
      return jsonError(`This coupon requires a minimum order total of $${Number(coupon.min_order_total).toFixed(2)}.`, 422);
    }

    discountAmount = coupon.discount_type === "percentage"
      ? Number(((subtotal * Number(coupon.discount_value)) / 100).toFixed(2))
      : Math.min(Number(coupon.discount_value), subtotal);

    couponId = coupon.id;
  }

  const total = Number(Math.max(0, subtotal - discountAmount).toFixed(2));

  // The order belongs to the signed-in customer only. A guest order is never
  // linked to an account by the typed email (anyone could type anyone's email);
  // it keeps customer_email, and the dashboard shows it to whoever has that
  // confirmed email.
  const userId = publicRecordOwner(authUserId);

  // Create order
  const orderResult = await db
    .from("orders")
    .insert({
      user_id: userId,
      status: "awaiting_payment",
      payment_status: "pending",
      production_status: "new",
      company: body.company?.trim() || null,
      customer_email: email,
      customer_phone: String(body.phone || "").trim() || null,
      customer_notes: String(body.customer_notes || "").trim() || null,
      shipping_method: body.shipping_method || "pickup",
      pickup_shipping_method: body.shipping_method || "pickup",
      subtotal,
      discount_amount: discountAmount || null,
      coupon_id: couponId,
      total,
    })
    .select("id, order_number, status, payment_status, total")
    .single();

  if (orderResult.error) return jsonError(orderResult.error.message, 400);
  const order = orderResult.data as { id: string; order_number: string; status: string; payment_status: string; total: number | string };

  // Create order items
  const orderItemInserts = lineItems.map((item) => ({
    order_id: order.id,
    product_id: item.product_id,
    quantity: item.quantity,
    unit_cost: item.unit_cost ?? 0,
    unit_price: item.unit_price,
    line_total: item.line_total,
    options: item.options ?? {},
    design_draft_id: item.design_draft_id ?? null,
    artwork_file_id: item.artwork_file_id ?? null,
    proof_required: true,
  }));

  const itemsResult = await db.from("order_items").insert(orderItemInserts).select("id, design_draft_id, artwork_file_id");
  if (itemsResult.error) return jsonError(itemsResult.error.message, 400);

  // Hand saved designs over to the order (only the customer's own drafts were linked above).
  for (const row of (itemsResult.data ?? []) as { id: string; design_draft_id: string | null }[]) {
    if (!row.design_draft_id || !authUserId) continue;
    await db
      .from("design_drafts")
      .update({ order_id: order.id, order_item_id: row.id, status: "ordered" })
      .eq("id", row.design_draft_id)
      .eq("user_id", authUserId)
      .in("status", ["draft", "ready_for_review", "ordered"]);
  }

  // Hand uploaded artwork over to the order (only the customer's own, unlinked files were kept above).
  for (const row of (itemsResult.data ?? []) as { id: string; artwork_file_id: string | null }[]) {
    if (!row.artwork_file_id || !authUserId) continue;
    const ids = lineItems.find((l) => l.artwork_file_id === row.artwork_file_id)?.artwork_file_ids ?? [row.artwork_file_id];
    await db
      .from("artwork_files")
      .update({ order_id: order.id, order_item_id: row.id })
      .in("id", ids)
      .eq("user_id", authUserId)
      .is("order_id", null);
  }

  // Create production job for the first item
  if (itemsResult.data?.[0]) {
    await db.from("production_jobs").insert({
      order_id: order.id,
      order_item_id: itemsResult.data[0].id,
      status: "new",
      priority: 100,
      station: "Prepress",
    });
  }

  // Increment coupon uses_count
  if (couponId) {
    const currentCoupon = await db.from("coupons").select("uses_count").eq("id", couponId).single();
    if (currentCoupon.data) {
      await db.from("coupons").update({ uses_count: (currentCoupon.data.uses_count || 0) + 1 }).eq("id", couponId);
    }
  }

  // Create Square payment link
  const sq = squareConfig();
  if (!sq.accessToken || !sq.locationId) {
    return jsonError("Square is not configured.", 501);
  }

  const appUrl = serverEnv("PUBLIC_APP_URL") || "https://controlp.io";
  const redirectUrl = `${appUrl.replace(/\/$/, "")}/checkout/confirmation?order_id=${order.id}`;

  // A line whose total isn't exactly unit × quantity (run-size packages, packs)
  // goes to Square as one line at its total so Square charges the order total.
  const squareLineItems = lineItems.map((item) =>
    toCents(item.unit_price) * item.quantity === toCents(item.line_total)
      ? { name: item.name, quantity: String(item.quantity), base_price_money: { amount: toCents(item.unit_price), currency: sq.currency } }
      : { name: `${item.name} × ${item.quantity}`, quantity: "1", base_price_money: { amount: toCents(item.line_total), currency: sq.currency } },
  );

  // Add discount line item if applicable
  if (discountAmount > 0) {
    squareLineItems.push({
      name: "Discount",
      quantity: "1",
      base_price_money: { amount: -toCents(discountAmount), currency: sq.currency },
    });
  }

  const squareResponse = await fetch(`${sq.baseUrl}/v2/online-checkout/payment-links`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${sq.accessToken}`,
      "Content-Type": "application/json",
      "Square-Version": sq.apiVersion,
    },
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      order: {
        location_id: sq.locationId,
        line_items: squareLineItems,
      },
      checkout_options: {
        redirect_url: redirectUrl,
        accepted_payment_methods: { card: true, apple_pay: true, google_pay: true, cash_app_pay: true },
      },
      pre_populated_data: {
        buyer_email: email,
        buyer_phone_number: body.phone?.trim() || undefined,
      },
    }),
  });

  const squarePayload = await squareResponse.json().catch(() => ({})) as SquarePaymentLinkResponse;
  if (!squareResponse.ok || !squarePayload.payment_link?.url) {
    const msg = squarePayload.errors?.[0]?.detail || "Square could not create a payment link.";
    return jsonError(msg, squareResponse.status || 400);
  }

  const squareLink = squarePayload.payment_link;

  // Create payment record
  await db.from("payments").insert({
    order_id: order.id,
    user_id: userId,
    provider: "square",
    provider_payment_id: squareLink.id || squareLink.order_id || null,
    method: "payment_link",
    status: "pending",
    amount: total,
    currency: sq.currency.toLowerCase(),
    notes: `Online checkout order ${order.order_number}`,
    payment_link_url: squareLink.url,
    billing_contact: {
      customer: { first_name: firstName, last_name: lastName, email, phone: body.phone?.trim() || "" },
      square: { environment: sq.environment, payment_link_id: squareLink.id || null, square_order_id: squareLink.order_id || null },
    },
    // Cost stays internal: payment records can be shown to the customer.
    line_items: lineItems.map(({ unit_cost: _cost, artwork_file_ids: _files, ...line }) => line),
    subtotal,
    tax_amount: 0,
    discount_amount: discountAmount || 0,
    balance_due: total,
    document_status: "not_generated",
    delivery_status: "created",
  });

  // Create admin notification (non-blocking)
  try {
    await db.from("admin_notifications").insert({
      type: "new_order",
      title: `New order #${order.order_number}`,
      body: `${firstName} ${lastName} · ${lineItems.length} item${lineItems.length !== 1 ? "s" : ""} · $${total.toFixed(2)}`,
      order_id: order.id,
      user_id: userId,
      meta: { customer_email: email, total, items_count: lineItems.length },
    });
  } catch { /* non-fatal */ }

  // Send order confirmation email (non-blocking)
  sendOrderConfirmation({
    to: email,
    customerName: `${firstName} ${lastName}`.trim(),
    orderNumber: order.order_number,
    orderId: order.id,
    items: lineItems.map((item) => ({ name: item.name, quantity: item.quantity, unit_price: item.unit_price, line_total: item.line_total })),
    subtotal,
    discountAmount: discountAmount || null,
    total,
    paymentLinkUrl: squareLink.url,
    shippingMethod: body.shipping_method || "pickup",
  }).catch(() => { /* email failures are non-fatal */ });

  return NextResponse.json({
    order_id: order.id,
    order_number: order.order_number,
    payment_link_url: squareLink.url,
    total,
  });
}
