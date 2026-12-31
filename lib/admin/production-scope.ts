import type { SupabaseClient } from "@supabase/supabase-js";

import { roleIn } from "@/lib/rbac/roles";

// Production schedule scoping (/api/admin/production-schedule/*). Office staff
// and production managers run the whole schedule. Installers and designers only
// work on what is assigned to them, so they only see those items (and the
// customer contact details on them) and their own appointments, and they can't
// add items, apply templates or change dependencies.
export const ASSIGNED_ONLY_ROLES = ["installer", "designer"] as const;

export function isAssignedOnly(role: string | null | undefined) {
  return roleIn(role, ASSIGNED_ONLY_ROLES);
}

/** Whether a schedule item is assigned to this user. */
export async function isAssignedScheduleItem(db: SupabaseClient, itemId: string, userId: string) {
  const result = await db.from("production_schedule_items").select("assigned_to_user_id").eq("id", itemId).maybeSingle();
  if (result.error || !result.data) return false;
  return (result.data as { assigned_to_user_id?: string | null }).assigned_to_user_id === userId;
}

export const ASSIGNED_ONLY_MESSAGE = "Only production managers and office staff can do this. Installers and designers work on the items assigned to them.";
