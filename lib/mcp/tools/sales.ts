import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { normalizePhone, sendDocumentEmail, sendDocumentSms } from "@/lib/admin/document-delivery";
import { buildPaymentMessage, loadPaymentDocument } from "@/lib/admin/payment-documents";
import { loadOrderLines, loadQuoteDocument, publicSiteUrl, quoteDocumentUrl, type QuoteLine } from "@/lib/admin/quote-documents";
import { stageProbability } from "@/lib/pipeline/guidance";
import { isAssignableOwner, loadStageConfig, logActivity, recordEvent } from "@/lib/pipeline/server";
import type { McpContext } from "../auth";
import { ToolError, defineTool, type ToolOutput } from "../audit";
import { confirmable, prepare } from "../confirm";

// Sales workflow: find a person, quote them, invoice them, send it. These run
// the same steps as the dashboard (orders, pipeline quote versions, invoice
// payments, document delivery) so what Claude makes looks like what staff make.

const UUID = z.uuid();
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const r2 = (n: number) => Math.round(n * 100) / 100;
const clean = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
// Characters that would break a PostgREST or() filter.
const searchTerm = (q: string) => q.replace(/[,()*%\\"]/g, " ").trim();

type Contact = {
  user_id: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  company: string | null;
  opportunity_id: string | null;
  submission_id: string | null;
  submission_message: string | null;
  source: string | null;
};

async function one<T>(promise: PromiseLike<{ data: unknown; error: { message: string } | null }>, notFound: string): Promise<T> {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  if (!data) throw new ToolError(notFound);
  return data as T;
}

// Works out who a quote is for from whichever record the person pointed at.
async function resolveContact(ctx: McpContext, c: Record<string, string | undefined>): Promise<Contact> {
  const out: Contact = { user_id: null, name: null, email: null, phone: null, company: null, opportunity_id: null, submission_id: null, submission_message: null, source: null };

  if (c.opportunity_id) {
    const o = await one<Record<string, string | null>>(
      ctx.db.from("pipeline_opportunities").select("id, customer_user_id, contact_name, contact_email, contact_phone, company").eq("id", c.opportunity_id).maybeSingle(),
      "That opportunity doesn't exist.",
    );
    Object.assign(out, { opportunity_id: o.id, user_id: o.customer_user_id, name: o.contact_name, email: o.contact_email, phone: o.contact_phone, company: o.company });
  }
  if (c.contact_submission_id) {
    const s = await one<Record<string, string | null>>(
      ctx.db.from("contact_submissions").select("id, first_name, last_name, email, phone, company, message").eq("id", c.contact_submission_id).maybeSingle(),
      "That website inquiry doesn't exist.",
    );
    Object.assign(out, {
      submission_id: s.id, submission_message: s.message, source: "Website contact form",
      name: out.name ?? ([s.first_name, s.last_name].filter(Boolean).join(" ") || null),
      email: out.email ?? s.email, phone: out.phone ?? s.phone, company: out.company ?? s.company,
    });
    if (!out.opportunity_id) {
      const existing = await ctx.db.from("pipeline_opportunities").select("id").eq("source_submission_id", s.id).maybeSingle();
      if (existing.data) out.opportunity_id = (existing.data as { id: string }).id;
    }
  }
  if (c.digital_card_lead_id) {
    const l = await one<Record<string, string | null>>(
      ctx.db.from("digital_card_leads").select("id, name, email, phone, company").eq("id", c.digital_card_lead_id).maybeSingle(),
      "That digital card lead doesn't exist.",
    );
    Object.assign(out, { source: out.source ?? "Digital business card", name: out.name ?? l.name, email: out.email ?? l.email, phone: out.phone ?? l.phone, company: out.company ?? l.company });
  }
  const userId = c.user_id ?? out.user_id;
  if (userId) {
    const u = await one<Record<string, string | null>>(
      ctx.db.from("users").select("id, full_name, email, phone, company").eq("id", userId).is("deleted_at", null).maybeSingle(),
      "That customer doesn't exist.",
    );
    Object.assign(out, { user_id: u.id, name: out.name ?? u.full_name, email: out.email ?? u.email, phone: out.phone ?? u.phone, company: out.company ?? u.company });
  }

  // Explicit values win over what the records say.
  out.name = clean(c.name) ?? out.name;
  out.email = clean(c.email)?.toLowerCase() ?? out.email;
  out.phone = clean(c.phone) ?? out.phone;
  out.company = clean(c.company) ?? out.company;

  // Same rule as the pipeline: link an existing customer account by email.
  if (!out.user_id && out.email) {
    const match = await ctx.db.from("users").select("id").eq("email", out.email).eq("role", "customer").is("deleted_at", null).limit(1).maybeSingle();
    if (match.data) out.user_id = (match.data as { id: string }).id;
  }
  if (!out.name && !out.email && !out.phone && !out.company) {
    throw new ToolError("Say who the quote is for: a record id from people_search, or at least a name, email, phone or company.");
  }
  return out;
}

async function createOpportunity(ctx: McpContext, contact: Contact, ownerId: string, label: string) {
  if (!(await isAssignableOwner(ctx.db, ownerId))) throw new ToolError("The salesperson (owner_id) must be an active staff member.");
  const config = await loadStageConfig(ctx.db);
  const now = new Date().toISOString();
  const { data, error } = await ctx.db
    .from("pipeline_opportunities")
    .insert({
      name: [contact.company || contact.name, label].filter(Boolean).join(" — "),
      stage: "new_inquiry",
      probability: stageProbability("new_inquiry", config),
      owner_id: ownerId,
      customer_user_id: contact.user_id,
      contact_name: contact.name,
      contact_email: contact.email,
      contact_phone: contact.phone,
      company: contact.company,
      source: contact.source ?? "Claude connector",
      description: contact.submission_message,
      source_submission_id: contact.submission_id,
      stage_entered_at: now,
      checklist: {},
      extra_items: [],
      created_by: ctx.user.id,
    })
    .select("id, opportunity_number")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Could not create the opportunity.");
  const opp = data as { id: string; opportunity_number: string };

  await recordEvent(ctx.db, { opportunity_id: opp.id, event_type: "created", actor_id: ctx.user.id, to_stage: "new_inquiry", summary: "Opportunity created from a quote (Claude connector)" });
  await recordEvent(ctx.db, { opportunity_id: opp.id, event_type: "owner_changed", actor_id: ctx.user.id, to_owner_id: ownerId, summary: "Salesperson assigned" });
  if (contact.submission_id) {
    await ctx.db.from("contact_submissions").update({ assigned_to: ownerId }).eq("id", contact.submission_id).is("assigned_to", null);
    await ctx.db.from("contact_submissions").update({ status: "read" }).eq("id", contact.submission_id).eq("status", "new");
  }
  await logActivity(ctx.db, ctx.user.id, "pipeline_opportunity_created", opp.id, { opportunity_number: opp.opportunity_number, owner_id: ownerId, via: "mcp" });
  return opp;
}

// Adds the order as the opportunity's current quote version (older version superseded).
async function linkQuoteVersion(ctx: McpContext, opportunityId: string, orderId: string, orderNumber: string, amount: number, expiresAt: string | null, notes: string | null) {
  const existing = await ctx.db.from("pipeline_opportunity_quotes").select("id, version, status, is_current").eq("opportunity_id", opportunityId);
  if (existing.error) throw new Error(existing.error.message);
  const rows = (existing.data ?? []) as { id: string; version: number; status: string; is_current: boolean }[];
  const previous = rows.find((row) => row.is_current) ?? null;
  const version = rows.reduce((max, row) => Math.max(max, row.version), 0) + 1;
  if (previous) await ctx.db.from("pipeline_opportunity_quotes").update({ is_current: false, status: "superseded" }).eq("id", previous.id).eq("is_current", true);

  const created = await ctx.db
    .from("pipeline_opportunity_quotes")
    .insert({ opportunity_id: opportunityId, order_id: orderId, version, amount, status: "draft", is_current: true, expires_at: expiresAt, notes, created_by: ctx.user.id })
    .select("id, version")
    .single();
  if (created.error || !created.data) {
    if (previous) await ctx.db.from("pipeline_opportunity_quotes").update({ is_current: true, status: previous.status }).eq("id", previous.id);
    throw new Error(created.error?.message ?? "Could not save the quote version.");
  }
  await recordEvent(ctx.db, {
    opportunity_id: opportunityId,
    event_type: previous ? "quote_revised" : "quote_linked",
    actor_id: ctx.user.id,
    summary: `${previous ? `Quote revised to v${version}` : `Quote v${version} linked`} (${orderNumber}): ${money.format(amount)}`,
    details: { quote_id: created.data.id, version, order_id: orderId, amount, status: "draft", superseded_quote_id: previous?.id ?? null, via: "mcp" },
  });
  await logActivity(ctx.db, ctx.user.id, previous ? "pipeline_quote_revised" : "pipeline_quote_linked", opportunityId, { quote_id: created.data.id, version, amount, via: "mcp" });
  return { quote_id: created.data.id as string, version };
}

function squareConfig() {
  const environment = (process.env.SQUARE_ENVIRONMENT || "").toLowerCase() === "production" ? "production" : "sandbox";
  const prefix = environment === "production" ? "SQUARE_PRODUCTION" : "SQUARE_SANDBOX";
  return {
    environment,
    accessToken: process.env[`${prefix}_ACCESS_TOKEN`] || "",
    applicationId: process.env[`${prefix}_APPLICATION_ID`] || null,
    locationId: process.env[`${prefix}_LOCATION_ID`] || process.env.SQUARE_LOCATION_ID || "",
    currency: (process.env.SQUARE_CURRENCY || "USD").toUpperCase(),
    apiVersion: process.env.SQUARE_API_VERSION || "2026-01-22",
    baseUrl: environment === "production" ? "https://connect.squareup.com" : "https://connect.squareupsandbox.com",
  };
}

// Same Square payment link the admin "Square payment" action makes; the
// Square webhook marks the payment paid via square_order_id.
async function createSquareLink(name: string, amount: number, email: string | null, phone: string | null) {
  const config = squareConfig();
  if (!config.accessToken || !config.locationId) throw new ToolError("Square isn't configured on the server, so no payment link was made. Try again without include_payment_link.");
  const attempt = async (prefill: boolean) => {
    const response = await fetch(`${config.baseUrl}/v2/online-checkout/payment-links`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.accessToken}`, "Content-Type": "application/json", "Square-Version": config.apiVersion },
      body: JSON.stringify({
        idempotency_key: crypto.randomUUID(),
        order: { location_id: config.locationId, line_items: [{ name, quantity: "1", base_price_money: { amount: Math.round(amount * 100), currency: config.currency } }] },
        checkout_options: { redirect_url: `${publicSiteUrl()}/dashboard`, accepted_payment_methods: { card: true, apple_pay: true, google_pay: true, cash_app_pay: true } },
        ...(prefill ? { pre_populated_data: { buyer_email: email || undefined, buyer_phone_number: phone || undefined } } : {}),
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { payment_link?: { id?: string; url?: string; order_id?: string }; errors?: { detail?: string; code?: string }[] };
    return { ok: response.ok && !!body.payment_link?.url, status: response.status, body };
  };
  // Square rejects some emails and phone formats; the link still works without them.
  let result = await attempt(!!(email || phone));
  if (!result.ok && (email || phone)) result = await attempt(false);
  if (!result.ok) throw new ToolError(`Square couldn't create a payment link: ${result.body.errors?.[0]?.detail || result.body.errors?.[0]?.code || result.status}`);
  return { ...result.body.payment_link!, environment: config.environment, applicationId: config.applicationId, currency: config.currency };
}

const invoiceDocumentUrl = (paymentId: string, kind: "invoice" | "receipt" = "invoice") => `${publicSiteUrl()}/documents/invoice/${paymentId}?kind=${kind}`;
const firstName = (name: string | null | undefined) => (name || "").trim().split(/\s+/)[0] || "there";

// ---- Sending (high risk: confirmed first) ----

type SendPayload = {
  kind: "quote" | "invoice" | "receipt";
  order_id: string;
  payment_id: string | null;
  user_id: string | null;
  pipeline_quote_id: string | null;
  pipeline_opportunity_id: string | null;
  pipeline_version: number | null;
  email: string | null;
  phone: string | null;
  subject: string;
  body: string;
  sms: string;
  document_url: string;
};

confirmable("document_send", async (ctx, raw): Promise<ToolOutput> => {
  const p = raw as unknown as SendPayload;
  if (p.kind !== "quote" && !ctx.user.admin) throw new ToolError("Only owners and admins can send invoices and receipts.");
  const sent: string[] = [];
  try {
    if (p.email) {
      await sendDocumentEmail(p.email, p.subject, p.body);
      sent.push(p.email);
    }
    if (p.phone) {
      await sendDocumentSms(p.phone, p.sms);
      sent.push(p.phone);
    }
  } catch (e) {
    const reason = e instanceof Error ? e.message : "Delivery failed.";
    throw new ToolError(sent.length ? `Sent to ${sent.join(", ")}, then failed: ${reason}` : `Nothing was sent: ${reason}`);
  } finally {
    if (sent.length) {
      await ctx.db.from("messages").insert(sent.map((to) => ({
        user_id: p.user_id,
        order_id: p.order_id,
        channel: to.includes("@") ? "email" : "sms",
        direction: "outbound",
        subject: to.includes("@") ? p.subject : null,
        body: to.includes("@") ? p.body : p.sms,
        sent_at: new Date().toISOString(),
        created_by: ctx.user.id,
      })));
    }
  }

  if (p.kind === "quote") {
    if (p.pipeline_quote_id && p.pipeline_opportunity_id) {
      await ctx.db.from("pipeline_opportunity_quotes").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", p.pipeline_quote_id).eq("is_current", true).eq("status", "draft");
      await recordEvent(ctx.db, {
        opportunity_id: p.pipeline_opportunity_id, event_type: "quote_updated", actor_id: ctx.user.id,
        summary: `Quote v${p.pipeline_version} sent to ${sent.join(", ")}`, details: { quote_id: p.pipeline_quote_id, sent, via: "mcp" },
      });
    }
    await ctx.db.from("activity_logs").insert({ actor_id: ctx.user.id, action: "quote_sent", entity_type: "order", entity_id: p.order_id, details: { sent, document_url: p.document_url, via: "mcp" } });
  } else if (p.payment_id) {
    await ctx.db.from("payments").update({ delivery_status: p.kind === "receipt" ? "receipt_sent" : "sent", document_status: "sent" }).eq("id", p.payment_id);
    await ctx.db.from("activity_logs").insert({ actor_id: ctx.user.id, action: p.kind === "receipt" ? "receipt_sent" : "invoice_sent", entity_type: "payment", entity_id: p.payment_id, details: { sent, document_url: p.document_url, via: "mcp" } });
  }
  return { table: p.kind === "quote" ? "orders" : "payments", targetId: p.payment_id ?? p.order_id, data: { sent, kind: p.kind, document_url: p.document_url } };
});

export function registerSalesTools(server: McpServer, ctx: McpContext) {
  defineTool(server, ctx, "people_search", {
    domain: "sales", risk: "read", title: "Find a customer, lead or prospect",
    description: "Search everyone Ctrl+P knows by name, email, phone or company: customer accounts (users), website inquiries (contact_submissions), digital business card leads and pipeline opportunities. Use the returned ids with quote_create.",
    inputSchema: z.object({ query: z.string().min(2).max(100), limit: z.number().int().min(1).max(25).default(8) }),
  }, async ({ query, limit }) => {
    const q = searchTerm(query);
    if (q.length < 2) throw new ToolError("Search with at least two letters or digits.");
    const like = `%${q}%`;
    const digits = q.replace(/\D/g, "");
    const phone = digits.length >= 4 ? `%${digits.slice(-7)}%` : null;
    const or = (cols: string[]) => [...cols.map((c) => `${c}.ilike.${like}`), ...(phone ? [`phone.ilike.${phone}`] : [])].join(",");

    const [users, inquiries, cardLeads, opportunities] = await Promise.all([
      ctx.db.from("users").select("id, full_name, email, phone, company, role, status").or(or(["full_name", "email", "company"])).is("deleted_at", null).limit(limit),
      ctx.db.from("contact_submissions").select("id, first_name, last_name, email, phone, company, subject, status, created_at").or(or(["first_name", "last_name", "email", "company"])).order("created_at", { ascending: false }).limit(limit),
      ctx.db.from("digital_card_leads").select("id, name, email, phone, company, status, created_at").or(or(["name", "email", "company"])).order("created_at", { ascending: false }).limit(limit),
      ctx.db.from("pipeline_opportunities").select("id, opportunity_number, name, stage, contact_name, contact_email, contact_phone, company, customer_user_id, updated_at")
        .or([...["name", "contact_name", "contact_email", "company"].map((c) => `${c}.ilike.${like}`), ...(phone ? [`contact_phone.ilike.${phone}`] : [])].join(","))
        .order("updated_at", { ascending: false }).limit(limit),
    ]);
    for (const r of [users, inquiries, cardLeads, opportunities]) if (r.error) throw new Error(r.error.message);

    const results = [
      ...(users.data ?? []).map((u) => ({ kind: u.role === "customer" ? "customer" : `user (${u.role})`, pass_as: { user_id: u.id }, name: u.full_name, email: u.email, phone: u.phone, company: u.company, status: u.status })),
      ...(inquiries.data ?? []).map((s) => ({ kind: "lead: website inquiry", pass_as: { contact_submission_id: s.id }, name: [s.first_name, s.last_name].filter(Boolean).join(" "), email: s.email, phone: s.phone, company: s.company, status: s.status, about: s.subject, created_at: s.created_at })),
      ...(cardLeads.data ?? []).map((l) => ({ kind: "lead: digital card", pass_as: { digital_card_lead_id: l.id }, name: l.name, email: l.email, phone: l.phone, company: l.company, status: l.status, created_at: l.created_at })),
      ...(opportunities.data ?? []).map((o) => ({ kind: "pipeline opportunity", pass_as: { opportunity_id: o.id }, name: o.contact_name, email: o.contact_email, phone: o.contact_phone, company: o.company, opportunity: `${o.opportunity_number} ${o.name}`, stage: o.stage, customer_user_id: o.customer_user_id })),
    ];
    return { data: { count: results.length, results, hint: results.length ? "Pass one result's pass_as object as quote_create's customer. Prefer the pipeline opportunity when the quote belongs to that deal." : "No match. quote_create can still quote a new prospect from a name, email, phone or company." } };
  });

  defineTool(server, ctx, "quote_create", {
    domain: "sales", risk: "write", title: "Create a quote",
    description: "Create a draft quote for a customer, lead or prospect, the way the dashboard does: an order in 'quote_requested' with its line items, linked as the current quote version on a pipeline opportunity (the existing one, or a new one). Nothing is sent to the customer. Returns a quote page link to review. Use products from record_list on products where possible; custom lines need a description and unit_price.",
    inputSchema: z.object({
      customer: z.object({
        opportunity_id: UUID.optional(), user_id: UUID.optional(), contact_submission_id: UUID.optional(), digital_card_lead_id: UUID.optional(),
        name: z.string().max(200).optional(), email: z.email().optional(), phone: z.string().max(30).optional(), company: z.string().max(200).optional(),
      }).describe("A pass_as object from people_search, and/or contact details for a new prospect"),
      items: z.array(z.object({
        product_id: UUID.optional().describe("A product; its price is used unless unit_price is given"),
        description: z.string().max(300).optional().describe("Required for a custom line; overrides the product name"),
        details: z.string().max(500).optional().describe("Size, material, finishing, etc."),
        quantity: z.number().positive().max(1_000_000).default(1),
        unit_price: z.number().min(0).max(10_000_000).optional(),
      })).min(1).max(50),
      tax_amount: z.number().min(0).default(0),
      discount_amount: z.number().min(0).default(0),
      customer_notes: z.string().max(2000).optional().describe("Shown on the quote"),
      internal_notes: z.string().max(2000).optional(),
      valid_until: DATE.optional(),
      due_date: DATE.optional().describe("Requested completion date"),
      link_to_pipeline: z.boolean().default(true),
      owner_id: UUID.optional().describe("Salesperson for a new opportunity; defaults to you"),
    }),
  }, async (args) => {
    const contact = await resolveContact(ctx, args.customer as Record<string, string | undefined>);

    // Price every line before writing anything.
    const productIds = [...new Set(args.items.map((i) => i.product_id).filter(Boolean))] as string[];
    const products = new Map<string, { id: string; name: string; base_cost: number | null; base_price: number | null; sale_price: number | null }>();
    if (productIds.length) {
      const { data, error } = await ctx.db.from("products").select("id, name, base_cost, base_price, sale_price").in("id", productIds);
      if (error) throw new Error(error.message);
      for (const p of data ?? []) products.set(p.id, p);
    }
    const lines = args.items.map((item, index) => {
      const product = item.product_id ? products.get(item.product_id) : undefined;
      if (item.product_id && !product) throw new ToolError(`Line ${index + 1}: that product doesn't exist.`);
      const description = clean(item.description) ?? product?.name ?? null;
      if (!description) throw new ToolError(`Line ${index + 1}: give a description or a product_id.`);
      const unitPrice = item.unit_price ?? Number(product?.sale_price || product?.base_price || NaN);
      if (!Number.isFinite(unitPrice)) throw new ToolError(`Line ${index + 1} (${description}): give a unit_price; there's no product price to use.`);
      return {
        product_id: product?.id ?? null,
        quantity: item.quantity,
        unit_cost: Number(product?.base_cost || 0),
        unit_price: r2(unitPrice),
        line_total: r2(item.quantity * unitPrice),
        options: { description, ...(clean(item.details) ? { details: clean(item.details) } : {}), source: "mcp" },
      };
    });
    const subtotal = r2(lines.reduce((s, l) => s + l.line_total, 0));
    const total = r2(Math.max(0, subtotal - args.discount_amount + args.tax_amount));

    const orderInsert = await ctx.db
      .from("orders")
      .insert({
        user_id: contact.user_id,
        status: "quote_requested",
        payment_status: "unpaid",
        production_status: "new",
        company: contact.company || contact.name,
        customer_email: contact.email,
        customer_phone: contact.phone,
        customer_notes: clean(args.customer_notes),
        internal_notes: clean(args.internal_notes),
        due_at: args.due_date ?? null,
        subtotal,
        tax: args.tax_amount,
        discount_amount: args.discount_amount,
        total,
      })
      .select("id, order_number")
      .single();
    if (orderInsert.error || !orderInsert.data) throw new Error(orderInsert.error?.message ?? "Could not create the quote order.");
    const order = orderInsert.data as { id: string; order_number: string };

    const items = await ctx.db.from("order_items").insert(lines.map((l) => ({ ...l, order_id: order.id, proof_required: true })));
    if (items.error) {
      await ctx.db.from("orders").delete().eq("id", order.id);
      throw new Error(items.error.message);
    }
    await ctx.db.from("order_status_history").insert({ order_id: order.id, previous_status: null, new_status: "quote_requested", previous_production_status: null, new_production_status: "new", actor_id: ctx.user.id, note: "Quote created via the Claude connector" });
    await ctx.db.from("activity_logs").insert({ actor_id: ctx.user.id, action: "order_created", entity_type: "order", entity_id: order.id, details: { order_number: order.order_number, quote: true, lines: lines.length, subtotal, total, via: "mcp" } });

    let pipeline: Record<string, unknown> | null = null;
    if (args.link_to_pipeline) {
      let opportunityId = contact.opportunity_id;
      let opportunityNumber: string | null = null;
      if (!opportunityId) {
        const opp = await createOpportunity(ctx, contact, args.owner_id ?? ctx.user.id, "Quote");
        opportunityId = opp.id;
        opportunityNumber = opp.opportunity_number;
      }
      const version = await linkQuoteVersion(ctx, opportunityId, order.id, order.order_number, total, args.valid_until ?? null, clean(args.internal_notes));
      pipeline = { opportunity_id: opportunityId, ...(opportunityNumber ? { new_opportunity: opportunityNumber } : {}), quote_version: version.version, quote_status: "draft", url: `${publicSiteUrl()}/admin/pipeline/${opportunityId}` };
    }

    return {
      table: "orders",
      targetId: order.id,
      data: {
        quote: { order_id: order.id, order_number: order.order_number, status: "quote_requested (draft, not sent)", subtotal, discount: args.discount_amount, tax: args.tax_amount, total, valid_until: args.valid_until ?? null },
        lines: lines.map((l) => ({ description: l.options.description, details: l.options.details ?? null, quantity: l.quantity, unit_price: l.unit_price, line_total: l.line_total })),
        customer: { name: contact.name, email: contact.email, phone: contact.phone, company: contact.company, linked_customer_account: contact.user_id },
        pipeline,
        review: { quote_page: quoteDocumentUrl(order.id), orders: `${publicSiteUrl()}/admin/orders` },
        next: "Show the person the totals and the quote_page link to review. To change it, call quote_create again for the same opportunity (it becomes the next version). To send it, call document_send with kind 'quote'. Once accepted, invoice_create bills it.",
      },
    };
  });

  defineTool(server, ctx, "invoice_create", {
    domain: "sales", risk: "write", title: "Create an invoice",
    description: "Create a draft invoice for an order or quote, the way the admin Payments page does: line items from the order, a due date and terms, and optionally a Square 'Pay now' link (Square marks it paid automatically). Nothing is sent to the customer. Returns the invoice page link to review.",
    inputSchema: z.object({
      order_id: UUID.optional(),
      order_number: z.string().max(40).optional().describe("e.g. ORD-8E132A35, instead of order_id"),
      amount: z.number().positive().optional().describe("Defaults to the order's unpaid balance; use less for a deposit"),
      due_date: DATE.optional(),
      terms: z.string().max(200).default("Due on receipt"),
      invoice_number: z.string().max(60).optional(),
      notes: z.string().max(2000).optional(),
      include_payment_link: z.boolean().default(true).describe("Add a Square pay link to the invoice"),
    }),
  }, async (args) => {
    // Money (FINANCE_ROLES), like /api/admin/payments.
    if (!ctx.user.admin) throw new ToolError("Only owners and admins can create invoices and payment links.");
    if (!args.order_id && !args.order_number) throw new ToolError("Give order_id or order_number.");
    let q = ctx.db.from("orders").select("id, order_number, user_id, status, company, customer_email, customer_phone, subtotal, tax, discount_amount, total, payment_status, users!orders_user_id_fkey(full_name, company)");
    q = args.order_id ? q.eq("id", args.order_id) : q.eq("order_number", args.order_number!.trim().toUpperCase());
    const order = await one<{
      id: string; order_number: string; user_id: string | null; status: string; company: string | null; customer_email: string | null; customer_phone: string | null;
      subtotal: number; tax: number; discount_amount: number | null; total: number; payment_status: string; users: { full_name: string | null; company: string | null } | null;
    }>(q.maybeSingle(), "That order doesn't exist.");

    const existing = await ctx.db.from("payments").select("id, status, amount").eq("order_id", order.id);
    if (existing.error) throw new Error(existing.error.message);
    const paid = (existing.data ?? []).filter((p) => p.status === "paid").reduce((s, p) => s + Number(p.amount || 0), 0);
    const balance = r2(Number(order.total || 0) - paid);
    const amount = r2(args.amount ?? balance);
    if (!(amount > 0)) throw new ToolError(`Order ${order.order_number} has nothing left to invoice (total ${money.format(Number(order.total || 0))}, paid ${money.format(paid)}).`);

    const pq = await loadQuoteDocument(ctx.db, order.id);
    const contact = pq?.pipelineQuote?.pipeline_opportunities ?? null;
    const lines: QuoteLine[] = await loadOrderLines(ctx.db, order.id);
    const isFull = Math.abs(amount - Number(order.total || 0)) < 0.005;
    const invoiceLines = isFull && lines.length ? lines : [{ product_id: null, description: `${amount < balance ? "Deposit" : "Payment"} for order ${order.order_number}`, quantity: 1, unit_price: amount, line_total: amount }];
    const priorCount = (existing.data ?? []).length;
    const invoiceNumber = clean(args.invoice_number) ?? `INV-${order.order_number.replace(/^ORD-/, "")}${priorCount ? `-${priorCount + 1}` : ""}`;
    const customer = {
      name: order.users?.full_name || contact?.contact_name || "",
      company: order.company || contact?.company || order.users?.company || "",
      email: order.customer_email || contact?.contact_email || "",
      phone: order.customer_phone || contact?.contact_phone || "",
    };

    const link = args.include_payment_link ? await createSquareLink(`Invoice ${invoiceNumber} (order ${order.order_number})`, amount, customer.email || null, customer.phone || null) : null;

    const { data: payment, error } = await ctx.db
      .from("payments")
      .insert({
        order_id: order.id,
        user_id: order.user_id,
        provider: link ? "square" : "invoice",
        provider_payment_id: link ? link.id || link.order_id || null : invoiceNumber,
        method: link ? "payment_link" : "manual",
        status: "pending",
        amount,
        currency: link ? link.currency.toLowerCase() : "usd",
        notes: clean(args.notes) ?? `Invoice for order ${order.order_number}`,
        invoice_number: invoiceNumber,
        invoice_due_at: args.due_date ?? null,
        invoice_terms: args.terms,
        billing_contact: {
          customer,
          sender: {},
          delivery: { method: "none", recipient: "", message: "" },
          ...(link ? { square: { environment: link.environment, application_id: link.applicationId, payment_link_id: link.id || null, square_order_id: link.order_id || null } } : {}),
        },
        line_items: invoiceLines,
        subtotal: isFull ? Number(order.subtotal || amount) : amount,
        tax_amount: isFull ? Number(order.tax || 0) : 0,
        discount_amount: isFull ? Number(order.discount_amount || 0) : 0,
        balance_due: amount,
        payment_link_url: link?.url ?? null,
        document_status: "not_generated",
        delivery_status: "draft",
        created_by: ctx.user.id,
      })
      .select("id")
      .single();
    if (error || !payment) throw new Error(error?.message ?? "Could not create the invoice.");

    if (order.payment_status === "unpaid") await ctx.db.from("orders").update({ payment_status: "pending" }).eq("id", order.id);
    await ctx.db.from("activity_logs").insert({ actor_id: ctx.user.id, action: "invoice_created", entity_type: "payment", entity_id: payment.id, details: { order_id: order.id, order_number: order.order_number, amount, invoice_number: invoiceNumber, invoice_due_at: args.due_date ?? null, square_link: link?.url ?? null, via: "mcp" } });

    return {
      table: "payments",
      targetId: payment.id,
      data: {
        invoice: { payment_id: payment.id, invoice_number: invoiceNumber, order_number: order.order_number, amount, due: args.due_date ?? args.terms, status: "draft, not sent" },
        lines: invoiceLines.map((l) => ({ description: l.description, quantity: l.quantity, unit_price: l.unit_price, line_total: l.line_total })),
        customer,
        payment_link: link
          ? {
            url: link.url,
            square_environment: link.environment,
            ...(link.environment === "sandbox" ? { warning: "Square is in SANDBOX mode on this server: this is a test link and can't take real payments. Set SQUARE_ENVIRONMENT=production to bill customers." } : {}),
          }
          : null,
        review: { invoice_page: invoiceDocumentUrl(payment.id), payments: `${publicSiteUrl()}/admin/payments` },
        next: "Show the person the amount and invoice_page to review. To send it, call document_send with kind 'invoice' and this payment_id.",
      },
    };
  });

  defineTool(server, ctx, "document_send", {
    domain: "sales", risk: "high", title: "Send a quote, invoice or receipt",
    description: "Email and/or text a quote (order_id), invoice or receipt (payment_id) to the customer, with a link to the document. Nothing is sent yet: returns the exact message and recipients plus a confirmation_id; call confirm_action only after the person says yes. Marks the quote or invoice as sent.",
    inputSchema: z.object({
      kind: z.enum(["quote", "invoice", "receipt"]),
      order_id: UUID.optional().describe("For a quote"),
      payment_id: UUID.optional().describe("For an invoice or receipt"),
      channel: z.enum(["email", "sms", "both"]).default("email"),
      to_email: z.email().optional().describe("Overrides the customer's email"),
      to_phone: z.string().max(30).optional().describe("Overrides the customer's phone"),
      message: z.string().max(2000).optional().describe("A short personal note added above the standard message"),
    }),
  }, async (args) => {
    const wantEmail = args.channel !== "sms";
    const wantSms = args.channel !== "email";
    const note = clean(args.message);
    let payload: SendPayload;

    if (args.kind === "quote") {
      if (!args.order_id) throw new ToolError("A quote is sent by its order_id.");
      const quote = await loadQuoteDocument(ctx.db, args.order_id);
      if (!quote) throw new ToolError("That order isn't a quote.");
      const customer = (quote.document.billing_contact as { customer: Record<string, string> }).customer;
      const number = quote.document.invoice_number!;
      const total = money.format(Number(quote.order.total || 0));
      const url = quoteDocumentUrl(quote.order.id);
      const valid = quote.pipelineQuote?.expires_at ? `\nValid until: ${new Date(`${quote.pipelineQuote.expires_at}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : "";
      payload = {
        kind: "quote", order_id: quote.order.id, payment_id: null, user_id: quote.order.user_id,
        pipeline_quote_id: quote.pipelineQuote?.id ?? null, pipeline_opportunity_id: quote.pipelineQuote?.opportunity_id ?? null, pipeline_version: quote.pipelineQuote?.version ?? null,
        email: wantEmail ? clean(args.to_email) ?? clean(customer.email) : null,
        phone: wantSms ? normalizePhone(clean(args.to_phone) ?? customer.phone) || null : null,
        subject: `Your ControlP.io quote ${number}`,
        body: `Hi ${firstName(customer.name)},\n\n${note ? `${note}\n\n` : ""}Your quote from ControlP.io is ready.\n\nQuote: ${number}\nTotal: ${total}${valid}\nView your quote: ${url}\n\nReply to this email with any questions, or to approve it and we'll get started.\n\nThank you,\nControlP.io`,
        sms: `${note ? `${note} ` : ""}ControlP.io quote ${number} (${total}): ${url}`,
        document_url: url,
      };
    } else {
      if (!ctx.user.admin) throw new ToolError("Only owners and admins can send invoices and receipts.");
      if (!args.payment_id) throw new ToolError(`An ${args.kind} is sent by its payment_id.`);
      const loaded = await loadPaymentDocument(ctx.db, args.payment_id);
      if (loaded.error || !loaded.data) throw new ToolError("That invoice doesn't exist.");
      const pay = loaded.data as unknown as Parameters<typeof buildPaymentMessage>[0]["payment"] & { billing_contact: { customer?: Record<string, string> } };
      const order: { customer_email?: string | null; customer_phone?: string | null } = (Array.isArray(pay.orders) ? pay.orders[0] : pay.orders) ?? {};
      const customer = pay.billing_contact?.customer ?? {};
      const url = invoiceDocumentUrl(args.payment_id, args.kind);
      const msg = buildPaymentMessage({ kind: args.kind, payment: pay, documentUrl: url });
      payload = {
        kind: args.kind, order_id: pay.order_id, payment_id: args.payment_id, user_id: pay.user_id ?? null,
        pipeline_quote_id: null, pipeline_opportunity_id: null, pipeline_version: null,
        email: wantEmail ? clean(args.to_email) ?? clean(customer.email) ?? clean(order.customer_email) : null,
        phone: wantSms ? normalizePhone(clean(args.to_phone) ?? customer.phone ?? order.customer_phone) || null : null,
        subject: msg.subject,
        body: note ? msg.body.replace(/^Hi,\n\n/, `Hi,\n\n${note}\n\n`) : msg.body,
        sms: note ? `${note} ${msg.sms}` : msg.sms,
        document_url: url,
      };
    }

    if (wantEmail && !payload.email) throw new ToolError("There's no email address for this customer. Pass to_email, or send by sms.");
    if (wantSms && !payload.phone) throw new ToolError("There's no phone number for this customer. Pass to_phone, or send by email.");
    const to = [payload.email, payload.phone].filter(Boolean).join(" and ");
    return prepare(ctx, "document_send", payload as unknown as Record<string, unknown>, `Send ${args.kind} to ${to}`, {
      to: { email: payload.email, phone: payload.phone },
      ...(payload.email ? { email: { subject: payload.subject, body: payload.body } } : {}),
      ...(payload.phone ? { text: payload.sms } : {}),
      document: payload.document_url,
    });
  });
}
