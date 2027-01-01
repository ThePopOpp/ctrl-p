import { describe, expect, it } from "vitest";

import { excerpt, HOW_TO_ARTICLES, isArticleStatus, searchArticles, slugify, uniqueSlug, withHowToArticles } from "@/lib/admin/knowledge/knowledge";
import { HOW_TO_SECTIONS } from "@/lib/site-search";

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

  it("has a built-in how-to article for every FAQ how-to answer", () => {
    expect(HOW_TO_ARTICLES.length).toBe(HOW_TO_SECTIONS.reduce((n, section) => n + section.items.length, 0));
    expect(new Set(HOW_TO_ARTICLES.map((article) => article.slug)).size).toBe(HOW_TO_ARTICLES.length);
    for (const article of HOW_TO_ARTICLES) {
      expect(article.status).toBe("published");
      expect(article.agent_visible).toBe(true);
      expect(article.body.length).toBeGreaterThan(40);
    }
  });

  it("answers how-to questions from the built-in articles", () => {
    const all = withHowToArticles(articles.map((article) => ({ ...article, slug: slugify(article.title) })));
    const top = (query: string) => searchArticles(all, query, 3)[0]?.title;
    expect(top("cutouts for windows")).toBe("How do I keep windows and doors clear in Wall Studio?");
    expect(top("full front print")).toBe("What is a Full front or Full back print?");
    expect(top("frame vision art chart")).toBe("Can I get my Vision Art Chart framed?");
    expect(top("paint color slats")).toBe("How do I choose a paint color for color-match slats?");
    expect(top("shirt print locations")).toBe("Where on a shirt can you print?");
    expect(searchArticles(all, "banner rush")[0].title).toBe("Banner grommets and hems");
  });

  it("lets a stored article replace a built-in one with the same slug", () => {
    const own = { ...HOW_TO_ARTICLES[0], id: "00000000-0000-0000-0000-000000000001", body: "Our own answer." };
    const merged = withHowToArticles([own]);
    expect(merged.filter((article) => article.slug === own.slug)).toEqual([own]);
    expect(merged.length).toBe(HOW_TO_ARTICLES.length);
  });

  it("makes excerpts and checks statuses", () => {
    expect(excerpt("# Heading\n\n**Bold** text", 100)).toBe("Heading Bold text");
    expect(excerpt("word ".repeat(100), 20).length).toBeLessThanOrEqual(20);
    expect(isArticleStatus("published")).toBe(true);
    expect(isArticleStatus("live")).toBe(false);
  });
});
