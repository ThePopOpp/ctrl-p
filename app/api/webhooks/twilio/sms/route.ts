import { createClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig } from "@/lib/admin/server-auth";
import { isValidTwilioRequest } from "@/lib/twilio/webhook";

function xmlResponse(status = 200) {
  return new Response("<Response></Response>", {
    status,
    headers: { "content-type": "text/xml" },
  });
}

function normalizePhone(value: string | null | undefined) {
  return String(value || "").replace(/[^\d+]/g, "");
}

// How a US number tends to be stored in users.phone: +14805550142,
// 14805550142, 4805550142, (480) 555-0142, 480-555-0142, 480.555.0142.
function phoneVariants(e164: string) {
  const digits = e164.replace(/\D/g, "");
  const out = new Set<string>([e164, digits]);
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits.length === 10 ? digits : "";
  if (ten) {
    const [a, b, c] = [ten.slice(0, 3), ten.slice(3, 6), ten.slice(6)];
    for (const v of [ten, `1${ten}`, `+1${ten}`, `(${a}) ${b}-${c}`, `${a}-${b}-${c}`, `${a}.${b}.${c}`, `${a} ${b} ${c}`]) out.add(v);
  }
  return [...out].filter(Boolean);
}

export async function POST(request: Request) {
  const form = await request.formData();
  const params = Object.fromEntries(Array.from(form.entries()).map(([key, value]) => [key, String(value)]));

  if (!isValidTwilioRequest(request, "/api/webhooks/twilio/sms", params)) return xmlResponse(403);

  const config = getServerSupabaseConfig();
  if (config.error) return xmlResponse(500);

  const adminClient = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const from = normalizePhone(params.From);
  const body = String(params.Body || "").trim() || "Inbound SMS message.";
  const providerId = String(params.MessageSid || "").trim() || null;

  // users.phone is typed by the account holder and never verified, so a
  // matching number doesn't prove whose text this is: anyone could put someone
  // else's number on their account. The text is never attached to an account
  // (messages and notifications with a user_id are readable by that user).
  // Staff see the likely customer in the subject and the staff-only log
  // instead, and only when exactly one account has the number.
  let match: { id: string; full_name: string | null; email: string | null } | null = null;
  if (from) {
    const userResult = await adminClient
      .from("users")
      .select("id, full_name, email")
      .in("phone", phoneVariants(from))
      .is("deleted_at", null)
      .limit(2);
    if (!userResult.error && userResult.data?.length === 1) match = userResult.data[0];
  }
  const likely = match ? match.full_name || match.email : null;

  await adminClient.from("messages").insert({
    user_id: null,
    order_id: null,
    channel: "sms",
    direction: "inbound",
    subject: from ? `SMS from ${from}${likely ? ` (likely ${likely})` : ""}` : "Inbound SMS",
    body,
    internal_only: false,
    sent_at: new Date().toISOString(),
    created_by: null,
  });

  if (providerId) {
    await adminClient.from("notifications").insert({
      user_id: null,
      order_id: null,
      event_key: "twilio.sms.inbound",
      channel: "sms",
      status: "received",
      provider_id: providerId,
      payload: { ...params, likely_user_id: match?.id ?? null, phone_verified: false },
      sent_at: new Date().toISOString(),
    });
  }

  return xmlResponse();
}
