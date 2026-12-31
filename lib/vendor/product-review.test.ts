import { describe, expect, it } from "vitest";

import { applyVendorReview, changedPriceFields, isVendorPendingReview, vendorReviewState } from "@/lib/vendor/product-review";

const NOW = "2026-12-31T12:00:00.000Z";
const vendorMeta = { vendor_user_id: "v1", vendor_name: "Acme", source: "vendor_dashboard" };
const payload = (extra: Record<string, unknown> = {}) => ({
  sku: "V-1",
  slug: "v-1",
  name: "Vendor banner",
  base_cost: 5,
  base_price: 20,
  sale_price: null,
  price_rules: [],
  quantity_tiers: [],
  coupon_code: null,
  meta: { ...vendorMeta },
  ...extra,
});
const live = (extra: Record<string, unknown> = {}) => ({ ...payload(), id: "p1", active: true, status: "active", featured: false, meta: { ...vendorMeta, staff_note: "keep" }, ...extra });

describe("vendor product review", () => {
  it("new vendor products start unpublished and pending review", () => {
    const { row, pendingReview } = applyVendorReview(payload(), null, { now: NOW });
    expect(pendingReview).toBe(true);
    expect(row).toMatchObject({ status: "draft", active: false });
    expect(row.meta).toMatchObject({ review_status: "pending", review_reason: "new_product", submitted_at: NOW, vendor_user_id: "v1" });
  });

  it("vendors can't set active, featured or a live status", () => {
    const { row } = applyVendorReview(payload({ active: true, featured: true, status: "active", deleted_at: null }), null, { requestedStatus: "active", now: NOW });
    expect(row.active).toBe(false);
    expect(row.status).toBe("draft");
    expect(row).not.toHaveProperty("featured");
    expect(row).not.toHaveProperty("deleted_at");
  });

  it("text edits to a live product stay live; nothing locked is written", () => {
    const { row, pendingReview } = applyVendorReview(payload({ name: "Better name" }), live(), { now: NOW });
    expect(pendingReview).toBe(false);
    expect(row).not.toHaveProperty("active");
    expect(row).not.toHaveProperty("status");
    expect(row.name).toBe("Better name");
    // Existing meta (staff notes) is kept.
    expect(row.meta).toMatchObject({ staff_note: "keep", vendor_user_id: "v1" });
  });

  it("a price change on a live product goes back to review", () => {
    const { row, pendingReview, reason } = applyVendorReview(payload({ base_price: 5 }), live(), { now: NOW });
    expect(pendingReview).toBe(true);
    expect(reason).toBe("price_change");
    expect(row).toMatchObject({ status: "draft", active: false, base_price: 5 });
    expect(row.meta).toMatchObject({ review_status: "pending", review_reason: "price_change", staff_note: "keep" });
  });

  it("detects price-field changes, ignoring empty-vs-null noise", () => {
    expect(changedPriceFields(live(), payload())).toEqual([]);
    expect(changedPriceFields(live({ coupon_code: null }), payload({ coupon_code: "" }))).toEqual([]);
    expect(changedPriceFields(live(), payload({ sale_price: 15, coupon_code: "SAVE" }))).toEqual(["sale_price", "coupon_code"]);
    expect(changedPriceFields(live(), payload({ quantity_tiers: [{ min: 10, price: 1 }] }))).toEqual(["quantity_tiers"]);
  });

  it("a product still waiting stays unpublished whatever is edited", () => {
    const waiting = live({ active: false, status: "draft", meta: { ...vendorMeta, review_status: "pending", review_reason: "new_product" } });
    const { row, pendingReview } = applyVendorReview(payload({ base_price: 1 }), waiting, { now: NOW });
    expect(pendingReview).toBe(true);
    expect(row).toMatchObject({ status: "draft", active: false });
  });

  it("vendors may archive (withdraw) their product; editing an archived one resubmits it", () => {
    const archived = applyVendorReview(payload(), live(), { requestedStatus: "archived", now: NOW });
    expect(archived.row).toMatchObject({ status: "archived", active: false });
    const resubmitted = applyVendorReview(payload(), live({ status: "archived", active: false }), { now: NOW });
    expect(resubmitted.row).toMatchObject({ status: "draft", active: false });
    expect(resubmitted.reason).toBe("resubmitted");
  });

  it("labels review state for the vendor dashboard and the admin filter", () => {
    expect(vendorReviewState({ active: true, status: "active" })).toBe("live");
    expect(vendorReviewState({ active: false, status: "draft" })).toBe("pending_review");
    expect(vendorReviewState({ active: false, status: "archived" })).toBe("archived");
    expect(isVendorPendingReview({ active: false, status: "draft", meta: vendorMeta })).toBe(true);
    expect(isVendorPendingReview({ active: true, status: "active", meta: vendorMeta })).toBe(false);
    // Staff drafts aren't vendor submissions.
    expect(isVendorPendingReview({ active: false, status: "draft", meta: {} })).toBe(false);
    expect(isVendorPendingReview({ active: false, status: "draft", meta: null })).toBe(false);
  });
});
