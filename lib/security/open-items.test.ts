import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import { ASSIGNED_ONLY_ROLES, isAssignedOnly } from "@/lib/admin/production-scope";
import { ADMIN_WRITE_COLUMNS } from "@/lib/mcp/schema";
import { overviewForRole } from "@/lib/mcp/tools/business";
import { mayWriteColumns } from "@/lib/mcp/tools/records";

const user = (admin: boolean) => ({ user: { id: "u1", email: null, name: null, role: admin ? "admin" : "employee", clientId: "c", staff: true, admin } });
const products = { name: "products", adminColumns: [...ADMIN_WRITE_COLUMNS.products] };

describe("MCP: prices and money stay admin-only", () => {
  it("office staff can edit product text but not prices or costs", () => {
    expect(() => mayWriteColumns(user(false), products, { name: "New name", description: "x" })).not.toThrow();
    expect(() => mayWriteColumns(user(false), products, { name: "x", base_price: 9 })).toThrow(/Only admins can change base_price on products/);
    expect(() => mayWriteColumns(user(false), products, { markup_pct: 40, base_cost: 1 })).toThrow(/base_cost/);
    expect(() => mayWriteColumns(user(true), products, { base_price: 9 })).not.toThrow();
  });

  it("covers order money and option costs", () => {
    expect(ADMIN_WRITE_COLUMNS.orders).toEqual(expect.arrayContaining(["total", "payment_status", "discount_amount"]));
    expect(ADMIN_WRITE_COLUMNS.product_options).toContain("cost_delta");
    expect(ADMIN_WRITE_COLUMNS.order_items).toContain("unit_price");
  });

  it("business overview drops revenue for non-admins", () => {
    const overview = { orders: { total: 3 }, revenue: { month_to_date: 100 } };
    expect(overviewForRole(overview, false)).toEqual({ orders: { total: 3 } });
    expect(overviewForRole(overview, true)).toEqual(overview);
  });
});

describe("production schedule scoping", () => {
  it("installers and designers only work on their own items", () => {
    expect([...ASSIGNED_ONLY_ROLES]).toEqual(["installer", "designer"]);
    expect(isAssignedOnly("installer")).toBe(true);
    expect(isAssignedOnly("designer")).toBe(true);
    expect(isAssignedOnly("production_manager")).toBe(false);
    expect(isAssignedOnly("admin")).toBe(false);
    expect(isAssignedOnly(null)).toBe(false);
  });
});

// Twilio's documented algorithm: HMAC-SHA1 of the URL + sorted key/value pairs.
function sign(token: string, url: string, params: Record<string, string>) {
  const data = Object.keys(params).sort().reduce((acc, k) => acc + k + params[k], url);
  return createHmac("sha1", token).update(Buffer.from(data, "utf-8")).digest("base64");
}

describe("Twilio voice fallback signature", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  async function call(method: "POST" | "GET", signature: string | null, query = "", publicUrl = "https://example.com") {
    process.env.TWILIO_AUTH_TOKEN = "test-token";
    process.env.PUBLIC_APP_URL = publicUrl;
    delete process.env.TWILIO_VALIDATE_WEBHOOK;
    const route = await import("@/app/api/webhooks/twilio/voice-fallback/route");
    const body = method === "POST" ? "CallSid=CA1&From=%2B15555550100" : undefined;
    const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded" };
    if (signature) headers["x-twilio-signature"] = signature;
    const request = new Request(`http://internal:3000/api/webhooks/twilio/voice-fallback${query}`, { method, headers, body });
    return method === "POST" ? route.POST(request) : route.GET(request);
  }

  it("rejects unsigned and wrongly signed requests", async () => {
    expect((await call("POST", null)).status).toBe(403);
    expect((await call("POST", "bogus")).status).toBe(403);
  });

  it("accepts a request signed for the public URL", async () => {
    const url = "https://example.com/api/webhooks/twilio/voice-fallback";
    const post = await call("POST", sign("test-token", url, { CallSid: "CA1", From: "+15555550100" }));
    expect(post.status).toBe(200);
    expect(await post.text()).toContain("<Record");
    const get = await call("GET", sign("test-token", `${url}?CallSid=CA2`, {}), "?CallSid=CA2");
    expect(get.status).toBe(200);
  });

  it("works when PUBLIC_APP_URL is a bare host, and never throws", async () => {
    const url = "https://example.com/api/webhooks/twilio/voice-fallback";
    const ok = await call("POST", sign("test-token", url, { CallSid: "CA1", From: "+15555550100" }), "", "example.com");
    expect(ok.status).toBe(200);
    expect((await call("POST", "bogus", "", "example.com")).status).toBe(403);
  });
});
