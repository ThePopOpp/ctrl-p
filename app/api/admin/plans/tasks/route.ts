import { NextResponse } from "next/server";

import { completedAtFor, isPriority, isTaskStatus } from "@/lib/admin/plans/plans";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { day, dbError, pickPatch, readJson, str, strList, uuid } from "@/lib/admin/tools/server";

// Tasks on a plan (admin_plan_tasks).
// GET ?plan_id=          the plan's tasks
// POST                   { plan_id, title, status?, priority?, assignee_id?, due_date?, notes?, labels?, is_milestone? }
// PATCH                  { ids: [...], ...changes } (one or many: board moves and bulk edits)
// DELETE ?ids=a,b        deletes tasks

export const dynamic = "force-dynamic";

const TABLE = "admin_plan_tasks";
const COLUMNS = "id, plan_id, title, notes, status, priority, assignee_id, due_date, position, is_milestone, labels, completed_at, created_at, updated_at";

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const planId = uuid(new URL(request.url).searchParams.get("plan_id"));
  if (!planId) return jsonError("Missing plan id.");
  const { data, error } = await verified.adminClient.from(TABLE).select(COLUMNS).eq("plan_id", planId).order("position").order("created_at");
  if (error) return dbError(error, TABLE);
  return NextResponse.json({ tasks: data ?? [] });
}

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  if (!body) return jsonError("Invalid request.");
  const planId = uuid(body.plan_id);
  const title = str(body.title, 300);
  if (!planId) return jsonError("Missing plan id.");
  if (!title) return jsonError("Give the task a title.");

  const { data: last } = await verified.adminClient.from(TABLE).select("position").eq("plan_id", planId).order("position", { ascending: false }).limit(1).maybeSingle();
  const status = isTaskStatus(body.status) ? body.status : "not_started";
  const { data, error } = await verified.adminClient
    .from(TABLE)
    .insert({
      plan_id: planId,
      title,
      notes: str(body.notes, 8000),
      status,
      priority: isPriority(body.priority) ? body.priority : "medium",
      assignee_id: uuid(body.assignee_id),
      due_date: day(body.due_date),
      is_milestone: body.is_milestone === true,
      labels: strList(body.labels),
      position: Number(last?.position ?? 0) + 1000,
      completed_at: completedAtFor(status, null),
      created_by: verified.actorId,
    })
    .select(COLUMNS)
    .single();
  if (error) return dbError(error, TABLE);
  await verified.adminClient.from("admin_plans").update({ updated_at: new Date().toISOString() }).eq("id", planId);
  return NextResponse.json({ task: data });
}

export async function PATCH(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  if (!body) return jsonError("Invalid request.");
  const ids = (Array.isArray(body.ids) ? body.ids : [body.id]).map(uuid).filter((id): id is string => !!id).slice(0, 500);
  if (!ids.length) return jsonError("Pick at least one task.");

  const patch = pickPatch(body, {
    title: (value) => str(value, 300),
    notes: (value) => str(value, 8000),
    status: (value) => (isTaskStatus(value) ? value : undefined),
    priority: (value) => (isPriority(value) ? value : undefined),
    assignee_id: uuid,
    due_date: day,
    is_milestone: (value) => value === true,
    labels: (value) => strList(value),
    position: (value) => (Number.isFinite(Number(value)) ? Math.round(Number(value)) : undefined),
  });
  for (const key of Object.keys(patch)) if (patch[key] === undefined) delete patch[key];
  if ("title" in patch && !patch.title) return jsonError("A task needs a title.");
  if (!Object.keys(patch).length) return jsonError("Nothing to change.");

  const db = verified.adminClient;
  if (typeof patch.status === "string") {
    // Keep the first completion time; clear it when a task is reopened.
    if (patch.status === "complete") {
      const now = new Date().toISOString();
      const { error } = await db.from(TABLE).update({ ...patch, completed_at: now }).in("id", ids).is("completed_at", null);
      if (error) return dbError(error, TABLE);
      const { error: rest } = await db.from(TABLE).update(patch).in("id", ids).not("completed_at", "is", null);
      if (rest) return dbError(rest, TABLE);
    } else {
      const { error } = await db.from(TABLE).update({ ...patch, completed_at: null }).in("id", ids);
      if (error) return dbError(error, TABLE);
    }
  } else {
    const { error } = await db.from(TABLE).update(patch).in("id", ids);
    if (error) return dbError(error, TABLE);
  }
  const { data, error } = await db.from(TABLE).select(COLUMNS).in("id", ids);
  if (error) return dbError(error, TABLE);
  return NextResponse.json({ tasks: data ?? [] });
}

export async function DELETE(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").map(uuid).filter((id): id is string => !!id).slice(0, 500);
  if (!ids.length) return jsonError("Pick at least one task.");
  const { error } = await verified.adminClient.from(TABLE).delete().in("id", ids);
  if (error) return dbError(error, TABLE);
  return NextResponse.json({ ok: true, deleted: ids.length });
}
