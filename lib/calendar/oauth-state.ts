// Signed `state` for the Google Calendar connect flow (app/api/admin/calendar
// builds the consent URL, app/api/admin/calendar/callback finishes it).
//
// Without it, anyone could finish an OAuth consent with their OWN Google
// account and send the code to the callback, which would replace the shop's
// calendar connection: new bookings (customer names and emails) would then be
// written into the stranger's calendar. The state ties the callback to a
// signed-in staff member who opened the connect link in the last 2 hours
// (the link is built when the settings page loads, so it can sit for a while).
// Server only (node:crypto).

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const LABEL = "ctrlp-calendar-oauth-state";
export const CALENDAR_STATE_TTL_MS = 2 * 60 * 60 * 1000;

/** Server-only secret the state is signed with (the integrations key, else the service-role key). */
export function calendarStateSecret(env: Record<string, string | undefined> = process.env) {
  return (env.INTEGRATIONS_ENCRYPTION_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
}

function mac(secret: string, body: string) {
  const key = createHmac("sha256", secret).update(LABEL).digest();
  return createHmac("sha256", key).update(body).digest();
}

/** `<payload>.<signature>`, both base64url. Throws when no secret is configured. */
export function createCalendarState(actorId: string, secret = calendarStateSecret(), now = Date.now()) {
  if (!secret) throw new Error("No server secret is configured to sign the calendar OAuth state.");
  const body = Buffer.from(JSON.stringify({ u: actorId, e: now + CALENDAR_STATE_TTL_MS, n: randomBytes(9).toString("base64url") }), "utf8").toString("base64url");
  return `${body}.${mac(secret, body).toString("base64url")}`;
}

/** The staff user id the state was issued to, or null when it is missing, forged or expired. */
export function readCalendarState(state: string | null | undefined, secret = calendarStateSecret(), now = Date.now()): string | null {
  if (!state || !secret) return null;
  const [body, signature] = state.split(".");
  if (!body || !signature) return null;
  const expected = mac(secret, body);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { u?: unknown; e?: unknown };
    if (typeof payload.u !== "string" || !payload.u || typeof payload.e !== "number" || payload.e < now) return null;
    return payload.u;
  } catch {
    return null;
  }
}
