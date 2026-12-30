import { describe, expect, it } from "vitest";

import { safeUrl, sortReviews, summarizeRatings, toPublicReview, validateReviewInput } from "./review-input";

const NOW = new Date("2026-12-29T18:00:00Z");

describe("validateReviewInput", () => {
  it("builds a create with defaults", () => {
    const r = validateReviewInput({ customer_name: "  Jane  ", rating: 5, published: true }, { partial: false, now: NOW });
    expect(r).toEqual({
      ok: true,
      values: {
        customer_name: "Jane",
        rating: 5,
        review_text: "",
        owner_response: null,
        reviewer_photo_url: null,
        reviewer_url: null,
        review_url: null,
        review_date: null,
        owner_response_date: null,
        review_date_approximate: false,
        is_local_guide: false,
        featured: false,
        status: "approved",
        reviewer_review_count: null,
        source: "google",
        product_id: null,
      },
    });
  });

  it("leaves new reviews unpublished unless asked", () => {
    const r = validateReviewInput({ customer_name: "Jane", rating: 4 }, { partial: false, now: NOW });
    expect(r.ok && r.values.status).toBe("unapproved");
  });

  it("writes only the keys sent on update", () => {
    expect(validateReviewInput({ featured: true }, { partial: true, now: NOW })).toEqual({ ok: true, values: { featured: true } });
    expect(validateReviewInput({ published: false }, { partial: true, now: NOW })).toEqual({ ok: true, values: { status: "unapproved" } });
  });

  it("requires a name and a 1–5 whole-number rating", () => {
    expect(validateReviewInput({ rating: 5 }, { partial: false, now: NOW })).toEqual({ ok: false, error: "Reviewer name is required." });
    for (const rating of [0, 6, 4.5, "five", null]) {
      expect(validateReviewInput({ customer_name: "A", rating }, { partial: false, now: NOW }).ok).toBe(false);
    }
    expect(validateReviewInput({ customer_name: "A", rating: "3" }, { partial: false, now: NOW })).toMatchObject({ ok: true, values: { rating: 3 } });
  });

  it("only accepts http(s) links", () => {
    expect(validateReviewInput({ review_url: "javascript:alert(1)" }, { partial: true, now: NOW })).toEqual({ ok: false, error: "Review link must start with http:// or https://." });
    expect(validateReviewInput({ reviewer_photo_url: "data:image/png;base64,xx" }, { partial: true, now: NOW }).ok).toBe(false);
    expect(validateReviewInput({ reviewer_url: "https://www.google.com/maps/contrib/1" }, { partial: true, now: NOW })).toEqual({
      ok: true,
      values: { reviewer_url: "https://www.google.com/maps/contrib/1" },
    });
    expect(validateReviewInput({ reviewer_url: "" }, { partial: true, now: NOW })).toEqual({ ok: true, values: { reviewer_url: null } });
  });

  it("checks lengths, dates, counts, source and product id", () => {
    expect(validateReviewInput({ customer_name: "x".repeat(121) }, { partial: true, now: NOW }).ok).toBe(false);
    expect(validateReviewInput({ review_text: "x".repeat(5001) }, { partial: true, now: NOW }).ok).toBe(false);
    expect(validateReviewInput({ review_date: "2026-02-30" }, { partial: true, now: NOW }).ok).toBe(false);
    expect(validateReviewInput({ review_date: "2027-06-01" }, { partial: true, now: NOW }).ok).toBe(false);
    expect(validateReviewInput({ review_date: "2026-10-29" }, { partial: true, now: NOW }).ok).toBe(true);
    expect(validateReviewInput({ reviewer_review_count: -1 }, { partial: true, now: NOW }).ok).toBe(false);
    expect(validateReviewInput({ source: "Google Maps" }, { partial: true, now: NOW }).ok).toBe(false);
    expect(validateReviewInput({ source: "Yelp" }, { partial: true, now: NOW })).toEqual({ ok: true, values: { source: "yelp" } });
    expect(validateReviewInput({ product_id: "abc" }, { partial: true, now: NOW }).ok).toBe(false);
    expect(validateReviewInput({ is_local_guide: "yes" }, { partial: true, now: NOW }).ok).toBe(false);
  });

  it("rejects non-object bodies", () => {
    expect(validateReviewInput(null, { partial: false }).ok).toBe(false);
    expect(validateReviewInput([1], { partial: true }).ok).toBe(false);
  });
});

describe("summarizeRatings", () => {
  it("averages real ratings to one decimal", () => {
    expect(summarizeRatings([5, 5, 4])).toEqual({ average: 4.7, count: 3 });
  });
  it("is null when there are no reviews", () => {
    expect(summarizeRatings([])).toBeNull();
    expect(summarizeRatings([0, 9])).toBeNull();
  });
});

describe("public shape", () => {
  it("drops unsafe links and internal fields", () => {
    const pub = toPublicReview({
      id: "1", customer_name: "Jane", reviewer_photo_url: "javascript:x", reviewer_url: null, review_url: "https://g.co/r",
      rating: 5, review_text: null, review_date: "2026-10-29", review_date_approximate: true, owner_response: "", owner_response_date: null,
      is_local_guide: true, reviewer_review_count: 4, source: null, status: "approved", featured: null, product_id: null, created_at: "2026-12-01T00:00:00Z",
    });
    expect(pub).toEqual({
      id: "1", reviewerName: "Jane", reviewerPhotoUrl: null, reviewerUrl: null, reviewUrl: "https://g.co/r", rating: 5, text: "",
      reviewDate: "2026-10-29", reviewDateApproximate: true, ownerResponse: null, ownerResponseDate: null, isLocalGuide: true,
      reviewerReviewCount: 4, source: "google", featured: false,
    });
    expect(safeUrl("ftp://x")).toBeNull();
  });

  it("sorts featured first, then newest", () => {
    const rows = [
      { id: "a", featured: false, review_date: "2026-12-01" },
      { id: "b", featured: true, review_date: "2025-01-01" },
      { id: "c", featured: false, review_date: null, created_at: "2026-12-20T00:00:00Z" },
    ];
    expect(sortReviews(rows).map((r) => r.id)).toEqual(["b", "c", "a"]);
  });
});
