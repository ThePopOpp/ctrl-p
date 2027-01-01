import type { ReportKind, ReportRow } from "@/lib/admin/reports/definitions";
import { type Bucket, localDay, periodOf, periodsBetween } from "@/lib/admin/reports/ranges";

// Pure report math: the /api/admin/reports route loads the rows for the
// period and hands them here. Kept free of I/O so it can be tested.

export type ReportOrder = {
  id: string;
  order_number?: string | null;
  user_id?: string | null;
  status: string;
  payment_status?: string | null;
  total?: number | string | null;
  subtotal?: number | string | null;
  discount_amount?: number | string | null;
  shipping_cost?: number | string | null;
  tax?: number | string | null;
  coupon_id?: string | null;
  company?: string | null;
  customer_email?: string | null;
  created_at: string;
};
export type ReportOrderItem = {
  order_id: string;
  product_id?: string | null;
  quantity?: number | string | null;
  line_total?: number | string | null;
  products?: { name?: string | null; category?: string | null } | null;
};
export type ReportPayment = { id?: string; order_id?: string | null; method?: string | null; provider?: string | null; status: string; amount?: number | string | null; created_at: string };
export type ReportCustomer = { id: string; email?: string | null; full_name?: string | null; company?: string | null; role?: string | null; created_at?: string | null };
export type ReportOpportunity = { stage: string; estimated_value?: number | string | null; probability?: number | string | null; created_at: string };
export type ReportCoupon = { id: string; code?: string | null };

export type ReportInput = {
  orders?: ReportOrder[];
  items?: ReportOrderItem[];
  payments?: ReportPayment[];
  customers?: ReportCustomer[];
  opportunities?: ReportOpportunity[];
  coupons?: ReportCoupon[];
};

export type ReportWindow = { since: string; until: string; bucket: Bucket; /** IANA zone days are counted in (default Phoenix). */ timeZone?: string };

/** Orders that count as sales: not drafts, quotes or cancelled. */
const NOT_BOOKED = new Set(["draft", "quote_requested", "cancelled"]);
export const isBooked = (order: { status: string }) => !NOT_BOOKED.has(order.status);

export const num = (value: unknown) => {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};
export const round2 = (value: number) => Math.round(value * 100) / 100;
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

export const human = (value: string | null | undefined) =>
  String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

/** Rows created within [since, until] in shop-local days. */
function inWindow<T extends { created_at?: string | null }>(rows: T[] | undefined, window: ReportWindow) {
  return (rows ?? []).filter((row) => {
    const day = localDay(row.created_at ?? null, window.timeZone);
    return !!day && day >= window.since && day <= window.until;
  });
}

function customerLabel(order: ReportOrder, customers: Map<string, ReportCustomer>) {
  const user = order.user_id ? customers.get(order.user_id) : undefined;
  return order.company || user?.company || user?.full_name || order.customer_email || user?.email || "Guest";
}

function byDesc<T>(rows: T[], get: (row: T) => number, tie?: (row: T) => string) {
  return rows.sort((a, b) => get(b) - get(a) || (tie ? tie(a).localeCompare(tie(b)) : 0));
}

