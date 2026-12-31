// Builds the dashboard action catalog for the MCP connector (lib/mcp/admin-actions.ts).
//
//   node scripts/gen-admin-actions.mjs          write the catalog
//   node scripts/gen-admin-actions.mjs --check  exit 1 if the committed catalog is stale
//
// Scans every staff route the admin dashboard calls (app/api/admin/**, the
// product capture, product card and designer routes) and writes:
//   lib/mcp/admin-actions.generated.json         path, methods, risk, description, input hints
//   lib/mcp/admin-actions.loaders.generated.ts   lazy import() of each route module
// Re-run after adding or changing a route; lib/mcp/admin-actions.test.ts fails
// while the committed files are out of date.
//
// Risk per method: GET = read; POST/PUT/PATCH = write; DELETE = high. Any
// non-GET method also becomes high when its file sends email or texts, moves
// money (refunds, Square charges and pay links), calls a paid AI model, or
// changes many records at once (/bulk). lib/mcp/admin-actions.ts can lower a
// few of those per request body (e.g. a pipeline action that isn't a send).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SCAN_ROOTS = ["app/api/admin", "app/api/capture", "app/api/cards", "app/api/designer"];
export const JSON_OUT = "lib/mcp/admin-actions.generated.json";
export const LOADERS_OUT = "lib/mcp/admin-actions.loaders.generated.ts";
export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

// Routes the connector never calls, with the reason (kept in the JSON so the
// model can explain why something isn't there). app/api/dashboard/** is not
// scanned at all: customer, designer and vendor self-service, scoped to the
// signed-in account rather than the business.
export const EXCLUDED = {
  "/api/admin/agent": "The dashboard's own AI chat. Use the connector's tools directly instead.",
  "/api/admin/calendar/callback": "Google Calendar sign-in redirect; only a browser finishing that sign-in lands here.",
  "/api/admin/communications/token": "Issues a Twilio browser-calling credential.",
  "/api/admin/communications/recordings/audio": "Streams call audio to the browser player. Use /api/admin/communications/transcribe for the words.",
  "/api/admin/payments/square/card": "Charges a card with a one-time token from Square's in-browser card form, which an AI app can't produce. Send a pay link instead (/api/admin/payments/square).",
  "/api/capture/session": "Browser-extension cookie check.",
  "/api/admin/integrations": "Integration keys (Settings -> Integrations): owners and admins set them in the dashboard; never through an AI app.",
  "/api/admin/integrations/test": "Checks integration keys with the providers; dashboard only.",
  "/api/admin/integrations/connections": "Disconnects the business Google / Microsoft account; dashboard only.",
  "/api/admin/integrations/oauth/[provider]/start": "Starts Connect Google / Microsoft in the admin's browser.",
  "/api/admin/integrations/oauth/[provider]/callback": "Google / Microsoft sign-in redirect; only a browser finishing that sign-in lands here.",
};

