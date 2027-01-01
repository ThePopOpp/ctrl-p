import { describe, expect, it } from "vitest";

import {
  appStoreReviewsToRows,
  dedupeRows,
  googleReviewToRow,
  googleReviewsToRows,
  googleStarRating,
  isoDay,
  splitByReply,
  stripGoogleTranslation,
} from "./external";

// Shapes follow the Business Profile API v4 reviews.list and the App Store
// Connect customerReviews responses.
const googlePayload = {
  reviews: [
    {
      name: "accounts/111/locations/222/reviews/AbC-1_x",
      reviewId: "AbC-1_x",
      reviewer: { displayName: "Jane Doe", profilePhotoUrl: "https://lh3.googleusercontent.com/a/photo", isAnonymous: false },
      starRating: "FIVE",
      comment: "Great banners, ready the same day.",
      createTime: "2026-11-02T17:04:05.123Z",
      updateTime: "2026-11-03T10:00:00Z",
      reviewReply: { comment: "Thanks Jane!", updateTime: "2026-11-04T09:00:00Z" },
    },
    {
      name: "accounts/111/locations/222/reviews/zz9",
      reviewer: { displayName: "Hidden", profilePhotoUrl: "https://lh3.googleusercontent.com/a/x", isAnonymous: true },
      starRating: "THREE",
      createTime: "2026-10-01T00:00:00Z",
    },
    { name: "accounts/111/locations/222/reviews/bad", starRating: "STAR_RATING_UNSPECIFIED", comment: "no stars" },
    { starRating: "FOUR", comment: "no id" },
  ],
  nextPageToken: "next",
};

describe("Google reviews -> rows", () => {
  it("maps a review with a reply", () => {
    const [row] = googleReviewsToRows(googlePayload);
    expect(row).toEqual({
      source: "google",
      external_id: "accounts/111/locations/222/reviews/AbC-1_x",
      customer_name: "Jane Doe",
      rating: 5,
      review_text: "Great banners, ready the same day.",
      review_date: "2026-11-02",
      review_date_approximate: false,
      reviewer_photo_url: "https://lh3.googleusercontent.com/a/photo",
      reviewer_url: null,
      review_url: null,
      owner_response: "Thanks Jane!",
      owner_response_date: "2026-11-04",
    });
  });

  it("keeps anonymous reviewers anonymous and leaves stars-only text empty", () => {
    const rows = googleReviewsToRows(googlePayload);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ customer_name: "A Google user", reviewer_photo_url: null, rating: 3, review_text: "" });
    expect(rows[1]).not.toHaveProperty("owner_response");
  });

  it("skips reviews without stars or an id", () => {
    expect(googleReviewToRow({ name: "x", starRating: "STAR_RATING_UNSPECIFIED" })).toBeNull();
    expect(googleReviewToRow({ starRating: "FIVE" })).toBeNull();
    expect(googleReviewsToRows({})).toEqual([]);
    expect(googleReviewsToRows(null)).toEqual([]);
  });

  it("reads star words", () => {
    expect([googleStarRating("ONE"), googleStarRating("five"), googleStarRating("SIX"), googleStarRating(5)]).toEqual([1, 5, null, null]);
  });

  it("keeps the reviewer's own words when Google adds a translation", () => {
    expect(stripGoogleTranslation("(Translated by Google) Great work!\n\n(Original)\n¡Buen trabajo!")).toBe("¡Buen trabajo!");
    expect(stripGoogleTranslation("¡Buen trabajo!\n\n(Translated by Google)\nGreat work!")).toBe("¡Buen trabajo!");
    expect(stripGoogleTranslation("  Plain  ")).toBe("Plain");
  });

  it("drops unsafe photo URLs and clips long text", () => {
    const row = googleReviewToRow({
      name: "accounts/1/locations/2/reviews/3",
      starRating: "TWO",
      reviewer: { displayName: "x".repeat(300), profilePhotoUrl: "javascript:alert(1)" },
      comment: "y".repeat(6000),
    })!;
    expect(row.reviewer_photo_url).toBeNull();
    expect(row.customer_name).toHaveLength(120);
    expect(row.review_text).toHaveLength(5000);
  });
});

