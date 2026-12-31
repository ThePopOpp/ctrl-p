import { describe, expect, it } from "vitest";

import { excerpt, isArticleStatus, searchArticles, slugify, uniqueSlug } from "@/lib/admin/knowledge/knowledge";

const articles = [
  { title: "Banner grommets and hems", category: "Products & pricing", tags: ["banners", "finishing"], body: "Every vinyl banner gets hems and grommets every 2 feet." },
  { title: "Turnaround times", category: "Production", tags: ["rush"], body: "Standard is 3 business days. Rush banner orders ship next day." },
  { title: "Refund policy", category: "Policies", tags: [], body: "Custom printed items are not refundable once proofed." },
];

describe("knowledge", () => {
  it("slugifies titles", () => {
    expect(slugify("Banner grommets & hems")).toBe("banner-grommets-and-hems");
    expect(slugify("  Café menus: 11x17!  ")).toBe("cafe-menus-11x17");
    expect(slugify("!!!")).toBe("article");
    expect(slugify("a".repeat(120)).length).toBe(80);
  });

  it("finds a free slug", () => {
    expect(uniqueSlug("faq", [])).toBe("faq");
    expect(uniqueSlug("faq", ["faq", "faq-2"])).toBe("faq-3");
  });

  it("ranks title hits above body hits", () => {
    const results = searchArticles(articles, "banner rush");
    expect(results.map((article) => article.title)).toEqual(["Banner grommets and hems", "Turnaround times"]);
    expect(searchArticles(articles, "refund")[0].title).toBe("Refund policy");
    expect(searchArticles(articles, "zebra")).toEqual([]);
    expect(searchArticles(articles, "")).toEqual([]);
  });

  it("makes excerpts and checks statuses", () => {
    expect(excerpt("# Heading\n\n**Bold** text", 100)).toBe("Heading Bold text");
    expect(excerpt("word ".repeat(100), 20).length).toBeLessThanOrEqual(20);
    expect(isArticleStatus("published")).toBe(true);
    expect(isArticleStatus("live")).toBe(false);
  });
});
