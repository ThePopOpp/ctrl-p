// ─── Reviews: input rules and the public shape ──────────────────────────────
//
// Pure helpers shared by the admin API (validation), the public loaders (the
// shape customers see, without internal fields) and the site (the star summary).
// Reviews live in the `reviews` table; published = status 'approved'.

export const REVIEW_LIMITS = { name: 120, text: 5000, response: 5000, url: 2048, reviewCount: 1_000_000 } as const;

/** Columns the admin API reads and returns. */
export const ADMIN_REVIEW_COLUMNS =
  "id, customer_name, reviewer_photo_url, reviewer_url, review_url, rating, review_text, review_date, review_date_approximate, owner_response, owner_response_date, is_local_guide, reviewer_review_count, source, status, featured, product_id, created_at, updated_at";

/** Columns the public site reads (published rows only, by RLS and by query). */
export const PUBLIC_REVIEW_COLUMNS =
  "id, customer_name, reviewer_photo_url, reviewer_url, review_url, rating, review_text, review_date, review_date_approximate, owner_response, owner_response_date, is_local_guide, reviewer_review_count, source, featured, product_id, created_at";

export type ReviewRow = {
  id: string;
  customer_name: string;
  reviewer_photo_url: string | null;
  reviewer_url: string | null;
  review_url: string | null;
  rating: number;
  review_text: string | null;
  review_date: string | null;
  review_date_approximate: boolean | null;
  owner_response: string | null;
  owner_response_date: string | null;
  is_local_guide: boolean | null;
  reviewer_review_count: number | null;
  source: string | null;
  status?: string;
  featured: boolean | null;
  product_id: string | null;
  created_at: string;
  updated_at?: string;
};

export type PublicReview = {
  id: string;
  reviewerName: string;
  reviewerPhotoUrl: string | null;
  reviewerUrl: string | null;
  reviewUrl: string | null;
  rating: number;
  text: string;
  reviewDate: string | null;
  reviewDateApproximate: boolean;
  ownerResponse: string | null;
  ownerResponseDate: string | null;
  isLocalGuide: boolean;
  reviewerReviewCount: number | null;
  source: string;
  featured: boolean;
};

export function toPublicReview(row: ReviewRow): PublicReview {
  return {
    id: row.id,
    reviewerName: row.customer_name,
    reviewerPhotoUrl: safeUrl(row.reviewer_photo_url),
    reviewerUrl: safeUrl(row.reviewer_url),
    reviewUrl: safeUrl(row.review_url),
    rating: row.rating,
    text: row.review_text ?? "",
    reviewDate: row.review_date,
    reviewDateApproximate: Boolean(row.review_date_approximate),
    ownerResponse: row.owner_response || null,
    ownerResponseDate: row.owner_response_date,
    isLocalGuide: Boolean(row.is_local_guide),
    reviewerReviewCount: row.reviewer_review_count,
    source: row.source || "google",
    featured: Boolean(row.featured),
  };
}

/** Featured first, then newest (by review date, else when it was added). */
export function sortReviews<T extends { featured: boolean | null; review_date?: string | null; reviewDate?: string | null; created_at?: string }>(rows: T[]): T[] {
  const day = (r: T) => r.review_date ?? r.reviewDate ?? r.created_at?.slice(0, 10) ?? "";
  return [...rows].sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || day(b).localeCompare(day(a)));
}

/** Average (one decimal) and count of real ratings; null when there are none. */
export function summarizeRatings(ratings: number[]): { average: number; count: number } | null {
  const valid = ratings.filter((r) => Number.isInteger(r) && r >= 1 && r <= 5);
  if (!valid.length) return null;
  const average = Math.round((valid.reduce((sum, r) => sum + r, 0) / valid.length) * 10) / 10;
  return { average, count: valid.length };
}

/** http(s) URL or null. Anything else (javascript:, data:, junk) is dropped. */
export function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

// ─── Validation ─────────────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Result = { ok: true; values: Record<string, unknown> } | { ok: false; error: string };

