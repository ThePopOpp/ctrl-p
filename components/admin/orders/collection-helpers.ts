import { joinAddress, type CollectionMessage } from "@/components/admin/collection/collection-view";
import { downloadCsv } from "@/components/admin/products/product-ui";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

// Small helpers shared by the CollectionView admin pages that work on orders,
// shipments, customers, users, payments and coupons.

// ─── CSV ──────────────────────────────────────────────────────────────────────

export type CsvColumn<T> = [header: string, get: (row: T) => unknown];

const csvCell = (value: unknown) => {
  if (value === null || value === undefined) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  // Neutralise spreadsheet formulas; quote anything with separators.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Downloads `rows` as `<name>-YYYY-MM-DD.csv` and returns a message for the quick-action bar. */
export function exportCsv<T>(name: string, rows: T[], columns: CsvColumn<T>[], noun: [string, string]): string {
  const lines = [columns.map(([header]) => csvCell(header)).join(",")];
  for (const row of rows) lines.push(columns.map(([, get]) => csvCell(get(row))).join(","));
  downloadCsv(`${name}-${new Date().toISOString().slice(0, 10)}.csv`, `${lines.join("\r\n")}\r\n`);
  return `Exported ${rows.length} ${rows.length === 1 ? noun[0] : noun[1]} to CSV.`;
}

// ─── Bulk runs ────────────────────────────────────────────────────────────────

/**
 * Runs `task` for each row one at a time (the admin APIs take one record per
 * call) and sums it up: "Updated 3 orders." / "Updated 2 orders. 1 failed (#1042): …".
 */
export async function runEach<T>(
  rows: T[],
  task: (row: T) => Promise<unknown>,
  opts: { verb: string; noun: [string, string]; label: (row: T) => string },
): Promise<CollectionMessage> {
  let ok = 0;
  const failures: string[] = [];
  for (const row of rows) {
    try {
      await task(row);
      ok += 1;
    } catch (error) {
      failures.push(`${opts.label(row)}: ${error instanceof Error ? error.message : "failed"}`);
    }
  }
  const parts: string[] = [];
  if (ok) parts.push(`${opts.verb} ${ok} ${ok === 1 ? opts.noun[0] : opts.noun[1]}.`);
  if (failures.length) parts.push(`${failures.length} failed (${failures[0]}).`);
  return { text: parts.join(" ") || "Nothing changed.", error: ok === 0 && failures.length > 0 };
}

// ─── Dates ────────────────────────────────────────────────────────────────────

/** "YYYY-MM-DD" for the admin APIs that take a date-only value (they store it at noon). */
export function dateOnly(value: string | null | undefined) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

/** The local calendar day ("YYYY-MM-DD") of an ISO time, e.g. from a quick-action date picker. */
export function localDay(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const isPast =(value: string | null | undefined) => Boolean(value) && new Date(value as string).getTime() < Date.now();

export function withinDays(value: string | null | undefined, days: number) {
  if (!value) return false;
  const t = new Date(value).getTime();
  const now = Date.now();
  return t >= now - 12 * 3600 * 1000 && t <= now + days * 86400 * 1000;
}

// ─── Addresses ────────────────────────────────────────────────────────────────

type AddressLike = Record<string, unknown>;

const pick = (source: AddressLike, ...keys: string[]) => {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
};

/**
 * One line from an address stored as JSON (orders.shipping_address) or as a
 * row of the addresses table. Accepts the common key spellings (line1 /
 * address1 / street, zip / postal_code…). Null when there's nothing to map.
 */
export function addressText(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.trim() || null;
  if (typeof value !== "object") return null;
  const a = value as AddressLike;
  const nested = a.address && typeof a.address === "object" ? (a.address as AddressLike) : null;
  const src = nested ?? a;
  const text = joinAddress(
    pick(src, "line1", "line_1", "address1", "address_line1", "address_line_1", "addressLine1", "street", "street1"),
    pick(src, "line2", "line_2", "address2", "address_line2", "address_line_2", "addressLine2", "street2"),
    pick(src, "city", "locality", "town"),
    pick(src, "state", "region", "province", "state_code", "administrative_district_level_1"),
    pick(src, "zip", "postal_code", "postalCode", "zip_code", "postcode"),
  );
  return text || null;
}

export type OrderExtra = {
  id: string;
  order_number: string | null;
  created_at: string | null;
  shipping_address: unknown;
  shipping_method: string | null;
  user_id: string | null;
  company: string | null;
  customer_email: string | null;
};

/** user id → best address on file (default shipping first, then newest). */
export async function loadUserAddresses(userIds: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const db = getSupabaseBrowserClient();
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!db || !ids.length) return result;
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db
      .from("addresses")
      .select("user_id, line1, line2, city, state, zip, is_default_shipping, created_at")
      .in("user_id", ids.slice(i, i + 200))
      .order("is_default_shipping", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) return result;
    for (const row of (data ?? []) as AddressLike[]) {
      const userId = String(row.user_id ?? "");
      if (!userId || result.has(userId)) continue;
      const text = addressText(row);
      if (text) result.set(userId, text);
    }
  }
  return result;
}

/**
 * The order fields the shared dashboard loader doesn't select (created date,
 * shipping address and method), plus the customer's saved address as a
 * fallback for the map. Fails soft: empty maps if a query is refused.
 */
export async function loadOrderExtras(orderIds: string[]): Promise<{ orders: Map<string, OrderExtra>; userAddresses: Map<string, string> }> {
  const orders = new Map<string, OrderExtra>();
  const db = getSupabaseBrowserClient();
  const ids = [...new Set(orderIds.filter(Boolean))];
  if (!db || !ids.length) return { orders, userAddresses: new Map() };
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db
      .from("orders")
      .select("id, order_number, created_at, shipping_address, shipping_method, user_id, company, customer_email")
      .in("id", ids.slice(i, i + 200));
    if (error) break;
    for (const row of (data ?? []) as OrderExtra[]) orders.set(row.id, row);
  }
  const userAddresses = await loadUserAddresses([...orders.values()].map((o) => o.user_id ?? ""));
  return { orders, userAddresses };
}

/** Where an order ships: its own shipping address, else the customer's saved one. */
export function orderAddress(extra: OrderExtra | undefined, userAddresses: Map<string, string>, userId?: string | null) {
  const own = addressText(extra?.shipping_address);
  if (own) return { address: own, source: "shipping" as const };
  const uid = extra?.user_id ?? userId ?? null;
  const saved = uid ? userAddresses.get(uid) : undefined;
  return saved ? { address: saved, source: "customer" as const } : null;
}
