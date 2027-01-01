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
  return `Opened ${orders.length} ${orders.length === 1 ? "work order" : "work orders"} to print.`;
}
