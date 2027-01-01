import { describe, expect, it } from "vitest";

import { runReport, reportSources, type ReportInput } from "@/lib/admin/reports/aggregate";
import { csvCell, formatCell, reportToCsv, reportTotals } from "@/lib/admin/reports/csv";
import { REPORTS, reportDef } from "@/lib/admin/reports/definitions";
import { bucketFor, localDay, periodsBetween, rangeDates, rangeInstants, safeTimeZone, todayIn, zoneMidnight } from "@/lib/admin/reports/ranges";

const window = { since: "2026-12-01", until: "2026-12-03", bucket: "day" as const };

// Times are UTC; Phoenix is UTC-7, so 2026-12-02T03:00Z is still Dec 1 locally.
const input: ReportInput = {
  orders: [
    { id: "o1", order_number: "ORD-1", user_id: "u1", status: "paid", payment_status: "paid", total: 100, discount_amount: 10, shipping_cost: 5, tax: 7, coupon_id: "c1", created_at: "2026-12-02T03:00:00Z" },
    { id: "o2", order_number: "ORD-2", user_id: "u1", status: "in_production", payment_status: "partially_paid", total: "250.50", created_at: "2026-12-02T18:00:00Z" },
    { id: "o3", order_number: "ORD-3", user_id: null, customer_email: "walkin@example.com", status: "new", payment_status: "unpaid", total: 40, created_at: "2026-12-03T20:00:00Z" },
    { id: "q1", status: "quote_requested", total: 999, created_at: "2026-12-02T18:00:00Z" },
    { id: "x1", status: "cancelled", total: 50, created_at: "2026-12-02T18:00:00Z" },
    { id: "old", status: "paid", total: 500, created_at: "2026-11-15T18:00:00Z" },
  ],
  items: [
    { order_id: "o1", product_id: "p1", quantity: 500, line_total: 60, products: { name: "Business Cards", category: "Cards" } },
    { order_id: "o1", product_id: "p2", quantity: 1, line_total: 40, products: { name: "Vinyl Banner", category: "Signs" } },
    { order_id: "o2", product_id: "p2", quantity: 3, line_total: 250.5, products: { name: "Vinyl Banner", category: "Signs" } },
    { order_id: "q1", product_id: "p1", quantity: 1000, line_total: 999, products: { name: "Business Cards", category: "Cards" } },
  ],
  payments: [
    { order_id: "o1", method: "card", status: "paid", amount: 100, created_at: "2026-12-02T03:30:00Z" },
    { order_id: "o2", method: "card", status: "paid", amount: 100, created_at: "2026-12-02T19:00:00Z" },
    { order_id: "o2", method: "cash", status: "refunded", amount: 20, created_at: "2026-12-02T19:00:00Z" },
    { order_id: "o3", method: "card", status: "failed", amount: 40, created_at: "2026-12-03T20:00:00Z" },
  ],
  customers: [
    { id: "u1", email: "acme@example.com", company: "Acme Co", role: "customer", created_at: "2026-12-01T18:00:00Z" },
    { id: "u2", email: "new@example.com", role: "customer", created_at: "2026-12-03T18:00:00Z" },
    { id: "s1", email: "staff@example.com", role: "employee", created_at: "2026-12-03T18:00:00Z" },
  ],
  opportunities: [
    { stage: "quote_sent", estimated_value: 1000, probability: 50, created_at: "2026-12-02T18:00:00Z" },
    { stage: "new_inquiry", estimated_value: 200, probability: 10, created_at: "2026-12-02T18:00:00Z" },
    { stage: "quote_sent", estimated_value: 500, probability: 50, created_at: "2026-12-03T18:00:00Z" },
  ],
  coupons: [{ id: "c1", code: "WELCOME10" }],
};

