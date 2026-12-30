// Server-only helpers shared by the AI mockup route: who is asking, and how
// many mockups they have left today.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";

export const STAFF_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager", "customer_support"];

export type MockupActor = { userId: string; isStaff: boolean; db: SupabaseClient };

/** The signed-in user from the Bearer token, or a ready-made error response. */
export async function verifyMockupUser(request: Request): Promise<{ actor: MockupActor } | { error: Response }> {
  const config = getServerSupabaseConfig();
  if (config.error) return { error: config.error };

  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const signIn = () => ({ error: jsonError("Sign in to create a photorealistic mockup.", 401) });
  if (!token) return signIn();

  const db = createClient(config.supabaseUrl, config.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const auth = await db.auth.getUser(token);
  const userId = auth.data.user?.id;
  if (auth.error || !userId) return signIn();

  const profile = await db.from("users").select("id, role, status, deleted_at").eq("id", userId).maybeSingle();
  if (profile.error || !profile.data) return signIn();
  if (profile.data.deleted_at || !["active", "pending"].includes(String(profile.data.status || ""))) {
    return { error: jsonError("Your account is not active.", 403) };
  }
  const isStaff = STAFF_ROLES.includes(String(profile.data.role || "")) && profile.data.status === "active";
  return { actor: { userId, isStaff, db } };
}

export function dailyMockupLimit() {
  const n = Number(process.env.AI_MOCKUP_DAILY_LIMIT);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 20;
}

export type MockupQuota = { unlimited: boolean; limit: number; used: number; remaining: number | null; resets_at: string | null };

/** Customer mockups and AI Design artwork in the last 24 hours (failed attempts don't count). Staff are unlimited. */
export async function mockupQuota(actor: MockupActor, now = new Date()): Promise<MockupQuota> {
  const limit = dailyMockupLimit();
  if (actor.isStaff) return { unlimited: true, limit, used: 0, remaining: null, resets_at: null };
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await actor.db
    .from("ai_mockups")
    .select("created_at")
    .eq("user_id", actor.userId)
    // Mockups and AI Design artwork share one allowance (both are paid image calls).
    .in("kind", ["customer_mockup", "ai_design"])
    .neq("status", "failed")
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) throw new Error(error.message);
  const used = data?.length ?? 0;
  const oldest = data?.[0]?.created_at as string | undefined;
  return {
    unlimited: false,
    limit,
    used,
    remaining: Math.max(0, limit - used),
    resets_at: used >= limit && oldest ? new Date(new Date(oldest).getTime() + 24 * 60 * 60 * 1000).toISOString() : null,
  };
}
