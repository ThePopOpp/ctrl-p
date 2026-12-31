import { describe, expect, it } from "vitest";

import { buildActivityTimeline, groupByDay } from "./activity";
import { filterOrders, orderProgress, matchesStatusFilter } from "./orders";
import { buildReorderLines, type ReorderProduct, type ReorderQuote } from "./reorder";

describe("orderProgress", () => {
  it("maps order statuses to stages", () => {
    expect(orderProgress({ id: "a", status: "new" }).stage).toBe(0);
    expect(orderProgress({ id: "a", status: "paid" }).stage).toBe(1);
    expect(orderProgress({ id: "a", status: "proofing" }).stage).toBe(2);
    expect(orderProgress({ id: "a", status: "in_production" }).stage).toBe(3);
    expect(orderProgress({ id: "a", status: "shipped" }).stage).toBe(4);
    expect(orderProgress({ id: "a", status: "delivered" })).toMatchObject({ stage: 5, percent: 100, state: "done" });
  });

  it("takes the furthest of order and production status, and payment", () => {
    expect(orderProgress({ id: "a", status: "new", production_status: "printing" }).stage).toBe(3);
    expect(orderProgress({ id: "a", status: "new", payment_status: "paid" }).stage).toBe(1);
  });

  it("flags quotes and cancellations", () => {
    expect(orderProgress({ id: "a", status: "quote_requested" }).state).toBe("quote");
    expect(orderProgress({ id: "a", status: "cancelled" }).state).toBe("cancelled");
    expect(orderProgress({ id: "a", status: "refunded" }).label).toBe("Refunded");
  });
});

describe("filterOrders", () => {
  const now = new Date("2026-12-31T12:00:00Z");
  const orders = [
    { id: "1", order_number: "ORD-AAA", status: "in_production", payment_status: "paid", created_at: "2026-12-20T00:00:00Z" },
    { id: "2", order_number: "ORD-BBB", status: "delivered", payment_status: "paid", created_at: "2026-06-01T00:00:00Z" },
    { id: "3", order_number: "ORD-CCC", status: "quote_requested", payment_status: "unpaid", created_at: "2026-12-30T00:00:00Z" },
    { id: "4", order_number: "ORD-DDD", status: "new", payment_status: "unpaid", created_at: "2025-01-01T00:00:00Z" },
  ];

  it("filters by status bucket", () => {
    expect(filterOrders(orders, { status: "active", now }).map((o) => o.id)).toEqual(["1", "4"]);
    expect(filterOrders(orders, { status: "completed", now }).map((o) => o.id)).toEqual(["2"]);
    expect(filterOrders(orders, { status: "quotes", now }).map((o) => o.id)).toEqual(["3"]);
    expect(filterOrders(orders, { status: "unpaid", now }).map((o) => o.id)).toEqual(["4"]);
  });

  it("filters by date window", () => {
    expect(filterOrders(orders, { date: "30d", now }).map((o) => o.id)).toEqual(["1", "3"]);
    expect(filterOrders(orders, { date: "365d", now }).map((o) => o.id)).toEqual(["1", "2", "3"]);
  });

  it("searches order number, statuses and extra text", () => {
    expect(filterOrders(orders, { query: "bbb", now }).map((o) => o.id)).toEqual(["2"]);
    expect(filterOrders(orders, { query: "in production", now }).map((o) => o.id)).toEqual(["1"]);
    expect(filterOrders(orders, { query: "yard sign", now, extraText: (o) => (o.id === "4" ? "Yard Sign 18x24" : "") }).map((o) => o.id)).toEqual(["4"]);
  });

  it("matchesStatusFilter all is permissive", () => {
    expect(matchesStatusFilter({ id: "x", status: "cancelled" }, "all")).toBe(true);
  });
});

