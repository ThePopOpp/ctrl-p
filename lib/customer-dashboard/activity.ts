// Builds the customer's activity timeline (dashboard History page) by merging
// rows from the tables the dashboard already loads. Pure: no I/O.

export type ActivityKind = "order" | "status" | "payment" | "refund" | "proof" | "message" | "design" | "artwork" | "shipment";

export type ActivityEvent = {
  id: string;
  kind: ActivityKind;
  at: string;
  title: string;
  detail?: string;
  href?: string;
  tone?: "default" | "success" | "warning" | "danger";
};

export type ActivitySources = {
  orders?: Array<{ id: string; order_number?: string | null; status?: string | null; total?: number | string | null; created_at?: string | null }>;
  statusHistory?: Array<{ id: string; order_id: string; previous_status?: string | null; new_status?: string | null; new_production_status?: string | null; note?: string | null; created_at?: string | null }>;
  payments?: Array<{ id: string; order_id?: string | null; amount?: number | string | null; status?: string | null; invoice_number?: string | null; received_at?: string | null; created_at?: string | null }>;
  refunds?: Array<{ id: string; order_id?: string | null; amount?: number | string | null; status?: string | null; created_at?: string | null }>;
  proofs?: Array<{ id: string; order_item_id: string; revision_number?: number | null; status?: string | null; sent_at?: string | null; customer_approved_at?: string | null; rejected_at?: string | null; created_at?: string | null }>;
  orderItems?: Array<{ id: string; order_id: string }>;
  messages?: Array<{ id: string; order_id?: string | null; subject?: string | null; body?: string | null; direction?: string | null; sent_at?: string | null; created_at?: string | null }>;
  designDrafts?: Array<{ id: string; title?: string | null; product_label?: string | null; created_at?: string | null; last_saved_at?: string | null }>;
  artworkFiles?: Array<{ id: string; order_id?: string | null; filename?: string | null; created_at?: string | null }>;
  shipments?: Array<{ id: string; order_id: string; carrier?: string | null; tracking_number?: string | null; shipped_at?: string | null; delivered_at?: string | null; created_at?: string | null }>;
};

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function human(value: string | null | undefined) {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
}

function valid(at: string | null | undefined): at is string {
  return !!at && Number.isFinite(new Date(at).getTime());
}

function orderHref(orderId: string | null | undefined) {
  return orderId ? `/dashboard/customer/orders/${orderId}` : undefined;
}

/**
 * Merge every source into one newest-first timeline. Rows without a usable
 * timestamp are skipped. `limit` caps the result (default 200).
 */
