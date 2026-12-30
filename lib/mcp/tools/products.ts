import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { MOCKUP_SCENES } from "@/lib/ai/mockup-prompts";
import { quoteProductPrice } from "@/lib/pricing/product-price";
import { PRODUCT_STATUSES } from "@/lib/products/admin-types";
import { loadRetailMatrix } from "@/lib/products/pricing-server";
import type { McpContext } from "../auth";
import { ToolError, defineTool } from "../audit";
import { callAdminRoute, prepareAdminCall, runOrPrepare } from "./admin";

// First-class tools for the newest product features. Each is a thin call to
// the same dashboard route the products workspace uses (tools/admin.ts, as the
// signed-in person, so the route's role checks apply), except the price quote,
// which runs the shared pricing code directly (read-only).

const UUID = z.uuid();
const SCENES = MOCKUP_SCENES.map((s) => s.key) as [string, ...string[]];
const BULK_ACTIONS = ["status", "category", "markup", "sale", "end_sale", "designer", "duplicate", "archive", "delete"] as const;

type Row = Record<string, unknown>;

export function registerProductTools(server: McpServer, ctx: McpContext) {
  const domain = "products";
  const editorUrl = (id: string) => `${ctx.origin}/admin/products/${id}`;

  defineTool(server, ctx, "product_ai_import", {
    domain, risk: "write", title: "Import a product from a web page",
    description: "Create a DRAFT product from one supplier or manufacturer product page (https URL): Claude reads the page, picks images, fills name, description, options and the shown cost. Staff review the draft in the product editor before publishing. Takes up to a few minutes.",
    inputSchema: z.object({ url: z.url().max(2000).describe("The product page, starting with https://") }),
  }, async ({ url }) => {
    const { data } = await callAdminRoute(ctx, { method: "POST", path: "/api/admin/products/ai-import", body: { url } });
    const out = (data ?? {}) as Row;
    const id = typeof out.product_id === "string" ? out.product_id : null;
    return { table: "products", targetId: id, data: { ...out, status: "draft", editor_url: id ? editorUrl(id) : null, next: "Review with record_get on products or open editor_url; publish by setting status active." } };
  });

  defineTool(server, ctx, "product_price_quote", {
    domain, risk: "read", title: "Price a product configuration",
    description: "Retail price for a product: quantity plus size (sq_in products: width/height in inches; fixed/run_size: size label), stock, color spec, add-ons and turnaround. Same math as the shop and checkout. Without qty, returns the product's options (stocks, sizes, color specs, add-ons, turnarounds) to choose from.",
    inputSchema: z.object({
      product: z.string().min(1).max(200).describe("Product id or slug"),
      qty: z.number().int().min(1).max(1_000_000).optional(),
      width: z.number().positive().max(10_000).optional(),
      height: z.number().positive().max(10_000).optional(),
      size: z.string().max(80).optional(),
      stock: z.string().max(200).optional(),
      colorspec: z.string().max(200).optional(),
      addons: z.array(z.string().max(80)).max(20).optional(),
      turnaround: z.string().max(80).optional(),
      include_inactive: z.boolean().default(true).describe("Also price draft/inactive products"),
    }),
  }, async (a) => {
    const matrix = await loadRetailMatrix(ctx.db, a.product, { includeInactive: a.include_inactive });
    if (!matrix) throw new ToolError(`No product "${a.product}" (by id or slug).`);
    const turnarounds = new Map<string, { key: string; label: string; surcharge_pct: number }>();
    const addons = new Map<string, { key: string; label: string; group: string; price: number; unit: string }>();
    for (const l of matrix.lines) {
      for (const t of l.turnaround ?? []) turnarounds.set(t.key, { key: t.key, label: t.label, surcharge_pct: t.surcharge_pct });
      for (const x of l.addons ?? []) addons.set(x.key, { key: x.key, label: x.label, group: x.group, price: x.price, unit: x.unit });
    }
    const options = {
      method: matrix.method,
      stocks: matrix.stocks,
      colorspecs: matrix.colorspecs,
      sizes: matrix.sizes,
      addons: [...addons.values()],
      turnarounds: [...turnarounds.values()],
      base_price: matrix.base_price,
      sale: matrix.sale,
    };
    if (a.qty == null) return { table: "products", targetId: matrix.product_id, data: { product_id: matrix.product_id, options, next: "Call again with qty (and size/stock/options) for a price." } };
    const quote = quoteProductPrice(matrix, {
      qty: a.qty, width: a.width ?? null, height: a.height ?? null, size: a.size ?? null, stock: a.stock ?? null,
      colorspec: a.colorspec ?? null, addons: a.addons ?? null, turnaround: a.turnaround ?? null,
    });
    if (!quote.ok) throw new ToolError(`${quote.error} Options: ${JSON.stringify(options).slice(0, 1500)}`);
    return { table: "products", targetId: matrix.product_id, data: { product_id: matrix.product_id, qty: a.qty, ...quote, options } };
  });

  defineTool(server, ctx, "product_generate_photo", {
    domain, risk: "high", title: "Generate a product photo (AI)",
    description: "Make a photorealistic catalog photo of a product with Gemini (costs money) and attach it: use_as gallery (default; also featured when the product has no image), featured, or mockup_base. Returns needs_confirmation first; call confirm_action after the person agrees.",
    inputSchema: z.object({
      product_id: UUID,
      scene: z.enum(SCENES).optional().describe("Default studio_white"),
      use_as: z.enum(["featured", "gallery", "mockup_base"]).optional(),
    }),
  }, async ({ product_id, scene, use_as }) => {
    const { data: product } = await ctx.db.from("products").select("name, sku").eq("id", product_id).maybeSingle();
    if (!product) throw new ToolError("Product not found.");
    return prepareAdminCall(ctx, { method: "POST", path: `/api/admin/products/${product_id}/generate-photo`, body: { scene, use_as } },
      `Generate an AI photo (${scene ?? "studio_white"}, paid) for "${product.name}" and use it as ${use_as ?? "a gallery photo"}`, { product: product.name, sku: product.sku });
  });

  defineTool(server, ctx, "product_bulk", {
    domain, risk: "high", title: "Bulk-change products",
    description: `Apply one action to up to 500 products, like the products workspace's quick-action bar: status (value: ${PRODUCT_STATUSES.join("/")}), category (value: name), markup (value: percent 0-500), sale (value: {pct, starts_at?, ends_at?}), end_sale, designer (value: true/false), duplicate, archive, delete (unused products are deleted, others archived). Returns needs_confirmation first; call confirm_action after the person agrees. The answer reports each product.`,
    inputSchema: z.object({
      ids: z.array(UUID).min(1).max(500),
      action: z.enum(BULK_ACTIONS),
      value: z.unknown().optional(),
    }),
  }, async ({ ids, action, value }) => {
    const { data } = await ctx.db.from("products").select("name").in("id", ids.slice(0, 10));
    const names = ((data ?? []) as { name: string }[]).map((p) => p.name);
    const label = action === "status" || action === "category" || action === "markup" || action === "designer" ? `${action} → ${JSON.stringify(value)}` : action === "sale" ? `sale ${JSON.stringify(value)}` : action.replace("_", " ");
    return prepareAdminCall(ctx, { method: "POST", path: "/api/admin/products/bulk", body: { ids, action, value } },
      `Bulk ${label} on ${ids.length} product${ids.length === 1 ? "" : "s"}`, { products: names, more: Math.max(0, ids.length - names.length) });
  });

  defineTool(server, ctx, "product_share", {
    domain, risk: "high", title: "Share products by text or email",
    description: "Send links to up to 50 products to one person by text (sms), email, or both, with your message, logged in Messages like the products workspace's Share. Returns needs_confirmation first; call confirm_action after the person agrees.",
    inputSchema: z.object({
      product_ids: z.array(UUID).min(1).max(50),
      channel: z.enum(["sms", "email", "both"]),
      to_phone: z.string().max(30).optional(),
      to_email: z.email().optional(),
      message: z.string().min(1).max(10_000).describe("Include the product link(s); texts max 1600 characters"),
      subject: z.string().max(200).optional(),
    }),
  }, async (args) => {
    const to = [args.channel !== "email" ? args.to_phone : null, args.channel !== "sms" ? args.to_email : null].filter(Boolean).join(" and ");
    if (!to) throw new ToolError("Give to_phone for sms, to_email for email, or both.");
    return prepareAdminCall(ctx, { method: "POST", path: "/api/admin/products/share", body: args },
      `${args.channel === "both" ? "Text and email" : args.channel === "sms" ? "Text" : "Email"} ${to} ${args.product_ids.length} product link${args.product_ids.length === 1 ? "" : "s"}: "${args.message.slice(0, 160)}"`);
  });

  defineTool(server, ctx, "product_placements_list", {
    domain, risk: "read", title: "Where a product is placed",
    description: "Every storefront slot (home page, shop, category pages…) a product could go into: its current placements, how full each slot is, allowed display modes and why a slot is unavailable.",
    inputSchema: z.object({ product_id: UUID }),
  }, async ({ product_id }) => {
    const { data } = await callAdminRoute(ctx, { method: "GET", path: `/api/admin/products/${product_id}/placements` });
    const d = (data ?? {}) as { product?: unknown; slots?: Row[]; activeCount?: number; migrationPending?: boolean };
    const slots = (d.slots ?? []).map((s) => {
      const slot = (s.slot ?? {}) as Row;
      return {
        slot_key: slot.key, label: slot.label, surface: slot.surface, context_type: slot.context_type, max_items: slot.max_items,
        supports_scheduling: slot.supports_scheduling, filled: s.filled, full: s.full, unavailable_reason: s.unavailableReason,
        allowed_display_modes: s.allowedDisplayModes,
        placements: ((s.placements ?? []) as Row[]).map((p) => ({ placement_id: p.id, context_id: p.context_id, display_mode: p.display_mode, is_active: p.is_active, sort_order: p.sort_order, starts_at: p.starts_at, ends_at: p.ends_at, title_override: p.title_override })),
      };
    });
    return { table: "card_placements", targetId: product_id, data: { product: d.product, active_placements: d.activeCount, migration_pending: d.migrationPending || undefined, slots } };
  });

  defineTool(server, ctx, "product_placement_set", {
    domain, risk: "write", title: "Place a product or change a placement",
    description: "Put a product into a storefront slot (product_id + slot_key, plus context_id for per-category/page slots), or change an existing placement (placement_id). Changes: display_mode, sort_order, title_override and other overrides, starts_at/ends_at schedule, is_active. Use product_placements_list first for slot keys and allowed modes.",
    inputSchema: z.object({
      product_id: UUID.optional(),
      slot_key: z.string().max(120).optional(),
      context_id: z.string().max(200).optional(),
      placement_id: UUID.optional(),
      changes: z.record(z.string(), z.unknown()).default({}).describe("e.g. {\"display_mode\": \"featured\", \"sort_order\": 0, \"starts_at\": \"2027-01-01T00:00:00Z\"}"),
    }),
  }, async ({ product_id, slot_key, context_id, placement_id, changes }) => {
    if (placement_id) return runOrPrepare(ctx, { method: "PATCH", path: `/api/admin/product-placements/${placement_id}`, body: changes });
    if (!product_id || !slot_key) throw new ToolError("Pass placement_id to change a placement, or product_id and slot_key to add one.");
    return runOrPrepare(ctx, { method: "POST", path: `/api/admin/products/${product_id}/placements`, body: { ...changes, slot_key, ...(context_id ? { context_id } : {}) } });
  });

  defineTool(server, ctx, "product_placement_remove", {
    domain, risk: "high", title: "Take a product out of a slot",
    description: "Remove one product placement from its storefront slot (the product itself is untouched). Returns needs_confirmation first; call confirm_action after the person agrees.",
    inputSchema: z.object({ placement_id: UUID }),
  }, async ({ placement_id }) => {
    const { data } = await ctx.db.from("card_placements").select("id, product_id, slot_id, products(name), placement_slots(label)").eq("id", placement_id).maybeSingle();
    const row = (data ?? null) as { products?: { name?: string } | null; placement_slots?: { label?: string } | null } | null;
    const label = row ? `"${row.products?.name ?? "product"}" from ${row.placement_slots?.label ?? "its slot"}` : `placement ${placement_id}`;
    return prepareAdminCall(ctx, { method: "DELETE", path: `/api/admin/product-placements/${placement_id}` }, `Remove ${label}`);
  });
}

