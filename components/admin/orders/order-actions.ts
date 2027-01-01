import type { AdminDashboardData, Order } from "@/lib/admin/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

// Order-page helpers for bulk actions: the production jobs behind each order
// (for the Assign action and the "Assigned to" column) and a printable work
// order sheet.

export type OrderJob = {
  id: string;
  order_id: string;
  status: string;
  priority: number | null;
  station: string | null;
  due_at: string | null;
  notes: string | null;
  assigned_staff_id: string | null;
};

/** order id → its production jobs (oldest first). Fails soft: an empty map if the query is refused. */
export async function loadOrderJobs(orderIds: string[]): Promise<Map<string, OrderJob[]>> {
  const result = new Map<string, OrderJob[]>();
  const db = getSupabaseBrowserClient();
  const ids = [...new Set(orderIds.filter(Boolean))];
  if (!db || !ids.length) return result;
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db
      .from("production_jobs")
      .select("id, order_id, status, priority, station, due_at, notes, assigned_staff_id, created_at")
      .in("order_id", ids.slice(i, i + 200))
      .order("created_at", { ascending: true });
    if (error) return result;
    for (const job of (data ?? []) as OrderJob[]) {
      const list = result.get(job.order_id) ?? [];
      list.push(job);
      result.set(job.order_id, list);
    }
  }
  return result;
}

const escapeHtml = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] as string);

export type PrintableOrder = {
  number: string;
  customer: string;
  status: string;
  production: string;
  due: string | null;
  fulfilment: string | null;
  shipTo: string | null;
  total: string | null;
  items: { name: string; quantity: number }[];
  customerNotes: string | null;
  internalNotes: string | null;
  assignee: string | null;
};

/**
 * Opens a print-ready sheet (one work order per page) in a new window and
 * starts the browser's print dialog. Returns a message for the quick-action bar.
 */
export function printOrders(orders: PrintableOrder[]): string {
  const win = window.open("", "_blank", "width=900,height=1000");
  if (!win) return "Your browser blocked the print window. Allow pop-ups for this site and try again.";
  writeWorkOrders(win, orders);
  return `Opened ${orders.length} work order${orders.length === 1 ? "" : "s"} to print.`;
}

/**
 * Like printOrders, but the orders (with their line items) are loaded first.
 * The window opens straight away, inside the click, so pop-up blockers allow it.
 */
export async function printOrdersAfter(load: () => Promise<PrintableOrder[]>): Promise<string> {
  const win = window.open("", "_blank", "width=900,height=1000");
  if (!win) return "Your browser blocked the print window. Allow pop-ups for this site and try again.";
  win.document.write('<!DOCTYPE html><title>Work orders</title><p style="font:14px system-ui;margin:24px">Preparing work orders…</p>');
  try {
    const orders = await load();
    win.document.open();
    writeWorkOrders(win, orders);
    return `Opened ${orders.length} work order${orders.length === 1 ? "" : "s"} to print.`;
  } catch (error) {
    win.close();
    return error instanceof Error ? error.message : "Couldn't prepare the work orders.";
  }
}

