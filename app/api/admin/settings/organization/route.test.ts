import { beforeEach, describe, expect, it, vi } from "vitest";

import { ACCOUNT_ADMIN_ROLES, ADMIN_CONSOLE_ROLES } from "@/lib/rbac/roles";

// A tiny stand-in for the service-role Supabase client: one optional
// organization_settings row, a switch for "table not created yet", and a
// record of upserts and audit rows.
let row: Record<string, unknown> | null = null;
let tableMissing = false;
const upserts: Record<string, unknown>[] = [];
const audits: Record<string, unknown>[] = [];

function fakeDb() {
  return {
    from(table: string) {
      const missing = { data: null, error: { message: `relation "public.${table}" does not exist` } };
      const builder = {
        select: () => builder,
        eq: () => builder,
        async maybeSingle() {
          if (table === "organization_settings") return tableMissing ? missing : { data: row, error: null };
          if (table === "users") return { data: { full_name: "Example Admin", email: "admin@example.com" }, error: null };
          return { data: null, error: null };
        },
        async upsert(value: Record<string, unknown>) {
          if (tableMissing) return missing;
          upserts.push(value);
          row = value;
          return { error: null };
        },
        async insert(value: Record<string, unknown>) {
          if (table === "activity_logs") audits.push(value);
          return { error: null };
        },
      };
      return builder;
    },
  };
}

const verifyAdminRequest = vi.fn();
vi.mock("@/lib/admin/server-auth", () => ({
  verifyAdminRequest: (...args: unknown[]) => verifyAdminRequest(...args),
  jsonError: (message: string, status = 400) => Response.json({ error: message }, { status }),
}));

const { GET, PUT } = await import("./route");

const request = (method = "GET", body?: unknown) =>
  new Request("http://localhost/api/admin/settings/organization", {
    method,
    headers: { authorization: "Bearer t", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const as = (role: string) => verifyAdminRequest.mockResolvedValue({ actorId: "00000000-0000-0000-0000-000000000001", actor: { role }, adminClient: fakeDb() });

beforeEach(() => {
  row = null;
  tableMissing = false;
  upserts.length = 0;
  audits.length = 0;
  verifyAdminRequest.mockReset();
});

describe("GET /api/admin/settings/organization", () => {
  it("is open to every admin console role", async () => {
    verifyAdminRequest.mockResolvedValue({ error: new Response("no", { status: 403 }) });
    expect((await GET(request())).status).toBe(403);
    expect(verifyAdminRequest.mock.calls[0][1]).toBe(ADMIN_CONSOLE_ROLES);
  });

  it("shows the defaults and a clear note before the migration is applied", async () => {
    tableMissing = true;
    as("admin");
    const body = await (await GET(request())).json();
    expect(body.tableReady).toBe(false);
    expect(body.tableError).toBe("missing");
    expect(body.notice).toMatch(/isn't created yet.*20270101000020/);
    expect(body.settings).toMatchObject({ name: "Ctrl+P", website: "https://controlp.io", time_zone: "America/Phoenix", sales_tax_rate: 8.6, phone: "" });
    expect(body.canEdit).toBe(true);
  });

  it("returns the saved row and read-only access for office staff", async () => {
    row = { name: "Example Print Co", legal_name: "Example LLC", time_zone: "America/Denver", sales_tax_rate: 7, social_links: {}, updated_by: "u1", updated_at: "2027-01-01T00:00:00Z" };
    as("employee");
    const body = await (await GET(request())).json();
    expect(body.tableReady).toBe(true);
    expect(body.settings).toMatchObject({ name: "Example Print Co", legal_name: "Example LLC", time_zone: "America/Denver", sales_tax_rate: 7 });
    expect(body.updatedBy).toBe("Example Admin");
    expect(body.canEdit).toBe(false);
  });
});

describe("PUT /api/admin/settings/organization", () => {
  it("is owners and admins only", async () => {
    verifyAdminRequest.mockResolvedValue({ error: new Response("no", { status: 403 }) });
    expect((await PUT(request("PUT", { settings: { name: "X" } }))).status).toBe(403);
    expect(verifyAdminRequest.mock.calls[0][1]).toBe(ACCOUNT_ADMIN_ROLES);
  });

  it("saves valid settings, audits the changed field names, and fills placeholders afterwards", async () => {
    as("super_admin");
    const res = await PUT(request("PUT", { settings: { name: "Example Print Co", contact_email: "hello@example.com", time_zone: "America/Chicago" } }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.settings).toMatchObject({ name: "Example Print Co", contact_email: "hello@example.com", time_zone: "America/Chicago" });
    expect(upserts[0]).toMatchObject({ id: 1, name: "Example Print Co", updated_by: "00000000-0000-0000-0000-000000000001" });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ action: "organization_settings_updated", entity_type: "organization_settings" });
    expect((audits[0].details as { fields: string[] }).fields.sort()).toEqual(["contact_email", "name", "time_zone"]);
    // No values in the audit row.
    expect(JSON.stringify(audits[0])).not.toContain("hello@example.com");

    const { fillOrgPlaceholders } = await import("@/lib/org/settings");
    expect(await fillOrgPlaceholders("{{org_name}} <{{org_email}}>")).toBe("Example Print Co <hello@example.com>");
  });

  it("rejects invalid fields with per-field errors and saves nothing", async () => {
    as("admin");
    const res = await PUT(request("PUT", { settings: { contact_email: "nope", time_zone: "Nowhere/Land", website: "example" } }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(Object.keys(body.fieldErrors).sort()).toEqual(["contact_email", "time_zone", "website"]);
    expect(upserts).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });

  it("refuses to save (409) until the table exists", async () => {
    tableMissing = true;
    as("admin");
    const res = await PUT(request("PUT", { settings: { name: "Example Print Co" } }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/Saving is off/);
    expect(audits).toHaveLength(0);
  });

  it("needs a settings object", async () => {
    as("admin");
    expect((await PUT(request("PUT", { name: "x" }))).status).toBe(400);
  });
});
