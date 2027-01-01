import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { CONTACT_BUCKET } from "@/lib/contact/forms";

type Attachment = { path?: unknown; name?: unknown; size?: unknown; type?: unknown };

// GET ?id=<submission id>: short-lived download links for the files sent
// with a contact form. The bucket is private; links last 10 minutes and
// download rather than open in the browser.
export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;

  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return jsonError("A submission id is required.", 400);

  const row = await verified.adminClient.from("contact_submissions").select("id, attachments").eq("id", id).maybeSingle();
  if (row.error) return jsonError(row.error.message, 400);
  if (!row.data) return jsonError("Submission not found.", 404);

  const list = (Array.isArray(row.data.attachments) ? row.data.attachments : []) as Attachment[];
  const prefix = `contact/${id}/`;
  const files = [];
  for (const a of list) {
    const path = typeof a.path === "string" ? a.path : "";
    if (!path.startsWith(prefix)) continue;
    const name = typeof a.name === "string" ? a.name : path.slice(prefix.length);
    const signed = await verified.adminClient.storage.from(CONTACT_BUCKET).createSignedUrl(path, 600, { download: name });
    files.push({ name, size: typeof a.size === "number" ? a.size : null, type: typeof a.type === "string" ? a.type : "", url: signed.data?.signedUrl ?? null });
  }
  return NextResponse.json({ files });
}