function writeWorkOrders(win: Window, orders: PrintableOrder[]) {
  const row = (label: string, value: string | null | undefined) =>
    value ? `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>` : "";
  const pages = orders
    .map(
      (o) => `<section>
  <h1>Order ${escapeHtml(o.number)}</h1>
  <table class="meta">
    ${row("Customer", o.customer)}
    ${row("Status", o.status)}
    ${row("Production", o.production)}
    ${row("Due", o.due)}
    ${row("Fulfilment", o.fulfilment)}
    ${row("Ship to", o.shipTo)}
    ${row("Assigned to", o.assignee)}
    ${row("Total", o.total)}
  </table>
  <h2>Items</h2>
  ${
    o.items.length
      ? `<table class="items"><thead><tr><th>Product</th><th>Qty</th><th>Done</th></tr></thead><tbody>${o.items
          .map((item) => `<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.quantity)}</td><td class="box"></td></tr>`)
          .join("")}</tbody></table>`
      : `<p class="muted">No line items loaded for this order.</p>`
  }
  ${o.customerNotes ? `<h2>Customer notes</h2><p>${escapeHtml(o.customerNotes)}</p>` : ""}
  ${o.internalNotes ? `<h2>Internal notes</h2><p>${escapeHtml(o.internalNotes)}</p>` : ""}
</section>`,
    )
    .join("");
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Work orders</title><style>
    body{font:13px/1.45 system-ui,sans-serif;color:#111;margin:24px}
    section{page-break-after:always;margin-bottom:32px}
    section:last-child{page-break-after:auto}
    h1{font-size:20px;margin:0 0 12px}
    h2{font-size:14px;margin:18px 0 6px}
    table{border-collapse:collapse;width:100%}
    .meta th{text-align:left;width:9rem;color:#555;font-weight:500;padding:3px 0;vertical-align:top}
    .meta td{padding:3px 0}
    .items th,.items td{border:1px solid #ccc;padding:6px 8px;text-align:left}
    .items .box{width:3rem}
    p{white-space:pre-wrap;margin:0}
    .muted{color:#666}
  </style></head><body>${pages}<script>window.onload=function(){window.print()}</script></body></html>`);
  win.document.close();
}

// ─── Paged orders list and per-order details ─────────────────────────────────

/** An order row from the paged /api/admin/orders list. */
export type OrderListRow = Order & { created_at: string; shipping_method?: string | null; shipped_at: string | null };
export type OrderPage = { orders: OrderListRow[]; next_cursor: string | null; total: number | null };

async function bearer(): Promise<string> {
  const db = getSupabaseBrowserClient();
  const token = db ? (await db.auth.getSession()).data.session?.access_token : null;
  if (!token) throw new Error("Your admin session has ended. Sign in again.");
  return token;
}

/** One page of orders, newest first. Pass the previous page's next_cursor to continue. */
export async function loadOrderPage(cursor: string | null, limit = 250): Promise<OrderPage> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  const response = await fetch(`/api/admin/orders?${params}`, { headers: { authorization: `Bearer ${await bearer()}` }, cache: "no-store" });
  const payload = (await response.json().catch(() => ({}))) as Partial<OrderPage> & { error?: string };
  if (!response.ok) throw new Error(payload.error || `Couldn't load orders (HTTP ${response.status}).`);
  return { orders: payload.orders ?? [], next_cursor: payload.next_cursor ?? null, total: payload.total ?? null };
}

type D = AdminDashboardData;
export type OrderDetail = {
  items: D["orderItems"];
  payments: D["payments"];
  messages: D["messages"];
  artwork: D["artworkFiles"];
  proofs: D["proofs"];
};

const chunks = <T,>(list: T[], size = 150) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

/** Line items for these orders (print sheets), read in chunks. */
export async function loadOrderItems(orderIds: string[]): Promise<D["orderItems"]> {
  const db = getSupabaseBrowserClient();
  const ids = [...new Set(orderIds.filter(Boolean))];
  if (!db || !ids.length) return [];
  const out: D["orderItems"] = [];
  for (const part of chunks(ids)) {
    const { data, error } = await db
      .from("order_items")
      .select("id, order_id, quantity, unit_price, line_total, proof_required, products!order_items_product_id_fkey(id, name, category)")
      .in("order_id", part);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as D["orderItems"]));
  }
  return out;
}

/** Everything the order drawer shows for one order. Payments only for finance roles. */
export async function loadOrderDetail(orderId: string, finance: boolean): Promise<OrderDetail> {
  const db = getSupabaseBrowserClient();
  const empty: OrderDetail = { items: [], payments: [], messages: [], artwork: [], proofs: [] };
  if (!db) return empty;
  const items = await loadOrderItems([orderId]);
  const itemIds = items.map((item) => item.id);
  const [payments, messages, artworkByOrder, artworkByItem, proofs] = await Promise.all([
    finance
      ? db
          .from("payments")
          .select("id, order_id, user_id, amount, status, provider, method, currency, notes, invoice_number, invoice_due_at, invoice_terms, billing_contact, line_items, subtotal, tax_amount, discount_amount, balance_due, payment_link_url, document_status, delivery_status, received_at, created_at")
          .eq("order_id", orderId)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    db.from("messages").select("id, user_id, order_id, subject, body, channel, direction, internal_only, read_at, sent_at, created_at").eq("order_id", orderId).order("created_at", { ascending: false }).limit(100),
    db.from("artwork_files").select("id, user_id, order_id, order_item_id, storage_path, bucket, filename, mime_type, file_size_bytes, thumbnail_url, width_px, height_px, dpi, color_mode, review_status, proof_version, uploaded_by, admin_comments, customer_comments, final_approved_file_id, created_at").eq("order_id", orderId),
    itemIds.length
      ? db.from("artwork_files").select("id, user_id, order_id, order_item_id, storage_path, bucket, filename, mime_type, file_size_bytes, thumbnail_url, width_px, height_px, dpi, color_mode, review_status, proof_version, uploaded_by, admin_comments, customer_comments, final_approved_file_id, created_at").in("order_item_id", itemIds)
      : Promise.resolve({ data: [], error: null }),
    itemIds.length
      ? db.from("proofs").select("id, order_item_id, storage_path, proof_url, revision_number, status, uploaded_by, customer_comments, admin_comments, sent_at, customer_approved_at, rejected_at, revisions, created_at").in("order_item_id", itemIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const artwork = new Map<string, D["artworkFiles"][number]>();
  for (const file of [...((artworkByOrder.data ?? []) as D["artworkFiles"]), ...((artworkByItem.data ?? []) as D["artworkFiles"])]) artwork.set(file.id, file);
  return {
    items,
    payments: (payments.data ?? []) as D["payments"],
    messages: (messages.data ?? []) as D["messages"],
    artwork: [...artwork.values()],
    proofs: (proofs.data ?? []) as D["proofs"],
  };
}
