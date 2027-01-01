import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { loadOrderLines, quoteDocumentUrl } from "@/lib/admin/quote-documents";
import type { McpContext } from "../auth";
import { ToolError, defineTool } from "../audit";
import { getTable, redact } from "../schema";

// `search` and `fetch` in the exact shape ChatGPT's connectors, deep research
// and company knowledge expect (Claude uses them too):
//   search {query} → {"results":[{id,title,url}]}
//   fetch  {id}    → {id,title,text,url,metadata}
// over the main business records. Ids look like "order:<uuid>".

type Row = Record<string, unknown>;

type Kind = {
  table: string;
  label: string;
  // Text columns searched with ilike.
  search: string[];
  columns: string;
  filter?: (q: any) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  title: (r: Row) => string;
  url: (ctx: McpContext, r: Row) => string;
};

const money = (v: unknown) => (v == null || v === "" ? "" : `$${Number(v).toFixed(2)}`);
const s = (v: unknown) => (v == null ? "" : String(v));
const join = (...parts: unknown[]) => parts.map(s).filter(Boolean).join(" · ");

export const KINDS: Record<string, Kind> = {
  order: {
    table: "orders", label: "Order",
    search: ["order_number", "customer_email", "company", "customer_phone", "notes", "internal_notes"],
    columns: "id, order_number, status, payment_status, production_status, total, company, customer_email, created_at",
    filter: (q) => q.neq("status", "quote_requested"),
    title: (r) => `Order ${s(r.order_number)} — ${join(r.company || r.customer_email, r.status, money(r.total))}`,
    url: (ctx, r) => `${ctx.origin}/admin/orders?order=${r.id}`,
  },
  quote: {
    table: "orders", label: "Quote",
    search: ["order_number", "customer_email", "company", "customer_phone", "notes"],
    columns: "id, order_number, status, total, company, customer_email, created_at",
    filter: (q) => q.eq("status", "quote_requested"),
    title: (r) => `Quote ${s(r.order_number)} — ${join(r.company || r.customer_email, money(r.total))}`,
    url: (_ctx, r) => quoteDocumentUrl(String(r.id)),
  },
  product: {
    table: "products", label: "Product",
    search: ["name", "sku", "slug", "category", "short_description", "vendor_sku"],
    columns: "id, name, sku, slug, category, status, base_price, created_at",
    filter: (q) => q.is("deleted_at", null),
    title: (r) => `${s(r.name)} — ${join(r.sku, r.category, r.status, money(r.base_price))}`,
    url: (ctx, r) => `${ctx.origin}/admin/products/${r.id}`,
  },
  customer: {
    table: "users", label: "Person",
    search: ["full_name", "email", "company", "phone"],
    columns: "id, full_name, email, company, phone, role, status, created_at",
    filter: (q) => q.is("deleted_at", null),
    title: (r) => `${s(r.full_name || r.email)} — ${join(r.company, r.role, r.email)}`,
    url: (ctx) => `${ctx.origin}/admin/customers`,
  },
  opportunity: {
    table: "pipeline_opportunities", label: "Opportunity",
    search: ["name", "opportunity_number", "contact_name", "contact_email", "company", "description"],
    columns: "id, opportunity_number, name, stage, estimated_value, company, contact_name, created_at",
    title: (r) => `${s(r.name)} (${s(r.opportunity_number)}) — ${join(r.stage, money(r.estimated_value))}`,
    url: (ctx, r) => `${ctx.origin}/admin/pipeline/${r.id}`,
  },
  invoice: {
    table: "payments", label: "Invoice/payment",
    search: ["invoice_number", "notes", "provider_payment_id", "invoice_terms"],
    columns: "id, invoice_number, status, amount, balance_due, method, order_id, created_at",
    title: (r) => `Invoice ${s(r.invoice_number || String(r.id).slice(0, 8))} — ${join(money(r.amount), r.status, r.balance_due ? `due ${money(r.balance_due)}` : "")}`,
    url: (ctx) => `${ctx.origin}/admin/payments`,
  },
  message: {
    table: "messages", label: "Message",
    search: ["subject", "body"],
    columns: "id, channel, direction, subject, body, sent_at, created_at",
    title: (r) => `${s(r.channel).toUpperCase()} ${s(r.direction)}: ${s(r.subject || s(r.body).slice(0, 80))}`,
    url: (ctx) => `${ctx.origin}/admin/communications?tab=messages`,
  },
  content: {
    table: "content_items", label: "Content",
    search: ["title", "slug", "excerpt", "subject", "content"],
    columns: "id, title, slug, content_type, status, published_at, created_at",
    title: (r) => `${s(r.title || r.subject)} — ${join(r.content_type, r.status)}`,
    url: (ctx, r) => (s(r.content_type).includes("blog") || s(r.content_type) === "post" ? `${ctx.origin}/admin/blog` : `${ctx.origin}/admin/content`),
  },
  inquiry: {
    table: "contact_submissions", label: "Website inquiry",
    search: ["first_name", "last_name", "email", "company", "subject", "message"],
    columns: "id, first_name, last_name, email, company, subject, status, created_at",
    title: (r) => `Inquiry from ${join([r.first_name, r.last_name].filter(Boolean).join(" ") || r.email, r.company)} — ${s(r.subject || r.status)}`,
    url: (ctx) => `${ctx.origin}/admin/communications`,
  },
};

