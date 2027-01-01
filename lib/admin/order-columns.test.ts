import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  afterCursorFilter,
  decodeOrderCursor,
  encodeOrderCursor,
  MONEY_COLUMNS,
  ORDER_PAGE_DEFAULT,
  ORDER_PAGE_MAX,
  orderColumnsFor,
  pageSizeFrom,
} from "@/lib/admin/order-columns";

const cols = (role: string) => orderColumnsFor(role).split(", ");

describe("order columns by role", () => {
  it("gives finance roles the money columns", () => {
    for (const role of ["super_admin", "admin"]) {
      for (const column of MONEY_COLUMNS) expect(cols(role), `${role} ${column}`).toContain(column);
    }
  });

  it("gives office staff contact details but no money", () => {
    for (const role of ["employee", "customer_support"]) {
      for (const column of MONEY_COLUMNS) expect(cols(role), `${role} ${column}`).not.toContain(column);
      expect(cols(role)).toContain("customer_email");
      expect(cols(role)).toContain("customer_phone");
    }
  });

  it("gives production roles neither money nor contact details", () => {
    for (const role of ["installer", "production_manager"]) {
      for (const column of [...MONEY_COLUMNS, "customer_email", "customer_phone"]) expect(cols(role), `${role} ${column}`).not.toContain(column);
    }
  });

  it("keeps the customer join intact after filtering", () => {
    expect(orderColumnsFor("employee")).toContain("users!orders_user_id_fkey(full_name, company)");
  });
});

describe("order page cursor", () => {
  const cursor = { createdAt: "2026-12-31T23:20:00.123456+00:00", id: "0b6f4f0e-1c2d-4e5f-8a9b-0c1d2e3f4a5b" };

  it("round-trips", () => {
    expect(decodeOrderCursor(encodeOrderCursor(cursor))).toEqual(cursor);
  });

  it("rejects junk and tampered values", () => {
    expect(decodeOrderCursor(null)).toBeNull();
    expect(decodeOrderCursor("not-base64-json")).toBeNull();
    expect(decodeOrderCursor(Buffer.from(JSON.stringify(["yesterday", cursor.id])).toString("base64url"))).toBeNull();
    expect(decodeOrderCursor(Buffer.from(JSON.stringify([cursor.createdAt, "1),id.gt.(0"])).toString("base64url"))).toBeNull();
  });

  it("builds a newest-first keyset filter with the timestamp quoted", () => {
    expect(afterCursorFilter(cursor)).toBe(`created_at.lt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.lt.${cursor.id})`);
  });

  it("clamps the page size", () => {
    expect(pageSizeFrom(null)).toBe(ORDER_PAGE_DEFAULT);
    expect(pageSizeFrom("0")).toBe(ORDER_PAGE_DEFAULT);
    expect(pageSizeFrom("abc")).toBe(ORDER_PAGE_DEFAULT);
    expect(pageSizeFrom("100")).toBe(100);
    expect(pageSizeFrom("99999")).toBe(ORDER_PAGE_MAX);
  });
});

describe("orders list route", () => {
  const route = readFileSync("app/api/admin/orders/route.ts", "utf8");

  it("is role-checked and uses the shared column rules", () => {
    expect(route).toMatch(/export async function GET\(request: Request\) \{\s*const verified = await verifyAdminRequest\(request, \[\.\.\.ADMIN_CONSOLE_ROLES\]\)/);
    expect(route).toMatch(/orderColumnsFor\(role\)/);
  });

  it("scopes production roles to their jobs' orders, installers to their own", () => {
    expect(route).toMatch(/if \(role === ROLES\.INSTALLER\) jobs = jobs\.eq\("assigned_staff_id", verified\.actorId\)/);
    expect(route).toMatch(/if \(roleIn\(role, OFFICE_STAFF_ROLES\)\)/);
  });
});
