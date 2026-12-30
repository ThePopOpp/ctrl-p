import { z } from "zod";
import { NextRequest } from "next/server";
import type { McpServer } from "@modelcontextprotocol/server";
import type { McpContext } from "../auth";
import { ToolError, defineTool, type ToolOutput } from "../audit";
import { confirmable, prepare } from "../confirm";
import { ADMIN_DOMAINS, ADMIN_ROUTES, EXCLUDED_ROUTES, findRoute, normalizeApiPath, resolveAction, searchRoutes, type AdminRoute, type HttpMethod, type RouteMatch } from "../admin-actions";
import { ROUTE_LOADERS } from "../admin-actions.loaders.generated";
import { safeSourceUrl } from "./business";

// "Anything the dashboard can do": calls the same API routes the admin
// dashboard calls, in-process, as the signed-in person.
//
// How it authenticates: the MCP request's bearer token is the person's own
// Supabase access token (issued by Supabase's OAuth server to Claude/ChatGPT).
// It is forwarded unchanged as `Authorization: Bearer …` on a Request built
// here, and the route's own verifyAdminRequest / verifyPipelineRequest role
// check runs exactly as when the dashboard calls it. Only routes in the
// generated catalog (admin-actions.generated.json) can be reached; high-risk
// ones go through confirm_action first; every call is in mcp_audit_log.

type Scalar = string | number | boolean;
export type AdminCall = {
  method: HttpMethod;
  path: string;
  query?: Record<string, Scalar | Scalar[]>;
  body?: unknown;
  form?: { fields?: Record<string, string>; files?: { field: string; filename: string; content_type?: string; base64?: string; source_url?: string }[] };
};

const MAX_TEXT = 20_000;
const MAX_FILE_BYTES = 15 * 1024 * 1024;

type RouteHandler = (req: Request, ctx: { params: Promise<Record<string, string | string[]>> }) => Promise<Response> | Response;

function buildUrl(ctx: McpContext, path: string, query?: AdminCall["query"]) {
  const url = new URL(path, `${ctx.origin}/`);
  for (const [k, v] of Object.entries(query ?? {})) {
    for (const item of Array.isArray(v) ? v : [v]) url.searchParams.append(k, String(item));
  }
  return url;
}

async function buildForm(form: NonNullable<AdminCall["form"]>): Promise<FormData> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(form.fields ?? {})) fd.append(k, v);
  for (const f of form.files ?? []) {
    if (!!f.base64 === !!f.source_url) throw new ToolError(`File ${f.filename}: pass either base64 or source_url.`);
    let bytes: Uint8Array<ArrayBuffer>;
    let type = f.content_type;
    if (f.source_url) {
      const res = await fetch(safeSourceUrl(f.source_url), { redirect: "error" });
      if (!res.ok) throw new ToolError(`Couldn't download ${f.source_url} (${res.status}).`);
      bytes = new Uint8Array(await res.arrayBuffer());
      type ??= res.headers.get("content-type") ?? undefined;
    } else {
      bytes = new Uint8Array(Buffer.from(f.base64!, "base64"));
    }
    if (bytes.byteLength > MAX_FILE_BYTES) throw new ToolError(`${f.filename} is over 15 MB.`);
    fd.append(f.field, new Blob([bytes], { type: type || "application/octet-stream" }), f.filename);
  }
  return fd;
}

