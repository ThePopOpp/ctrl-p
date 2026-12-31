import { NextResponse } from "next/server";

import { opportunityFromProspect, type Prospect } from "@/lib/admin/prospects/prospects";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { dbError, readJson, uuid } from "@/lib/admin/tools/server";
import { stageProbability } from "@/lib/pipeline/guidance";
import { loadStageConfig, logActivity, recordEvent } from "@/lib/pipeline/server";

// Admin -> Prospects -> Add to pipeline: each prospect becomes a New Inquiry
// opportunity in the sales Pipeline (owned by the prospect's owner, or you),
// and the prospect is marked "In pipeline" with a link to it. Prospects
// already in the pipeline are skipped.
// POST { ids: [...] } -> { converted: [{ prospect_id, opportunity_id, opportunity_number }], skipped }

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  const ids = (Array.isArray(body?.ids) ? body!.ids : []).map(uuid).filter((id: string | null): id is string => !!id).slice(0, 100);
  if (!ids.length) return jsonError("Pick at least one prospect.");
  const db = verified.adminClient;

  const { data, error } = await db.from("admin_prospects").select("*").in("id", ids);
  if (error) return dbError(error, "admin_prospects");
  const prospects = (data ?? []) as Prospect[];
  const stageConfig = await loadStageConfig(db);
  const probability = stageProbability("new_inquiry", stageConfig);

  const converted: { prospect_id: string; opportunity_id: string; opportunity_number: string | null }[] = [];
  const failed: { prospect_id: string; error: string }[] = [];
  let skipped = 0;
  for (const prospect of prospects) {
    if (prospect.opportunity_id) {
      skipped += 1;
      continue;
    }
    const ownerId = prospect.owner_id ?? verified.actorId;
    const now = new Date().toISOString();
    const created = await db
      .from("pipeline_opportunities")
      .insert({ ...opportunityFromProspect(prospect), stage: "new_inquiry", probability, owner_id: ownerId, stage_entered_at: now, checklist: {}, extra_items: [], created_by: verified.actorId })
      .select("id, opportunity_number")
      .single();
    if (created.error || !created.data) {
      failed.push({ prospect_id: prospect.id, error: created.error?.message ?? "Couldn't create the opportunity." });
      continue;
    }
    const opportunityId = created.data.id as string;
    await recordEvent(db, { opportunity_id: opportunityId, event_type: "created", actor_id: verified.actorId, to_stage: "new_inquiry", summary: "Added to Pipeline from Prospects", details: { prospect_id: prospect.id, source: prospect.source } });
    await recordEvent(db, { opportunity_id: opportunityId, event_type: "owner_changed", actor_id: verified.actorId, to_owner_id: ownerId, summary: "Salesperson assigned" });
    await logActivity(db, verified.actorId, "pipeline_opportunity_created", opportunityId, { prospect_id: prospect.id, opportunity_number: created.data.opportunity_number });
    await db.from("admin_prospects").update({ status: "converted", opportunity_id: opportunityId }).eq("id", prospect.id);
    converted.push({ prospect_id: prospect.id, opportunity_id: opportunityId, opportunity_number: (created.data.opportunity_number as string | null) ?? null });
  }

  if (!converted.length && failed.length) return jsonError(failed[0].error, 400);
  return NextResponse.json({ converted, skipped, failed });
}