const applePayload = {
  data: [
    {
      type: "customerReviews",
      id: "00000029-1111-2222-3333-444455556666",
      attributes: { rating: 4, title: "Handy", body: "Ordering signs from my phone works well.", reviewerNickname: "signguy", createdDate: "2026-12-01T08:30:00-08:00", territory: "USA" },
      relationships: { response: { data: { type: "customerReviewResponses", id: "resp-1" } } },
    },
    {
      type: "customerReviews",
      id: "00000029-aaaa",
      attributes: { rating: 1, title: "", body: "Crashes", reviewerNickname: "", createdDate: "2026-12-05T00:00:00Z" },
      relationships: { response: { data: null } },
    },
    { type: "customerReviews", id: "bad-rating", attributes: { rating: 0, body: "?" } },
    { type: "apps", id: "123" },
  ],
  included: [{ type: "customerReviewResponses", id: "resp-1", attributes: { responseBody: "Thank you!", lastModifiedDate: "2026-12-02T12:00:00Z", state: "PUBLISHED" } }],
  links: { self: "https://api.appstoreconnect.apple.com/v1/apps/1234567890/customerReviews" },
};

describe("App Store reviews -> rows", () => {
  it("maps title, body, nickname and the developer response", () => {
    const [row] = appStoreReviewsToRows(applePayload, "1234567890");
    expect(row).toEqual({
      source: "apple",
      external_id: "00000029-1111-2222-3333-444455556666",
      customer_name: "signguy",
      rating: 4,
      review_text: "Handy\n\nOrdering signs from my phone works well.",
      review_date: "2026-12-01",
      review_date_approximate: false,
      reviewer_photo_url: null,
      reviewer_url: null,
      review_url: "https://apps.apple.com/app/id1234567890?see-all=reviews",
      owner_response: "Thank you!",
      owner_response_date: "2026-12-02",
    });
  });

  it("fills a missing nickname, skips bad ratings and other types", () => {
    const rows = appStoreReviewsToRows(applePayload);
    expect(rows.map((r) => r.external_id)).toEqual(["00000029-1111-2222-3333-444455556666", "00000029-aaaa"]);
    expect(rows[1]).toMatchObject({ customer_name: "An App Store user", review_text: "Crashes", review_url: null });
    expect(rows[1]).not.toHaveProperty("owner_response");
    expect(appStoreReviewsToRows({ data: "nope" })).toEqual([]);
    expect(appStoreReviewsToRows(undefined)).toEqual([]);
  });
});

describe("upsert helpers", () => {
  it("splits rows so a sync never wipes a reply saved here", () => {
    const rows = [...googleReviewsToRows(googlePayload), ...appStoreReviewsToRows(applePayload)];
    const { withReply, withoutReply } = splitByReply(rows);
    expect(withReply.map((r) => r.customer_name)).toEqual(["Jane Doe", "signguy"]);
    expect(withoutReply.every((r) => !("owner_response" in r))).toBe(true);
  });

  it("dedupes on source + external id, keeping the latest copy", () => {
    const rows = googleReviewsToRows(googlePayload);
    const again = { ...rows[0], rating: 4 };
    const out = dedupeRows([...rows, again]);
    expect(out).toHaveLength(2);
    expect(out.find((r) => r.external_id === rows[0].external_id)?.rating).toBe(4);
  });

  it("turns timestamps into days", () => {
    expect(isoDay("2026-01-31T23:30:00Z")).toBe("2026-01-31");
    expect(isoDay("nope")).toBeNull();
    expect(isoDay(undefined)).toBeNull();
  });
});
