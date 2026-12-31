// Server-only helpers for /api/dashboard/customer/* routes. Same model as the
// existing customer routes: verify the bearer token with the publishable key,
// then read with the service role and scope every query to the signed-in
// customer (user_id, or the order's customer_email for guest checkouts).

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";

export type VerifiedCustomer = {
  actorId: string;
  email: string;
  fullName: string | null;
  db: SupabaseClient;
};

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The email that may unlock guest orders, bookings and proofs placed under that
 * address: the auth account's email, and only once Supabase has confirmed it.
 * Never public.users.email — a signed-in user can edit their own users row
 * through the API, so trusting it would let anyone claim someone else's orders.
 */
export function confirmedEmail(user: { email?: string | null; email_confirmed_at?: string | null } | null | undefined) {
  if (!user?.email || !user.email_confirmed_at) return "";
  return String(user.email).trim().toLowerCase();
}

export async function verifyCustomer(request: Request): Promise<{ customer: VerifiedCustomer; error?: undefined } | { error: Response; customer?: undefined }> {
  const config = getServerSupabaseConfig();
  if (config.error) return { error: config.error };

  const accessToken = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!accessToken) return { error: jsonError("Missing session token.", 401) };

  const userClient = createClient(config.supabaseUrl, config.publishableKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const auth = await userClient.auth.getUser(accessToken);
  const actorId = auth.data.user?.id;
  if (auth.error || !actorId) return { error: jsonError("Invalid session.", 401) };

  const db = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const profile = await db.from("users").select("id, email, full_name, status, deleted_at").eq("id", actorId).maybeSingle();
  if (profile.error || !profile.data) return { error: jsonError("Customer profile not found.", 404) };
  if (profile.data.deleted_at || !["active", "pending"].includes(String(profile.data.status || ""))) {
    return { error: jsonError("Your account is not active.", 403) };
  }

  return {
    customer: {
      actorId,
      email: confirmedEmail(auth.data.user),
      fullName: profile.data.full_name ?? null,
      db,
    },
  };
}

/** PostgREST `or` filter matching the customer's orders (own, or guest checkouts with their email). */
export function ownOrdersFilter(c: Pick<VerifiedCustomer, "actorId" | "email">) {
  // Quote the email: PostgREST `or` values containing , . ( ) need it.
  const email = c.email.replace(/"/g, "");
  return `user_id.eq.${c.actorId}${email ? `,customer_email.eq."${email}"` : ""}`;
}

/** Does an error mean the table/column isn't there yet (migration not applied)? */
export function isMissingSchema(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const msg = String(error.message || "");
  return error.code === "42P01" || error.code === "42703" || error.code === "PGRST204" || error.code === "PGRST205"
    || /does not exist|could not find the .* (column|table)|schema cache/i.test(msg);
}
