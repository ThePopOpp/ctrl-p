// What a signed-in designer may change from /dashboard/designer
// (app/api/dashboard/designer PATCH): only the records that dashboard shows
// them. That is jobs assigned to them or still unassigned in the design queue,
// the artwork and proofs on those jobs, and files they uploaded themselves.
// Anything else (another designer's job, an order they were never given) is off
// limits even though the route reads with the service role.

import type { SupabaseClient } from "@supabase/supabase-js";

/** Unassigned jobs in these statuses are the shared design queue (same list as the GET). */
export const DESIGN_QUEUE_STATUSES = ["design_needed", "proof_pending", "file_check"];

export type DesignerJob = { assigned_staff_id: string | null; status: string | null };

/** A job the designer can see: assigned to them, or unassigned and waiting in the design queue. */
export function designerCanAccessJob(job: DesignerJob | null | undefined, actorId: string) {
  if (!job || !actorId) return false;
  if (job.assigned_staff_id) return job.assigned_staff_id === actorId;
  return DESIGN_QUEUE_STATUSES.includes(String(job.status || ""));
}

export type DesignerRecordType = "job" | "artwork" | "proof";

/** Loads the record and decides whether this designer may update it. */
export async function designerCanEditRecord(db: SupabaseClient, actorId: string, type: DesignerRecordType, id: string): Promise<boolean> {
  if (type === "job") {
    const job = await db.from("production_jobs").select("assigned_staff_id, status").eq("id", id).maybeSingle();
    return designerCanAccessJob(job.data as DesignerJob | null, actorId);
  }

  if (type === "artwork") {
    const art = await db.from("artwork_files").select("uploaded_by, order_id").eq("id", id).maybeSingle();
    const row = art.data as { uploaded_by: string | null; order_id: string | null } | null;
    if (!row) return false;
    if (row.uploaded_by === actorId) return true;
    if (!row.order_id) return false;
    const jobs = await db.from("production_jobs").select("assigned_staff_id, status").eq("order_id", row.order_id).limit(50);
    return ((jobs.data ?? []) as DesignerJob[]).some((job) => designerCanAccessJob(job, actorId));
  }

  const proof = await db.from("proofs").select("uploaded_by, order_item_id").eq("id", id).maybeSingle();
  const row = proof.data as { uploaded_by: string | null; order_item_id: string | null } | null;
  if (!row) return false;
  if (row.uploaded_by === actorId) return true;
  if (!row.order_item_id) return false;
  const jobs = await db.from("production_jobs").select("assigned_staff_id, status").eq("order_item_id", row.order_item_id).limit(50);
  return ((jobs.data ?? []) as DesignerJob[]).some((job) => designerCanAccessJob(job, actorId));
}
