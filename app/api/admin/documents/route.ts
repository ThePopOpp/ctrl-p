import { NextResponse } from "next/server";

import { DOCUMENTS_BUCKET, MAX_DOCUMENT_BYTES, documentPath, isDocumentCategory, isDocumentPath, safeFilename } from "@/lib/admin/documents/documents";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { dbError, isMissingTable, needsMigration, pickPatch, readJson, str, strList, uuid } from "@/lib/admin/tools/server";

// Admin -> Documents (admin_documents + the private "admin-documents" bucket).
// GET                                   documents, folders and customers to link
// POST { action: "sign", filename, size }      -> { bucket, path, token } for a direct upload
// POST { action: "complete", path, name, folder?, category?, description?, customer_user_id?, tags?, mime_type? }
// PATCH ?id=                            name / folder / category / description / customer / tags
// DELETE ?id=                           deletes the record and the file

export const dynamic = "force-dynamic";

const TABLE = "admin_documents";
const COLUMNS = "id, name, folder, category, description, storage_path, mime_type, size_bytes, customer_user_id, order_id, tags, uploaded_by, created_at, updated_at";

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const db = verified.adminClient;
  const { data, error } = await db.from(TABLE).select(COLUMNS).order("created_at", { ascending: false }).limit(5000);
  if (error) return dbError(error, TABLE);

  const { data: customers } = await db
    .from("users")
    .select("id, full_name, email, company")
    .eq("role", "customer")
    .is("deleted_at", null)
    .order("full_name")
    .limit(3000);
  const { data: staff } = await db.from("users").select("id, full_name, email").in("id", Array.from(new Set((data ?? []).map((doc) => doc.uploaded_by).filter(Boolean))) as string[]);
  return NextResponse.json({ documents: data ?? [], customers: customers ?? [], uploaders: staff ?? [] });
}

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  if (!body) return jsonError("Invalid request.");
  const db = verified.adminClient;
  const storage = db.storage.from(DOCUMENTS_BUCKET);

  if (body.action === "sign") {
    const filename = str(body.filename, 255);
    const size = Number(body.size);
    if (!filename) return jsonError("Missing file name.");
    if (!Number.isFinite(size) || size <= 0) return jsonError("That file is empty.");
    if (size > MAX_DOCUMENT_BYTES) return jsonError("Documents can be up to 100 MB.");
    // The table must exist before a file is stored, or the file would be orphaned.
    const probe = await db.from(TABLE).select("id").limit(1);
    if (probe.error) return dbError(probe.error, TABLE);
    const signed = await storage.createSignedUploadUrl(documentPath(filename));
    if (signed.error || !signed.data) {
      if (/bucket not found|not found/i.test(signed.error?.message ?? "")) return needsMigration();
      return jsonError(signed.error?.message || "Couldn't start the upload.", 500);
    }
    return NextResponse.json({ bucket: DOCUMENTS_BUCKET, path: signed.data.path, token: signed.data.token });
  }

  if (body.action === "complete") {
    const path = typeof body.path === "string" ? body.path : "";
    if (!isDocumentPath(path)) return jsonError("Invalid upload.");
    const dir = path.slice(0, path.lastIndexOf("/"));
    const file = path.slice(path.lastIndexOf("/") + 1);
    const listed = await storage.list(dir, { search: file, limit: 5 });
    const object = listed.data?.find((item) => item.name === file);
    if (listed.error || !object) return jsonError("We didn't receive that file. Try uploading again.", 400);

    const size = Number((object.metadata as { size?: number } | null)?.size) || Number(body.size) || null;
    const mime = (object.metadata as { mimetype?: string } | null)?.mimetype || str(body.mime_type, 120);
    const { data, error } = await db
      .from(TABLE)
      .insert({
        name: str(body.name, 255) ?? safeFilename(file.replace(/^[a-z0-9]+-/, "")),
        folder: str(body.folder, 80) ?? "General",
        category: isDocumentCategory(body.category) ? body.category : "other",
        description: str(body.description, 2000),
        storage_path: path,
        mime_type: mime,
        size_bytes: size,
        customer_user_id: uuid(body.customer_user_id),
        order_id: uuid(body.order_id),
        tags: strList(body.tags),
        uploaded_by: verified.actorId,
      })
      .select(COLUMNS)
      .single();
    if (error) {
      await storage.remove([path]);
      return dbError(error, TABLE);
    }
    return NextResponse.json({ document: data });
  }

  return jsonError("Unknown action.");
}

export async function PATCH(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const id = uuid(new URL(request.url).searchParams.get("id"));
  const body = await readJson(request);
  if (!id || !body) return jsonError("Missing document or changes.");
  const patch = pickPatch(body, {
    name: (value) => str(value, 255),
    folder: (value) => str(value, 80) ?? "General",
    category: (value) => (isDocumentCategory(value) ? value : "other"),
    description: (value) => str(value, 2000),
    customer_user_id: uuid,
    order_id: uuid,
    tags: (value) => strList(value),
  });
  if ("name" in patch && !patch.name) return jsonError("A document needs a name.");
  if (!Object.keys(patch).length) return jsonError("Nothing to change.");
  const { data, error } = await verified.adminClient.from(TABLE).update(patch).eq("id", id).select(COLUMNS).maybeSingle();
  if (error) return dbError(error, TABLE);
  if (!data) return jsonError("That document no longer exists.", 404);
  return NextResponse.json({ document: data });
}

export async function DELETE(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const id = uuid(new URL(request.url).searchParams.get("id"));
  if (!id) return jsonError("Missing document id.");
  const db = verified.adminClient;
  const { data, error } = await db.from(TABLE).select("storage_path").eq("id", id).maybeSingle();
  if (error) return dbError(error, TABLE);
  if (!data) return jsonError("That document no longer exists.", 404);
  const removed = await db.storage.from(DOCUMENTS_BUCKET).remove([data.storage_path as string]);
  if (removed.error && !isMissingTable(removed.error) && !/not found/i.test(removed.error.message)) return jsonError(removed.error.message, 500);
  const { error: deleteError } = await db.from(TABLE).delete().eq("id", id);
  if (deleteError) return dbError(deleteError, TABLE);
  return NextResponse.json({ ok: true });
}