// One-liners for route files without a useful leading comment (these win over the file's comment).
export const DESCRIPTIONS = {
  "/api/admin/artwork": "Order artwork and proofs: POST creates a proof or uploads artwork for an order (multipart), PATCH reviews artwork or a proof (status, admin/customer comments).",
  "/api/admin/booking-templates": "Booking notification templates (confirmation/reminder emails and texts): list, create, update, delete.",
  "/api/admin/bookings": "Bookings: appointments, appointment types, availability rules and blocked times. GET ?resource=appointments|types|availability|blocked; POST/PATCH/DELETE with resource in the body.",
  "/api/admin/calendar": "Google Calendar connection: GET status and the connect URL, DELETE disconnects.",
  "/api/admin/communications/automations": "Communication automations (triggered emails/texts): list, create, update, delete.",
  "/api/admin/communications/calls/notes": "Notes on phone calls: list, add, delete.",
  "/api/admin/communications/calls/record": "Start or stop recording a live Twilio call.",
  "/api/admin/communications/calls": "Recent phone calls and voicemails from Twilio.",
  "/api/admin/communications/history": "Unified communications history: website inquiries, received and sent emails, text messages.",
  "/api/admin/communications/inbox": "Received email inbox: list, mark read/archived.",
  "/api/admin/communications/recordings": "Call recordings from Twilio.",
  "/api/admin/communications/submissions": "Website contact-form submissions: list, update status/notes/assignee.",
  "/api/admin/communications/transcribe": "Transcribe a call recording with OpenAI Whisper (paid).",
  "/api/admin/contact-submissions": "Website contact-form submissions: list, update status, notes and assignee.",
  "/api/admin/content": "Content items (blog posts, pages, emails, social posts): GET ?type=&status=, POST create, PATCH update (status draft/published), DELETE.",
  "/api/admin/coupons/[couponId]/orders": "Orders that used a coupon.",
  "/api/admin/coupons": "Coupons: list, create, update, delete.",
  "/api/admin/designers": "Designer profiles: list, create, update, deactivate (DELETE is a soft delete).",
  "/api/admin/messaging/config": "Which email and SMS providers are configured.",
  "/api/admin/messaging/send": "Send an email or text to customers (one person, an order's customer, or a group by role).",
  "/api/admin/messaging/sync-email": "Pull new email from the mailbox into Messages.",
  "/api/admin/orders": "Orders: POST creates an order (customer, product, quantity, price, coupon), PATCH updates status, payment/production status, notes, due date.",
  "/api/admin/payments/[paymentId]/deliver": "Email or text an invoice or receipt for a payment.",
  "/api/admin/payments/[paymentId]/document": "The invoice or receipt document for a payment (HTML). ?kind=invoice|receipt.",
  "/api/admin/payments/[paymentId]/refund": "Refund a payment (through Square when it was paid there).",
  "/api/admin/payments/[paymentId]": "Update an invoice/payment: amounts, line items, status, due date, terms, notes.",
  "/api/admin/payments": "Create an invoice/payment for an order (line items, amounts, terms, optional pay link).",
  "/api/admin/payments/square/config": "Square configuration the dashboard's card form needs (no secrets).",
  "/api/admin/payments/square": "Create a Square pay link for an order or a product.",
  "/api/admin/pipeline/opportunities/[id]/line-items": "Line items on a pipeline opportunity: add, update, remove.",
  "/api/admin/pipeline/opportunities/[id]/tasks": "Tasks on a pipeline opportunity: add, update (complete, reassign, due date).",
  "/api/admin/pipeline/opportunities/[id]": "One pipeline opportunity with everything on it (quotes, tasks, files, events, line items); PATCH updates its fields.",
  "/api/admin/pipeline/opportunities": "Pipeline opportunities: GET the board/list, POST creates one (from a website inquiry, a customer, or by hand).",
  "/api/admin/production-schedule/dependencies": "Dependencies between production schedule items: list, add, update, remove.",
  "/api/admin/production-schedule/relations": "Production schedule item details: participants, materials, vendors, attachments, activity.",
  "/api/admin/production-schedule": "Production schedule (Gantt) items: list, create, update (status, dates, assignee), delete. Some status changes notify the customer.",
  "/api/admin/production-schedule/templates": "Production schedule workflow templates: list, apply a template to create items.",
  "/api/admin/production": "Production jobs: POST creates a job for an order item, PATCH updates status, station, priority, assignee, due date.",
  "/api/admin/products/import": "Import products from CSV rows (create or update by SKU).",
  "/api/admin/products/upload-image": "Upload a product image (multipart) to storage; returns its URL.",
  "/api/admin/products/woocommerce": "WooCommerce sync: GET status, POST imports/syncs products.",
  "/api/admin/products": "Products: GET list (?include_deleted=true), POST creates a product with defaults (name, sku, category, prices...), PATCH updates only the keys sent (id required).",
  "/api/admin/shipping/rates": "Estimate shipping rates for a package.",
  "/api/admin/shipping": "Shipments: POST creates one for an order, PATCH updates tracking/status; both can notify the customer by email or text.",
  "/api/admin/users/import": "Import customers from CSV rows (can send invite emails).",
  "/api/admin/users": "Users (customers and staff): list, invite/create (sends an invite email), update role/status/details, delete. Admins only.",
  "/api/admin/pipeline/opportunities/[id]/quotes": "Quotes on a pipeline opportunity: POST links an existing quote (an Orders quote) or issues a revised version that supersedes the current one; PATCH updates a quote version.",
  "/api/admin/pipeline/stage-config": "Pipeline stage guidance (checklists, probabilities): GET the config, PUT replaces it (pipeline admins). Stages sent as null reset to the defaults.",
  "/api/cards/[cardId]": "One product card (retired feature, kept for existing cards): GET, PATCH edits the card and its variants, DELETE.",
  "/api/cards/[cardId]/images": "Product card images: GET lists them, POST adds one (upload or from a URL).",
  "/api/capture/url": "Capture a product from one supplier URL into a draft for review.",
  "/api/designer/mockup": "Photorealistic AI mockups of a design on a product (Gemini, paid). GET lists your mockups.",
};

