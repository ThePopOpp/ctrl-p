import { describe, expect, it } from "vitest";
import type { AdminDashboardData } from "@/lib/admin/types";
import { computeMetrics, ordersCsv } from "./metrics";

const now = new Date(2026, 11, 29, 10);
const iso = (daysFromNow: number) => new Date(2026, 11, 29 + daysFromNow, 12).toISOString();

const data = {
  orders: [
    { id: "o1", order_number: "1001", status: "file_review", production_status: "file_check", payment_status: "unpaid", total: 100, company: "Acme, Inc", customer_email: "a@x.io", customer_phone: null, customer_notes: null, internal_notes: null, due_at: iso(2) },
    { id: "o2", order_number: "1002", status: "completed", production_status: "completed", payment_status: "paid", total: 300, company: null, customer_email: "b@x.io", customer_phone: null, customer_notes: null, internal_notes: null, due_at: iso(1) },
  ],
  orderItems: [
    { id: "i1", order_id: "o1", quantity: 2, unit_price: 50, line_total: 100, proof_required: true, products: { id: "p1", name: "Banner", category: "Signs" } },
    { id: "i2", order_id: "o2", quantity: 1, unit_price: 300, line_total: 300, proof_required: false, products: { id: "p2", name: "Wrap", category: "Vehicles" } },
  ],
  productionJobs: [
    { id: "j1", order_id: "o1", status: "print_ready", priority: 1, station: "Printer", due_at: iso(3) },
    { id: "j2", order_id: "o1", status: "completed", priority: 2, station: null, due_at: iso(-1) },
    { id: "j3", order_id: "o1", status: "proof_pending", priority: 3, station: null, due_at: null },
  ],
  payments: [
    { id: "pay1", order_id: "o2", amount: 300, status: "paid", provider: null, method: null, received_at: iso(0), created_at: iso(0) },
    { id: "pay2", order_id: "o1", amount: 50, status: "pending", provider: null, method: null, received_at: null, created_at: iso(0) },
  ],
  messages: [
    { id: "m1", order_id: "o1", subject: "Hi", channel: "email", direction: "inbound", read_at: null, created_at: iso(0) },
    { id: "m2", order_id: "o1", subject: "Read", channel: "email", direction: "inbound", read_at: iso(0), created_at: iso(0) },
  ],
  users: [{ id: "u1", role: "customer" }, { id: "u2", role: "admin" }],
  artworkFiles: [], proofs: [], designDrafts: [], shipments: [], activityLogs: [], products: [],
} as unknown as AdminDashboardData;

describe("computeMetrics", () => {
  const m = computeMetrics(data, now);

  it("works out the command center's KPIs", () => {
    expect(m.revenue).toBe(300);
    expect(m.averageOrder).toBe(150);
    expect(m.pendingPayments.map((o) => o.id)).toEqual(["o1"]);
    expect(m.approvalsNeeded.map((o) => o.id)).toEqual(["o1"]);
    expect(m.activeProduction).toHaveLength(2);
    expect(m.productionCompletion).toBe(33);
    expect(m.printReady).toBe(1);
    expect(m.proofing).toBe(1);
    expect(m.unread.map((x) => x.id)).toEqual(["m1"]);
    expect(m.customers).toBe(1);
    expect(m.productLeaders.map((p) => p.name)).toEqual(["Wrap", "Banner"]);
    expect(m.alerts.map((a) => a.level)).toEqual(["high", "med", "med"]);
  });

  it("buckets paid revenue into the last 7 days", () => {
    expect(m.revenueByDay).toHaveLength(7);
    expect(m.revenueByDay.at(-1)!.total).toBe(300);
    expect(m.revenueByDay.slice(0, 6).every((d) => d.total === 0)).toBe(true);
  });

  it("lists open due items in date order and counts this week", () => {
    expect(m.due.map((d) => d.id)).toEqual(["order-o1", "job-j1"]);
    expect(m.dueThisWeek).toBe(2);
    expect(m.jobsByStatus.map((s) => s.status)).toEqual(["proof_pending", "print_ready", "completed"]);
  });

  it("is safe with no data", () => {
    const empty = computeMetrics(null, now);
    expect(empty.revenue).toBe(0);
    expect(empty.productionCompletion).toBe(0);
    expect(empty.alerts).toEqual([]);
  });
});

describe("ordersCsv", () => {
  it("quotes cells with commas", () => {
    const csv = ordersCsv(data.orders).split("\n");
    expect(csv[0]).toBe("Order,Customer,Email,Status,Payment,Production,Total,Due");
    expect(csv[1].startsWith('1001,"Acme, Inc",a@x.io,file_review,unpaid,file_check,100,')).toBe(true);
  });
});

describe("computeMetrics in the organization's time zone", () => {
  // 02:00 UTC on Jan 2 is still Jan 1 in Phoenix, already Jan 2 in London.
  const at = new Date("2027-01-02T02:00:00Z");
  const paidAt = (isoAt: string) => ({ ...data, payments: [{ id: "p", order_id: "o2", amount: 10, status: "paid", received_at: isoAt, created_at: isoAt }] }) as unknown as AdminDashboardData;

  it("ends the revenue week on the zone's today", () => {
    expect(computeMetrics(paidAt("2027-01-02T01:00:00Z"), at, "America/Phoenix").revenueByDay.at(-1)).toEqual({ day: "2027-01-01", total: 10 });
    expect(computeMetrics(paidAt("2027-01-02T01:00:00Z"), at, "Europe/London").revenueByDay.at(-1)).toEqual({ day: "2027-01-02", total: 10 });
  });

  it("uses data.timeZone by default and reports the zone it used", () => {
    expect(computeMetrics({ ...data, timeZone: "Europe/London" }, at).timeZone).toBe("Europe/London");
    expect(computeMetrics({ ...data, timeZone: "Nope/Nowhere" }, at).timeZone).toBe("America/Phoenix");
  });

  it("counts due dates from the zone's today, including bare dates", () => {
    const withDue = { ...data, orders: [{ ...data.orders[0], due_at: "2027-01-01" }], productionJobs: [] } as unknown as AdminDashboardData;
    expect(computeMetrics(withDue, at, "America/Phoenix").dueThisWeek).toBe(1);
    expect(computeMetrics(withDue, at, "Europe/London").dueThisWeek).toBe(0);
  });
});
