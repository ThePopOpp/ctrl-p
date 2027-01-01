import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { adminNavGroupsFor, canSeeAdminNavItem, communicationsTabRedirect } from "@/lib/admin/navigation";
import { permissionsForRole } from "@/lib/rbac/can";
import {
  ACCOUNT_ADMIN_ROLES,
  ADMIN_CONSOLE_ROLES,
  CATALOG_ROLES,
  FINANCE_ROLES,
  OFFICE_STAFF_ROLES,
  PRODUCTION_ROLES,
  roleIn,
} from "@/lib/rbac/roles";

const ROOT = path.resolve(__dirname, "../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

describe("role tiers", () => {
  it("keeps money and accounts to owners and admins", () => {
    expect([...FINANCE_ROLES].sort()).toEqual(["admin", "super_admin"]);
    expect([...ACCOUNT_ADMIN_ROLES].sort()).toEqual(["admin", "super_admin"]);
  });

  it("keeps installers and production managers out of the front office", () => {
    expect(roleIn("installer", OFFICE_STAFF_ROLES)).toBe(false);
    expect(roleIn("production_manager", OFFICE_STAFF_ROLES)).toBe(false);
    expect(roleIn("customer_support", OFFICE_STAFF_ROLES)).toBe(true);
    expect(roleIn("employee", OFFICE_STAFF_ROLES)).toBe(true);
  });

  it("gives production roles the shop floor and nothing customer-facing", () => {
    expect(roleIn("installer", PRODUCTION_ROLES)).toBe(true);
    expect(roleIn("production_manager", PRODUCTION_ROLES)).toBe(true);
    expect(roleIn("customer_support", PRODUCTION_ROLES)).toBe(false);
    expect(roleIn("installer", CATALOG_ROLES)).toBe(false);
  });

  it("covers every console role, and every tier is a console subset", () => {
    for (const tier of [FINANCE_ROLES, ACCOUNT_ADMIN_ROLES, OFFICE_STAFF_ROLES, PRODUCTION_ROLES, CATALOG_ROLES]) {
      for (const role of tier) expect(ADMIN_CONSOLE_ROLES).toContain(role);
    }
    const union = new Set<string>([...OFFICE_STAFF_ROLES, ...PRODUCTION_ROLES]);
    expect([...union].sort()).toEqual([...ADMIN_CONSOLE_ROLES].sort());
  });

  it("roleIn rejects missing roles", () => {
    expect(roleIn(null, FINANCE_ROLES)).toBe(false);
    expect(roleIn(undefined, FINANCE_ROLES)).toBe(false);
    expect(roleIn("", FINANCE_ROLES)).toBe(false);
  });

  it("gives production roles no customer, quote, invoice or pipeline permissions", () => {
    for (const role of ["production_manager", "installer"]) {
      const perms = permissionsForRole(role);
      expect(perms.some((p) => /^(customers|quotes|invoices|pipeline|users|roles|settings|reports)\./.test(p)), role).toBe(false);
    }
  });
});

describe("admin sidebar", () => {
  it("hides money, people and settings from production roles", () => {
    for (const role of ["installer", "production_manager"]) {
      for (const href of [
        "/admin/payments", "/admin/customers", "/admin/users", "/admin/settings", "/admin/coupons", "/admin/reports", "/admin/pipeline",
        // Messages and Reviews live in Communications now; the old paths redirect there.
        "/admin/communications", "/admin/communications?tab=messages", "/admin/communications?tab=reviews", "/admin/messages", "/admin/reviews",
      ]) {
        expect(canSeeAdminNavItem(role, href), `${role} ${href}`).toBe(false);
      }
      expect(canSeeAdminNavItem(role, "/admin")).toBe(true);
      expect(canSeeAdminNavItem(role, "/admin/production-schedule")).toBe(true);
    }
    expect(canSeeAdminNavItem("installer", "/admin/production")).toBe(true);
  });

  it("hides money and account pages from office staff", () => {
    for (const href of ["/admin/payments", "/admin/coupons", "/admin/users", "/admin/settings"]) {
      expect(canSeeAdminNavItem("employee", href), href).toBe(false);
    }
    expect(canSeeAdminNavItem("employee", "/admin/customers")).toBe(true);
    expect(canSeeAdminNavItem("customer_support", "/admin/orders")).toBe(true);
  });

  it("keeps Messages and Reviews (now Communications tabs) on the same office tier", () => {
    const hrefs = (role: string) => adminNavGroupsFor(role).flatMap((g) => g.items.map(([, , href]) => href));
    for (const role of ["super_admin", "admin", "employee", "customer_support"]) {
      expect(hrefs(role), role).toContain("/admin/communications");
      expect(hrefs(role), role).not.toContain("/admin/messages");
      expect(hrefs(role), role).not.toContain("/admin/reviews");
      for (const href of ["/admin/communications?tab=messages", "/admin/communications?tab=reviews", "/admin/messages", "/admin/reviews"]) {
        expect(canSeeAdminNavItem(role, href), `${role} ${href}`).toBe(true);
      }
    }
    for (const role of ["installer", "production_manager"]) expect(hrefs(role)).not.toContain("/admin/communications");
  });

  it("sends the old Messages and Reviews paths to their Communications tab with their query", () => {
    expect(communicationsTabRedirect("messages")).toBe("/admin/communications?tab=messages");
    expect(communicationsTabRedirect("reviews", { tab: "calls", msg_q: "acme", f: ["a", "b"], none: undefined })).toBe(
      "/admin/communications?tab=reviews&msg_q=acme&f=a&f=b",
    );
  });

  it("shows everything to owners and nothing to customers", () => {
    const all = adminNavGroupsFor("super_admin").flatMap((g) => g.items).length;
    expect(all).toBeGreaterThan(20);
    expect(adminNavGroupsFor("customer")).toEqual([]);
    expect(adminNavGroupsFor(undefined)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Route scan: every money / account route checks the right tier.
// ---------------------------------------------------------------------------

type Check = { method: string; roles: string };

/** The role argument of each verify call, by exported HTTP method ("fn" for a shared helper). */
function roleChecks(file: string): Check[] {
  const out: Check[] = [];
  let method = "fn";
  for (const line of read(file).split(/\r?\n/)) {
    const m = line.match(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/);
    if (m) method = m[1];
    const v = line.match(/verifyAdminRequest\(request(?:,\s*([^)]*))?\)/);
    if (v) out.push({ method, roles: (v[1] ?? "DEFAULT").trim() });
  }
  return out;
}

const FINANCE_ROUTES: { file: string; methods?: string[] }[] = [
  { file: "app/api/admin/payments/[paymentId]/refund/route.ts" },
  { file: "app/api/admin/payments/[paymentId]/deliver/route.ts" },
  { file: "app/api/admin/payments/square/route.ts" },
  { file: "app/api/admin/payments/square/card/route.ts" },
  { file: "app/api/admin/payments/square/config/route.ts" },
  { file: "app/api/admin/coupons/route.ts", methods: ["POST", "PATCH", "DELETE"] },
  { file: "app/api/admin/reports/route.ts" },
  { file: "app/api/admin/reports/saved/route.ts" },
  { file: "app/api/admin/products/[id]/price-lines/route.ts" },
  { file: "app/api/admin/products/markup-presets/route.ts", methods: ["POST", "PATCH"] },
  { file: "app/api/cards/bulk-markup/route.ts" },
  { file: "app/api/pricing/tiers/[tierId]/route.ts" },
];

describe("money routes use FINANCE_ROLES", () => {
  it.each(FINANCE_ROUTES)("$file", ({ file, methods }) => {
    const checks = roleChecks(file);
    expect(checks.length).toBeGreaterThan(0);
    const relevant = methods ? checks.filter((c) => methods.includes(c.method) || c.method === "fn") : checks;
    expect(relevant.length).toBeGreaterThan(0);
    for (const c of relevant) expect(c.roles, `${file} ${c.method}`).toBe("FINANCE_ROLES");
    expect(read(file)).toMatch(/import \{[^}]*\bFINANCE_ROLES\b[^}]*\} from "@\/lib\/rbac\/roles"/);
  });

  it("invoice create and payment edits (own verifyAdmin) check FINANCE_ROLES", () => {
    for (const file of ["app/api/admin/payments/route.ts", "app/api/admin/payments/[paymentId]/route.ts"]) {
      const src = read(file);
      expect(src, file).toMatch(/roleIn\(actor\.role, FINANCE_ROLES\)/);
      expect(src, file).not.toMatch(/"employee"|"staff"|"customer_support"/);
    }
  });

  it("price-moving actions inside wider routes re-check FINANCE_ROLES", () => {
    for (const file of [
      "app/api/admin/products/bulk/route.ts",
      "app/api/admin/products/route.ts",
      "app/api/admin/orders/route.ts",
      "app/api/cards/route.ts",
      "app/api/cards/[cardId]/route.ts",
      "app/api/admin/wall-studio/route.ts",
    ]) {
      expect(read(file), file).toMatch(/roleIn\([^)]*, FINANCE_ROLES\)/);
    }
  });

  it("user management stays owners and admins only; office staff only manage customers", () => {
    expect(read("app/api/admin/users/import/route.ts")).toMatch(/\["super_admin", "admin"\]\.includes\(actor\.role\)/);
    const users = read("app/api/admin/users/route.ts");
    expect(users).toMatch(/isAdmin: roleIn\(actor\.role, ACCOUNT_ADMIN_ROLES\)/);
    // Non-admins: customer rows only, customer role only, no email change, no removal.
    expect(users).toMatch(/if \(!verified\.isAdmin\) query = query\.eq\("role", ROLES\.CUSTOMER\)/);
    expect(users).toMatch(/if \(!verified\.isAdmin && role !== ROLES\.CUSTOMER\)/);
    expect(users).toMatch(/target\.data\.role !== ROLES\.CUSTOMER \|\| role !== ROLES\.CUSTOMER/);
    expect(users).toMatch(/Only admins can change a customer's sign-in email/);
    expect(users).toMatch(/export async function DELETE[\s\S]*?if \(!verified\.isAdmin\) return jsonError\(CUSTOMERS_ONLY, 403\)/);
    expect(read("lib/integrations/server.ts")).toMatch(/INTEGRATION_MANAGER_ROLES: readonly string\[\] = ACCOUNT_ADMIN_ROLES/);
  });

  it("organization settings: any console role reads, only owners and admins write", () => {
    const file = "app/api/admin/settings/organization/route.ts";
    const checks = roleChecks(file);
    expect(checks.filter((c) => c.method === "GET").map((c) => c.roles)).toEqual(["ADMIN_CONSOLE_ROLES"]);
    expect(checks.filter((c) => c.method === "PUT").map((c) => c.roles)).toEqual(["ACCOUNT_ADMIN_ROLES"]);
    expect(checks.every((c) => c.method === "GET" || c.roles === "ACCOUNT_ADMIN_ROLES")).toBe(true);
  });

  it("no admin route hands money or customers to installers by default", () => {
    expect(read("lib/admin/server-auth.ts")).toMatch(/allowedRoles: readonly string\[\] = OFFICE_STAFF_ROLES/);
    expect(read("lib/mcp/auth.ts")).toMatch(/new Set<string>\(OFFICE_STAFF_ROLES\)/);
  });
});

describe("role scopes migration", () => {
  const sql = read("supabase/migrations/20261231000007_role_scopes.sql");
  const fnBody = (name: string) => {
    const m = sql.match(new RegExp(`function public\\.${name}\\(\\)[\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$`));
    if (!m) throw new Error(`${name} not found`);
    return m[1];
  };
  const rolesIn = (body: string) => [...body.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();

  it("is_staff_or_admin() matches OFFICE_STAFF_ROLES", () => {
    expect(rolesIn(fnBody("is_staff_or_admin"))).toEqual([...OFFICE_STAFF_ROLES].sort());
  });

  it("is_production_staff() matches PRODUCTION_ROLES", () => {
    expect(rolesIn(fnBody("is_production_staff"))).toEqual([...PRODUCTION_ROLES].sort());
  });

  it("makes money tables admin-only for writes", () => {
    for (const table of ["payments", "refunds", "store_credits", "coupons", "pricing_rules"]) {
      expect(sql).toMatch(new RegExp(`on public\\.${table}\\s+for all to authenticated using \\(is_admin\\(\\)\\) with check \\(is_admin\\(\\)\\)`));
    }
  });
});
