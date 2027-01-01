import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { FORM_TYPE_LABEL } from "@/lib/contact/forms";

const COLUMNS = "id, form_type, first_name, last_name, email, phone, company, subject, message, details, attachments, status, created_at";

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;

  // ?type=affiliate (new_client, existing_client, designer, general) narrows the list.
  const type = new URL(request.url).searchParams.get("type");
  if (type && !(type in FORM_TYPE_LABEL)) return jsonError("Unknown form type.", 400);
  let query = verified.adminClient.from("contact_submissions").select(COLUMNS).order("created_at", { ascending: false });
  if (type) query = query.eq("form_type", type);
  const result = await query;

  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ submissions: result.data ?? [] });
}

export async function PATCH(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;

  const body = await request.json().catch(() => null) as { id?: string; status?: string } | null;
  if (!body?.id || !body?.status) return jsonError("id and status are required.", 400);

  const VALID_STATUSES = new Set(["new", "read", "replied", "archived"]);
  if (!VALID_STATUSES.has(body.status)) return jsonError("Invalid status value.", 400);

  const result = await verified.adminClient
    .from("contact_submissions")
    .update({ status: body.status })
    .eq("id", body.id)
    .select(COLUMNS)
    .single();

  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ submission: result.data });
}