export function runReport(kind: ReportKind, input: ReportInput, window: ReportWindow): ReportRow[] {
  const orders = inWindow(input.orders, window);
  const booked = orders.filter(isBooked);
  const customers = new Map((input.customers ?? []).map((customer) => [customer.id, customer]));

  switch (kind) {
    case "sales_by_period": {
      const rows = new Map(periodsBetween(window.since, window.until, window.bucket).map((period) => [period, { period, orders: 0, revenue: 0, discounts: 0, shipping: 0, tax: 0 }]));
      for (const order of booked) {
        const period = periodOf(localDay(order.created_at, window.timeZone)!, window.bucket);
        const row = rows.get(period);
        if (!row) continue;
        row.orders += 1;
        row.revenue += num(order.total);
        row.discounts += num(order.discount_amount);
        row.shipping += num(order.shipping_cost);
        row.tax += num(order.tax);
      }
      return Array.from(rows.values()).map((row) => ({
        period: row.period,
        orders: row.orders,
        revenue: round2(row.revenue),
        avg_order: row.orders ? round2(row.revenue / row.orders) : 0,
        discounts: round2(row.discounts),
        shipping: round2(row.shipping),
        tax: round2(row.tax),
      }));
    }

    case "sales_by_product":
    case "sales_by_category": {
      const bookedIds = new Set(booked.map((order) => order.id));
      const groups = new Map<string, { product: string; category: string; orders: Set<string>; units: number; revenue: number }>();
      for (const item of input.items ?? []) {
        if (!bookedIds.has(item.order_id)) continue;
        const product = item.products?.name || "Custom item";
        const category = item.products?.category || "Uncategorized";
        const key = kind === "sales_by_product" ? `${item.product_id ?? product}` : category;
        const group = groups.get(key) ?? { product, category, orders: new Set<string>(), units: 0, revenue: 0 };
        group.orders.add(item.order_id);
        group.units += num(item.quantity);
        group.revenue += num(item.line_total);
        groups.set(key, group);
      }
      const total = Array.from(groups.values()).reduce((sum, group) => sum + group.revenue, 0);
      const rows = byDesc(Array.from(groups.values()), (group) => group.revenue, (group) => group.product);
      return rows.map((group) => ({
        ...(kind === "sales_by_product" ? { product: group.product } : {}),
        category: group.category,
        orders: group.orders.size,
        units: group.units,
        revenue: round2(group.revenue),
        share: pct(group.revenue, total),
      }));
    }

    case "top_customers": {
      const groups = new Map<string, { customer: string; email: string | null; orders: number; revenue: number; last: string }>();
      for (const order of booked) {
        const user = order.user_id ? customers.get(order.user_id) : undefined;
        const email = order.customer_email || user?.email || null;
        const key = order.user_id || (email ? email.toLowerCase() : `order:${order.id}`);
        const group = groups.get(key) ?? { customer: customerLabel(order, customers), email, orders: 0, revenue: 0, last: "" };
        group.orders += 1;
        group.revenue += num(order.total);
        const day = localDay(order.created_at, window.timeZone) ?? "";
        if (day > group.last) group.last = day;
        groups.set(key, group);
      }
      return byDesc(Array.from(groups.values()), (group) => group.revenue, (group) => group.customer)
        .slice(0, 100)
        .map((group) => ({ customer: group.customer, email: group.email, orders: group.orders, revenue: round2(group.revenue), avg_order: round2(group.revenue / group.orders), last_order: group.last || null }));
    }

    case "new_customers": {
      const signups = inWindow(input.customers, window).filter((customer) => !customer.role || customer.role === "customer");
      const ordered = new Set((input.orders ?? []).filter(isBooked).map((order) => order.user_id).filter(Boolean) as string[]);
      const rows = new Map(periodsBetween(window.since, window.until, window.bucket).map((period) => [period, { period, signups: 0, ordered: 0 }]));
      for (const customer of signups) {
        const row = rows.get(periodOf(localDay(customer.created_at, window.timeZone)!, window.bucket));
        if (!row) continue;
        row.signups += 1;
        if (ordered.has(customer.id)) row.ordered += 1;
      }
      return Array.from(rows.values()).map((row) => ({ ...row, conversion: pct(row.ordered, row.signups) }));
    }

    case "order_status": {
      const groups = new Map<string, { status: string; orders: number; value: number }>();
      for (const order of orders) {
        const group = groups.get(order.status) ?? { status: order.status, orders: 0, value: 0 };
        group.orders += 1;
        group.value += num(order.total);
        groups.set(order.status, group);
      }
      return byDesc(Array.from(groups.values()), (group) => group.orders, (group) => group.status)
        .map((group) => ({ status: human(group.status), orders: group.orders, value: round2(group.value), share: pct(group.orders, orders.length) }));
    }

    case "unpaid_orders": {
      const paidByOrder = new Map<string, number>();
      for (const payment of input.payments ?? []) {
        if (!payment.order_id || payment.status !== "paid") continue;
        paidByOrder.set(payment.order_id, (paidByOrder.get(payment.order_id) ?? 0) + num(payment.amount));
      }
      return booked
        .filter((order) => order.payment_status !== "paid" && order.payment_status !== "refunded")
        .map((order) => {
          const total = num(order.total);
          const paid = paidByOrder.get(order.id) ?? 0;
          return {
            order: order.order_number || order.id.slice(0, 8),
            customer: customerLabel(order, customers),
            placed: localDay(order.created_at, window.timeZone),
            payment_status: human(order.payment_status),
            total: round2(total),
            paid: round2(paid),
            balance: round2(Math.max(0, total - paid)),
          };
        })
        .filter((row) => row.balance > 0)
        .sort((a, b) => b.balance - a.balance || String(a.placed).localeCompare(String(b.placed)));
    }

    case "payments_by_method": {
      const groups = new Map<string, { method: string; payments: number; collected: number; refunded: number }>();
      for (const payment of inWindow(input.payments, window)) {
        const method = human(payment.method || payment.provider || "other");
        const group = groups.get(method) ?? { method, payments: 0, collected: 0, refunded: 0 };
        if (payment.status === "paid" || payment.status === "partially_refunded") {
          group.payments += 1;
          group.collected += num(payment.amount);
        } else if (payment.status === "refunded") {
          group.payments += 1;
          group.collected += num(payment.amount);
          group.refunded += num(payment.amount);
        } else continue;
        groups.set(method, group);
      }
      return byDesc(Array.from(groups.values()), (group) => group.collected, (group) => group.method)
        .map((group) => ({ method: group.method, payments: group.payments, collected: round2(group.collected), refunded: round2(group.refunded), net: round2(group.collected - group.refunded) }));
    }

    case "coupon_usage": {
      const codes = new Map((input.coupons ?? []).map((coupon) => [coupon.id, coupon.code || coupon.id.slice(0, 8)]));
      const groups = new Map<string, { coupon: string; orders: number; discounts: number; revenue: number }>();
      for (const order of booked) {
        const discount = num(order.discount_amount);
        if (!order.coupon_id && discount <= 0) continue;
        const coupon = order.coupon_id ? codes.get(order.coupon_id) ?? "Deleted coupon" : "Manual discount";
        const group = groups.get(coupon) ?? { coupon, orders: 0, discounts: 0, revenue: 0 };
        group.orders += 1;
        group.discounts += discount;
        group.revenue += num(order.total);
        groups.set(coupon, group);
      }
      return byDesc(Array.from(groups.values()), (group) => group.discounts, (group) => group.coupon)
        .map((group) => ({ coupon: group.coupon, orders: group.orders, discounts: round2(group.discounts), revenue: round2(group.revenue) }));
    }

    case "pipeline_by_stage": {
      const order = ["new_inquiry", "discovery", "estimating", "quote_sent", "follow_up", "approved", "on_hold", "closed_won", "closed_lost"];
      const groups = new Map<string, { stage: string; opportunities: number; value: number; weighted: number }>();
      for (const opportunity of inWindow(input.opportunities, window)) {
        const group = groups.get(opportunity.stage) ?? { stage: opportunity.stage, opportunities: 0, value: 0, weighted: 0 };
        const value = num(opportunity.estimated_value);
        group.opportunities += 1;
        group.value += value;
        group.weighted += (value * num(opportunity.probability)) / 100;
        groups.set(opportunity.stage, group);
      }
      const rank = (stage: string) => (order.indexOf(stage) === -1 ? order.length : order.indexOf(stage));
      return Array.from(groups.values())
        .sort((a, b) => rank(a.stage) - rank(b.stage))
        .map((group) => ({ stage: human(group.stage), opportunities: group.opportunities, value: round2(group.value), weighted: round2(group.weighted) }));
    }

    default:
      return [];
  }
}

/** Which source tables a report needs, so the route only loads those. */
export function reportSources(kind: ReportKind): (keyof ReportInput)[] {
  switch (kind) {
    case "sales_by_period":
    case "order_status":
      return ["orders"];
    case "sales_by_product":
    case "sales_by_category":
      return ["orders", "items"];
    case "top_customers":
      return ["orders", "customers"];
    case "new_customers":
      return ["orders", "customers"];
    case "unpaid_orders":
      return ["orders", "payments", "customers"];
    case "payments_by_method":
      return ["payments"];
    case "coupon_usage":
      return ["orders", "coupons"];
    case "pipeline_by_stage":
      return ["opportunities"];
    default:
      return [];
  }
}
