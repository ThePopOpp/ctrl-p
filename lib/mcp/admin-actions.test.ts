import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { ADMIN_ROUTES, findRoute, matchPattern, normalizeApiPath, requestRisk, resolveAction, searchRoutes } from "./admin-actions";
import { ROUTE_LOADERS } from "./admin-actions.loaders.generated";
import { shapeResult } from "./tools/admin";

// @ts-expect-error — plain ESM script without type declarations
import * as gen from "../../scripts/gen-admin-actions.mjs";

const ROOT = path.resolve(__dirname, "../..");

describe("catalog generator", () => {
  it("turns route files into path patterns", () => {
    expect(gen.routePathFromFile("app/api/admin/orders/route.ts")).toBe("/api/admin/orders");
    expect(gen.routePathFromFile("app\\api\\admin\\payments\\[paymentId]\\deliver\\route.ts")).toBe("/api/admin/payments/[paymentId]/deliver");
    expect(gen.routePathFromFile("app/api/(group)/x/route.ts")).toBe("/api/x");
    expect(() => gen.routePathFromFile("app/admin/page.tsx")).toThrow();
  });

  it("finds dynamic params in a pattern", () => {
    expect(gen.paramNames("/api/admin/orders")).toEqual([]);
    expect(gen.paramNames("/api/cards/[cardId]/images/[imageId]")).toEqual(["cardId", "imageId"]);
    expect(gen.paramNames("/api/docs/[...slug]")).toEqual(["slug"]);
    expect(gen.paramNames("/api/docs/[[...slug]]")).toEqual(["slug"]);
  });

  it("reads exported HTTP methods in every form", () => {
    const src = `
      export async function GET(request: Request) {}
      export function POST() {}
      export const PATCH = async () => {};
      function handle() {}
      export { handle as DELETE, other as notAMethod };
    `;
    expect(gen.exportedMethods(src)).toEqual(["GET", "POST", "PATCH", "DELETE"]);
    expect(gen.exportedMethods("export function GETTER() {}")).toEqual([]);
  });

  it("classifies risk per method", () => {
    const plain = 'import { verifyAdminRequest } from "@/lib/admin/server-auth";';
    expect(gen.classifyRisk("/api/admin/coupons", "GET", plain).risk).toBe("read");
    expect(gen.classifyRisk("/api/admin/coupons", "POST", plain).risk).toBe("write");
    expect(gen.classifyRisk("/api/admin/coupons", "PATCH", plain).risk).toBe("write");
    expect(gen.classifyRisk("/api/admin/coupons", "PUT", plain).risk).toBe("write");
    expect(gen.classifyRisk("/api/admin/coupons", "DELETE", plain).risk).toBe("high");
    expect(gen.classifyRisk("/api/admin/payments/[paymentId]/refund", "POST", plain)).toEqual({ risk: "high", reason: "refunds money" });
    expect(gen.classifyRisk("/api/admin/payments/square", "POST", plain).risk).toBe("high");
    expect(gen.classifyRisk("/api/admin/x", "POST", 'import { sendEmail } from "@/lib/email/mailer";').reason).toBe("can email or text people");
    expect(gen.classifyRisk("/api/admin/x", "PATCH", 'import twilio from "twilio";').risk).toBe("high");
    expect(gen.classifyRisk("/api/admin/x", "POST", 'import { generateImage } from "@/lib/ai/gemini-image";').reason).toBe("calls a paid AI model");
    expect(gen.classifyRisk("/api/admin/products/bulk", "POST", plain).reason).toBe("changes many records at once");
    expect(gen.classifyRisk("/api/cards/bulk-markup", "POST", plain).risk).toBe("high");
    // GET stays read even in a file that can send.
    expect(gen.classifyRisk("/api/admin/x", "GET", 'import twilio from "twilio";').risk).toBe("read");
  });

  it("describes routes from comments, curated lines or the path", () => {
    expect(gen.describeRoute("// ── Section ──\n// Staff: does the thing well.\nexport async function GET() {}", "/api/admin/thing")).toBe("Staff: does the thing well.");
    expect(gen.describeRoute("export async function GET() {}", "/api/admin/orders")).toMatch(/^Orders:/);
    expect(gen.describeRoute("export async function GET() {}", "/api/admin/widgets/[widgetId]")).toBe("Dashboard endpoint: widgets › one widget.");
  });

  it("collects input hints", () => {
    const hints = gen.inputHints('const body = await request.json(); body.status; body?.id; has(body, "meta"); const { a, b: c } = body; url.searchParams.get("all"); db.from("orders"); await request.formData();');
    expect(hints.body_fields).toEqual(["a", "b", "id", "meta", "status"]);
    expect(hints.query_params).toEqual(["all"]);
    expect(hints.tables).toEqual(["orders"]);
    expect(hints.multipart).toBe(true);
  });

  it("committed catalog and loaders are up to date (run node scripts/gen-admin-actions.mjs)", () => {
    const catalog = gen.buildCatalog(ROOT);
    // Git may check these out with CRLF on Windows; compare content, not line endings.
    const read = (f: string) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
    expect(read(gen.JSON_OUT)).toBe(gen.renderJson(catalog));
    expect(read(gen.LOADERS_OUT)).toBe(gen.renderLoaders(catalog));
  });

  it("has a loader for every route, pointing at a real file, and nothing excluded", () => {
    expect(Object.keys(ROUTE_LOADERS).sort()).toEqual(ADMIN_ROUTES.map((r) => r.path).sort());
    for (const r of ADMIN_ROUTES) expect(fs.existsSync(path.join(ROOT, r.file))).toBe(true);
    const paths = new Set(ADMIN_ROUTES.map((r) => r.path));
    for (const p of ["/api/admin/agent", "/api/admin/communications/token", "/api/admin/calendar/callback", "/api/capture/session", "/api/admin/payments/square/card"]) expect(paths.has(p)).toBe(false);
    expect([...paths].some((p) => p.startsWith("/api/dashboard"))).toBe(false);
  });

  it("marks the known money, send and AI routes high", () => {
    const risk = (p: string, m: string) => ADMIN_ROUTES.find((r) => r.path === p)?.methods[m as "POST"]?.risk;
    expect(risk("/api/admin/payments/[paymentId]/refund", "POST")).toBe("high");
    expect(risk("/api/admin/payments/[paymentId]/deliver", "POST")).toBe("high");
    expect(risk("/api/admin/messaging/send", "POST")).toBe("high");
    expect(risk("/api/admin/products/share", "POST")).toBe("high");
    expect(risk("/api/admin/products/[id]/generate-photo", "POST")).toBe("high");
    expect(risk("/api/admin/products/bulk", "POST")).toBe("high");
    expect(risk("/api/admin/products", "PATCH")).toBe("write");
    expect(risk("/api/admin/products", "GET")).toBe("read");
    for (const r of ADMIN_ROUTES) if (r.methods.DELETE) expect(r.methods.DELETE.risk).toBe("high");
    for (const r of ADMIN_ROUTES) if (r.methods.GET) expect(r.methods.GET.risk).toBe("read");
  });
});

