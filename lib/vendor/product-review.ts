// Staff review for vendor-submitted products (/api/dashboard/vendor).
//
// A vendor can add and edit their own catalog rows, but nothing they do puts a
// product live in the public store or changes what a live product costs:
//  - New products start as drafts (status "draft", active false) marked
//    meta.review_status "pending". Staff approve by publishing them in
//    /admin/products (the "Vendor: pending review" filter finds them).
//  - Vendors never set active, featured or a non-archived status. They may
//    archive (withdraw) their own product.
//  - Changing a price field on a live product takes it back to pending review
//    (draft, inactive) until staff publish it again. Text-only edits to a live
//    product stay live.

export const VENDOR_SOURCE = "vendor_dashboard";

/** Fields that decide what a customer pays. */
export const VENDOR_PRICE_FIELDS = ["base_cost", "base_price", "sale_price", "price_rules", "quantity_tiers", "coupon_code"] as const;

/** Columns a vendor request may never set directly. */
export const VENDOR_LOCKED_FIELDS = ["active", "status", "featured", "deleted_at", "archived_at"] as const;

type Row = Record<string, unknown>;
type ProductLike = { active?: boolean | null; status?: string | null; meta?: unknown };

function metaOf(product: ProductLike | null | undefined): Row {
  const meta = product?.meta;
  return meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Row) : {};
}

export function isVendorProduct(product: ProductLike | null | undefined) {
  const meta = metaOf(product);
  return meta.source === VENDOR_SOURCE || typeof meta.vendor_user_id === "string";
}

export type VendorReviewState = "live" | "pending_review" | "archived";

/** Live = published by staff; anything inactive and not archived is waiting for review. */
export function vendorReviewState(product: ProductLike): VendorReviewState {
  if (product.status === "archived") return "archived";
  if (product.active && product.status === "active") return "live";
  return "pending_review";
}

export const VENDOR_REVIEW_LABEL: Record<VendorReviewState, string> = {
  live: "Live",
  pending_review: "Pending review",
  archived: "Archived",
};

/** For the admin products list: a vendor product nobody has published yet. */
export function isVendorPendingReview(product: ProductLike) {
  return isVendorProduct(product) && vendorReviewState(product) === "pending_review";
}

function sameValue(a: unknown, b: unknown) {
  const norm = (v: unknown) => (v === undefined || v === "" ? null : typeof v === "number" || typeof v === "string" ? String(v) : v);
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/** The price fields in `next` that differ from `current`. */
export function changedPriceFields(current: Row, next: Row) {
  return VENDOR_PRICE_FIELDS.filter((field) => field in next && !sameValue(current[field], next[field]));
}

/**
 * Applies the review rules to a vendor's product payload. `existing` is the
 * stored row for an edit, or null for a new product. Returns the row to write
 * (locked fields replaced by what the rules allow) and whether it is now
 * waiting for review.
 */
export function applyVendorReview(
  payload: Row,
  existing: (ProductLike & Row) | null,
  opts: { requestedStatus?: string; now?: string } = {},
): { row: Row; pendingReview: boolean; reason: string | null } {
  const now = opts.now ?? new Date().toISOString();
  const row: Row = { ...payload };
  for (const field of VENDOR_LOCKED_FIELDS) delete row[field];

  const meta: Row = { ...metaOf(existing), ...metaOf({ meta: payload.meta }) };
  const wantsArchive = opts.requestedStatus === "archived";

  const toPending = (reason: string) => {
    row.status = "draft";
    row.active = false;
    meta.review_status = "pending";
    meta.review_reason = reason;
    meta.submitted_at = now;
    row.meta = meta;
    return { row, pendingReview: true, reason };
  };

  if (wantsArchive) {
    row.status = "archived";
    row.active = false;
    meta.review_status = "withdrawn";
    row.meta = meta;
    return { row, pendingReview: false, reason: null };
  }

  if (!existing) return toPending("new_product");

  const state = vendorReviewState(existing);
  if (state === "archived") return toPending("resubmitted");
  if (state === "pending_review") {
    // Still waiting: keep it unpublished, and keep the review marker.
    row.status = "draft";
    row.active = false;
    meta.review_status = "pending";
    row.meta = meta;
    return { row, pendingReview: true, reason: typeof meta.review_reason === "string" ? meta.review_reason : "pending" };
  }

  // Live: a price change needs staff review again; text edits stay live.
  if (changedPriceFields(existing, payload).length) return toPending("price_change");
  row.meta = meta;
  return { row, pendingReview: false, reason: null };
}