export function buildActivityTimeline(src: ActivitySources, limit = 200): ActivityEvent[] {
  const events: ActivityEvent[] = [];
  const orderNumber = new Map<string, string>();
  for (const o of src.orders ?? []) orderNumber.set(o.id, o.order_number ? `#${o.order_number}` : `#${o.id.slice(0, 8)}`);
  const ref = (orderId: string | null | undefined) => (orderId ? orderNumber.get(orderId) ?? "an order" : "");
  const itemOrder = new Map<string, string>();
  for (const i of src.orderItems ?? []) itemOrder.set(i.id, i.order_id);

  for (const o of src.orders ?? []) {
    if (!valid(o.created_at)) continue;
    const isQuote = o.status === "quote_requested" || o.status === "draft";
    events.push({
      id: `order:${o.id}`,
      kind: "order",
      at: o.created_at,
      title: isQuote ? `Quote requested ${ref(o.id)}` : `Order placed ${ref(o.id)}`,
      detail: o.total !== null && o.total !== undefined && Number(o.total) > 0 ? money.format(Number(o.total)) : undefined,
      href: orderHref(o.id),
    });
  }

  for (const h of src.statusHistory ?? []) {
    if (!valid(h.created_at)) continue;
    const status = h.new_status || h.new_production_status;
    if (!status) continue;
    const bad = ["cancelled", "refunded"].includes(String(h.new_status));
    const good = ["delivered", "completed", "shipped", "ready_for_pickup"].includes(String(h.new_status));
    events.push({
      id: `status:${h.id}`,
      kind: "status",
      at: h.created_at,
      title: `${ref(h.order_id)} moved to ${human(status)}`,
      detail: h.note || undefined,
      href: orderHref(h.order_id),
      tone: bad ? "danger" : good ? "success" : "default",
    });
  }

  for (const p of src.payments ?? []) {
    const status = String(p.status || "pending");
    const paid = status === "paid" || status === "partially_paid";
    const at = paid && valid(p.received_at) ? p.received_at : p.created_at;
    if (!valid(at)) continue;
    const label = p.invoice_number || (p.order_id ? `payment for ${ref(p.order_id)}` : "payment");
    events.push({
      id: `payment:${p.id}`,
      kind: "payment",
      at,
      title: paid ? `Paid ${label}` : status === "failed" ? `Payment failed: ${label}` : status === "refunded" ? `Refunded ${label}` : `Invoice issued: ${label}`,
      detail: money.format(Number(p.amount || 0)),
      href: "/dashboard/customer/payments",
      tone: paid ? "success" : status === "failed" ? "danger" : "warning",
    });
  }

  for (const r of src.refunds ?? []) {
    if (!valid(r.created_at)) continue;
    events.push({
      id: `refund:${r.id}`,
      kind: "refund",
      at: r.created_at,
      title: `Refund ${r.status === "pending" ? "started" : human(r.status || "issued").toLowerCase()} for ${ref(r.order_id)}`,
      detail: money.format(Number(r.amount || 0)),
      href: orderHref(r.order_id),
    });
  }

  for (const p of src.proofs ?? []) {
    const orderId = itemOrder.get(p.order_item_id);
    const v = `v${p.revision_number || 1}`;
    if (valid(p.sent_at || p.created_at)) {
      events.push({
        id: `proof:${p.id}:sent`,
        kind: "proof",
        at: (p.sent_at || p.created_at) as string,
        title: `Proof ${v} ready for review${orderId ? ` (${ref(orderId)})` : ""}`,
        href: orderHref(orderId) ?? "/dashboard/customer/artwork",
        tone: "warning",
      });
    }
    if (valid(p.customer_approved_at)) {
      events.push({ id: `proof:${p.id}:approved`, kind: "proof", at: p.customer_approved_at, title: `You approved proof ${v}`, href: orderHref(orderId), tone: "success" });
    } else if (valid(p.rejected_at)) {
      events.push({ id: `proof:${p.id}:rejected`, kind: "proof", at: p.rejected_at, title: `Proof ${v} rejected`, href: orderHref(orderId), tone: "danger" });
    }
  }

  for (const m of src.messages ?? []) {
    const at = m.sent_at || m.created_at;
    if (!valid(at)) continue;
    const fromUs = m.direction === "outbound";
    events.push({
      id: `message:${m.id}`,
      kind: "message",
      at,
      title: fromUs ? `Message from Ctrl+P${m.subject ? `: ${m.subject}` : ""}` : `You sent a message${m.subject ? `: ${m.subject}` : ""}`,
      detail: m.body ? String(m.body).slice(0, 140) : undefined,
      href: "/dashboard/customer/messages",
    });
  }

  for (const d of src.designDrafts ?? []) {
    const name = d.title || "Untitled design";
    if (valid(d.created_at)) {
      events.push({ id: `design:${d.id}:created`, kind: "design", at: d.created_at, title: `Started design “${name}”`, detail: d.product_label || undefined, href: "/dashboard/customer/designs" });
    }
    // A later save is its own event (only when meaningfully after creation).
    if (valid(d.last_saved_at) && (!valid(d.created_at) || new Date(d.last_saved_at).getTime() - new Date(d.created_at).getTime() > 60000)) {
      events.push({ id: `design:${d.id}:saved`, kind: "design", at: d.last_saved_at, title: `Saved design “${name}”`, detail: d.product_label || undefined, href: "/dashboard/customer/designs" });
    }
  }

  for (const a of src.artworkFiles ?? []) {
    if (!valid(a.created_at)) continue;
    events.push({ id: `artwork:${a.id}`, kind: "artwork", at: a.created_at, title: `Uploaded ${a.filename || "artwork"}`, detail: a.order_id ? `For ${ref(a.order_id)}` : undefined, href: "/dashboard/customer/artwork" });
  }

  for (const s of src.shipments ?? []) {
    const carrier = s.carrier ? human(s.carrier) : "carrier";
    if (valid(s.shipped_at)) {
      events.push({ id: `shipment:${s.id}:shipped`, kind: "shipment", at: s.shipped_at, title: `${ref(s.order_id)} shipped via ${carrier}`, detail: s.tracking_number || undefined, href: orderHref(s.order_id) });
    }
    if (valid(s.delivered_at)) {
      events.push({ id: `shipment:${s.id}:delivered`, kind: "shipment", at: s.delivered_at, title: `${ref(s.order_id)} delivered`, href: orderHref(s.order_id), tone: "success" });
    }
  }

  events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime() || a.id.localeCompare(b.id));
  return events.slice(0, limit);
}

/** Group a timeline by calendar day (local time), keeping order. */
export function groupByDay(events: ActivityEvent[]): { day: string; events: ActivityEvent[] }[] {
  const out: { day: string; events: ActivityEvent[] }[] = [];
  for (const e of events) {
    const d = new Date(e.at);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const last = out[out.length - 1];
    if (last && last.day === day) last.events.push(e);
    else out.push({ day, events: [e] });
  }
  return out;
}