async function readResponse(res: Response): Promise<unknown> {
  const type = res.headers.get("content-type") ?? "";
  if (res.status >= 300 && res.status < 400) return { redirect: res.headers.get("location") };
  if (res.status === 204) return null;
  if (/ndjson/.test(type)) {
    const lines = (await res.text()).split("\n").filter(Boolean);
    return lines.map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return l;
      }
    });
  }
  if (/json/.test(type)) {
    const text = await res.text();
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return text.slice(0, MAX_TEXT);
    }
  }
  if (/^text\/|xml|html/.test(type) || !type) {
    const text = await res.text();
    return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}… [truncated]` : text;
  }
  const bytes = (await res.arrayBuffer()).byteLength;
  return { binary: true, content_type: type, bytes, note: "Binary content isn't returned through the connector." };
}

function errorText(data: unknown): string {
  if (typeof data === "string") return data.slice(0, 500);
  const o = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const msg = o.error ?? o.message ?? o.msg;
  const extra = o.violations ? ` ${JSON.stringify(o.violations).slice(0, 400)}` : "";
  return `${typeof msg === "string" ? msg : JSON.stringify(data).slice(0, 400)}${extra}`;
}

// Runs one matched route. In-process first; if the route module can't be
// loaded, the same request goes over HTTP to this app (MCP_INTERNAL_ORIGIN or
// http://127.0.0.1:$PORT) with the same bearer token.
async function invoke(ctx: McpContext, match: RouteMatch, call: AdminCall): Promise<Response> {
  const url = buildUrl(ctx, normalizeApiPath(call.path), call.query);
  const headers = new Headers({ authorization: `Bearer ${ctx.token}`, accept: "application/json", "x-ctrlp-via": "mcp" });
  let body: BodyInit | undefined;
  if (match.method !== "GET") {
    if (call.form) body = await buildForm(call.form);
    else if (call.body !== undefined) {
      body = JSON.stringify(call.body);
      headers.set("content-type", "application/json");
    }
  }

  let handler: RouteHandler | null = null;
  const load = ROUTE_LOADERS[match.route.path];
  if (load) {
    try {
      const mod = (await load()) as Record<string, unknown>;
      if (typeof mod[match.method] === "function") handler = mod[match.method] as RouteHandler;
    } catch (e) {
      console.error(`[mcp:admin] couldn't load ${match.route.file}; falling back to HTTP`, e);
    }
  }
  if (handler) {
    const req = new NextRequest(url, { method: match.method, headers, body });
    return handler(req, { params: Promise.resolve(match.params) });
  }
  const internal = (process.env.MCP_INTERNAL_ORIGIN || `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/$/, "");
  return fetch(`${internal}${url.pathname}${url.search}`, { method: match.method, headers, body, redirect: "manual", cache: "no-store" });
}

/** Calls a dashboard route as the signed-in person. Throws ToolError on a non-2xx answer. */
export async function callAdminRoute(ctx: McpContext, call: AdminCall): Promise<{ status: number; data: unknown }> {
  const match = resolveAction(call.method, call.path, call.body);
  const res = await invoke(ctx, match, call);
  const data = await readResponse(res);
  if (res.status >= 400) {
    const hint = res.status === 401 || res.status === 403 ? " (the dashboard would refuse this for your role too)" : "";
    throw new ToolError(`${match.method} ${call.path} answered ${res.status}: ${errorText(data)}${hint}`);
  }
  return { status: res.status, data };
}

// Keeps big list answers readable: slices arrays (top level and one level
// down) and keeps only `fields` on their items.
export function shapeResult(data: unknown, opts: { limit?: number; offset?: number; fields?: string[] }): unknown {
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;
  const pick = (item: unknown) => {
    if (!opts.fields?.length || !item || typeof item !== "object" || Array.isArray(item)) return item;
    const o = item as Record<string, unknown>;
    return Object.fromEntries(opts.fields.filter((f) => f in o).map((f) => [f, o[f]]));
  };
  const cut = (arr: unknown[]) => arr.slice(offset, offset + limit).map(pick);
  if (Array.isArray(data)) return { items: cut(data), total: data.length, offset, returned: Math.min(limit, Math.max(0, data.length - offset)) };
  if (data && typeof data === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      if (Array.isArray(v)) {
        out[k] = cut(v);
        if (v.length > limit || offset) out[`${k}_total`] = v.length;
      } else out[k] = v;
    }
    return out;
  }
  return data;
}

function callSummary(call: AdminCall) {
  const preview: Record<string, unknown> = { method: call.method, path: call.path };
  if (call.query && Object.keys(call.query).length) preview.query = call.query;
  if (call.body !== undefined) {
    const json = JSON.stringify(call.body);
    preview.body = json.length > 3000 ? `${json.slice(0, 3000)}…` : call.body;
  }
  if (call.form) preview.form = { fields: call.form.fields, files: (call.form.files ?? []).map((f) => ({ field: f.field, filename: f.filename, from: f.source_url ?? "base64" })) };
  return preview;
}

/** For high-risk calls: store the call and return needs_confirmation (confirm_action runs it). */
export async function prepareAdminCall(ctx: McpContext, call: AdminCall, summary?: string, extraPreview?: Record<string, unknown>): Promise<ToolOutput> {
  const match = resolveAction(call.method, call.path, call.body);
  const what = summary ?? `${match.reason[0].toUpperCase()}${match.reason.slice(1)}: ${match.method} ${call.path}`;
  const out = await prepare(ctx, "admin_action", call as unknown as Record<string, unknown>, what, { ...callSummary(call), why_confirm: match.reason, ...extraPreview });
  return { ...out, table: "api", targetId: `${match.method} ${call.path}` };
}

/** Runs a call now when it's read/write; prepares a confirmation when it's high risk. */
export async function runOrPrepare(ctx: McpContext, call: AdminCall, summary?: string, extraPreview?: Record<string, unknown>): Promise<ToolOutput> {
  const match = resolveAction(call.method, call.path, call.body);
  if (match.risk === "high") return prepareAdminCall(ctx, call, summary, extraPreview);
  const { status, data } = await callAdminRoute(ctx, call);
  return { table: "api", targetId: `${match.method} ${call.path}`, data: { status, result: data } };
}

confirmable("admin_action", async (ctx, p): Promise<ToolOutput> => {
  const call = p as unknown as AdminCall;
  const { status, data } = await callAdminRoute(ctx, call);
  return { table: "api", targetId: `${call.method} ${call.path}`, data: { status, result: data } };
});

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------
const scalar = z.union([z.string(), z.number(), z.boolean()]);
const queryArg = z.record(z.string(), z.union([scalar, z.array(scalar)])).optional().describe("Query string parameters, e.g. {\"status\": \"draft\"}");
const pathArg = z.string().min(5).max(300).describe("A concrete path from admin_actions_list with its [params] filled in, e.g. /api/admin/payments/6f1c…/deliver");

function routeSummary(r: AdminRoute) {
  return {
    path: r.path,
    domain: r.domain,
    methods: Object.fromEntries(Object.entries(r.methods).map(([m, v]) => [m, v!.risk])),
    description: r.description.length > 260 ? `${r.description.slice(0, 260)}…` : r.description,
  };
}

function routeDetail(r: AdminRoute) {
  return {
    ...routeSummary(r),
    description: r.description,
    params: r.params,
    methods: r.methods,
    body_fields_seen: r.body_fields,
    query_params: r.query_params,
    tables: r.tables,
    ...(r.multipart ? { multipart: "Send files with form (fields + files), not body." } : {}),
    how: r.params.length
      ? `Replace ${r.params.map((p) => `[${p}]`).join(", ")} in the path with real ids.`
      : "Call with this exact path.",
  };
}

export function registerAdminTools(server: McpServer, ctx: McpContext) {
  const domain = "dashboard";

  defineTool(server, ctx, "admin_actions_list", {
    domain, risk: "read", title: "Find dashboard actions",
    description: `Search every action the Ctrl+P admin dashboard can do (${ADMIN_ROUTES.length} API routes: orders, payments and refunds, pipeline, production schedule, products, placements, bookings, content, coupons, messaging, users, shipping, Wall Studio, product capture and more). Each result shows its methods with risk. Pass path for one route's details (params, body fields, notes). Then call admin_get (reads) or admin_action (changes).`,
    inputSchema: z.object({
      query: z.string().trim().max(120).optional().describe("Keywords, e.g. \"refund\", \"opportunity stage\", \"invoice send\""),
      domain: z.string().max(40).optional().describe(`One of: ${ADMIN_DOMAINS.join(", ")}`),
      risk: z.enum(["read", "write", "high"]).optional(),
      path: z.string().max(300).optional().describe("Exact route (pattern or concrete path) for full details"),
      limit: z.number().int().min(1).max(100).default(30),
    }),
  }, async ({ query, domain: d, risk, path, limit }) => {
    if (path) {
      const exact = ADMIN_ROUTES.find((r) => r.path === path.replace(/\/+$/, ""));
      const route = exact ?? findRoute(normalizeApiPath(path))?.route;
      if (!route) {
        const excluded = EXCLUDED_ROUTES.find((e) => e.path === path);
        throw new ToolError(excluded ? `${path} isn't available: ${excluded.reason}` : `No dashboard action at ${path}. Search with query instead.`);
      }
      return { data: { route: routeDetail(route) } };
    }
    const hits = searchRoutes({ query, domain: d, risk });
    return {
      data: {
        routes: hits.slice(0, limit).map(routeSummary),
        total: hits.length,
        domains: ADMIN_DOMAINS,
        next: "admin_actions_list with path for details; admin_get for GET; admin_action for POST/PUT/PATCH/DELETE (high-risk ones return needs_confirmation first).",
      },
    };
  });

  defineTool(server, ctx, "admin_get", {
    domain, risk: "read", title: "Read from the dashboard",
    description: "GET one dashboard API route (from admin_actions_list) as you, with your dashboard permissions. Use limit/offset/fields to keep long lists small.",
    inputSchema: z.object({
      path: pathArg,
      query: queryArg,
      limit: z.number().int().min(1).max(500).default(50).describe("Max items per list in the answer"),
      offset: z.number().int().min(0).default(0),
      fields: z.array(z.string().max(80)).max(60).optional().describe("Keep only these keys on list items"),
    }),
  }, async ({ path, query, limit, offset, fields }) => {
    const { status, data } = await callAdminRoute(ctx, { method: "GET", path, query });
    return { table: "api", targetId: `GET ${path}`, data: { status, result: shapeResult(data, { limit, offset, fields }) } };
  });

  defineTool(server, ctx, "admin_action", {
    domain, risk: "write", title: "Do something in the dashboard",
    description: "Run one dashboard API route (from admin_actions_list) as you, with your dashboard permissions: POST/PUT/PATCH to create or change, DELETE to remove. Read-and-write routes run straight away. High-risk ones (deletes, sending email or texts, refunds and payments, paid AI, bulk changes) return needs_confirmation with a preview and a confirmation_id: show the person, and only after a clear yes call confirm_action. JSON goes in body; file uploads go in form.",
    inputSchema: z.object({
      method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
      path: pathArg,
      query: queryArg,
      body: z.unknown().optional().describe("JSON body, e.g. {\"id\": \"…\", \"status\": \"approved\"}"),
      form: z.object({
        fields: z.record(z.string(), z.string()).optional(),
        files: z.array(z.object({
          field: z.string().max(80).describe("Form field name, e.g. file"),
          filename: z.string().max(200),
          content_type: z.string().max(100).optional(),
          base64: z.string().max(21_000_000).optional(),
          source_url: z.string().max(2000).optional().describe("Public https URL to download the file from"),
        })).max(10).optional(),
      }).optional().describe("Multipart upload instead of body (routes marked multipart)"),
    }),
  }, async (call) => runOrPrepare(ctx, call as AdminCall));
}
