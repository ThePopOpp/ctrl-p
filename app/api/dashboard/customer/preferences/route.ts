import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { isMissingSchema, verifyCustomer } from "@/lib/customer-dashboard/server";

// Customer notification preferences, stored in users.notification_preferences
// (migration 20261231000003_customer_dashboard.sql). Until that migration is
// applied, GET answers { stored: false } and the settings page keeps the
// preferences on the device instead.

const PREFERENCE_KEYS = [
  "email_orders",
  "email_proofs",
  "email_invoices",
  "email_shipping",
  "email_marketing",
  "sms_orders",
  "sms_proofs",
  "sms_urgent",
] as const;

export async function GET(request: Request) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;
  const result = await verified.customer.db
    .from("users")
    .select("notification_preferences, deletion_requested_at")
    .eq("id", verified.customer.actorId)
    .maybeSingle();
  if (isMissingSchema(result.error)) return NextResponse.json({ stored: false, preferences: null, deletion_requested_at: null });
  if (result.error) return jsonError(result.error.message, 400);
  const raw = result.data?.notification_preferences;
  return NextResponse.json({
    stored: true,
    preferences: raw && typeof raw === "object" && Object.keys(raw).length ? raw : null,
    deletion_requested_at: result.data?.deletion_requested_at ?? null,
  });
}

export async function PUT(request: Request) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;
  const body = (await request.json().catch(() => ({}))) as { preferences?: Record<string, unknown> };
  const prefs: Record<string, boolean> = {};
  for (const key of PREFERENCE_KEYS) prefs[key] = body.preferences?.[key] === true;

  const result = await verified.customer.db
    .from("users")
    .update({ notification_preferences: { ...prefs, updated_at: new Date().toISOString() } })
    .eq("id", verified.customer.actorId);
  if (isMissingSchema(result.error)) return NextResponse.json({ stored: false });
  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ stored: true, preferences: prefs });
}
