import { describe, expect, it } from "vitest";

import { parseGoogleReview, parseReviewDate, readRating } from "./parse-google";

const NOW = new Date("2026-12-29T18:00:00Z");

describe("parseReviewDate", () => {
  it("reads Google's relative dates as approximate days", () => {
    expect(parseReviewDate("2 months ago", NOW)).toEqual({ date: "2026-10-29", approximate: true, text: "2 months ago" });
    expect(parseReviewDate("a year ago", NOW)).toMatchObject({ date: "2025-12-29", approximate: true });
    expect(parseReviewDate("a week ago", NOW)).toMatchObject({ date: "2026-12-22", approximate: true });
    expect(parseReviewDate("3 weeks ago", NOW)).toMatchObject({ date: "2026-12-08" });
    expect(parseReviewDate("5 days ago", NOW)).toMatchObject({ date: "2026-12-24", approximate: false });
    expect(parseReviewDate("an hour ago", NOW)).toMatchObject({ date: "2026-12-29", approximate: false });
    expect(parseReviewDate("yesterday", NOW)).toMatchObject({ date: "2026-12-28" });
  });

  it("allows Edited / NEW decorations", () => {
    expect(parseReviewDate("Edited 3 months ago", NOW)).toMatchObject({ date: "2026-09-29", text: "3 months ago" });
    expect(parseReviewDate("2 weeks ago NEW", NOW)).toMatchObject({ date: "2026-12-15" });
    expect(parseReviewDate("a month ago on Google", NOW)).toMatchObject({ date: "2026-11-29" });
  });

  it("clamps month math to the end of a short month", () => {
    expect(parseReviewDate("a month ago", new Date("2026-03-31T12:00:00Z"))).toMatchObject({ date: "2026-02-28" });
  });

  it("reads absolute dates", () => {
    expect(parseReviewDate("March 3, 2024", NOW)).toEqual({ date: "2024-03-03", approximate: false, text: "March 3, 2024" });
    expect(parseReviewDate("Mar 3 2024", NOW)).toMatchObject({ date: "2024-03-03" });
    expect(parseReviewDate("3 March 2024", NOW)).toMatchObject({ date: "2024-03-03" });
    expect(parseReviewDate("3/14/2024", NOW)).toMatchObject({ date: "2024-03-14" });
    expect(parseReviewDate("2024-03-14", NOW)).toMatchObject({ date: "2024-03-14" });
    expect(parseReviewDate("March 2024", NOW)).toMatchObject({ date: "2024-03-01", approximate: true });
  });

  it("rejects things that aren't dates", () => {
    expect(parseReviewDate("Great service", NOW)).toBeNull();
    expect(parseReviewDate("2/30/2024", NOW)).toBeNull();
    expect(parseReviewDate("May Chen", NOW)).toBeNull();
    expect(parseReviewDate("", NOW)).toBeNull();
  });
});

describe("readRating", () => {
  it("reads stars in the forms text copies carry", () => {
    expect(readRating("★★★★★")).toEqual({ rating: 5, rest: "" });
    expect(readRating("★★★★☆ 2 months ago")).toEqual({ rating: 4, rest: "2 months ago" });
    expect(readRating("5 stars")).toEqual({ rating: 5, rest: "" });
    expect(readRating("Rated 4.0 out of 5")).toEqual({ rating: 4, rest: "" });
    expect(readRating("3/5")).toEqual({ rating: 3, rest: "" });
  });

  it("ignores ordinary text and out-of-range numbers", () => {
    expect(readRating("Great work")).toBeNull();
    expect(readRating("10/10 would recommend")).toBeNull();
    expect(readRating("0 stars")).toBeNull();
  });
});