function isValidDay(value: string) {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/**
 * Checks a create (partial = false) or update (partial = true) body from the
 * admin page and returns the database columns to write. Only keys present in
 * the body are written on update. `published` maps to status.
 */
export function validateReviewInput(body: unknown, { partial, now = new Date() }: { partial: boolean; now?: Date }): Result {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "Send the review as a JSON object." };
  const b = body as Record<string, unknown>;
  const has = (key: string) => b[key] !== undefined;
  const values: Record<string, unknown> = {};
  const fail = (error: string): Result => ({ ok: false, error });

  const text = (key: string, label: string, max: number, required = false): string | null | Result => {
    const raw = b[key];
    if (raw === null || raw === undefined || raw === "") {
      if (required) return fail(`${label} is required.`);
      return null;
    }
    if (typeof raw !== "string") return fail(`${label} must be text.`);
    const value = raw.replace(/\r\n?/g, "\n").trim();
    if (required && !value) return fail(`${label} is required.`);
    if (value.length > max) return fail(`${label} is too long (${max.toLocaleString()} characters max).`);
    return value || null;
  };
  const isResult = (v: unknown): v is Result => typeof v === "object" && v !== null && "ok" in v;

  if (!partial || has("customer_name")) {
    const v = text("customer_name", "Reviewer name", REVIEW_LIMITS.name, true);
    if (isResult(v)) return v;
    values.customer_name = v;
  }

  if (!partial || has("rating")) {
    const raw = b.rating;
    const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw) : NaN;
    if (!Number.isInteger(n) || n < 1 || n > 5) return fail("Rating must be a whole number from 1 to 5.");
    values.rating = n;
  }

  if (!partial || has("review_text")) {
    const v = text("review_text", "Review text", REVIEW_LIMITS.text);
    if (isResult(v)) return v;
    values.review_text = v ?? "";
  }

  if (!partial || has("owner_response")) {
    const v = text("owner_response", "Owner response", REVIEW_LIMITS.response);
    if (isResult(v)) return v;
    values.owner_response = v;
  }

  for (const [key, label] of [["reviewer_photo_url", "Profile photo URL"], ["reviewer_url", "Reviewer profile URL"], ["review_url", "Review link"]] as const) {
    if (partial && !has(key)) continue;
    const v = text(key, label, REVIEW_LIMITS.url);
    if (isResult(v)) return v;
    if (v !== null && !safeUrl(v)) return fail(`${label} must start with http:// or https://.`);
    values[key] = v === null ? null : safeUrl(v);
  }

  const tomorrow = new Date(now.getTime() + 36 * 3600 * 1000).toISOString().slice(0, 10);
  for (const [key, label] of [["review_date", "Review date"], ["owner_response_date", "Response date"]] as const) {
    if (partial && !has(key)) continue;
    const raw = b[key];
    if (raw === null || raw === undefined || raw === "") { values[key] = null; continue; }
    if (typeof raw !== "string" || !isValidDay(raw.trim())) return fail(`${label} must be a date (YYYY-MM-DD).`);
    if (raw.trim() > tomorrow) return fail(`${label} can't be in the future.`);
    values[key] = raw.trim();
  }

  for (const key of ["review_date_approximate", "is_local_guide", "featured"] as const) {
    if (partial && !has(key)) continue;
    const raw = b[key];
    if (raw === undefined || raw === null) { values[key] = false; continue; }
    if (typeof raw !== "boolean") return fail(`${key.replace(/_/g, " ")} must be true or false.`);
    values[key] = raw;
  }

  if (!partial || has("published")) {
    const raw = b.published;
    if (raw !== undefined && raw !== null && typeof raw !== "boolean") return fail("published must be true or false.");
    // Unpublished unless asked for: nothing goes on the site by accident.
    values.status = raw === true ? "approved" : "unapproved";
  }

  if (!partial || has("reviewer_review_count")) {
    const raw = b.reviewer_review_count;
    if (raw === null || raw === undefined || raw === "") values.reviewer_review_count = null;
    else {
      const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw) : NaN;
      if (!Number.isInteger(n) || n < 0 || n > REVIEW_LIMITS.reviewCount) return fail("Reviewer's review count must be a whole number.");
      values.reviewer_review_count = n;
    }
  }

  if (!partial || has("source")) {
    const raw = b.source;
    const v = raw === null || raw === undefined || raw === "" ? "google" : typeof raw === "string" ? raw.trim().toLowerCase() : null;
    if (!v || !/^[a-z0-9_-]{1,32}$/.test(v)) return fail("Source must be a short word like google.");
    values.source = v;
  }

  if (!partial || has("product_id")) {
    const raw = b.product_id;
    if (raw === null || raw === undefined || raw === "") values.product_id = null;
    else if (typeof raw !== "string" || !UUID.test(raw.trim())) return fail("Product must be a product id.");
    else values.product_id = raw.trim();
  }

  return { ok: true, values };
}
