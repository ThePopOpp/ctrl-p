import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import {
  exchangeGoogleCode,
  getGoogleAccountEmail,
} from "@/lib/calendar/google";
import { getServerSupabaseConfig } from "@/lib/admin/server-auth";
import { readCalendarState } from "@/lib/calendar/oauth-state";

// Staff roles that can open Settings -> Calendar (verifyAdminRequest defaults).
const CALENDAR_ROLES = ["super_admin", "admin", "employee", "staff", "customer_support"];

export async function GET(request: Request) {
  const config = getServerSupabaseConfig();
  if (config.error) return config.error;

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://controlp.io";
  const settingsUrl = `${appUrl}/admin/settings?tab=calendar`;

  if (error || !code) {
    return NextResponse.redirect(`${settingsUrl}&calendar_error=${encodeURIComponent(error || "access_denied")}`);
  }

  // The consent must have been started from Settings by an active staff member
  // (signed state from GET /api/admin/calendar). Anything else is refused before
  // the code is exchanged, so nobody can swap in their own Google calendar.
  const actorId = readCalendarState(url.searchParams.get("state"));
  if (!actorId) return NextResponse.redirect(`${settingsUrl}&calendar_error=invalid_state`);

  const db = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const actor = await db.from("users").select("role, status, deleted_at").eq("id", actorId).maybeSingle();
  const actorRow = actor.data as { role: string | null; status: string | null; deleted_at: string | null } | null;
  if (!actorRow || actorRow.deleted_at || actorRow.status !== "active" || !CALENDAR_ROLES.includes(String(actorRow.role))) {
    return NextResponse.redirect(`${settingsUrl}&calendar_error=not_allowed`);
  }

  let tokens;
  try {
    tokens = await exchangeGoogleCode(code);
  } catch {
    return NextResponse.redirect(`${settingsUrl}&calendar_error=token_exchange_failed`);
  }

  const accountEmail = await getGoogleAccountEmail(tokens.access_token);

  // Deactivate any existing Google integration
  await db
    .from("calendar_integrations")
    .update({ is_active: false })
    .eq("provider", "google");

  // Insert new integration
  const { error: insertError } = await db.from("calendar_integrations").insert({
    provider: "google",
    account_email: accountEmail,
    calendar_id: "primary",
    calendar_name: accountEmail ? `${accountEmail} (primary)` : "Primary calendar",
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_expires_at: tokens.expires_at,
    is_active: true,
  });

  if (insertError) {
    return NextResponse.redirect(`${settingsUrl}&calendar_error=save_failed`);
  }

  return NextResponse.redirect(`${settingsUrl}&calendar_connected=1`);
}
