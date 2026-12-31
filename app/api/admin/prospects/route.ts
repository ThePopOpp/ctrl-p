import { NextResponse } from "next/server";

import { cleanProspect, isProspectStatus, prospectKey, type Prospect, type ProspectInput } from "@/lib/admin/prospects/prospects";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { dbError, loadStaff, pickPatch, readJson, str, uuid } from "@/lib/admin/tools/server";

// Admin -> Prospects (admin_prospects).
// GET                        every prospect + the staff list
// POST { prospect }          adds one (manual)
// POST { prospects: [...], source: "import" | "google_places" }  adds many, skipping ones already saved
// PATCH { ids, ...changes }  status / owner / notes / contact fields
// DELETE ?ids=a,b

export const dynamic = "force-dynamic";

const TABLE = "admin_prospects";
const MAX_BATCH = 500;

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const { data, error } = await verified.adminClient.from(TABLE).select("*").order("created_at", { ascending: false }).limit(5000);
  if (error) return dbError(error, TABLE);
  const staff = await loadStaff(verified.adminClient);
  return NextResponse.json({ prospects: data ?? [], staff, placesConfigured: Boolean(process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY) });
}

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  if (!body) return jsonError("Invalid request.");
  const db = verified.adminClient;

  const many = Array.isArray(body.prospects);
  const source = body.source === "google_places" || body.source === "import" ? body.source : "manual";
  const raw = (many ? (body.prospects as unknown[]) : [body.prospect ?? body]).slice(0, MAX_BATCH);
  const cleaned = raw
    .map((item) => (item && typeof item === "object" ? cleanProspect(item as Record<string, unknown>) : null))
    .filter((item): item is ProspectInput => !!item);
  if (!cleaned.length) return jsonError(many ? "None of those rows had a business name." : "Give the prospect a business name.");

  // Skip businesses already saved (same Places id, email, or name + city).
  const { data: existing, error: existingError } = await db.from(TABLE).select("business_name, city, email, place_id").limit(10_000);
  if (existingError) return dbError(existingError, TABLE);
  const seen = new Set(((existing ?? []) as Pick<Prospect, "business_name" | "city" | "email" | "place_id">[]).map(prospectKey));
  const fresh: ProspectInput[] = [];
  for (const prospect of cleaned) {
    const key = prospectKey(prospect);
    if (seen.has(key)) continue;
    seen.add(key);
    fresh.push(prospect);
  }
  if (!fresh.length) return NextResponse.json({ prospects: [], added: 0, skipped: cleaned.length, message: "Those businesses are already in your prospects." });

  const owner = uuid(body.owner_id) ?? verified.actorId;
  const rows = fresh.map((prospect) => ({ ...prospect, source: prospect.source ?? source, status: "new", owner_id: owner, created_by: verified.actorId }));
  const { data, error } = await db.from(TABLE).insert(rows).select("*");
  if (error) return dbError(error, TABLE);
  return NextResponse.json({ prospects: data ?? [], added: data?.length ?? 0, skipped: cleaned.length - fresh.length + (raw.length - cleaned.length) });
}

export async function PATCH(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  if (!body) return jsonError("Invalid request.");
  const ids = (Array.isArray(body.ids) ? body.ids : [body.id]).map(uuid).filter((id): id is string => !!id).slice(0, MAX_BATCH);
  if (!ids.length) return jsonError("Pick at least one prospect.");

  const patch: Record<string, unknown> = pickPatch(body, {
    status: (value) => (isProspectStatus(value) ? value : undefined),
    owner_id: uuid,
    notes: (value) => str(value, 4000),
    last_contacted_at: (value) => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : null),
  });
  // Contact fields go through the same cleaning as a new prospect.
  const contactKeys = ["business_name", "contact_name", "email", "phone", "website", "address", "city", "state", "zip", "category"] as const;
  if (contactKeys.some((key) => key in body)) {
    if (ids.length !== 1) return jsonError("Edit contact details one prospect at a time.");
    const cleaned = cleanProspect({ business_name: body.business_name ?? "placeholder", ...body });
    if (!cleaned || ("business_name" in body && !str(body.business_name))) return jsonError("A prospect needs a business name.");
    for (const key of contactKeys) if (key in body) patch[key] = cleaned[key] ?? null;
  }
  for (const key of Object.keys(patch)) if (patch[key] === undefined) delete patch[key];
  if (patch.status === "contacted" && !("last_contacted_at" in patch)) patch.last_contacted_at = new Date().toISOString();
  if (!Object.keys(patch).length) return jsonError("Nothing to change.");

  const { data, error } = await verified.adminClient.from(TABLE).update(patch).in("id", ids).select("*");
  if (error) return dbError(error, TABLE);
  return NextResponse.json({ prospects: data ?? [] });
}

export async function DELETE(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").map(uuid).filter((id): id is string => !!id).slice(0, MAX_BATCH);
  if (!ids.length) return jsonError("Pick at least one prospect.");
  const { error } = await verified.adminClient.from(TABLE).delete().in("id", ids);
  if (error) return dbError(error, TABLE);
  return NextResponse.json({ ok: true, deleted: ids.length });
}
