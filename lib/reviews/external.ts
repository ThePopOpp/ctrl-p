// ─── Google and App Store reviews → rows in `reviews` ───────────────────────
//
// Pure mapping from the two review APIs' JSON to the columns the sync route
// upserts (on source + external_id). No I/O, so both are unit tested with
// sample payloads (there are no live credentials to test against).
//
// What the sync writes is only what the source knows: moderation fields
// (status, featured, product_id) are left out, so a new review lands as
// 'pending' (the column default) and staff decisions survive later syncs.
// owner_response is only included when the source has a reply, so a reply
// saved here that didn't reach the source isn't wiped by the next sync.

import { REVIEW_LIMITS, safeUrl } from "@/lib/reviews/review-input";

export type ExternalReviewRow = {
  source: "google" | "apple";
  external_id: string;
  customer_name: string;
  rating: number;
  review_text: string;
  review_date: string | null;
  review_date_approximate: false;
  reviewer_photo_url: string | null;
  reviewer_url: string | null;
  review_url: string | null;
  /** Present only when the source has a reply. */
  owner_response?: string;
  owner_response_date?: string | null;
};

const clip = (value: string, max: number) => (value.length > max ? value.slice(0, max) : value);
const clean = (value: unknown) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "");

/** YYYY-MM-DD from an ISO timestamp, or null. */
export function isoDay(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

// ─── Google Business Profile ────────────────────────────────────────────────
//
// GET https://mybusiness.googleapis.com/v4/accounts/{a}/locations/{l}/reviews
//   { reviews: [{ name, reviewId, reviewer: { displayName, profilePhotoUrl, isAnonymous },
//                 starRating: "FIVE", comment, createTime, updateTime,
//                 reviewReply?: { comment, updateTime } }], nextPageToken }

export type GoogleReview = {
  name?: string;
  reviewId?: string;
  reviewer?: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean };
  starRating?: string;
  comment?: string;
  createTime?: string;
  updateTime?: string;
  reviewReply?: { comment?: string; updateTime?: string } | null;
};

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export function googleStarRating(value: unknown): number | null {
  return typeof value === "string" ? STARS[value.toUpperCase()] ?? null : null;
}

/**
 * Google adds machine translations to the comment:
 *   "Great work!\n\n(Translated by Google)\n¡Buen trabajo!"  or
 *   "(Translated by Google) Great work!\n\n(Original)\n¡Buen trabajo!"
 * Keep the reviewer's own words.
 */
export function stripGoogleTranslation(text: string): string {
  const original = text.match(/\(Original\)\s*([\s\S]*)$/);
  if (original) return original[1].trim();
  const translated = text.indexOf("(Translated by Google)");
  if (translated > 0) return text.slice(0, translated).trim();
  return text.trim();
}

/** The `name` Google gives a review ("accounts/1/locations/2/reviews/3") is its stable id, and where replies go. */
export function googleReviewToRow(review: GoogleReview): ExternalReviewRow | null {
  const externalId = clean(review.name) || clean(review.reviewId);
  const rating = googleStarRating(review.starRating);
  if (!externalId || !rating) return null;
  const anonymous = Boolean(review.reviewer?.isAnonymous);
  const name = anonymous ? "A Google user" : clean(review.reviewer?.displayName) || "A Google user";
  const row: ExternalReviewRow = {
    source: "google",
    external_id: clip(externalId, 500),
    customer_name: clip(name, REVIEW_LIMITS.name),
    rating,
    review_text: clip(stripGoogleTranslation(clean(review.comment)), REVIEW_LIMITS.text),
    review_date: isoDay(review.createTime),
    review_date_approximate: false,
    reviewer_photo_url: anonymous ? null : safeUrl(clean(review.reviewer?.profilePhotoUrl) || null),
    reviewer_url: null,
    review_url: null,
  };
  const reply = clean(review.reviewReply?.comment);
  if (reply) {
    row.owner_response = clip(stripGoogleTranslation(reply), REVIEW_LIMITS.response);
    row.owner_response_date = isoDay(review.reviewReply?.updateTime);
  }
  return row;
}

