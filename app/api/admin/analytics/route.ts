import { NextResponse } from "next/server";

import type { AnalyticsResponse, AnalyticsSummary, PerformanceTier, ProductPerformance } from "@/components/admin/analytics/analytics-types";
import { verifyAdminRequest } from "@/lib/admin/server-auth";
import { FINANCE_ROLES, OFFICE_STAFF_ROLES, roleIn } from "@/lib/rbac/roles";

// Analytics for /admin/analytics: per-product performance (orders, units,
// quotes, AI designs and mockups, design drafts, reviews, last ordered) plus
// store-wide KPIs. Front office only (OFFICE_STAFF_ROLES, the same tier as the
// sidebar item). Money (revenue, line totals, order totals, AOV) is only read
// and returned for FINANCE_ROLES; everyone else gets null. No customer
// contact details are returned to anyone.

export const dynamic = "force-dynamic";

const PAGE = 1000; // PostgREST's default row cap per request.
const MAX_ROWS = 20000;
const DAY = 86400 * 1000;
const NOT_SALES = new Set(["quote_requested", "cancelled", "refunded"]);

type Row = Record<string, unknown>;
type Page = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;

/** Reads every row (in pages of 1000, up to MAX_ROWS). Never throws. */
async function readAll(label: string, build: (from: number, to: number) => Page, warnings: string[]): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) {
      warnings.push(`${label} couldn't be read (${error.message}).`);
      return rows;
    }
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < PAGE) return rows;
  }
  warnings.push(`Only the latest ${MAX_ROWS.toLocaleString()} ${label} are counted.`);
  return rows;
}

/** A head-only count; null if the table can't be read. */
async function countOf(query: PromiseLike<{ count: number | null; error: unknown }>): Promise<number | null> {
  const { count, error } = await query;
  return error ? null : count ?? 0;
}