describe("path allow-list", () => {
  it("accepts concrete dashboard paths and drops a trailing slash", () => {
    expect(normalizeApiPath("/api/admin/orders/")).toBe("/api/admin/orders");
    expect(normalizeApiPath("/api/admin/payments/6f1c2d3e-0000-4000-8000-000000000001/deliver")).toBe("/api/admin/payments/6f1c2d3e-0000-4000-8000-000000000001/deliver");
  });

  it.each([
    "api/admin/orders",
    "https://evil.example/api/admin/orders",
    "/api/admin/../mcp",
    "/api/admin/./orders",
    "/api/admin//orders",
    "/api/admin/orders?x=1",
    "/api/admin/orders#x",
    "/api/admin/%2e%2e/mcp",
    "/api/admin/a%2fb",
    "/api/admin\\orders",
    "/api/admin/ orders",
    "/admin/orders",
  ])("rejects %s", (p) => {
    expect(() => normalizeApiPath(p)).toThrow();
  });

  it("builds params from the pattern", () => {
    expect(matchPattern("/api/admin/payments/[paymentId]/deliver", "/api/admin/payments/abc/deliver")).toEqual({ paymentId: "abc" });
    expect(matchPattern("/api/cards/[cardId]/images/[imageId]", "/api/cards/c1/images/i2")).toEqual({ cardId: "c1", imageId: "i2" });
    expect(matchPattern("/api/admin/payments/[paymentId]/deliver", "/api/admin/payments/abc")).toBeNull();
    expect(matchPattern("/api/admin/orders", "/api/admin/orders/extra")).toBeNull();
    expect(matchPattern("/api/docs/[...slug]", "/api/docs/a/b")).toEqual({ slug: ["a", "b"] });
    expect(matchPattern("/api/docs/[...slug]", "/api/docs")).toBeNull();
    expect(matchPattern("/api/docs/[[...slug]]", "/api/docs")).toEqual({});
  });

  it("prefers static segments over dynamic ones, like Next", () => {
    expect(findRoute("/api/admin/payments/square")?.route.path).toBe("/api/admin/payments/square");
    expect(findRoute("/api/admin/payments/0d9c/refund")?.params).toEqual({ paymentId: "0d9c" });
    expect(findRoute("/api/cards/bulk-markup")?.route.path).toBe("/api/cards/bulk-markup");
    expect(findRoute("/api/cards/abc")?.route.path).toBe("/api/cards/[cardId]");
  });

  it("only allows catalog routes and their exported methods", () => {
    expect(resolveAction("get", "/api/admin/coupons").method).toBe("GET");
    expect(resolveAction("POST", "/api/admin/products/11111111-1111-4111-8111-111111111111/generate-photo")).toMatchObject({
      params: { id: "11111111-1111-4111-8111-111111111111" }, risk: "high",
    });
    expect(() => resolveAction("GET", "/api/mcp")).toThrow(/isn't a dashboard action/);
    expect(() => resolveAction("POST", "/api/checkout/order")).toThrow(/isn't a dashboard action/);
    expect(() => resolveAction("POST", "/api/admin/agent")).toThrow(/isn't available.*AI chat/);
    expect(() => resolveAction("GET", "/api/admin/communications/token")).toThrow(/isn't available/);
    expect(() => resolveAction("DELETE", "/api/admin/orders")).toThrow(/supports GET, POST, PATCH, not DELETE/);
    expect(() => resolveAction("TRACE", "/api/admin/orders")).toThrow(/method must be/);
  });
});

describe("request risk", () => {
  const route = (p: string) => ADMIN_ROUTES.find((r) => r.path === p)!;

  it("raises pipeline sends and lowers the other quick actions", () => {
    const r = route("/api/admin/pipeline/opportunities/[id]/actions");
    expect(requestRisk(r, "POST", { type: "sms", body: "hi" }).risk).toBe("high");
    expect(requestRisk(r, "POST", { type: "email" }).risk).toBe("high");
    expect(requestRisk(r, "POST", { type: "appointment" }).risk).toBe("write");
    expect(requestRisk(r, "POST", undefined).risk).toBe("write");
  });

  it("makes customer-notifying schedule statuses high", () => {
    const r = route("/api/admin/production-schedule");
    expect(requestRisk(r, "PATCH", { id: "x", status: "in_progress" }).risk).toBe("write");
    expect(requestRisk(r, "PATCH", { id: "x", status: "completed" }).risk).toBe("high");
    expect(requestRisk(r, "DELETE", {}).risk).toBe("high");
    expect(requestRisk(r, "GET").risk).toBe("read");
  });

  it("treats a card bulk-markup preview as write and apply as high", () => {
    const r = route("/api/cards/bulk-markup");
    expect(requestRisk(r, "POST", { category: "banners", markup_pct: 80 }).risk).toBe("write");
    expect(requestRisk(r, "POST", { category: "banners", markup_pct: 80, apply: true }).risk).toBe("high");
  });
});

describe("catalog search and result shaping", () => {
  it("finds routes by keyword and domain", () => {
    expect(searchRoutes({ query: "refund" })[0].path).toBe("/api/admin/payments/[paymentId]/refund");
    expect(searchRoutes({ domain: "pipeline" }).every((r) => r.domain === "pipeline")).toBe(true);
    expect(searchRoutes({ query: "placements" }).map((r) => r.path)).toContain("/api/admin/product-placements/[placementId]");
  });

  it("slices long lists and keeps chosen fields", () => {
    const rows = Array.from({ length: 120 }, (_, i) => ({ id: i, name: `p${i}`, cost: i }));
    expect(shapeResult({ products: rows, ok: true }, { limit: 2, fields: ["id"] })).toEqual({ products: [{ id: 0 }, { id: 1 }], products_total: 120, ok: true });
    expect(shapeResult(rows, { limit: 1, offset: 5 })).toEqual({ items: [{ id: 5, name: "p5", cost: 5 }], total: 120, offset: 5, returned: 1 });
  });
});