describe("buildActivityTimeline", () => {
  it("merges sources newest first with links", () => {
    const events = buildActivityTimeline({
      orders: [{ id: "o1", order_number: "ORD-1", status: "new", total: 50, created_at: "2026-12-01T10:00:00Z" }],
      orderItems: [{ id: "i1", order_id: "o1" }],
      payments: [{ id: "p1", order_id: "o1", amount: 50, status: "paid", invoice_number: "INV-1", received_at: "2026-12-01T11:00:00Z", created_at: "2026-12-01T10:00:00Z" }],
      proofs: [{ id: "pr1", order_item_id: "i1", revision_number: 2, sent_at: "2026-12-02T09:00:00Z", customer_approved_at: "2026-12-03T09:00:00Z" }],
      messages: [{ id: "m1", direction: "outbound", subject: "Hi", body: "Hello", created_at: "2026-12-04T09:00:00Z" }],
      designDrafts: [{ id: "d1", title: "Logo", created_at: "2026-11-01T00:00:00Z", last_saved_at: "2026-11-01T00:00:30Z" }],
      shipments: [{ id: "s1", order_id: "o1", carrier: "ups", tracking_number: "1Z", shipped_at: "2026-12-05T00:00:00Z", delivered_at: "2026-12-06T00:00:00Z" }],
      statusHistory: [{ id: "h1", order_id: "o1", new_status: "in_production", created_at: "2026-12-03T10:00:00Z" }],
    });
    expect(events.map((e) => e.id)).toEqual([
      "shipment:s1:delivered",
      "shipment:s1:shipped",
      "message:m1",
      "status:h1",
      "proof:pr1:approved",
      "proof:pr1:sent",
      "payment:p1",
      "order:o1",
      "design:d1:created",
    ]);
    expect(events.find((e) => e.id === "proof:pr1:sent")?.title).toContain("#ORD-1");
    expect(events.find((e) => e.id === "payment:p1")).toMatchObject({ title: "Paid INV-1", tone: "success" });
    expect(events.find((e) => e.id === "status:h1")?.href).toBe("/dashboard/customer/orders/o1");
  });

  it("adds a separate saved event for later design saves and skips bad dates", () => {
    const events = buildActivityTimeline({
      designDrafts: [{ id: "d1", title: null, created_at: "2026-11-01T00:00:00Z", last_saved_at: "2026-11-05T00:00:00Z" }],
      artworkFiles: [{ id: "a1", filename: "logo.pdf", created_at: "not a date" }],
    });
    expect(events.map((e) => e.id)).toEqual(["design:d1:saved", "design:d1:created"]);
    expect(events[0].title).toContain("Untitled design");
  });

  it("respects the limit and groups by day", () => {
    const orders = Array.from({ length: 5 }, (_, i) => ({ id: `o${i}`, created_at: `2026-12-0${i + 1}T12:00:00Z` }));
    const events = buildActivityTimeline({ orders }, 3);
    expect(events).toHaveLength(3);
    expect(groupByDay(events).length).toBe(3);
  });
});

describe("buildReorderLines", () => {
  const products = new Map<string, ReorderProduct>([
    ["p1", { id: "p1", name: "Yard Sign", sku: "YS", slug: "yard-sign", image_url: "https://img/ys.png", available: true }],
    ["p2", { id: "p2", name: "Banner", sku: "BN", slug: "banner", available: false }],
    ["p3", { id: "p3", name: "Channel Letters", sku: "CL", slug: "channel-letters", available: true, quote_only: true }],
    ["p4", { id: "p4", name: "Business Cards", sku: "BC", slug: "business-cards", available: true }],
  ]);

  it("re-adds items at today's price and reports the rest", () => {
    const quotes = new Map<string, ReorderQuote>([
      ["i1", { ok: true, total: 60 }],
      ["i4", { ok: true, total: 45, lockQuantity: true }],
      ["i5", { ok: false, error: "That size is no longer offered." }],
    ]);
    const result = buildReorderLines("#ORD-1", [
      { id: "i1", product_id: "p1", quantity: 4, unit_price: 12.5, options: { config: { width: 18, height: 24, qty: 4 }, summary: "18×24", project_name: "Open house", mockup_url: "https://img/mock.png" }, design_draft_id: "d1" },
      { id: "i2", product_id: "p2", quantity: 1, unit_price: 40 },
      { id: "i3", product_id: "p3", quantity: 1, unit_price: 900 },
      { id: "i4", product_id: "p4", quantity: 500, unit_price: 0.08 },
      { id: "i5", product_id: "p1", quantity: 1, unit_price: 10, options: { config: { width: 99 } } },
      { id: "i6", product_id: null, quantity: 1, unit_price: 100, options: { kind: "wall_install" } },
      { id: "i7", product_id: "gone", quantity: 1, unit_price: 5 },
    ], products, quotes);

    expect(result.lines).toHaveLength(2);
    expect(result.lines[0]).toMatchObject({
      product_id: "p1",
      unit_price: 15,
      quantity: 4,
      line_id: "reorder:i1",
      config: { width: 18, height: 24, qty: 4 },
      summary: "18×24",
      design_draft_id: "d1",
      image: "https://img/mock.png",
      project_name: "Open house (reorder #ORD-1)",
    });
    expect(result.lines[1]).toMatchObject({ product_id: "p4", lock_quantity: true, unit_price: 0.09, project_name: "Reorder of #ORD-1", image: null });
    expect(result.total).toBe(105);
    expect(result.originalTotal).toBe(90);
    expect(result.skipped.map((s) => s.item_id)).toEqual(["i2", "i3", "i5", "i6", "i7"]);
    expect(result.skipped.find((s) => s.item_id === "i5")?.reason).toBe("That size is no longer offered.");
    expect(result.skipped.find((s) => s.item_id === "i6")?.href).toBe("/studio");
  });

  it("returns nothing for an empty order", () => {
    expect(buildReorderLines("#X", [], products, new Map())).toEqual({ lines: [], skipped: [], total: 0, originalTotal: 0 });
  });
});
