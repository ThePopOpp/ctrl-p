// Pure helpers for the customer dashboard's order views (no React, no I/O),
// so the list filters and the progress tracker can be unit-tested.

export const ORDER_STAGES = ["Placed", "Payment", "Artwork & proof", "Production", "Ready / shipped", "Complete"] as const;

export type OrderLike = {
  id: string;
  order_number?: string | null;
  status?: string | null;
  production_status?: string | null;
  payment_status?: string | null;
  created_at?: string | null;
  total?: number | string | null;
};

/** Order statuses that end the order without completing it. */
const TERMINAL = new Set(["cancelled", "refunded"]);
const DONE = new Set(["delivered", "completed"]);
const QUOTE = new Set(["draft", "quote_requested"]);

const STATUS_STAGE: Record<string, number> = {
  new: 0,
  awaiting_payment: 0,
  paid: 1,
  file_review: 2,
  proofing: 2,
  proof_pending: 2,
  proof_approved: 3,
  approved: 3,
  in_production: 3,
  ready_for_pickup: 4,
  ready_to_ship: 4,
  shipped: 4,
  delivered: 5,
  completed: 5,
};

const PRODUCTION_STAGE: Record<string, number> = {
  new: 0,
  file_check: 2,
  design_needed: 2,
  proof_pending: 2,
  proof_approved: 3,
  print_ready: 3,
  printing: 3,
  finishing: 3,
  install_scheduled: 4,
  ready: 4,
  completed: 5,
};

export type OrderProgress = {
  /** Index into ORDER_STAGES of the stage the order is in now (5 = done). */
  stage: number;
  /** 0..100, for a progress bar. */
  percent: number;
  label: string;
  state: "quote" | "active" | "done" | "cancelled";
};

/** Where an order is in its lifecycle, from its order, production and payment statuses. */
export function orderProgress(order: OrderLike): OrderProgress {
  const status = String(order.status || "new");
  if (TERMINAL.has(status)) return { stage: 0, percent: 0, label: status === "refunded" ? "Refunded" : "Cancelled", state: "cancelled" };
  if (QUOTE.has(status)) return { stage: 0, percent: 5, label: status === "draft" ? "Draft" : "Quote requested", state: "quote" };

  let stage = STATUS_STAGE[status] ?? 0;
  stage = Math.max(stage, PRODUCTION_STAGE[String(order.production_status || "")] ?? 0);
  if (stage < 1 && ["paid", "partially_paid"].includes(String(order.payment_status || ""))) stage = 1;
  if (DONE.has(status)) stage = 5;

  const state = stage >= 5 ? "done" : "active";
  const percent = stage >= 5 ? 100 : Math.round(((stage + 0.5) / ORDER_STAGES.length) * 100);
  return { stage, percent, label: ORDER_STAGES[Math.min(stage, ORDER_STAGES.length - 1)], state };
}

/** Is the order still moving (not a quote, not done, not cancelled)? */
export function isActiveOrder(order: OrderLike) {
  return orderProgress(order).state === "active";
}

export type OrderStatusFilter = "all" | "active" | "quotes" | "completed" | "cancelled" | "unpaid";
export type OrderDateFilter = "all" | "30d" | "90d" | "365d";

export const ORDER_STATUS_FILTERS: { value: OrderStatusFilter; label: string }[] = [
  { value: "all", label: "All orders" },
  { value: "active", label: "In progress" },
  { value: "unpaid", label: "Awaiting payment" },
  { value: "quotes", label: "Quotes" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export const ORDER_DATE_FILTERS: { value: OrderDateFilter; label: string }[] = [
  { value: "all", label: "Any time" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "365d", label: "Last 12 months" },
];

const DAYS: Record<OrderDateFilter, number | null> = { all: null, "30d": 30, "90d": 90, "365d": 365 };

export function matchesStatusFilter(order: OrderLike, filter: OrderStatusFilter) {
  if (filter === "all") return true;
  const p = orderProgress(order);
  if (filter === "active") return p.state === "active";
  if (filter === "quotes") return p.state === "quote";
  if (filter === "completed") return p.state === "done";
  if (filter === "cancelled") return p.state === "cancelled";
  // unpaid: a live order whose payment hasn't cleared
  return p.state === "active" && !["paid", "refunded", "partially_refunded"].includes(String(order.payment_status || ""));
}

/**
 * Filter orders by status bucket, date window and a free-text search (order
 * number, statuses, and any extra text the caller indexes per order, such as
 * product names).
 */
export function filterOrders<T extends OrderLike>(
  orders: T[],
  opts: { status?: OrderStatusFilter; date?: OrderDateFilter; query?: string; extraText?: (order: T) => string; now?: Date },
): T[] {
  const status = opts.status ?? "all";
  const days = DAYS[opts.date ?? "all"];
  const now = (opts.now ?? new Date()).getTime();
  const needle = (opts.query ?? "").trim().toLowerCase();
  return orders.filter((order) => {
    if (!matchesStatusFilter(order, status)) return false;
    if (days !== null) {
      const t = order.created_at ? new Date(order.created_at).getTime() : NaN;
      if (!Number.isFinite(t) || now - t > days * 86400000) return false;
    }
    if (needle) {
      const hay = [order.order_number, order.id, order.status, order.production_status, order.payment_status, opts.extraText?.(order)]
        .map((v) => String(v || "").toLowerCase().replace(/_/g, " "))
        .join(" ");
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}

/** Short human order reference: "#ORD-1A2B3C4D" or the id's first 8 chars. */
export function orderRef(order: Pick<OrderLike, "id" | "order_number">) {
  return `#${order.order_number || order.id.slice(0, 8)}`;
}
