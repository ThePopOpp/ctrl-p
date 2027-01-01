import { describe, expect, it } from "vitest";

import { fetchAppStoreReviews, fetchGoogleReviews, findGoogleLocation, replyOnAppStore, replyOnGoogle } from "./sync";

type Call = { url: string; init?: RequestInit };

/** A fetch that answers from a list of [url prefix, status, body]. */
function fakeFetch(routes: [string, number, unknown][]) {
  const calls: Call[] = [];
  const impl = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const hit = routes.find(([prefix]) => url.startsWith(prefix));
    if (!hit) return new Response(JSON.stringify({ error: { message: "not found" } }), { status: 404 });
    return new Response(JSON.stringify(hit[2]), { status: hit[1] });
  };
  return { impl, calls };
}

const review = (id: string, stars = "FIVE") => ({ name: `accounts/1/locations/2/reviews/${id}`, starRating: stars, reviewer: { displayName: id }, createTime: "2026-12-01T00:00:00Z" });

describe("Google Business Profile", () => {
  it("follows page tokens and maps every page", async () => {
    const { impl, calls } = fakeFetch([
      ["https://mybusiness.googleapis.com/v4/accounts/1/locations/2/reviews?pageSize=50&orderBy=updateTime+desc&pageToken=p2", 200, { reviews: [review("c")] }],
      ["https://mybusiness.googleapis.com/v4/accounts/1/locations/2/reviews", 200, { reviews: [review("a"), review("b", "TWO")], nextPageToken: "p2" }],
    ]);
    const rows = await fetchGoogleReviews("tok", "accounts/1/locations/2", impl);
    expect(rows.map((r) => [r.customer_name, r.rating])).toEqual([["a", 5], ["b", 2], ["c", 5]]);
    expect(calls).toHaveLength(2);
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("refuses a malformed location and reports Google's error", async () => {
    await expect(fetchGoogleReviews("tok", "locations/2", fakeFetch([]).impl)).rejects.toThrow(/accounts\/123\/locations\/456/);
    const { impl } = fakeFetch([["https://mybusiness.googleapis.com/", 403, { error: { message: "The caller does not have permission", status: "PERMISSION_DENIED" } }]]);
    await expect(fetchGoogleReviews("tok", "accounts/1/locations/2", impl)).rejects.toThrow(/does not have permission/);
  });

  it("picks the only location, and asks when there are several", async () => {
    const one = fakeFetch([
      ["https://mybusinessaccountmanagement.googleapis.com/v1/accounts", 200, { accounts: [{ name: "accounts/1" }] }],
      ["https://mybusinessbusinessinformation.googleapis.com/v1/accounts/1/locations", 200, { locations: [{ name: "locations/2", title: "Ctrl+P" }] }],
    ]);
    expect(await findGoogleLocation("tok", one.impl)).toEqual({ location: "accounts/1/locations/2" });

    const many = fakeFetch([
      ["https://mybusinessaccountmanagement.googleapis.com/v1/accounts", 200, { accounts: [{ name: "accounts/1" }] }],
      ["https://mybusinessbusinessinformation.googleapis.com/v1/accounts/1/locations", 200, { locations: [{ name: "locations/2" }, { name: "locations/3" }] }],
    ]);
    const result = await findGoogleLocation("tok", many.impl);
    expect(result.location).toBeNull();
    expect(result.error).toMatch(/2 locations/);

    const none = fakeFetch([["https://mybusinessaccountmanagement.googleapis.com/v1/accounts", 200, { accounts: [] }]]);
    expect((await findGoogleLocation("tok", none.impl)).error).toMatch(/doesn't manage/);
  });

  it("puts a reply on the review's own name", async () => {
    const { impl, calls } = fakeFetch([["https://mybusiness.googleapis.com/v4/accounts/1/locations/2/reviews/abc/reply", 200, { comment: "Thanks!" }]]);
    await replyOnGoogle("tok", "accounts/1/locations/2/reviews/abc", "Thanks!", impl);
    expect(calls[0].init?.method).toBe("PUT");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ comment: "Thanks!" });
    await expect(replyOnGoogle("tok", "../../evil", "x", impl)).rejects.toThrow(/usable id/);
  });
});

describe("App Store Connect", () => {
  const page = (ids: string[], next?: string) => ({
    data: ids.map((id) => ({ type: "customerReviews", id, attributes: { rating: 5, body: id, reviewerNickname: id, createdDate: "2026-12-01T00:00:00Z" } })),
    links: next ? { next } : {},
  });

  it("follows links.next on Apple's host only", async () => {
    const { impl, calls } = fakeFetch([
      ["https://api.appstoreconnect.apple.com/v1/apps/1234567890/customerReviews?cursor=2", 200, page(["c"], "https://evil.example/next")],
      ["https://api.appstoreconnect.apple.com/v1/apps/1234567890/customerReviews", 200, page(["a", "b"], "https://api.appstoreconnect.apple.com/v1/apps/1234567890/customerReviews?cursor=2")],
    ]);
    const rows = await fetchAppStoreReviews("jwt", "1234567890", impl);
    expect(rows.map((r) => r.external_id)).toEqual(["a", "b", "c"]);
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain("include=response");
  });

  it("checks the app id and reports Apple's error", async () => {
    await expect(fetchAppStoreReviews("jwt", "abc", fakeFetch([]).impl)).rejects.toThrow(/numeric Apple ID/);
    const { impl } = fakeFetch([["https://api.appstoreconnect.apple.com/", 401, { errors: [{ title: "Authentication credentials are missing or invalid." }] }]]);
    await expect(fetchAppStoreReviews("jwt", "1234567890", impl)).rejects.toThrow(/credentials/);
  });

  it("posts a developer response linked to the review", async () => {
    const { impl, calls } = fakeFetch([["https://api.appstoreconnect.apple.com/v1/customerReviewResponses", 201, {}]]);
    await replyOnAppStore("jwt", "00000029-aaaa", "Thanks for the note!", impl);
    const sent = JSON.parse(String(calls[0].init?.body));
    expect(sent.data.attributes.responseBody).toBe("Thanks for the note!");
    expect(sent.data.relationships.review.data).toEqual({ type: "customerReviews", id: "00000029-aaaa" });
  });
});