describe("ranges", () => {
  it("computes presets and custom ranges", () => {
    expect(rangeDates("7d", "2026-12-31")).toEqual({ since: "2026-12-25", until: "2026-12-31", bucket: "day" });
    expect(rangeDates("ytd", "2026-12-31").since).toBe("2026-01-01");
    expect(rangeDates("12m", "2026-12-31")).toMatchObject({ since: "2025-12-01", bucket: "month" });
    expect(rangeDates("custom", "2026-12-31", { since: "2026-02-01", until: "2026-02-10" })).toEqual({ since: "2026-02-01", until: "2026-02-10", bucket: "day" });
    // A backwards custom range falls back to 30 days.
    expect(rangeDates("custom", "2026-12-31", { since: "2026-03-01", until: "2026-02-01" }).since).toBe("2026-12-02");
  });

  it("buckets, lists periods and converts to shop-local days", () => {
    expect(bucketFor("2026-01-01", "2026-02-15")).toBe("day");
    expect(bucketFor("2026-01-01", "2026-06-01")).toBe("month");
    expect(periodsBetween("2026-11-15", "2027-02-01", "month")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(periodsBetween("2026-12-30", "2027-01-01", "day")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(localDay("2026-12-02T03:00:00Z")).toBe("2026-12-01");
    expect(rangeInstants("2026-12-01", "2026-12-03")).toEqual({ from: "2026-12-01T07:00:00.000Z", to: "2026-12-04T07:00:00.000Z" });
  });
});

describe("organization time zone", () => {
  it("finds local midnight in zones with and without daylight saving", () => {
    expect(zoneMidnight("2026-07-01", "America/Phoenix")).toBe("2026-07-01T07:00:00.000Z");
    expect(zoneMidnight("2026-01-15", "America/New_York")).toBe("2026-01-15T05:00:00.000Z");
    expect(zoneMidnight("2026-07-01", "America/New_York")).toBe("2026-07-01T04:00:00.000Z");
    // The day clocks spring forward (2026-03-08 in the US) still starts at midnight EST.
    expect(zoneMidnight("2026-03-08", "America/New_York")).toBe("2026-03-08T05:00:00.000Z");
    expect(zoneMidnight("2026-03-09", "America/New_York")).toBe("2026-03-09T04:00:00.000Z");
    expect(zoneMidnight("2026-07-01", "Europe/London")).toBe("2026-06-30T23:00:00.000Z");
    expect(zoneMidnight("2026-07-01", "Asia/Kolkata")).toBe("2026-06-30T18:30:00.000Z");
    expect(zoneMidnight("2026-07-01", "UTC")).toBe("2026-07-01T00:00:00.000Z");
  });

  it("bounds a range in the given zone", () => {
    expect(rangeInstants("2026-07-01", "2026-07-02", "America/New_York")).toEqual({ from: "2026-07-01T04:00:00.000Z", to: "2026-07-03T04:00:00.000Z" });
  });

  it("counts days and today in the zone", () => {
    expect(localDay("2026-07-01T03:30:00Z", "America/New_York")).toBe("2026-06-30");
    expect(localDay("2026-07-01T03:30:00Z", "Europe/London")).toBe("2026-07-01");
    expect(localDay("2026-07-04")).toBe("2026-07-04");
    expect(todayIn("Pacific/Auckland", new Date("2026-07-01T13:00:00Z"))).toBe("2026-07-02");
  });

  it("falls back to Phoenix for unknown zones", () => {
    expect(safeTimeZone("Mars/Olympus")).toBe("America/Phoenix");
    expect(safeTimeZone("")).toBe("America/Phoenix");
    expect(safeTimeZone("Europe/Paris")).toBe("Europe/Paris");
  });
});

describe("runReport", () => {
  it("sales over time counts booked orders only, in local days, with empty days", () => {
    const rows = runReport("sales_by_period", input, window);
    expect(rows).toEqual([
      { period: "2026-12-01", orders: 1, revenue: 100, avg_order: 100, discounts: 10, shipping: 5, tax: 7 },
      { period: "2026-12-02", orders: 1, revenue: 250.5, avg_order: 250.5, discounts: 0, shipping: 0, tax: 0 },
      { period: "2026-12-03", orders: 1, revenue: 40, avg_order: 40, discounts: 0, shipping: 0, tax: 0 },
    ]);
  });

  it("sales by product and category skip quotes and rank by revenue", () => {
    const products = runReport("sales_by_product", input, window);
    expect(products[0]).toMatchObject({ product: "Vinyl Banner", orders: 2, units: 4, revenue: 290.5 });
    expect(products[1]).toMatchObject({ product: "Business Cards", orders: 1, units: 500, revenue: 60 });
    expect(Number(products[0].share) + Number(products[1].share)).toBeCloseTo(100, 0);
    const categories = runReport("sales_by_category", input, window);
    expect(categories.map((row) => row.category)).toEqual(["Signs", "Cards"]);
    expect(categories[0]).not.toHaveProperty("product");
  });

  it("top customers groups by account, falling back to email", () => {
    const rows = runReport("top_customers", input, window);
    expect(rows[0]).toEqual({ customer: "Acme Co", email: "acme@example.com", orders: 2, revenue: 350.5, avg_order: 175.25, last_order: "2026-12-02" });
    expect(rows[1]).toMatchObject({ customer: "walkin@example.com", orders: 1 });
  });

  it("orders by status includes quotes and cancelled", () => {
    const rows = runReport("order_status", input, window);
    expect(rows.map((row) => row.status).sort()).toEqual(["Cancelled", "In Production", "New", "Paid", "Quote Requested"]);
    expect(rows.reduce((sum, row) => sum + Number(row.orders), 0)).toBe(5);
  });

  it("unpaid balances subtract paid payments and drop settled orders", () => {
    const rows = runReport("unpaid_orders", input, window);
    expect(rows).toEqual([
      { order: "ORD-2", customer: "Acme Co", placed: "2026-12-02", payment_status: "Partially Paid", total: 250.5, paid: 100, balance: 150.5 },
      { order: "ORD-3", customer: "walkin@example.com", placed: "2026-12-03", payment_status: "Unpaid", total: 40, paid: 0, balance: 40 },
    ]);
  });

  it("payments by method nets refunds and ignores failed payments", () => {
    const rows = runReport("payments_by_method", input, window);
    expect(rows).toEqual([
      { method: "Card", payments: 2, collected: 200, refunded: 0, net: 200 },
      { method: "Cash", payments: 1, collected: 20, refunded: 20, net: 0 },
    ]);
  });

  it("new customers counts customer accounts and who ordered", () => {
    const rows = runReport("new_customers", input, window);
    expect(rows.find((row) => row.period === "2026-12-01")).toEqual({ period: "2026-12-01", signups: 1, ordered: 1, conversion: 100 });
    expect(rows.find((row) => row.period === "2026-12-03")).toEqual({ period: "2026-12-03", signups: 1, ordered: 0, conversion: 0 });
  });

  it("coupon usage and pipeline by stage", () => {
    expect(runReport("coupon_usage", input, window)).toEqual([{ coupon: "WELCOME10", orders: 1, discounts: 10, revenue: 100 }]);
    expect(runReport("pipeline_by_stage", input, window)).toEqual([
      { stage: "New Inquiry", opportunities: 1, value: 200, weighted: 20 },
      { stage: "Quote Sent", opportunities: 2, value: 1500, weighted: 750 },
    ]);
  });

  it("every report has sources and columns that match its rows", () => {
    for (const def of REPORTS) {
      expect(reportSources(def.kind).length).toBeGreaterThan(0);
      const rows = runReport(def.kind, input, window);
      for (const row of rows) for (const column of def.columns) expect(row).toHaveProperty(column.key);
    }
  });
});

describe("csv", () => {
  it("escapes quotes, commas and newlines and neutralizes formulas", () => {
    expect(csvCell('Say "hi", ok')).toBe('"Say ""hi"", ok"');
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-5 cards")).toBe("'-5 cards");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell(null)).toBe("");
  });

  it("exports plain numbers with a total row (no total for averages)", () => {
    const def = reportDef("sales_by_period")!;
    const rows = runReport("sales_by_period", input, window);
    const csv = reportToCsv(def, rows);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("Period,Orders,Revenue,Avg. order,Discounts,Shipping,Tax");
    expect(lines[1]).toBe("2026-12-01,1,100.00,100.00,10.00,5.00,7.00");
    expect(lines[4]).toBe("Total,3,390.50,,10.00,5.00,7.00");
    expect(reportTotals(def, rows)[3]).toBeNull();
  });

  it("formats cells for display", () => {
    const def = reportDef("sales_by_product")!;
    expect(formatCell(1234.5, def.columns[4])).toBe("$1,234.50");
    expect(formatCell(12.5, def.columns[5])).toBe("12.5%");
    expect(formatCell(null, def.columns[0])).toBe("—");
  });
});
