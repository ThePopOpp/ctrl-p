import { FINANCE_ROLES, OFFICE_STAFF_ROLES, roleIn } from "@/lib/rbac/roles";

// Which order columns each admin role may read. Shared by
// /api/admin/dashboard-data and the paged /api/admin/orders list.

/** Owners and admins (finance): everything, money included. */
export const ORDER_COLUMNS =
  "id, order_number, user_id, status, production_status, payment_status, subtotal, discount_amount, coupon_id, total, company, customer_email, customer_phone, customer_notes, internal_notes, due_at, users!orders_user_id_fkey(full_name, company)";

/** Order money, hidden from office staff outside finance. */
export const MONEY_COLUMNS = new Set(["subtotal", "discount_amount", "coupon_id", "total"]);

/** Office staff outside finance: contact details but no order money. */
export const OFFICE_ORDER_COLUMNS = ORDER_COLUMNS.split(", ").filter((column) => !MONEY_COLUMNS.has(column)).join(", ");

/** Production roles: what the shop floor needs, without money or contact details. */
export const PRODUCTION_ORDER_COLUMNS =
  "id, order_number, user_id, status, production_status, payment_status, company, customer_notes, internal_notes, due_at, users!orders_user_id_fkey(company)";

export function orderColumnsFor(role: string | null | undefined): string {
  if (!roleIn(role, OFFICE_STAFF_ROLES)) return PRODUCTION_ORDER_COLUMNS;
  return roleIn(role, FINANCE_ROLES) ? ORDER_COLUMNS : OFFICE_ORDER_COLUMNS;
}

/** Keyset cursor for "newest first" paging: the last row's created_at and id. */
export type OrderCursor = { createdAt: string; id: string };

export function encodeOrderCursor(cursor: OrderCursor): string {
  return Buffer.from(JSON.stringify([cursor.createdAt, cursor.id]), "utf8").toString("base64url");
}

export function decodeOrderCursor(value: string | null | undefined): OrderCursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    const [createdAt, id] = parsed;
    if (typeof createdAt !== "string" || typeof id !== "string") return null;
    if (Number.isNaN(Date.parse(createdAt))) return null;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

/** PostgREST `or` filter for rows strictly after the cursor in (created_at desc, id desc) order. */
export function afterCursorFilter(cursor: OrderCursor): string {
  const at = `"${cursor.createdAt.replace(/"/g, "")}"`;
  return `created_at.lt.${at},and(created_at.eq.${at},id.lt.${cursor.id})`;
}

export const ORDER_PAGE_DEFAULT = 250;
export const ORDER_PAGE_MAX = 500;

export function pageSizeFrom(value: string | null | undefined): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return ORDER_PAGE_DEFAULT;
  return Math.min(ORDER_PAGE_MAX, Math.floor(n));
}