// Request bodies that decide the risk at call time live in lib/mcp/admin-actions.ts.

const SEND = /@\/lib\/email\/mailer|@\/lib\/admin\/document-delivery|@\/lib\/notifications\/|from "twilio"|\bmessages\.create\(|\bsendEmail\(|\bsendSms\(|inviteUserByEmail|\bgenerateLink\(/;
const MONEY_FILE = /squareup(sandbox)?\.com|\/v2\/refunds|\/v2\/payments\b|\/v2\/online-checkout/;
const AI_COST = /@\/lib\/ai\/gemini-image|\bgenerateImage\(|api\.openai\.com|from "openai"|@\/lib\/pipeline\/ai-brief|whisper/i;

/** app/api/admin/payments/[paymentId]/route.ts → /api/admin/payments/[paymentId] */
export function routePathFromFile(rel) {
  const p = rel.replace(/\\/g, "/").replace(/^\.?\//, "");
  if (!/^app\/api\/.+\/route\.tsx?$/.test(p)) throw new Error(`Not a route file: ${rel}`);
  return p
    .replace(/^app/, "")
    .replace(/\/route\.tsx?$/, "")
    .split("/")
    .filter((s) => !/^\(.*\)$/.test(s)) // route groups don't appear in the URL
    .join("/");
}

/** Dynamic segments of a path pattern: [id] → id, [...slug] → slug (catch-all), [[...slug]] → slug (optional). */
export function paramNames(pattern) {
  return pattern
    .split("/")
    .map((s) => s.match(/^\[\[?(?:\.\.\.)?([A-Za-z0-9_]+)\]?\]$/)?.[1])
    .filter(Boolean);
}

/** HTTP methods a route module exports. */
export function exportedMethods(src) {
  const found = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) found.add(m[1]);
  for (const m of src.matchAll(/export\s+(?:const|let)\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) found.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim();
      if (name && METHODS.includes(name)) found.add(name);
    }
  }
  return METHODS.filter((m) => found.has(m));
}

const DIVIDER = /^[\s─━═=\-*#_~]*$|^─|^═|^-{3,}/;

function commentText(lines) {
  return lines
    .map((l) => l.replace(/^\s*(\/\/+|\/\*\*?|\*\/|\*)\s?/, "").replace(/\*\/\s*$/, "").trim())
    .filter((l) => l && !DIVIDER.test(l) && !/^eslint|^@ts-|^prettier/.test(l))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

// Top-level comment blocks (column 0) with the line index after each block.
function commentBlocks(src) {
  const lines = src.split(/\r?\n/);
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\/\//.test(lines[i])) {
      const start = i;
      while (i + 1 < lines.length && /^\/\//.test(lines[i + 1])) i++;
      blocks.push({ start, end: i, text: commentText(lines.slice(start, i + 1)) });
    } else if (/^\/\*/.test(lines[i])) {
      const start = i;
      while (i < lines.length && !/\*\//.test(lines[i])) i++;
      blocks.push({ start, end: i, text: commentText(lines.slice(start, i + 1)) });
    }
  }
  return { lines, blocks };
}

function shorten(text, max = 320) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  return stop > 80 ? cut.slice(0, stop + 1) : `${cut.replace(/\s+\S*$/, "")}…`;
}

/** The comment directly above `export … function METHOD`, per method. */
export function methodComments(src) {
  const { lines, blocks } = commentBlocks(src);
  const out = {};
  for (const method of METHODS) {
    const at = lines.findIndex((l) => new RegExp(`^export\\s+(?:async\\s+)?function\\s+${method}\\b`).test(l));
    if (at < 0) continue;
    const block = blocks.find((b) => b.end === at - 1 || (b.end === at - 2 && !lines[at - 1].trim()));
    if (block?.text) out[method] = shorten(block.text, 240);
  }
  return out;
}

/** One-line description: a curated line, else the file's header comment, else a heuristic. */
export function describeRoute(src, pattern) {
  if (DESCRIPTIONS[pattern]) return DESCRIPTIONS[pattern];
  const { lines, blocks } = commentBlocks(src);
  const firstExportFn = lines.findIndex((l) => /^export\s+(?:async\s+)?function\s/.test(l));
  const header = blocks.find((b) => b.text.length > 15 && (firstExportFn < 0 || b.start < firstExportFn));
  if (header) return shorten(header.text);
  const words = pattern
    .replace(/^\/api\/(admin\/)?/, "")
    .split("/")
    .map((s) => (s.startsWith("[") ? `one ${s.replace(/[[\].]/g, "").replace(/Id$/, "")}` : s.replace(/-/g, " ")))
    .join(" › ");
  return `Dashboard endpoint: ${words}.`;
}

/** Hints for building a request: body keys and query parameters the handler reads, tables it touches. */
export function inputHints(src) {
  const body = new Set();
  for (const m of src.matchAll(/\b(?:body|payload|input)\??\.([a-zA-Z_][a-zA-Z0-9_]*)/g)) body.add(m[1]);
  for (const m of src.matchAll(/\bhas\(\s*body\s*,\s*"([a-zA-Z_][a-zA-Z0-9_]*)"\s*\)/g)) body.add(m[1]);
  for (const m of src.matchAll(/const\s*\{([^}]*)\}\s*=\s*(?:body|payload|\(?await\s+(?:request|req)\.json\(\))/g)) {
    for (const part of m[1].split(",")) {
      const key = part.trim().split(/[:=\s]/)[0];
      if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)) body.add(key);
    }
  }
  for (const k of ["json", "then", "catch", "length", "map", "filter", "trim", "toString", "some", "every"]) body.delete(k);
  const query = new Set([...src.matchAll(/searchParams\.get\(\s*"([^"]+)"\s*\)/g)].map((m) => m[1]));
  const tables = new Set([...src.matchAll(/\.from\(\s*"([a-z_][a-z0-9_]*)"\s*\)/g)].map((m) => m[1]));
  const multipart = /\.formData\(\)/.test(src);
  return { body_fields: [...body].sort(), query_params: [...query].sort(), tables: [...tables].sort(), multipart };
}

/** Risk of one method of one route, with the reason. */
export function classifyRisk(pattern, method, src = "") {
  if (method === "GET") return { risk: "read", reason: "reads only" };
  if (method === "DELETE") return { risk: "high", reason: "deletes" };
  if (/refund/i.test(pattern)) return { risk: "high", reason: "refunds money" };
  if (/\/payments\/square(\/|$)/.test(pattern) || MONEY_FILE.test(src)) return { risk: "high", reason: "charges money or creates a pay link" };
  if (SEND.test(src)) return { risk: "high", reason: "can email or text people" };
  if (AI_COST.test(src)) return { risk: "high", reason: "calls a paid AI model" };
  if (/(^|\/)bulk(-|\/|$)/.test(pattern)) return { risk: "high", reason: "changes many records at once" };
  return { risk: "write", reason: "changes data" };
}

export function domainOf(pattern) {
  const parts = pattern.split("/").filter(Boolean); // api, admin, products, ...
  if (parts[1] === "admin") return parts[2] === "product-placements" ? "products" : parts[2] === "contact-submissions" || parts[2] === "contacts" ? "communications" : parts[2];
  return parts[1];
}

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (/^route\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

/** The whole catalog, deterministic (sorted, no timestamps). */
export function buildCatalog(root = ROOT) {
  const files = SCAN_ROOTS.flatMap((r) => walk(path.join(root, r)))
    .map((f) => path.relative(root, f).replace(/\\/g, "/"))
    .sort();
  const routes = [];
  const excluded = [];
  for (const file of files) {
    const pattern = routePathFromFile(file);
    if (EXCLUDED[pattern]) {
      excluded.push({ path: pattern, reason: EXCLUDED[pattern] });
      continue;
    }
    const src = fs.readFileSync(path.join(root, file), "utf8");
    const exported = exportedMethods(src);
    if (!exported.length) continue;
    const notes = methodComments(src);
    const methods = {};
    for (const m of exported) methods[m] = { ...classifyRisk(pattern, m, src), ...(notes[m] ? { note: notes[m] } : {}) };
    routes.push({
      path: pattern,
      file,
      domain: domainOf(pattern),
      description: describeRoute(src, pattern),
      params: paramNames(pattern),
      methods,
      ...inputHints(src),
    });
  }
  routes.sort((a, b) => a.path.localeCompare(b.path));
  excluded.sort((a, b) => a.path.localeCompare(b.path));
  return {
    generated_by: "scripts/gen-admin-actions.mjs",
    scanned: SCAN_ROOTS,
    not_scanned: { "app/api/dashboard/**": "customer, designer and vendor self-service for the signed-in account" },
    excluded,
    routes,
  };
}

export function renderJson(catalog) {
  return `${JSON.stringify(catalog, null, 2)}\n`;
}

export function renderLoaders(catalog) {
  const lines = catalog.routes.map((r) => `  ${JSON.stringify(r.path)}: () => import(${JSON.stringify(`@/${r.file.replace(/\.tsx?$/, "")}`)}),`);
  return [
    "// Generated by scripts/gen-admin-actions.mjs. Do not edit; re-run the script.",
    "// Lazy imports of every dashboard route module the MCP connector may call in-process.",
    "",
    "export const ROUTE_LOADERS: Record<string, () => Promise<unknown>> = {",
    ...lines,
    "};",
    "",
  ].join("\n");
}

function main() {
  const catalog = buildCatalog();
  const outputs = [
    [JSON_OUT, renderJson(catalog)],
    [LOADERS_OUT, renderLoaders(catalog)],
  ];
  if (process.argv.includes("--check")) {
    const stale = outputs.filter(([f, text]) => !fs.existsSync(path.join(ROOT, f)) || fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n") !== text);
    if (stale.length) {
      console.error(`Stale: ${stale.map(([f]) => f).join(", ")}. Run node scripts/gen-admin-actions.mjs`);
      process.exit(1);
    }
    console.log("Admin action catalog is up to date.");
    return;
  }
  for (const [f, text] of outputs) fs.writeFileSync(path.join(ROOT, f), text);
  const counts = { read: 0, write: 0, high: 0 };
  for (const r of catalog.routes) for (const m of Object.values(r.methods)) counts[m.risk]++;
  console.log(`Wrote ${catalog.routes.length} routes (${counts.read} read, ${counts.write} write, ${counts.high} high; ${catalog.excluded.length} excluded) to ${JSON_OUT} and ${LOADERS_OUT}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
