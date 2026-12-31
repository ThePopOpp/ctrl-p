import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { FOLDER_PLACEHOLDER, MAX_MEDIA_BYTES, READ_ONLY_BUCKETS, folderName, isReadOnlyBucket, isSafePath, joinPath, mediaFilename, normalizePrefix, type MediaEntry } from "@/lib/admin/media/media";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { readJson } from "@/lib/admin/tools/server";

// Admin -> Media library: a browser over Supabase Storage.
// GET                          buckets (id, public, read-only note)
// GET ?bucket=&prefix=         folders and files at that level (public URLs for public buckets)
// POST { action: "sign", bucket, prefix, filename, size }  -> { bucket, path, token } for a direct upload
// POST { action: "link", bucket, path }                    -> a 1-hour signed URL (private buckets)
// POST { action: "folder", bucket, prefix, name }          -> creates an empty folder
// DELETE { bucket, paths: [...] }                          -> removes files (not in read-only buckets)

export const dynamic = "force-dynamic";

type Bucket = { id: string; name: string; public: boolean };

async function loadBuckets(db: SupabaseClient) {
  const { data, error } = await db.storage.listBuckets();
  if (error) throw new Error(error.message);
  return (data ?? []).map((bucket) => ({ id: bucket.id, name: bucket.name, public: bucket.public })) as Bucket[];
}

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const db = verified.adminClient;
  const url = new URL(request.url);

  let buckets: Bucket[];
  try {
    buckets = await loadBuckets(db);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Couldn't list storage buckets.", 500);
  }
  const bucketId = url.searchParams.get("bucket");
  if (!bucketId) {
    return NextResponse.json({ buckets: buckets.map((bucket) => ({ ...bucket, readOnly: isReadOnlyBucket(bucket.id), note: READ_ONLY_BUCKETS[bucket.id] ?? null })) });
  }
  const bucket = buckets.find((item) => item.id === bucketId);
  if (!bucket) return jsonError("That bucket doesn't exist.", 404);
  const prefix = normalizePrefix(url.searchParams.get("prefix"));
  if (prefix === null) return jsonError("Invalid folder.");

  const storage = db.storage.from(bucket.id);
  const { data, error } = await storage.list(prefix || undefined, { limit: 1000, sortBy: { column: "name", order: "asc" } });
  if (error) return jsonError(error.message, 500);

  const entries: MediaEntry[] = [];
  for (const item of data ?? []) {
    if (item.name === FOLDER_PLACEHOLDER) continue;
    const path = joinPath(prefix, item.name);
    // Folders come back without an id.
    if (!item.id) {
      entries.push({ kind: "folder", name: item.name, path, size: null, mime: null, updated_at: null, url: null });
      continue;
    }
    const meta = (item.metadata ?? {}) as { size?: number; mimetype?: string };
    entries.push({
      kind: "file",
      name: item.name,
      path,
      size: typeof meta.size === "number" ? meta.size : null,
      mime: meta.mimetype ?? null,
      updated_at: item.updated_at ?? item.created_at ?? null,
      url: bucket.public ? storage.getPublicUrl(path).data.publicUrl : null,
    });
  }

  // Private buckets: short-lived thumbnails/links for the listed files.
  if (!bucket.public) {
    const files = entries.filter((entry) => entry.kind === "file").slice(0, 200);
    if (files.length) {
      const signed = await storage.createSignedUrls(files.map((file) => file.path), 3600);
      const byPath = new Map((signed.data ?? []).map((row) => [row.path, row.signedUrl]));
      for (const file of files) file.url = byPath.get(file.path) ?? null;
    }
  }

  return NextResponse.json({ bucket: { ...bucket, readOnly: isReadOnlyBucket(bucket.id), note: READ_ONLY_BUCKETS[bucket.id] ?? null }, prefix, entries, truncated: (data ?? []).length >= 1000 });
}

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  if (!body) return jsonError("Invalid request.");
  const db = verified.adminClient;
  const bucketId = typeof body.bucket === "string" ? body.bucket : "";
  let buckets: Bucket[];
  try {
    buckets = await loadBuckets(db);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Couldn't list storage buckets.", 500);
  }
  const bucket = buckets.find((item) => item.id === bucketId);
  if (!bucket) return jsonError("That bucket doesn't exist.", 404);
  const storage = db.storage.from(bucket.id);

  if (body.action === "link") {
    const path = typeof body.path === "string" ? body.path : "";
    if (!isSafePath(path)) return jsonError("Invalid file.");
    if (bucket.public) return NextResponse.json({ url: storage.getPublicUrl(path).data.publicUrl, public: true });
    const signed = await storage.createSignedUrl(path, 3600);
    if (signed.error || !signed.data) return jsonError(signed.error?.message || "Couldn't make a link.", 500);
    return NextResponse.json({ url: signed.data.signedUrl, public: false, expiresInSeconds: 3600 });
  }

  if (isReadOnlyBucket(bucket.id)) return jsonError(`${bucket.id} is read-only here. ${READ_ONLY_BUCKETS[bucket.id]}`, 403);
  const prefix = normalizePrefix(typeof body.prefix === "string" ? body.prefix : "");
  if (prefix === null) return jsonError("Invalid folder.");

  if (body.action === "sign") {
    const filename = typeof body.filename === "string" ? mediaFilename(body.filename) : "";
    const size = Number(body.size);
    if (!filename) return jsonError("Missing file name.");
    if (!Number.isFinite(size) || size <= 0) return jsonError("That file is empty.");
    if (size > MAX_MEDIA_BYTES) return jsonError("Media files can be up to 50 MB.");
    // Never overwrite: add a short suffix when the name is taken.
    const existing = await storage.list(prefix || undefined, { search: filename.replace(/\.[^.]+$/, ""), limit: 100 });
    const taken = new Set((existing.data ?? []).map((item) => item.name));
    let name = filename;
    if (taken.has(name)) {
      const dot = filename.lastIndexOf(".");
      const stem = dot > 0 ? filename.slice(0, dot) : filename;
      const ext = dot > 0 ? filename.slice(dot) : "";
      name = `${stem}-${Date.now().toString(36)}${ext}`;
    }
    const path = joinPath(prefix, name);
    const signed = await storage.createSignedUploadUrl(path);
    if (signed.error || !signed.data) return jsonError(signed.error?.message || "Couldn't start the upload.", 500);
    return NextResponse.json({ bucket: bucket.id, path: signed.data.path, token: signed.data.token });
  }

  if (body.action === "folder") {
    const name = folderName(typeof body.name === "string" ? body.name : "");
    if (!name) return jsonError("Give the folder a name (letters, numbers, dashes).");
    const path = joinPath(joinPath(prefix, name), FOLDER_PLACEHOLDER);
    const { error } = await storage.upload(path, new Blob([""], { type: "text/plain" }), { upsert: true, contentType: "text/plain" });
    if (error) return jsonError(error.message, 500);
    return NextResponse.json({ ok: true, prefix: joinPath(prefix, name) });
  }

  return jsonError("Unknown action.");
}

export async function DELETE(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  const bucketId = typeof body?.bucket === "string" ? body.bucket : "";
  const paths = (Array.isArray(body?.paths) ? body!.paths : []).filter((path: unknown): path is string => typeof path === "string" && isSafePath(path)).slice(0, 200);
  if (!bucketId || !paths.length) return jsonError("Pick at least one file.");
  if (isReadOnlyBucket(bucketId)) return jsonError(`${bucketId} is read-only here. ${READ_ONLY_BUCKETS[bucketId]}`, 403);

  const { data, error } = await verified.adminClient.storage.from(bucketId).remove(paths);
  if (error) return jsonError(error.message, 500);
  await verified.adminClient.from("activity_logs").insert({ actor_id: verified.actorId, action: "media_deleted", entity_type: "storage_object", entity_id: null, details: { bucket: bucketId, paths } });
  return NextResponse.json({ ok: true, deleted: data?.length ?? 0 });
}
