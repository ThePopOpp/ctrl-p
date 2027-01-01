import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { isArticleStatus, searchArticles, slugify, uniqueSlug, withHowToArticles, type KnowledgeArticle } from "@/lib/admin/knowledge/knowledge";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { dbError, pickPatch, readJson, str, strList, uuid } from "@/lib/admin/tools/server";

// Admin -> Knowledge (admin_knowledge_articles): the shop's answers for staff
// and the admin agent.
// GET                    every article (?q= ranks published, agent-visible articles for a question)
// POST                   { title, category?, body?, tags?, status?, agent_visible? }
// PATCH ?id=             updates any of those
// DELETE ?id=            deletes an article

export const dynamic = "force-dynamic";

const TABLE = "admin_knowledge_articles";
const COLUMNS = "id, title, slug, category, body, tags, status, agent_visible, created_by, updated_by, created_at, updated_at";

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const q = new URL(request.url).searchParams.get("q");

  const { data, error } = await verified.adminClient.from(TABLE).select(COLUMNS).order("category").order("title").limit(2000);
  if (error) return dbError(error, TABLE);
  const articles = (data ?? []) as KnowledgeArticle[];
  if (q) {
    // Built-in FAQ how-to articles are searched too (staff copies with the same slug win).
    const visible = articles.filter((article) => article.status === "published" && article.agent_visible);
    return NextResponse.json({ articles: searchArticles(withHowToArticles(visible), q, 10) });
  }
  return NextResponse.json({ articles });
}

async function freeSlug(db: SupabaseClient, title: string, exceptId?: string) {
  const base = slugify(title);
  const { data } = await db.from(TABLE).select("id, slug").like("slug", `${base}%`).limit(1000);
  return uniqueSlug(base, (data ?? []).filter((row) => row.id !== exceptId).map((row) => row.slug as string));
}

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  if (!body) return jsonError("Invalid request.");
  const title = str(body.title, 200);
  if (!title) return jsonError("Give the article a title.");

  const { data, error } = await verified.adminClient
    .from(TABLE)
    .insert({
      title,
      slug: await freeSlug(verified.adminClient, title),
      category: str(body.category, 80) ?? "General",
      body: typeof body.body === "string" ? body.body.slice(0, 100_000) : "",
      tags: strList(body.tags),
      status: isArticleStatus(body.status) ? body.status : "draft",
      agent_visible: body.agent_visible !== false,
      created_by: verified.actorId,
      updated_by: verified.actorId,
    })
    .select(COLUMNS)
    .single();
  if (error) return dbError(error, TABLE);
  return NextResponse.json({ article: data });
}

export async function PATCH(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const id = uuid(new URL(request.url).searchParams.get("id"));
  const body = await readJson(request);
  if (!id || !body) return jsonError("Missing article or changes.");

  const patch = pickPatch(body, {
    title: (value) => str(value, 200),
    category: (value) => str(value, 80) ?? "General",
    body: (value) => (typeof value === "string" ? value.slice(0, 100_000) : ""),
    tags: (value) => strList(value),
    status: (value) => (isArticleStatus(value) ? value : "draft"),
    agent_visible: (value) => value !== false,
  });
  if ("title" in patch && !patch.title) return jsonError("An article needs a title.");
  if (!Object.keys(patch).length) return jsonError("Nothing to change.");
  if (typeof patch.title === "string") patch.slug = await freeSlug(verified.adminClient, patch.title, id);
  patch.updated_by = verified.actorId;

  const { data, error } = await verified.adminClient.from(TABLE).update(patch).eq("id", id).select(COLUMNS).maybeSingle();
  if (error) return dbError(error, TABLE);
  if (!data) return jsonError("That article no longer exists.", 404);
  return NextResponse.json({ article: data });
}

export async function DELETE(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const id = uuid(new URL(request.url).searchParams.get("id"));
  if (!id) return jsonError("Missing article id.");
  const { error } = await verified.adminClient.from(TABLE).delete().eq("id", id);
  if (error) return dbError(error, TABLE);
  return NextResponse.json({ ok: true });
}
