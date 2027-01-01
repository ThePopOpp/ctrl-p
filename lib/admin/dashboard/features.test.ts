import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { canSeeCard, featuresForRole, shortcutFeaturesForRole } from "@/lib/admin/dashboard/features";
import { orderColumnsFor, PRODUCTION_ORDER_COLUMNS } from "@/lib/admin/order-columns";

const hrefs = (role: string) => featuresForRole(role).map((f) => f.href);

describe("dashboard features follow the sidebar's role rules", () => {
  it("admins see every feature", () => {
    expect(hrefs("super_admin")).toEqual(expect.arrayContaining(["/admin/payments", "/admin/users", "/admin/reports", "/admin/settings"]));
  });

  it("office staff don't get money or account-admin shortcuts", () => {
    const office = hrefs("customer_support");
    expect(office).toEqual(expect.arrayContaining(["/admin/orders", "/admin/customers", "/admin/communications?tab=messages"]));
    for (const hidden of ["/admin/payments", "/admin/coupons", "/admin/reports", "/admin/users", "/admin/settings", "/admin/agent"]) {
      expect(office).not.toContain(hidden);
    }
  });

  it("installers only see production work", () => {
    const installer = hrefs("installer");
    expect(installer).toEqual(expect.arrayContaining(["/admin/production", "/admin/production-schedule"]));
    for (const hidden of ["/admin/orders", "/admin/customers", "/admin/payments", "/admin/bookings", "/admin/communications?tab=messages"]) {
      expect(installer).not.toContain(hidden);
    }
    expect(shortcutFeaturesForRole("installer").every((f) => installer.includes(f.href))).toBe(true);
    expect(shortcutFeaturesForRole("installer").some((f) => f.href === "/admin")).toBe(false);
  });

  it("money cards need Payments access; production cards don't", () => {
    for (const card of ["stat_revenue", "stat_aov", "chart_revenue", "top_products", "stat_payment_holds"] as const) {
      expect(canSeeCard("admin", card)).toBe(true);
      expect(canSeeCard("employee", card)).toBe(false);
    }
    expect(canSeeCard("employee", "recent_orders")).toBe(true);
    expect(canSeeCard("installer", "recent_orders")).toBe(false);
    expect(canSeeCard("installer", "production_queue")).toBe(true);
  });
});

describe("dashboard data is scoped by role", () => {
  const route = readFileSync("app/api/admin/dashboard-data/route.ts", "utf8");
  it("production roles get their jobs' orders without money or contact details", () => {
    const production = orderColumnsFor("installer");
    expect(production).toBe(PRODUCTION_ORDER_COLUMNS);
    expect(route).toMatch(/\.select\(orderColumnsFor\(role\)\)/);
    for (const column of ["total", "subtotal", "discount_amount", "customer_email", "customer_phone"]) {
      expect(production.split(", ")).not.toContain(column);
    }
    expect(route).toMatch(/if \(role === ROLES\.INSTALLER\) jobs = jobs\.eq\("assigned_staff_id", verified\.actorId\)/);
    expect(route).toMatch(/roleIn\(role, CATALOG_ROLES\)/);
  });
});