export function googleReviewsToRows(payload: unknown): ExternalReviewRow[] {
  const list = (payload as { reviews?: unknown })?.reviews;
  if (!Array.isArray(list)) return [];
  return list.map((r) => googleReviewToRow(r as GoogleReview)).filter((r): r is ExternalReviewRow => r !== null);
}

// ─── App Store Connect ──────────────────────────────────────────────────────
//
// GET https://api.appstoreconnect.apple.com/v1/apps/{id}/customerReviews?include=response
//   { data: [{ type: "customerReviews", id, attributes: { rating, title, body,
//              reviewerNickname, createdDate, territory },
//              relationships: { response: { data: { type, id } | null } } }],
//     included: [{ type: "customerReviewResponses", id,
//                  attributes: { responseBody, lastModifiedDate, state } }],
//     links: { next? } }

type AppStoreResource = {
  type?: string;
  id?: string;
  attributes?: Record<string, unknown>;
  relationships?: { response?: { data?: { type?: string; id?: string } | null } };
};

export function appStoreReviewUrl(appId: string): string | null {
  return /^\d{1,20}$/.test(appId) ? `https://apps.apple.com/app/id${appId}?see-all=reviews` : null;
}

export function appStoreReviewsToRows(payload: unknown, appId = ""): ExternalReviewRow[] {
  const body = payload as { data?: unknown; included?: unknown } | null;
  if (!body || !Array.isArray(body.data)) return [];
  const responses = new Map<string, AppStoreResource>();
  if (Array.isArray(body.included)) {
    for (const item of body.included as AppStoreResource[]) {
      if (item?.type === "customerReviewResponses" && item.id) responses.set(item.id, item);
    }
  }
  const reviewUrl = appStoreReviewUrl(appId);
  const rows: ExternalReviewRow[] = [];
  for (const item of body.data as AppStoreResource[]) {
    if (item?.type !== "customerReviews" || !item.id) continue;
    const a = item.attributes ?? {};
    const rating = typeof a.rating === "number" && Number.isInteger(a.rating) && a.rating >= 1 && a.rating <= 5 ? a.rating : null;
    if (!rating) continue;
    const title = clean(a.title);
    const text = clean(a.body);
    const row: ExternalReviewRow = {
      source: "apple",
      external_id: clip(item.id, 500),
      customer_name: clip(clean(a.reviewerNickname) || "An App Store user", REVIEW_LIMITS.name),
      rating,
      review_text: clip(title && text ? `${title}\n\n${text}` : title || text, REVIEW_LIMITS.text),
      review_date: isoDay(a.createdDate),
      review_date_approximate: false,
      reviewer_photo_url: null,
      reviewer_url: null,
      review_url: reviewUrl,
    };
    const responseId = item.relationships?.response?.data?.id;
    const response = responseId ? responses.get(responseId) : undefined;
    const responseBody = clean(response?.attributes?.responseBody);
    if (responseBody) {
      row.owner_response = clip(responseBody, REVIEW_LIMITS.response);
      row.owner_response_date = isoDay(response?.attributes?.lastModifiedDate);
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Upserting a batch writes every column named in it. Rows without a source
 * reply go in a batch that leaves owner_response alone.
 */
export function splitByReply(rows: ExternalReviewRow[]): { withReply: ExternalReviewRow[]; withoutReply: ExternalReviewRow[] } {
  const withReply: ExternalReviewRow[] = [];
  const withoutReply: ExternalReviewRow[] = [];
  for (const row of rows) (row.owner_response ? withReply : withoutReply).push(row);
  return { withReply, withoutReply };
}

/** Latest copy wins when a page repeats a review (paging while new reviews arrive). */
export function dedupeRows(rows: ExternalReviewRow[]): ExternalReviewRow[] {
  const byId = new Map<string, ExternalReviewRow>();
  for (const row of rows) byId.set(`${row.source}:${row.external_id}`, row);
  return [...byId.values()];
}
