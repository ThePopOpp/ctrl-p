// ─── Where reviews come from ────────────────────────────────────────────────
//
// Client-safe names for the `reviews.source` column. Three sources are synced
// or collected by Ctrl+P itself: the website (customers' own reviews), Google
// (Business Profile) and Apple (App Store Connect). Older rows may carry other
// short words (facebook, yelp, other) typed in by staff.

export type ReviewSourceId = "site" | "google" | "apple";

export const REVIEW_SOURCES: { id: ReviewSourceId; label: string; description: string }[] = [
  { id: "site", label: "Website", description: "Reviews customers leave on controlp.io, and ones staff add by hand." },
  { id: "google", label: "Google", description: "Reviews on the Google Business Profile." },
  { id: "apple", label: "App Store", description: "Ratings and reviews of the app on the Apple App Store." },
];

/** Sources staff can pick when adding a review by hand. */
export const MANUAL_SOURCES = ["site", "google", "apple", "facebook", "yelp", "other"] as const;

export function reviewSourceLabel(source: string | null | undefined): string {
  const s = (source || "google").toLowerCase();
  const known = REVIEW_SOURCES.find((r) => r.id === s);
  if (known) return known.label;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Known source id, or "other" for anything else. */
export function reviewSourceGroup(source: string | null | undefined): ReviewSourceId | "other" {
  const s = (source || "google").toLowerCase();
  return s === "site" || s === "google" || s === "apple" ? s : "other";
}

/** Review status (the `review_status` enum) as staff see it. approved = published on the site. */
export type ReviewStatus = "pending" | "approved" | "unapproved" | "archived";

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: "Awaiting approval",
  approved: "Published",
  unapproved: "Hidden",
  archived: "Archived",
};

export function reviewStatusOf(status: string | null | undefined): ReviewStatus {
  return status === "approved" || status === "unapproved" || status === "archived" ? status : "pending";
}