const ALIASES: Record<string, string> = {
  order: "order", orders: "order", quote: "quote", quotes: "quote", estimate: "quote", estimates: "quote",
  product: "product", products: "product", customer: "customer", customers: "customer", people: "customer", person: "customer", user: "customer", users: "customer", contact: "customer",
  opportunity: "opportunity", opportunities: "opportunity", deal: "opportunity", deals: "opportunity", lead: "opportunity", leads: "opportunity", pipeline: "opportunity",
  invoice: "invoice", invoices: "invoice", payment: "invoice", payments: "invoice",
  message: "message", messages: "message", email: "message", emails: "message", sms: "message", text: "message", texts: "message",
  content: "content", blog: "content", post: "content", posts: "content", page: "content", pages: "content",
  inquiry: "inquiry", inquiries: "inquiry", submission: "inquiry", submissions: "inquiry",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "orders: acme" / "type:orders acme" → { kinds: ["order"], term: "acme" }. */
export function parseSearchQuery(query: string): { kinds: string[]; term: string } {
  let q = query.trim();
  let kinds = Object.keys(KINDS);
  const m = q.match(/^(?:type:\s*)?([a-z]+)\s*:\s*(.*)$/i) ?? q.match(/^type:\s*([a-z]+)\s+(.*)$/i);
  if (m && ALIASES[m[1].toLowerCase()]) {
    kinds = [ALIASES[m[1].toLowerCase()]];
    q = m[2];
  }
  return { kinds, term: q.replace(/[,()*%\\"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) };
}

/** "order:<uuid>" → { kind, uuid }. A bare uuid is tried against every kind. */
export function parseRecordId(id: string): { kinds: string[]; uuid: string } {
  const m = id.trim().match(/^([a-z]+):(.+)$/i);
  if (m) {
    const kind = ALIASES[m[1].toLowerCase()];
    if (!kind || !UUID.test(m[2])) throw new ToolError(`Unknown id "${id}". Use an id from search, e.g. order:<uuid>.`);
    return { kinds: [kind], uuid: m[2] };
  }
  if (UUID.test(id.trim())) return { kinds: Object.keys(KINDS), uuid: id.trim() };
  throw new ToolError(`Unknown id "${id}". Use an id from search, e.g. order:<uuid>.`);
}

const TEXT_MAX = 15_000;

function rowText(row: Row): string {
  const lines: string[] = [];
  for (const [k, v] of Object.entries(row)) {
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) continue;
    lines.push(`${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  }
  return lines.join("\n");
}

async function related(ctx: McpContext, kind: string, row: Row): Promise<string> {
  const id = String(row.id);
  const parts: string[] = [];
  const section = (title: string, rows: unknown[] | null | undefined) => {
    if (rows?.length) parts.push(`\n## ${title}\n${rows.map((r) => `- ${typeof r === "object" ? JSON.stringify(r) : String(r)}`).join("\n")}`);
  };
  if (kind === "order" || kind === "quote") {
    section("Line items", await loadOrderLines(ctx.db, id).catch(() => []));
    section("Payments", (await ctx.db.from("payments").select("id, invoice_number, status, amount, balance_due, created_at").eq("order_id", id).limit(20)).data);
  } else if (kind === "customer") {
    section("Recent orders", (await ctx.db.from("orders").select("id, order_number, status, total, created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(15)).data);
  } else if (kind === "opportunity") {
    section("Tasks", (await ctx.db.from("pipeline_opportunity_tasks").select("*").eq("opportunity_id", id).limit(20)).data);
    section("Quotes", (await ctx.db.from("pipeline_opportunity_quotes").select("*").eq("opportunity_id", id).limit(10)).data);
  } else if (kind === "invoice" && row.order_id) {
    section("Order", (await ctx.db.from("orders").select("id, order_number, status, total, company, customer_email").eq("id", String(row.order_id)).limit(1)).data);
  }
  return parts.join("\n");
}

export function registerSearchTools(server: McpServer, ctx: McpContext) {
  defineTool(server, ctx, "search", {
    domain: "search", risk: "read", title: "Search Ctrl+P",
    description: "Search orders, quotes, products, customers and staff, pipeline opportunities, invoices/payments, messages, content (blog posts, pages, emails) and website inquiries. Prefix to narrow, e.g. \"orders: acme\", \"products: banner\". Returns ids for fetch.",
    inputSchema: z.object({ query: z.string().max(200).describe("Words to look for; optional prefix like \"quotes:\"") }),
  }, async ({ query }) => {
    const { kinds, term } = parseSearchQuery(query);
    const per = kinds.length === 1 ? 20 : 5;
    const results = (await Promise.all(kinds.map(async (kind) => {
      const k = KINDS[kind];
      let q = ctx.db.from(k.table).select(k.columns);
      if (k.filter) q = k.filter(q);
      if (term) q = UUID.test(term) ? q.eq("id", term) : q.or(k.search.map((c) => `${c}.ilike.*${term}*`).join(","));
      const { data, error } = await q.order("created_at", { ascending: false }).limit(per);
      if (error) {
        console.error(`[mcp:search] ${kind}`, error.message);
        return [];
      }
      return ((data ?? []) as unknown as Row[]).map((r) => ({ id: `${kind}:${r.id}`, title: k.title(r).slice(0, 200), url: k.url(ctx, r) }));
    }))).flat();
    return { data: { results } };
  });

  defineTool(server, ctx, "fetch", {
    domain: "search", risk: "read", title: "Fetch a Ctrl+P record",
    description: "The full record for an id from search (e.g. order:<uuid>), as text: every field, plus line items and payments for orders and quotes, recent orders for people, tasks and quotes for opportunities.",
    inputSchema: z.object({ id: z.string().min(3).max(200) }),
  }, async ({ id }) => {
    const { kinds, uuid } = parseRecordId(id);
    for (const kind of kinds) {
      const k = KINDS[kind];
      let q = ctx.db.from(k.table).select("*").eq("id", uuid);
      if (k.filter && kinds.length === 1 && kind !== "quote" && kind !== "order") q = k.filter(q);
      const { data, error } = await q.maybeSingle();
      if (error || !data) continue;
      const row = redact(await getTable(k.table), data as Row);
      // A quote and an order share the orders table: name it by its status.
      const actual = k.table === "orders" ? (row.status === "quote_requested" ? "quote" : "order") : kind;
      const K = KINDS[actual];
      let text = `# ${K.title(row)}\n\n${rowText(row)}${await related(ctx, actual, row)}`;
      if (text.length > TEXT_MAX) text = `${text.slice(0, TEXT_MAX)}\n… [truncated; use record_get or record_list for the rest]`;
      return {
        table: k.table,
        targetId: uuid,
        data: {
          id: `${actual}:${uuid}`,
          title: K.title(row).slice(0, 200),
          text,
          url: K.url(ctx, row),
          metadata: { type: actual, table: k.table, status: row.status ?? row.stage ?? null, created_at: row.created_at ?? null, updated_at: row.updated_at ?? null },
        },
      };
    }
    throw new ToolError(`Nothing found for ${id}.`);
  });
}
