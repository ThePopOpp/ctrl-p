import { localDay as zoneDay, safeTimeZone, shiftDay, todayIn } from "@/lib/admin/reports/ranges";
import type { AdminDashboardData, Order, ProductionJob } from "@/lib/admin/types";

// Everything the dashboard's cards show, worked out once from the data the
// command center already loads (loadAdminDashboardData). Pure, so it's tested.

export const num = (value: number | string | null | undefined) => Number(value || 0) || 0;

export type ProductLeader = { name: string; category: string; revenue: number; quantity: number };
export type Alert = { level: "high" | "med"; text: string; href: string };
export type DueItem = { id: string; kind: "order" | "job"; label: string; detail: string; due: string; orderId: string | null };
export type DayTotal = { day: string; total: number };

export type DashboardMetrics = {
  revenue: number;
  orders: Order[];
  jobs: ProductionJob[];
  activeProduction: ProductionJob[];
  pendingPayments: Order[];
  approvalsNeeded: Order[];
  unread: AdminDashboardData["messages"];
  averageOrder: number;
  completedJobs: number;
  productionCompletion: number;
  printReady: number;
  proofing: number;
  productLeaders: ProductLeader[];
  /** Active, non-archived catalog products (what the shop is selling). */
  activeProducts: number;
  customers: number;
  alerts: Alert[];
  jobsByStatus: { status: string; count: number }[];
  revenueByDay: DayTotal[];
  due: DueItem[];
  dueThisWeek: number;
  /** The IANA zone the day figures above were counted in. */
  timeZone: string;
};

/** "YYYY-MM-DD" for a calendar date's parts (no time zone involved). */
export const dayKey = (year: number, monthIndex: number, day: number) => `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/**
 * The calendar day of a timestamp in the organization's time zone
 * (Settings -> Organization; Phoenix by default). A bare date is returned as is.
 */
export const localDay = (iso: string | null | undefined, timeZone?: string) => zoneDay(iso, safeTimeZone(timeZone));

export const PRODUCTION_ORDER = [
  "new", "file_check", "design_needed", "proof_pending", "proof_approved", "print_ready", "printing", "finishing", "install_scheduled", "ready", "completed", "on_hold",
];

export function computeMetrics(data: AdminDashboardData | null, now = new Date(), timeZone = safeTimeZone(data?.timeZone)): DashboardMetrics {
  const orders = data?.orders ?? [];
  const jobs = data?.productionJobs ?? [];
  const payments = data?.payments ?? [];
  const messages = data?.messages ?? [];
  const items = data?.orderItems ?? [];

  const paid = payments.filter((p) => p.status === "paid");
  const revenue = paid.reduce((sum, p) => sum + num(p.amount), 0);
  const activeProduction = jobs.filter((j) => !["completed", "ready"].includes(j.status));
  const pendingPayments = orders.filter((o) => ["unpaid", "pending", "partially_paid"].includes(o.payment_status));
  const approvalsNeeded = orders.filter((o) => ["file_review", "proofing"].includes(o.status));
  const unread = messages.filter((m) => !m.read_at);
  const completedJobs = jobs.filter((j) => ["completed", "ready"].includes(j.status)).length;

  const leaders = new Map<string, ProductLeader>();
  for (const item of items) {
    const product = item.products;
    const key = product?.id || product?.name || "unknown";
    const current = leaders.get(key) ?? { name: product?.name || "Unassigned product", category: product?.category || "Catalog", revenue: 0, quantity: 0 };
    current.revenue += num(item.line_total);
    current.quantity += Number(item.quantity || 0);
    leaders.set(key, current);
  }

  const alerts: Alert[] = [];
  if (approvalsNeeded.length) alerts.push({ level: "high", text: `${approvalsNeeded.length} orders waiting on artwork or proof review`, href: "/admin/artwork" });
  if (pendingPayments.length) alerts.push({ level: "med", text: `${pendingPayments.length} orders have open payment follow-up`, href: "/admin/payments" });
  if (unread.length) alerts.push({ level: "med", text: `${unread.length} unread customer/internal messages`, href: "/admin/communications?tab=messages" });

  const statusCounts = new Map<string, number>();
  for (const job of jobs) statusCounts.set(job.status, (statusCounts.get(job.status) ?? 0) + 1);
  const rank = (status: string) => {
    const i = PRODUCTION_ORDER.indexOf(status);
    return i < 0 ? PRODUCTION_ORDER.length : i;
  };
  const jobsByStatus = [...statusCounts.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => rank(a.status) - rank(b.status));

  const todayKey = todayIn(timeZone, now);
  const revenueByDay: DayTotal[] = [];
  for (let i = 6; i >= 0; i--) revenueByDay.push({ day: shiftDay(todayKey, -i), total: 0 });
  for (const p of paid) {
    const key = localDay(p.received_at ?? p.created_at, timeZone);
    const slot = revenueByDay.find((d) => d.day === key);
    if (slot) slot.total += num(p.amount);
  }

  const closedOrder = ["completed", "delivered", "cancelled", "refunded", "shipped"];
  const due: DueItem[] = [
    ...orders.filter((o) => o.due_at && !closedOrder.includes(o.status)).map((o) => ({
      id: `order-${o.id}`, kind: "order" as const, orderId: o.id, due: o.due_at!,
      label: `#${o.order_number ?? "Order"}`, detail: o.users?.full_name || o.company || o.customer_email || "Guest customer",
    })),
    ...jobs.filter((j) => j.due_at && !["completed", "ready"].includes(j.status)).map((j) => ({
      id: `job-${j.id}`, kind: "job" as const, orderId: j.order_id, due: j.due_at!,
      label: `${j.orders?.order_number ? `#${j.orders.order_number} ` : ""}${j.order_items?.products?.name || "Production job"}`,
      detail: `${j.status.replace(/_/g, " ")}${j.station ? ` · ${j.station}` : ""}`,
    })),
  ].sort((a, b) => Date.parse(a.due) - Date.parse(b.due));

  // Today through the next 7 days, in the organization's time zone.
  const weekOut = shiftDay(todayKey, 7);
  const dueThisWeek = due.filter((d) => {
    const day = localDay(d.due, timeZone);
    return !!day && day >= todayKey && day <= weekOut;
  }).length;

  return {
    revenue,
    orders,
    jobs,
    activeProduction,
    pendingPayments,
    approvalsNeeded,
    unread,
    averageOrder: orders.length ? revenue / orders.length : 0,
    completedJobs,
    productionCompletion: jobs.length ? Math.round((completedJobs / jobs.length) * 100) : 0,
    printReady: jobs.filter((j) => j.status === "print_ready").length,
    proofing: jobs.filter((j) => j.status === "proof_pending").length,
    productLeaders: [...leaders.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 4),
    activeProducts: (data?.products ?? []).filter((p) => p.active !== false && (p.status ?? "active") === "active").length,
    customers: (data?.users ?? []).filter((u) => String(u.role) === "customer").length,
    alerts,
    jobsByStatus,
    revenueByDay,
    due,
    dueThisWeek,
    timeZone,
  };
}

/** Orders as CSV (the header's Export button). */
export function ordersCsv(orders: Order[]) {
  const cell = (value: unknown) => {
    const s = value == null ? "" : String(value);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [["Order", "Customer", "Email", "Status", "Payment", "Production", "Total", "Due"]];
  for (const o of orders) {
    rows.push([o.order_number ?? "", o.users?.full_name || o.company || "", o.customer_email ?? "", o.status, o.payment_status, o.production_status, String(num(o.total)), o.due_at ?? ""]);
  }
  return rows.map((r) => r.map(cell).join(",")).join("\n");
}
