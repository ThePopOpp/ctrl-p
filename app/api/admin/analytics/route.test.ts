import { beforeEach, describe, expect, it, vi } from "vitest";

import { OFFICE_STAFF_ROLES } from "@/lib/rbac/roles";

// A tiny stand-in for the service-role Supabase client: records which tables
// and columns were read and answers with canned rows.
const tables: Record<string, Record<string, unknown>[]> = {};
const selects: { table: string; columns: string }[] = [];

function fakeDb() {
  return {
    from(table: string) {
      let columns = "";
      let head = false;
      const builder = {
        select(cols: string, opts?: { head?: boolean }) {
          columns = cols;
          head = Boolean(opts?.head);
          selects.push({ table, columns });
          return builder;
        },
        order: () => builder,
        range: () => builder,
        eq: () => builder,
        neq: () => builder,
        not: () => builder,
        is: () => builder,
        gte: () => builder,
        then(resolve: (value: unknown) => unknown) {
          const rows = tables[table] ?? [];
          return Promise.resolve(head ? { count: rows.length, error: null, data: null } : { data: rows, error: null }).then(resolve);
        },
      };
      return builder;
    },
  };
}

const verifyAdminRequest = vi.fn();
vi.mock("@/lib/admin/server-auth", () => ({ verifyAdminRequest: (...args: unknown[]) => verifyAdminRequest(...args) }));

const { GET } = await import("./route");

const recent = new Date(Date.now() - 5 * 86400 * 1000).toISOString();

beforeEach(() => {
  selects.length = 0;
  Object.assign(tables, {
    products: [
      { id: "p1", name: "Banner", category: "Signs", sku: "BAN", slug: "banner", active: true, created_at: recent },
      { id: "p2", name: "Mug", category: "Gifts", sku: "MUG", slug: "mug", active: true, created_at: recent },
      { id: "p3", name: "Sticker", category: "Stickers", sku: "STK", slug: "sticker", active: false, created_at: recent },
    ],
    orders: [
      { id: "o1", status: "paid", created_at: recent, total: 100 },
      { id: "o2", status: "quote_requested", created_at: recent, total: 0 },
      { id: "o3", status: "cancelled", created_at: recent, total: 50 },
    ],
    order_items: [
      { order_id: "o1", product_id: "p1", quantity: 3, created_at: recent, line_total: 100 },
      { order_id: "o2", product_id: "p2", quantity: 1, created_at: recent, line_total: 0 },
      { order_id: "o3", product_id: "p1", quantity: 9, created_at: recent, line_total: 50 },
    ],
    ai_mockups: [{ product_id: "p2", kind: "ai_design", status: "succeeded", created_at: recent }],
    design_drafts: [{ product_id: null, product_key: "mug", order_id: null, created_at: recent }],
    reviews: [{ product_id: "p1", rating: 4, status: "approved" }],
    payments: [{ amount: 100, status: "paid", created_at: recent }],
    production_jobs: [{ id: "j1" }],
    messages: [],
    users: [],
    digital_card_events: [],
  });
});

const request = () => new Request("http://localhost/api/admin/analytics", { headers: { authorization: "Bearer t" } });

describe("GET /api/admin/analytics", () => {
  it("is front office only", async () => {
    verifyAdminRequest.mockResolvedValue({ error: new Response("no", { status: 403 }) });
    const response = await GET(request());
    expect(response.status).toBe(403);
    expect(verifyAdminRequest.mock.calls[0][1]).toBe(OFFICE_STAFF_ROLES);
  });

  it("gives owners and admins revenue and per-product performance", async () => {
    verifyAdminRequest.mockResolvedValue({ actorId: "a", actor: { role: "admin" }, adminClient: fakeDb() });
    const body = await (await GET(request())).json();
    expect(body.finance).toBe(true);
    expect(body.summary).toMatchObject({ orders: 1, quotes: 1, revenue: 100, aov: 100, jobs: 1 });
    const banner = body.products.find((p: { id: string }) => p.id === "p1");
    // The cancelled order doesn't count.
    expect(banner).toMatchObject({ orders: 1, units: 3, revenue: 100, tier: "top", rating: 4 });
    const mug = body.products.find((p: { id: string }) => p.id === "p2");
    expect(mug).toMatchObject({ orders: 0, quotes: 1, ai_designs: 1, drafts: 1, tier: "interest" });
    expect(body.products.find((p: { id: string }) => p.id === "p3").tier).toBe("idle");
  });

  it("never reads or returns money for other office staff", async () => {
    verifyAdminRequest.mockResolvedValue({ actorId: "a", actor: { role: "customer_support" }, adminClient: fakeDb() });
    const body = await (await GET(request())).json();
    expect(body.finance).toBe(false);
    expect(body.summary.revenue).toBeNull();
    expect(body.summary.aov).toBeNull();
    for (const product of body.products) expect(product.revenue).toBeNull();
    expect(selects.some((s) => s.table === "payments")).toBe(false);
    expect(selects.find((s) => s.table === "orders")?.columns).not.toMatch(/total/);
    expect(selects.find((s) => s.table === "order_items")?.columns).not.toMatch(/line_total/);
  });
});