const str = (value: unknown) => (typeof value === "string" && value ? value : null);
const num = (value: unknown) => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const time = (value: unknown) => {
  const t = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(t) ? t : null;
};

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request, OFFICE_STAFF_ROLES);
  if (verified.error) return verified.error;

  const db = verified.adminClient;
  const finance = roleIn(verified.actor.role, FINANCE_ROLES);
  const warnings: string[] = [];
  const now = Date.now();
  const since30 = new Date(now - 30 * DAY).toISOString();

  const [products, orders, items, mockups, drafts, reviews, payments] = await Promise.all([
    readAll("products", (a, b) => db.from("products").select("id, sku, slug, name, category, status, active, image_url, created_at").order("created_at", { ascending: false }).range(a, b), warnings),
    readAll("orders", (a, b) => db.from("orders").select(finance ? "id, status, created_at, total" : "id, status, created_at").order("created_at", { ascending: false }).range(a, b), warnings),
    readAll("order items", (a, b) => db.from("order_items").select(finance ? "order_id, product_id, quantity, created_at, line_total" : "order_id, product_id, quantity, created_at").order("created_at", { ascending: false }).range(a, b), warnings),
    readAll("AI designs", (a, b) => db.from("ai_mockups").select("product_id, kind, status, created_at").neq("kind", "product_photo").order("created_at", { ascending: false }).range(a, b), warnings),
    readAll("design drafts", (a, b) => db.from("design_drafts").select("product_id, product_key, order_id, created_at").order("created_at", { ascending: false }).range(a, b), warnings),
    readAll("reviews", (a, b) => db.from("reviews").select("product_id, rating, status").range(a, b), warnings),
    finance
      ? readAll("payments", (a, b) => db.from("payments").select("amount, status, received_at, created_at").eq("status", "paid").order("created_at", { ascending: false }).range(a, b), warnings)
      : Promise.resolve([] as Row[]),
  ]);

  const head = (table: string) => db.from(table).select("id", { count: "exact", head: true });
  const [jobs, activeJobs, messages, unread, newCustomers, cardViews, cardLeads] = await Promise.all([
    countOf(head("production_jobs")),
    countOf(head("production_jobs").not("status", "in", "(ready,completed)")),
    countOf(head("messages")),
    countOf(head("messages").is("read_at", null).eq("direction", "inbound")),
    countOf(head("users").eq("role", "customer").gte("created_at", since30)),
    countOf(head("digital_card_events").eq("event_type", "view").gte("created_at", since30)),
    countOf(head("digital_card_events").eq("event_type", "lead_submit").gte("created_at", since30)),
  ]);

  // ─── Orders ───────────────────────────────────────────────────────────────
  const orderStatus = new Map<string, string>();
  let salesOrders = 0;
  let salesOrders30 = 0;
  let quoteOrders = 0;
  let orderValue = 0;
  for (const order of orders) {
    const id = str(order.id);
    const status = str(order.status) ?? "new";
    if (!id) continue;
    orderStatus.set(id, status);
    if (status === "quote_requested") quoteOrders += 1;
    if (NOT_SALES.has(status)) continue;
    salesOrders += 1;
    if ((time(order.created_at) ?? 0) >= now - 30 * DAY) salesOrders30 += 1;
    orderValue += num(order.total);
  }

  // ─── Per product ──────────────────────────────────────────────────────────
  type Acc = {
    orders: Set<string>;
    quotes: Set<string>;
    units: number;
    units90: number;
    unitsPrev90: number;
    revenue: number;
    aiDesigns: number;
    aiMockups: number;
    drafts: number;
    draftsOrdered: number;
    reviews: number;
    ratingSum: number;
    rated: number;
    first: number | null;
    last: number | null;
  };
  const acc = new Map<string, Acc>();
  const get = (productId: string) => {
    let a = acc.get(productId);
    if (!a) {
      a = { orders: new Set(), quotes: new Set(), units: 0, units90: 0, unitsPrev90: 0, revenue: 0, aiDesigns: 0, aiMockups: 0, drafts: 0, draftsOrdered: 0, reviews: 0, ratingSum: 0, rated: 0, first: null, last: null };
      acc.set(productId, a);
    }
    return a;
  };

  for (const item of items) {
    const productId = str(item.product_id);
    const orderId = str(item.order_id);
    if (!productId || !orderId) continue;
    const status = orderStatus.get(orderId);
    if (!status) continue; // order past the row cap
    const a = get(productId);
    if (status === "quote_requested") {
      a.quotes.add(orderId);
      continue;
    }
    if (NOT_SALES.has(status)) continue;
    const qty = Math.max(0, num(item.quantity));
    const t = time(item.created_at);
    a.orders.add(orderId);
    a.units += qty;
    a.revenue += num(item.line_total);
    if (t !== null) {
      if (t >= now - 90 * DAY) a.units90 += qty;
      else if (t >= now - 180 * DAY) a.unitsPrev90 += qty;
      if (a.first === null || t < a.first) a.first = t;
      if (a.last === null || t > a.last) a.last = t;
    }
  }

  let aiDesigns30 = 0;
  for (const row of mockups) {
    if (row.status !== "succeeded") continue;
    if ((time(row.created_at) ?? 0) >= now - 30 * DAY) aiDesigns30 += 1;
    const productId = str(row.product_id);
    if (!productId) continue;
    if (row.kind === "ai_design") get(productId).aiDesigns += 1;
    else get(productId).aiMockups += 1;
  }

  // Drafts from the public designer may only carry a product key (slug or SKU).
  const byKey = new Map<string, string>();
  for (const product of products) {
    const id = str(product.id);
    if (!id) continue;
    for (const key of [str(product.slug), str(product.sku)]) if (key) byKey.set(key.toLowerCase(), id);
  }
  let drafts30 = 0;
  for (const row of drafts) {
    if ((time(row.created_at) ?? 0) >= now - 30 * DAY) drafts30 += 1;
    const productId = str(row.product_id) ?? byKey.get((str(row.product_key) ?? "").toLowerCase()) ?? null;
    if (!productId) continue;
    const a = get(productId);
    a.drafts += 1;
    if (str(row.order_id)) a.draftsOrdered += 1;
  }

  for (const row of reviews) {
    const productId = str(row.product_id);
    if (!productId) continue;
    const a = get(productId);
    a.reviews += 1;
    if (row.status === "approved" && num(row.rating) > 0) {
      a.ratingSum += num(row.rating);
      a.rated += 1;
    }
  }

  // Top sellers: the best fifth (at least one) by units in the last 90 days.
  const recent = [...acc.entries()].filter(([, a]) => a.units90 > 0).sort((x, y) => y[1].units90 - x[1].units90);
  const topCount = recent.length ? Math.max(1, Math.ceil(recent.length * 0.2)) : 0;
  const top = new Set(recent.slice(0, topCount).map(([id]) => id));
  const tierOf = (id: string, a: Acc | undefined): PerformanceTier => {
    if (!a) return "idle";
    if (top.has(id)) return "top";
    if (a.units90 > 0) return "selling";
    if (a.units > 0) return "slowing";
    if (a.aiDesigns + a.aiMockups + a.drafts + a.quotes.size > 0) return "interest";
    return "idle";
  };
  const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());

  const productRows: ProductPerformance[] = products
    .filter((product) => str(product.id))
    .map((product) => {
      const id = str(product.id) as string;
      const a = acc.get(id);
      return {
        id,
        name: str(product.name) ?? "Untitled product",
        sku: str(product.sku),
        slug: str(product.slug),
        category: str(product.category) ?? "Uncategorized",
        status: str(product.status),
        active: product.active !== false,
        image_url: str(product.image_url),
        created_at: str(product.created_at),
        orders: a?.orders.size ?? 0,
        units: a?.units ?? 0,
        units_90d: a?.units90 ?? 0,
        units_prev_90d: a?.unitsPrev90 ?? 0,
        quotes: a?.quotes.size ?? 0,
        revenue: finance ? Math.round((a?.revenue ?? 0) * 100) / 100 : null,
        ai_designs: a?.aiDesigns ?? 0,
        ai_mockups: a?.aiMockups ?? 0,
        drafts: a?.drafts ?? 0,
        drafts_ordered: a?.draftsOrdered ?? 0,
        reviews: a?.reviews ?? 0,
        rating: a && a.rated ? Math.round((a.ratingSum / a.rated) * 10) / 10 : null,
        first_ordered_at: iso(a?.first ?? null),
        last_ordered_at: iso(a?.last ?? null),
        tier: tierOf(id, a),
      };
    });

  let revenue: number | null = null;
  let revenue30: number | null = null;
  if (finance) {
    revenue = 0;
    revenue30 = 0;
    for (const payment of payments) {
      const amount = num(payment.amount);
      revenue += amount;
      if ((time(payment.received_at) ?? time(payment.created_at) ?? 0) >= now - 30 * DAY) revenue30 += amount;
    }
  }

  const summary: AnalyticsSummary = {
    orders: salesOrders,
    orders_30d: salesOrders30,
    quotes: quoteOrders,
    revenue,
    revenue_30d: revenue30,
    aov: finance ? (salesOrders ? Math.round((orderValue / salesOrders) * 100) / 100 : 0) : null,
    jobs,
    active_jobs: activeJobs,
    messages,
    unread_messages: unread,
    new_customers_30d: newCustomers,
    ai_designs_30d: aiDesigns30,
    drafts_30d: drafts30,
    card_views_30d: cardViews,
    card_leads_30d: cardLeads,
  };

  const body: AnalyticsResponse = { finance, summary, products: productRows, warnings, generated_at: new Date(now).toISOString() };
  return NextResponse.json(body);
}