describe("parseGoogleReview", () => {
  it("reads a Google Maps review with a Local Guide line and an owner response", () => {
    const pasted = [
      "Jane Doe",
      "Local Guide · 45 reviews · 120 photos",
      "2 months ago",
      "NEW",
      "Great banners, ready the same day.",
      "",
      "Colors matched our logo exactly.",
      "Like",
      "Share",
      "Response from the owner 2 months ago",
      "Thanks Jane! See you next time.",
    ].join("\n");
    const r = parseGoogleReview(pasted, NOW);
    expect(r.reviewerName).toBe("Jane Doe");
    expect(r.isLocalGuide).toBe(true);
    expect(r.reviewerReviewCount).toBe(45);
    expect(r.reviewDate).toBe("2026-10-29");
    expect(r.reviewDateApproximate).toBe(true);
    expect(r.reviewText).toBe("Great banners, ready the same day.\n\nColors matched our logo exactly.");
    expect(r.ownerResponse).toBe("Thanks Jane! See you next time.");
    expect(r.ownerResponseDate).toBe("2026-10-29");
    expect(r.rating).toBeNull();
    expect(r.warnings.some((w) => w.includes("star rating"))).toBe(true);
  });

  it("reads a plain reviewer with stars on the date line", () => {
    const r = parseGoogleReview("Mike R.\n3 reviews\n★★★★☆ a week ago\nGood price, quick turnaround.", NOW);
    expect(r).toMatchObject({
      reviewerName: "Mike R.",
      isLocalGuide: false,
      reviewerReviewCount: 3,
      rating: 4,
      reviewDate: "2026-12-22",
      reviewText: "Good price, quick turnaround.",
      ownerResponse: null,
    });
  });

  it("reads the name and meta when they were copied onto one line", () => {
    const r = parseGoogleReview("Sam Lee Local Guide · 1,204 reviews\n5 stars\nMarch 3, 2024\nAwesome.", NOW);
    expect(r.reviewerName).toBe("Sam Lee");
    expect(r.reviewerReviewCount).toBe(1204);
    expect(r.isLocalGuide).toBe(true);
    expect(r.rating).toBe(5);
    expect(r.reviewDate).toBe("2024-03-03");
    expect(r.reviewDateApproximate).toBe(false);
    expect(r.reviewText).toBe("Awesome.");
  });

  it("reads a Business Profile style owner reply", () => {
    const r = parseGoogleReview("Ana Gómez\n1 review\n3 weeks ago\nLove my new sign!\nCtrl+P (Owner)\n2 weeks ago\nThank you Ana!", NOW);
    expect(r.reviewText).toBe("Love my new sign!");
    expect(r.ownerResponse).toBe("Thank you Ana!");
    expect(r.ownerResponseDate).toBe("2026-12-15");
  });

  it("takes a stars-only review (no text)", () => {
    const r = parseGoogleReview("Chris P\n5 stars\n4 months ago", NOW);
    expect(r.reviewerName).toBe("Chris P");
    expect(r.rating).toBe(5);
    expect(r.reviewText).toBe("");
    expect(r.reviewDate).toBe("2026-08-29");
  });

  it("picks up links pasted along with the review", () => {
    const r = parseGoogleReview(
      [
        "https://lh3.googleusercontent.com/a/ACg8ocK=s40-c",
        "Dana",
        "https://www.google.com/maps/contrib/1234567890/reviews",
        "2 days ago",
        "Fast and friendly.",
        "https://maps.app.goo.gl/AbCdEf",
      ].join("\n"),
      NOW,
    );
    expect(r.reviewerPhotoUrl).toBe("https://lh3.googleusercontent.com/a/ACg8ocK=s40-c");
    expect(r.reviewerUrl).toBe("https://www.google.com/maps/contrib/1234567890/reviews");
    expect(r.reviewUrl).toBe("https://maps.app.goo.gl/AbCdEf");
    expect(r.reviewerName).toBe("Dana");
    expect(r.reviewText).toBe("Fast and friendly.");
  });

  it("flags a review copied before it was expanded", () => {
    const r = parseGoogleReview("Pat\n2 months ago\nThey printed our menus and … More", NOW);
    expect(r.reviewText).toBe("They printed our menus and");
    expect(r.warnings.some((w) => w.includes("cut off"))).toBe(true);
  });

  it("keeps only the first review when several are pasted", () => {
    const r = parseGoogleReview("Ann\n2 reviews\na month ago\nGreat.\nBob\nLocal Guide · 9 reviews\n2 months ago\nAlso great.", NOW);
    expect(r.reviewerName).toBe("Ann");
    expect(r.reviewText).toBe("Great.");
    expect(r.warnings.some((w) => w.includes("more than one review"))).toBe(true);
  });

  it("does not treat a body that mentions local guides or star counts as header", () => {
    const r = parseGoogleReview("Lee\n2 months ago\nAs a local guide I visit a lot of shops.\n5 stars isn't enough!", NOW);
    expect(r.reviewText).toBe("As a local guide I visit a lot of shops.\n5 stars isn't enough!");
    expect(r.rating).toBeNull();
    expect(r.isLocalGuide).toBe(false);
  });

  it("returns warnings, not errors, for empty or odd input", () => {
    expect(parseGoogleReview("   \n  ", NOW).warnings).toEqual(["Nothing to read. Paste the review text from Google."]);
    const r = parseGoogleReview("just some words", NOW);
    expect(r.reviewerName).toBe("just some words");
    expect(r.reviewDate).toBeNull();
    expect(r.warnings.length).toBeGreaterThan(0);
  });
});