export function registerPricingTools(server: McpServer, ctx: McpContext) {
  const domain = "pricing";

  defineTool(server, ctx, "pricing_presets_list", {
    domain, risk: "read", title: "Markup presets (pricing tiers)",
    description: "The markup presets products can use (pricing_tiers): name, code, default markup %, minimum margin %, rounding rule, default and active flags.",
    inputSchema: z.object({ include_inactive: z.boolean().default(false) }),
  }, async ({ include_inactive }) => {
    const { data } = await callAdminRoute(ctx, { method: "GET", path: "/api/admin/products/markup-presets", query: include_inactive ? { all: "1" } : undefined });
    return { table: "pricing_tiers", data };
  });

  defineTool(server, ctx, "pricing_preset_save", {
    domain, risk: "write", title: "Create or change a markup preset",
    description: "Create a markup preset (no id; admins only: name and markup_pct required) or change one (id + fields): name, description, markup_pct/default_markup_pct, min_margin_pct, rounding_rule (none, nearest_dollar, nearest_five, charm_99, charm_95, round_up_dollar), is_default, is_active, sort_order. Changing a preset doesn't reprice products by itself; use product_bulk markup for that.",
    inputSchema: z.object({
      id: UUID.optional(),
      name: z.string().max(120).optional(),
      code: z.string().max(80).optional(),
      description: z.string().max(1000).nullable().optional(),
      markup_pct: z.number().min(0).max(1000).optional(),
      default_markup_pct: z.number().min(0).max(1000).optional(),
      min_margin_pct: z.number().min(0).max(100).nullable().optional(),
      rounding_rule: z.enum(["none", "nearest_dollar", "nearest_five", "charm_99", "charm_95", "round_up_dollar"]).optional(),
      is_default: z.boolean().optional(),
      is_active: z.boolean().optional(),
      sort_order: z.number().int().optional(),
    }),
  }, async ({ id, ...fields }) => {
    const body = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
    return runOrPrepare(ctx, id ? { method: "PATCH", path: "/api/admin/products/markup-presets", body: { id, ...body } } : { method: "POST", path: "/api/admin/products/markup-presets", body });
  });
}
