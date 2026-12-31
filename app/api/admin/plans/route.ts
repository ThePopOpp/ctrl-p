import { NextResponse } from "next/server";

import { PLAN_TEMPLATES, isPlanColor, planTemplate, summarizeTasks, templateTaskRows, type Plan } from "@/lib/admin/plans/plans";
import { todayIn } from "@/lib/admin/reports/ranges";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { day, dbError, loadStaff, pickPatch, readJson, str, uuid } from "@/lib/admin/tools/server";

// Admin -> Plans (task boards). admin_plans + admin_plan_tasks.
// GET            plans with task counts, the staff list and the templates
// POST           { name, description?, color?, template?, start_date?, due_date?, owner_id? } creates a plan (and its template tasks)
// PATCH ?id=     updates name / description / color / status / dates / owner
// DELETE ?id=    deletes a plan and its tasks

export const dynamic = "force-dynamic";

const TABLE = "admin_plans";
const PLAN_COLUMNS = "id, name, description, color, status, template, owner_id, customer_user_id, order_id, start_date, due_date, created_at, updated_at";

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const db = verified.adminClient;

  const { data: plans, error } = await db.from(TABLE).select(PLAN_COLUMNS).order("status").order("updated_at", { ascending: false });
  if (error) return dbError(error, TABLE);

  const ids = (plans ?? []).map((plan) => plan.id as string);
  const tasksByPlan = new Map<string, { status: string; due_date: string | null }[]>();
  if (ids.length) {
    const { data: tasks, error: taskError } = await db.from("admin_plan_tasks").select("plan_id, status, due_date").in("plan_id", ids).limit(10_000);
    if (taskError) return dbError(taskError, "admin_plan_tasks");
    for (const task of tasks ?? []) {
      const list = tasksByPlan.get(task.plan_id as string) ?? [];
      list.push({ status: task.status as string, due_date: (task.due_date as string | null) ?? null });
      tasksByPlan.set(task.plan_id as string, list);
    }
  }
  const today = todayIn();
  const summaries = ((plans ?? []) as Plan[]).map((plan) => ({ ...plan, ...summarizeTasks(tasksByPlan.get(plan.id) ?? [], today) }));
  const staff = await loadStaff(db);
  return NextResponse.json({ plans: summaries, staff, templates: PLAN_TEMPLATES.map(({ id, name, category, description, tasks }) => ({ id, name, category, description, tasks: tasks.length })) });
}

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const body = await readJson(request);
  if (!body) return jsonError("Invalid request.");

  const name = str(body.name, 160);
  if (!name) return jsonError("Give the plan a name.");
  const template = planTemplate(typeof body.template === "string" ? body.template : "blank") ?? PLAN_TEMPLATES[0];
  const startDate = day(body.start_date) ?? todayIn();
  const { data: plan, error } = await verified.adminClient
    .from(TABLE)
    .insert({
      name,
      description: str(body.description, 4000),
      color: isPlanColor(body.color) ? body.color : template.color,
      template: template.id,
      start_date: startDate,
      due_date: day(body.due_date),
      owner_id: uuid(body.owner_id) ?? verified.actorId,
      created_by: verified.actorId,
    })
    .select(PLAN_COLUMNS)
    .single();
  if (error || !plan) return dbError(error, TABLE);

  const rows = templateTaskRows(template, plan.id as string, startDate, verified.actorId);
  if (rows.length) {
    const { error: taskError } = await verified.adminClient.from("admin_plan_tasks").insert(rows);
    if (taskError) return dbError(taskError, "admin_plan_tasks");
  }
  return NextResponse.json({ plan: { ...plan, tasks: rows.length, done: 0, overdue: 0 } });
}

export async function PATCH(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const id = uuid(new URL(request.url).searchParams.get("id"));
  const body = await readJson(request);
  if (!id || !body) return jsonError("Missing plan or changes.");

  const patch = pickPatch(body, {
    name: (value) => str(value, 160),
    description: (value) => str(value, 4000),
    color: (value) => (isPlanColor(value) ? value : "slate"),
    status: (value) => (value === "archived" ? "archived" : "active"),
    start_date: day,
    due_date: day,
    owner_id: uuid,
  });
  if ("name" in patch && !patch.name) return jsonError("A plan needs a name.");
  if (!Object.keys(patch).length) return jsonError("Nothing to change.");

  const { data, error } = await verified.adminClient.from(TABLE).update(patch).eq("id", id).select(PLAN_COLUMNS).maybeSingle();
  if (error) return dbError(error, TABLE);
  if (!data) return jsonError("That plan no longer exists.", 404);
  return NextResponse.json({ plan: data });
}

export async function DELETE(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const id = uuid(new URL(request.url).searchParams.get("id"));
  if (!id) return jsonError("Missing plan id.");
  const { error } = await verified.adminClient.from(TABLE).delete().eq("id", id);
  if (error) return dbError(error, TABLE);
  return NextResponse.json({ ok: true });
}
