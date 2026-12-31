import { beforeEach, describe, expect, it, vi } from "vitest";

// app/api/designer/design-systems with a fake Supabase: auth, validation, and
// graceful behaviour before the customer_design_systems migration is applied.

type Result = { data?: unknown; error?: { code?: string; message: string } | null; count?: number | null };
const state: { tableResult: Result; inserts: unknown[]; user: string | null } = { tableResult: { data: [] }, inserts: [], user: "11111111-1111-1111-1111-111111111111" };

function builder(table: string) {
  const b: Record<string, unknown> = {};
  const result = (): Result => (table === "users" ? { data: { id: state.user, status: "active", deleted_at: null }, error: null } : state.tableResult);
  for (const m of ["select", "eq", "neq", "order", "limit", "update", "delete"]) b[m] = () => b;
  b.insert = (row: unknown) => { state.inserts.push(row); return b; };
  b.single = () => Promise.resolve(result());
  b.maybeSingle = () => Promise.resolve(result());
  b.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
  return b;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => (state.user ? { data: { user: { id: state.user } }, error: null } : { data: { user: null }, error: { message: "bad" } }) },
    from: (table: string) => builder(table),
  }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-publishable";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service";

const { GET, POST } = await import("@/app/api/designer/design-systems/route");
const idRoute = await import("@/app/api/designer/design-systems/[id]/route");

const req = (method: string, body?: unknown, url = "http://localhost/api/designer/design-systems", auth = true) =>
  new Request(url, { method, headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer token" } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });

const missing = { data: null, error: { code: "PGRST205", message: "Could not find the table 'public.customer_design_systems' in the schema cache" }, count: null };

beforeEach(() => {
  state.tableResult = { data: [], error: null, count: 0 };
  state.inserts = [];
  state.user = "11111111-1111-1111-1111-111111111111";
});

describe("/api/designer/design-systems", () => {
  it("needs a session", async () => {
    expect((await GET(req("GET", undefined, undefined, false))).status).toBe(401);
    state.user = null;
    expect((await GET(req("GET"))).status).toBe(401);
  });

  it("returns an empty list (not an error) before the migration is applied", async () => {
    state.tableResult = missing;
    const res = await GET(req("GET"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ designSystems: [], available: false });
  });

  it("answers 503 for writes before the migration is applied", async () => {
    state.tableResult = missing;
    const res = await POST(req("POST", { designSystem: { name: "X", colors: [{ name: "p", value: "#112233" }] } }));
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("design_systems_unavailable");
    const params = { params: Promise.resolve({ id: "22222222-2222-2222-2222-222222222222" }) };
    expect((await idRoute.DELETE(req("DELETE"), params)).status).toBe(503);
    expect((await idRoute.PATCH(req("PATCH", { name: "New" }), params)).status).toBe(503);
  });

  it("validates before inserting and can parse raw text", async () => {
    expect((await POST(req("POST", { designSystem: { name: "Empty", colors: [] } }))).status).toBe(422);
    state.tableResult = { data: { id: "33333333-3333-3333-3333-333333333333", name: "Raw", source: "text", colors: [], fonts: {}, radius: null, logo_url: null, warnings: [], is_default: true, created_at: "2026-12-31", updated_at: "2026-12-31" }, error: null, count: 0 };
    const res = await POST(req("POST", { text: "Primary: #1E40AF\nHeading font: Playfair Display", name: "Raw" }));
    expect(res.status).toBe(201);
    expect(state.inserts[0]).toMatchObject({
      name: "Raw",
      colors: [{ name: "Primary", value: "#1e40af", role: "primary" }],
      fonts: { heading: "Playfair Display", body: "Playfair Display" },
      is_default: true,
      user_id: "11111111-1111-1111-1111-111111111111",
    });
    expect((await res.json()).designSystem).toMatchObject({ id: "33333333-3333-3333-3333-333333333333", isDefault: true, logoUrl: null });
  });

  it("refuses oversized bodies and bad ids", async () => {
    const big = { designSystem: { name: "Big", colors: [{ name: "p", value: "#000000" }], logoUrl: "data:image/png;base64," + "A".repeat(800000) } };
    expect((await POST(req("POST", big))).status).toBe(413);
    expect((await idRoute.PATCH(req("PATCH", { name: "x" }), { params: Promise.resolve({ id: "../etc" }) })).status).toBe(404);
    expect((await GET(req("GET", undefined, "http://localhost/api/designer/design-systems?id=nope"))).status).toBe(404);
  });
});
