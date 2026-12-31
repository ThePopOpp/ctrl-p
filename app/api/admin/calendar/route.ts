import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { googleOAuthUrl } from "@/lib/calendar/google";
import { createCalendarState } from "@/lib/calendar/oauth-state";
import { getServerSupabaseConfig, verifyAdminRequest } from "@/lib/admin/server-auth";
import { integrationValueSync, warmIntegrations } from "@/lib/integrations/runtime";

// GET  — return current integration status + OAuth URL
// DELETE — disconnect (mark inactive)

export async function GET(request: Request) {
  const config = getServerSupabaseConfig();
  if (config.error) return config.error;
  const session = await verifyAdminRequest(request);
  if (session.error) return session.error;

  const db = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const result = await db
    .from("calendar_integrations")
    .select("id, provider, account_email, calendar_id, calendar_name, is_active, token_expires_at, created_at")
    .eq("provider", "google")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // The OAuth client can be saved in Settings -> Integrations; load it before building the URL.
  await warmIntegrations();
  // Signed state: the callback only accepts a consent this staff member started.
  let connectUrl = "";
  try {
    connectUrl = googleOAuthUrl(createCalendarState(session.actorId));
  } catch {
    connectUrl = "";
  }

  return NextResponse.json({
    integration: result.data ?? null,
    connectUrl,
    configured: !!(integrationValueSync("GOOGLE_CALENDAR_CLIENT_ID") && integrationValueSync("GOOGLE_CALENDAR_CLIENT_SECRET")),
  });
}

export async function DELETE(request: Request) {
  const config = getServerSupabaseConfig();
  if (config.error) return config.error;
  const session = await verifyAdminRequest(request);
  if (session.error) return session.error;

  const db = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  await db
    .from("calendar_integrations")
    .update({ is_active: false, access_token: "", refresh_token: null })
    .eq("provider", "google")
    .eq("is_active", true);

  return NextResponse.json({ ok: true });
}
