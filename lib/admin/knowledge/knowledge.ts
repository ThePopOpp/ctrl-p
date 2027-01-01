// Knowledge base: the shop's answers in one place (pricing rules, turnaround,
// file setup, shipping, policies, how-tos), for staff and for the admin
// agent. Table: admin_knowledge_articles (20261231000004_admin_tools.sql).
// Published articles marked agent_visible are the ones an agent may read.
// Built-in how-to articles (HOW_TO_ARTICLES, from the FAQ) join them when
// answering a question.

import { HOW_TO_SECTIONS } from "@/lib/site-search";

export const KNOWLEDGE_CATEGORIES = [
  "Products & pricing",
  "Production",
  "Artwork & files",
  "Shipping & pickup",
  "Policies",
  "Customer service",
  "Internal how-to",
  "General",
] as const;

export const ARTICLE_STATUSES = [
  { id: "draft", label: "Draft" },
  { id: "published", label: "Published" },
  { id: "archived", label: "Archived" },
] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number]["id"];
export const isArticleStatus = (value: unknown): value is ArticleStatus => ARTICLE_STATUSES.some((status) => status.id === value);

export type KnowledgeArticle = {
  id: string;
  title: string;
  slug: string;
  category: string;
  body: string;
  tags: string[];
  status: ArticleStatus;
  agent_visible: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

/** A URL-safe slug from a title ("Banner grommets & hems" -> "banner-grommets-and-hems"). */
export function slugify(title: string) {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return slug || "article";
}

/** `base`, or base-2, base-3... the first not in `taken`. */
export function uniqueSlug(base: string, taken: Iterable<string>) {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${base}-${index}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 1);

/**
 * Ranks articles for a question: title hits count most, then tags and
 * category, then the body. Returns matches only, best first.
 */
export function searchArticles<T extends Pick<KnowledgeArticle, "title" | "body" | "tags" | "category">>(articles: T[], query: string, limit = 10): T[] {
  const terms = Array.from(new Set(words(query)));
  if (!terms.length) return [];
  const scored = articles.map((article) => {
    const title = words(article.title);
    const tags = article.tags.flatMap(words);
    const category = words(article.category);
    const body = words(article.body);
    let score = 0;
    for (const term of terms) {
      if (title.some((word) => word.startsWith(term))) score += 5;
      if (tags.some((word) => word.startsWith(term))) score += 3;
      if (category.includes(term)) score += 2;
      const bodyHits = body.filter((word) => word.startsWith(term)).length;
      score += Math.min(bodyHits, 5);
    }
    return { article, score };
  });
  return scored.filter((item) => item.score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map((item) => item.article);
}

/** Which knowledge category each how-to section (lib/site-search HOW_TO_SECTIONS) files under. */
const HOW_TO_CATEGORY: Record<string, (typeof KNOWLEDGE_CATEGORIES)[number]> = {
  "design-tools": "Customer service",
  apparel: "Products & pricing",
  "vision-art-chart": "Products & pricing",
};

/** Extra search words per how-to section, so short questions still find them. */
const HOW_TO_TAGS: Record<string, string[]> = {
  "design-tools": ["how-to", "wall studio", "online designer", "tour", "cutouts", "slats", "paint"],
  apparel: ["how-to", "t-shirts", "tees", "apparel", "print locations", "full front", "full back"],
  "vision-art-chart": ["how-to", "vision art chart", "eye chart", "framing", "materials", "sizes"],
};

/**
 * Built-in how-to articles: the FAQ's design tool, apparel and Vision Art
 * Chart answers (lib/site-search HOW_TO_SECTIONS), one article per question.
 * Not stored in admin_knowledge_articles; see withHowToArticles.
 */
export const HOW_TO_ARTICLES: KnowledgeArticle[] = HOW_TO_SECTIONS.flatMap((section) =>
  section.items.map((item) => ({
    id: `how-to:${slugify(item.q)}`,
    title: item.q,
    slug: slugify(item.q),
    category: HOW_TO_CATEGORY[section.id] ?? "General",
    body: item.a,
    tags: HOW_TO_TAGS[section.id] ?? ["how-to"],
    status: "published" as const,
    agent_visible: true,
    created_by: null,
    updated_by: null,
    created_at: "2027-01-01T00:00:00.000Z",
    updated_at: "2027-01-01T00:00:00.000Z",
  })),
);

/**
 * `articles` plus the built-in how-to articles, for answering questions.
 * A stored article with the same slug (staff wrote their own) wins.
 */
export function withHowToArticles<T extends Pick<KnowledgeArticle, "slug">>(articles: T[]): Array<T | KnowledgeArticle> {
  const taken = new Set(articles.map((article) => article.slug));
  return [...articles, ...HOW_TO_ARTICLES.filter((article) => !taken.has(article.slug))];
}

/** The first lines of an article as a plain-text excerpt. */
export function excerpt(body: string, length = 160) {
  const text = body.replace(/[#*_>`[\]]/g, "").replace(/\s+/g, " ").trim();
  return text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text;
}
