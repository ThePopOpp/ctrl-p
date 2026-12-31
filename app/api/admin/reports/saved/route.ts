import { NextResponse } from "next/server";

import { reportDef } from "@/lib/admin/reports/definitions";
import { isRange } from "@/lib/admin/reports/ranges";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { FINANCE_ROLES } from "@/lib/rbac/roles";
import { day, dbError, readJson, str, uuid } from "@/lib/admin/tools/server";

// Saved reports (admin_saved_reports): your own plus ones shared with staff.
// GET lists them; POST { name, kind, range, since?, until?, shared? } saves
// one; DELETE ?id= removes one of yours.

export const dynamic = "force-dynamic";

const TABLE = "admin_saved_reports";

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request, FINANCE_ROLES);
  if (verified.error) return verified.error;
  const { data, error } = await verified.adminClient
    .from(TABLE)
    .select("id, name, kind, range, since, until, shared, created_by, created_at")
    .or(`shared.eq.true,created_by.eq.${verified.actorId}`)
    .order("name");
  if (error) return dbError(error, TABLE);
  return NextResponse.json({ saved: data ?? [], me: verified.actorId });
}

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request, FINANCE_ROLES);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  if (!body) return jsonError("Invalid request.");

  const name = str(body.name, 120);
  const def = reportDef(typeof body.kind === "string" ? body.kind : null);
  const range = typeof body.range === "string" && isRange(body.range) ? body.range : null;
  if (!name) return jsonError("Give the report a name.");
  if (!def) return jsonError("Unknown report.");
  if (!range) return jsonError("Unknown date range.");
  const since = range === "custom" ? day(body.since) : null;
  const until = range === "custom" ? day(body.until) : null;
  if (range === "custom" && (!since || !until || since > until)) return jsonError("Pick a start and end date.");

  const { data, error } = await verified.adminClient
    .from(TABLE)
    .insert({ name, kind: def.kind, range, since, until, shared: body.shared === true, created_by: verified.actorId })
    .select("id, name, kind, range, since, until, shared, created_by, created_at")
    .single();
  if (error) return dbError(error, TABLE);
  return NextResponse.json({ saved: data });
}

export async function DELETE(request: Request) {
  const verified = await verifyAdminRequest(request, FINANCE_ROLES);
  if (verified.error) return verified.error;
  const id = uuid(new URL(request.url).searchParams.get("id"));
  if (!id) return jsonError("Missing report id.");
  const { data, error } = await verified.adminClient.from(TABLE).delete().eq("id", id).eq("created_by", verified.actorId).select("id");
  if (error) return dbError(error, TABLE);
  if (!data?.length) return jsonError("Only the person who saved a report can delete it.", 404);
  return NextResponse.json({ ok: true });
}
