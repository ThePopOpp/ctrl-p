import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";

// Customer artwork uploads from the product page (components/shop/configurator).
//
// Signed-in customers only (guests choose "I'll upload after purchase"). Files
// go to the PRIVATE customer-artwork bucket (migration
// 20261229000002_customer_artwork_bucket.sql) — the public "artwork" bucket
// only takes web images and would expose customer files.
//
// Big print files never pass through this server:
//   1. POST { action: "sign", filename, size }      → a signed upload URL for <uid>/<file>
//   2. browser uploads with storage.uploadToSignedUrl(path, token, file)
//   3. POST { action: "complete", path, filename, size, mime } → the artwork_files row
// DELETE ?id=… removes a file the customer replaced (only while it isn't on an order).

export const runtime = "nodejs";

// Not exported: Next.js route files may only export handlers and route config.
const CUSTOMER_ARTWORK_BUCKET = "customer-artwork";
const MAX_BYTES = 250 * 1024 * 1024;
const ACCEPTED = /\.(pdf|ai|eps|png|jpe?g|tiff?)$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeFilename(value: string) {
  return String(value || "artwork").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120) || "artwork";
}

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf", ai: "application/postscript", eps: "application/postscript",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", tif: "image/tiff", tiff: "image/tiff",
};
const mimeFor = (name: string, given: unknown) => {
  const g = typeof given === "string" ? given.split(";")[0].trim().toLowerCase() : "";
  if (g && g !== "application/octet-stream") return g.slice(0, 100);
  return MIME_BY_EXT[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
};

async function verifyCustomer(request: Request): Promise<{ error: NextResponse } | { userId: string; db: SupabaseClient }> {
  const config = getServerSupabaseConfig();
  if (config.error) return { error: config.error };
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return { error: jsonError("Please sign in to upload artwork.", 401) };

  const auth = await createClient(config.supabaseUrl, config.publishableKey, { auth: { autoRefreshToken: false, persistSession: false } })
    .auth.getUser(token)
    .catch(() => null);
  const userId = auth?.data.user?.id;
  if (!userId) return { error: jsonError("Your session has expired. Please sign in again.", 401) };

  const db = createClient(config.supabaseUrl, config.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const profile = await db.from("users").select("id, status, deleted_at").eq("id", userId).maybeSingle();
  if (!profile.data) return { error: jsonError("Customer profile not found.", 404) };
  if (profile.data.deleted_at || !["active", "pending"].includes(String(profile.data.status ?? ""))) {
    return { error: jsonError("Your account is not active.", 403) };
  }
  return { userId, db };
}

export async function POST(request: Request) {
  const verified = await verifyCustomer(request);
  if ("error" in verified) return verified.error;
  const { userId, db } = verified;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError("Invalid request.");
  const filename = String(body.filename || "").slice(0, 200);
  const size = Number(body.size);
  if (!filename || !ACCEPTED.test(filename)) return jsonError("Accepted files: PDF, AI, EPS, PNG, JPG, TIF.");
  if (!Number.isFinite(size) || size <= 0) return jsonError("The file is empty.");
  if (size > MAX_BYTES) return jsonError("That file is over 250 MB. Choose \"upload after purchase\" and we'll send you a link for large files.");

  const storage = db.storage.from(CUSTOMER_ARTWORK_BUCKET);

  if (body.action === "sign") {
    const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeFilename(filename)}`;
    const signed = await storage.createSignedUploadUrl(path);
    if (signed.error || !signed.data) {
      return jsonError("Artwork uploads aren't available right now. Choose \"upload after purchase\" and we'll collect your files after you order.", 503);
    }
    return NextResponse.json({ bucket: CUSTOMER_ARTWORK_BUCKET, path: signed.data.path, token: signed.data.token });
  }

  if (body.action === "complete") {
    const path = String(body.path || "");
    if (!path.startsWith(`${userId}/`) || path.includes("..")) return jsonError("Invalid upload.", 400);
    const dir = path.slice(0, path.lastIndexOf("/"));
    const name = path.slice(path.lastIndexOf("/") + 1);
    const listed = await storage.list(dir, { search: name, limit: 5 });
    const object = listed.data?.find((o) => o.name === name);
    if (listed.error || !object) return jsonError("We didn't receive that file. Please try uploading again.", 400);

    const recordedSize = Number((object.metadata as { size?: number } | null)?.size) || size;
    const insert = await db
      .from("artwork_files")
      .insert({
        user_id: userId,
        uploaded_by: userId,
        storage_path: path,
        bucket: CUSTOMER_ARTWORK_BUCKET,
        filename: filename,
        mime_type: mimeFor(filename, body.mime),
        file_size_bytes: recordedSize,
      })
      .select("id, filename, mime_type, file_size_bytes, created_at")
      .single();
    if (insert.error) {
      await storage.remove([path]).catch(() => null);
      return jsonError("We couldn't save your file. Please try again.", 400);
    }
    return NextResponse.json({ artwork_file: insert.data });
  }

  return jsonError("Unknown action.");
}

export async function DELETE(request: Request) {
  const verified = await verifyCustomer(request);
  if ("error" in verified) return verified.error;
  const { userId, db } = verified;

  const id = new URL(request.url).searchParams.get("id") || "";
  if (!UUID_RE.test(id)) return jsonError("Invalid file.");
  const row = await db.from("artwork_files").select("id, storage_path, bucket, order_id").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!row.data) return jsonError("File not found.", 404);
  // Files on an order belong to the order now.
  if (row.data.order_id || row.data.bucket !== CUSTOMER_ARTWORK_BUCKET) return NextResponse.json({ ok: true, kept: true });

  await db.storage.from(CUSTOMER_ARTWORK_BUCKET).remove([row.data.storage_path]).catch(() => null);
  await db.from("artwork_files").delete().eq("id", id).eq("user_id", userId).is("order_id", null);
  return NextResponse.json({ ok: true });
}
