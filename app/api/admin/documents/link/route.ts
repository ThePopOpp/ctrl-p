import { NextResponse } from "next/server";

import { DOCUMENTS_BUCKET, OPEN_LINK_SECONDS, SHARE_LINK_SECONDS } from "@/lib/admin/documents/documents";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { dbError, readJson, uuid } from "@/lib/admin/tools/server";

// A signed link to a document in the private bucket.
// POST { id, purpose: "open" | "download" | "share" } -> { url, expiresAt }
// open/download links last 10 minutes; share links 7 days (anyone with the
// link can read the file until then).

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  const id = uuid(body?.id);
  if (!id) return jsonError("Missing document id.");
  const purpose = body?.purpose === "share" ? "share" : body?.purpose === "download" ? "download" : "open";
  const db = verified.adminClient;

  const { data, error } = await db.from("admin_documents").select("name, storage_path").eq("id", id).maybeSingle();
  if (error) return dbError(error, "admin_documents");
  if (!data) return jsonError("That document no longer exists.", 404);

  const seconds = purpose === "share" ? SHARE_LINK_SECONDS : OPEN_LINK_SECONDS;
  const signed = await db.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUrl(data.storage_path as string, seconds, purpose === "download" ? { download: data.name as string } : undefined);
  if (signed.error || !signed.data) return jsonError(signed.error?.message || "Couldn't make a link.", 500);

  if (purpose === "share") {
    await db.from("activity_logs").insert({ actor_id: verified.actorId, action: "admin_document_shared", entity_type: "admin_document", entity_id: id, details: { expires_in_seconds: seconds } });
  }
  return NextResponse.json({ url: signed.data.signedUrl, expiresAt: new Date(Date.now() + seconds * 1000).toISOString() });
}
