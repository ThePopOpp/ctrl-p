// Staff review for vendor-submitted products (/api/dashboard/vendor).
//
// A vendor can add and edit their own catalog rows, but nothing they do puts a
// product live in the public store or changes what a live product costs:
//  - New products start as drafts (status "draft", active false) marked
//    meta.review_status "pending". Staff approve by publishing them in
//    /admin/products (the "Vendor: pending review" filter finds them).
//  - Vendors never set active, featured or a non-archived status. They may
//    archive (withdraw) their own product.
//  - Edits to a live product never reach the store directly. The product keeps
//    showing its approved version; the edits wait in meta.pending_changes
//    (review_status "changes_pending") until staff approve or reject them
//    (/api/admin/products/[id]/vendor-review). Price edits need an admin.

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

export type VendorReviewState = "live" | "changes_pending" | "pending_review" | "archived";

/** Edits a vendor made to a live product that staff haven't approved yet. */
export function pendingChangesOf(product: ProductLike | null | undefined): Row {
  const pending = metaOf(product).pending_changes;
  return pending && typeof pending === "object" && !Array.isArray(pending) ? (pending as Row) : {};
}

export function hasPendingChanges(product: ProductLike | null | undefined) {
  return Object.keys(pendingChangesOf(product)).length > 0;
}

/** Live = published by staff; anything inactive and not archived is waiting for review. */
export function vendorReviewState(product: ProductLike): VendorReviewState {
  if (product.status === "archived") return "archived";
  if (product.active && product.status === "active") return hasPendingChanges(product) ? "changes_pending" : "live";
  return "pending_review";
}

export const VENDOR_REVIEW_LABEL: Record<VendorReviewState, string> = {
  live: "Live",
  changes_pending: "Live · edits pending review",
  pending_review: "Pending review",
  archived: "Archived",
};

/** For the admin products list: a vendor product (or vendor edit) waiting for staff. */
export function isVendorPendingReview(product: ProductLike) {
  if (!isVendorProduct(product)) return false;
  const state = vendorReviewState(product);
  return state === "pending_review" || state === "changes_pending";
}

function sameValue(a: unknown, b: unknown) {
  const norm = (v: unknown) => (v === undefined || v === "" ? null : typeof v === "number" || typeof v === "string" ? String(v) : v);
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/** The price fields in `next` that differ from `current`. */
export function changedPriceFields(current: Row, next: Row) {
  return VENDOR_PRICE_FIELDS.filter((field) => field in next && !sameValue(current[field], next[field]));
}

const NOT_STAGED = new Set<string>(["id", "meta", "created_at", "updated_at", ...VENDOR_LOCKED_FIELDS]);

/** Every product field in `next` that differs from `current` (meta and locked fields excluded). */
export function changedFields(current: Row, next: Row) {
  return Object.keys(next).filter((field) => !NOT_STAGED.has(field) && !sameValue(current[field], next[field]));
}

export function isPriceField(field: string) {
  return (VENDOR_PRICE_FIELDS as readonly string[]).includes(field);
}

/**
 * Staff approve a vendor's staged edits: the columns to write (pending values
 * plus meta without the staging) and which fields change.
 */
export function approvePendingChanges(product: ProductLike & Row, opts: { reviewerId?: string; now?: string } = {}) {
  const pending = pendingChangesOf(product);
  const fields = Object.keys(pending).filter((field) => !NOT_STAGED.has(field));
  const meta: Row = { ...metaOf(product) };
  delete meta.pending_changes;
  meta.review_status = "approved";
  meta.reviewed_at = opts.now ?? new Date().toISOString();
  if (opts.reviewerId) meta.reviewed_by = opts.reviewerId;
  const row: Row = { meta };
  for (const field of fields) row[field] = pending[field];
  return { row, fields, priceFields: fields.filter(isPriceField) };
}

/** Staff reject a vendor's staged edits: the live product is left as it is. */
export function rejectPendingChanges(product: ProductLike & Row, opts: { reviewerId?: string; now?: string; note?: string } = {}) {
  const meta: Row = { ...metaOf(product) };
  delete meta.pending_changes;
  meta.review_status = "rejected";
  meta.reviewed_at = opts.now ?? new Date().toISOString();
  if (opts.reviewerId) meta.reviewed_by = opts.reviewerId;
  if (opts.note) meta.review_note = opts.note;
  return { row: { meta } as Row };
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
  // Staging only applies to live products; it's rebuilt below when it does.
  delete meta.pending_changes;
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

  // Live: nothing changes in the store. The edits (compared with the approved
  // version) wait in meta.pending_changes for staff; only meta is written.
  const fields = changedFields(existing, payload);
  if (!fields.length) {
    if (meta.review_status === "changes_pending") meta.review_status = "live";
    return { row: { meta }, pendingReview: false, reason: null };
  }
  const reason = fields.some(isPriceField) ? "price_change" : "content_change";
  meta.pending_changes = Object.fromEntries(fields.map((field) => [field, payload[field]]));
  meta.review_status = "changes_pending";
  meta.review_reason = reason;
  meta.submitted_at = now;
  return { row: { meta }, pendingReview: true, reason };
}
