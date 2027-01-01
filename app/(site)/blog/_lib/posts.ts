// Public blog data: posts written in /admin/blog, stored in `content_items`
// with content_type 'blog_post'. Server-only (imported by server components).
//
// What is live, following the admin's statuses and the table's own note
// ("published_at: future = scheduled, past = published date"):
//   published  live, unless its publish date is still in the future
//   scheduled  live once its publish date has passed
//   draft / archived  never (the admin's "Hide" sets draft)
//
// Published rows are read with the publishable key, so row level security
// ("public_read_published_content": status = 'published') applies. RLS hides
// scheduled rows from that key, so due scheduled posts, and author names from
// `users`, are read with the service role when it's configured, selecting
// only the public columns below.

import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { htmlToText } from "./sanitize";

export type BlogPost = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  /** Raw HTML from the admin. Sanitize before rendering (sanitizeHtml). */
  content: string;
  featuredImage: string | null;
  categories: string[];
  tags: string[];
  /** ISO date the post went (or goes) live. */
  publishedAt: string;
  author: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  readMinutes: number;
};

type Row = {
  id: string;
  author_id: string | null;
  title: string;
  slug: string | null;
  content: string | null;
  excerpt: string | null;
  featured_image_url: string | null;
  tags: string[] | null;
  categories: string[] | null;
  status: string;
  published_at: string | null;
  meta_title: string | null;
  meta_description: string | null;
  created_at: string | null;
};

const COLUMNS =
  "id,author_id,title,slug,content,excerpt,featured_image_url,tags,categories,status,published_at,meta_title,meta_description,created_at";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function client(key: string | undefined): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

const publicDb = () => client(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const serviceDb = () => client(process.env.SUPABASE_SERVICE_ROLE_KEY);

function isLive(row: Row, now: number) {
  if (!row.slug) return false;
  const at = row.published_at ? Date.parse(row.published_at) : NaN;
  if (row.status === "published") return Number.isNaN(at) || at <= now;
  if (row.status === "scheduled") return !Number.isNaN(at) && at <= now;
  return false;
}

/** Words per minute for the read-time estimate. */
const WPM = 225;

function toPost(row: Row, authors: Map<string, string>): BlogPost {
  const text = htmlToText(row.content ?? "");
  const words = text ? text.split(" ").length : 0;
  const excerpt = row.excerpt?.trim() || row.meta_description?.trim() || truncate(text, 180);
  return {
    id: row.id,
    slug: row.slug as string,
    title: row.title,
    excerpt,
    content: row.content ?? "",
    featuredImage: row.featured_image_url?.trim() || null,
    categories: (row.categories ?? []).map((c) => c.trim()).filter(Boolean),
    tags: (row.tags ?? []).map((t) => t.trim()).filter(Boolean),
    publishedAt: row.published_at ?? row.created_at ?? new Date(0).toISOString(),
    author: (row.author_id && authors.get(row.author_id)) || null,
    metaTitle: row.meta_title,
    metaDescription: row.meta_description,
    readMinutes: Math.max(1, Math.round(words / WPM)),
  };
}

function truncate(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 80 ? cut.lastIndexOf(" ") : max).trim()}…`;
}

async function authorNames(rows: Row[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((r) => r.author_id).filter((id): id is string => !!id && UUID.test(id)))];
  const names = new Map<string, string>();
  const db = ids.length ? serviceDb() : null;
  if (!db) return names;
  const { data } = await db.from("users").select("id,full_name").in("id", ids);
  for (const u of (data ?? []) as { id: string; full_name: string | null }[]) {
    if (u.full_name?.trim()) names.set(u.id, u.full_name.trim());
  }
  return names;
}

/** Rows that may be live: published (public key) plus scheduled (service role, if configured). */
async function fetchRows(slug?: string): Promise<Row[]> {
  const rows: Row[] = [];

  const pub = publicDb();
  if (pub) {
    let q = pub.from("content_items").select(COLUMNS).eq("content_type", "blog_post").eq("status", "published");
    if (slug) q = q.eq("slug", slug);
    const { data, error } = await q.order("published_at", { ascending: false, nullsFirst: false }).limit(slug ? 1 : 300);
    if (error) console.error("[blog] published posts:", error.message);
    rows.push(...((data ?? []) as Row[]));
  }

  const svc = serviceDb();
  if (svc) {
    let q = svc
      .from("content_items")
      .select(COLUMNS)
      .eq("content_type", "blog_post")
      .eq("status", "scheduled")
      .lte("published_at", new Date().toISOString());
    if (slug) q = q.eq("slug", slug);
    const { data, error } = await q.order("published_at", { ascending: false }).limit(slug ? 1 : 300);
    if (error) console.error("[blog] scheduled posts:", error.message);
    rows.push(...((data ?? []) as Row[]));
  }

  return rows;
}

/** Every live post, newest first. Empty when Supabase isn't configured or fails. */
export const listPosts = cache(async function listPosts(): Promise<BlogPost[]> {
  try {
    const now = Date.now();
    const rows = (await fetchRows()).filter((r) => isLive(r, now));
    const authors = await authorNames(rows);
    return rows
      .map((r) => toPost(r, authors))
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  } catch (e) {
    console.error("[blog] listPosts:", e);
    return [];
  }
});

/** One live post by slug, or null (unknown, draft, archived or not yet due). */
export const getPost = cache(async function getPost(slug: string): Promise<BlogPost | null> {
  if (!slug || slug.length > 200) return null;
  try {
    const now = Date.now();
    const row = (await fetchRows(slug)).find((r) => isLive(r, now));
    if (!row) return null;
    return toPost(row, await authorNames([row]));
  } catch (e) {
    console.error("[blog] getPost:", e);
    return null;
  }
});

export function formatPostDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Phoenix" });
}
