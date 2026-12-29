import { createHmac, timingSafeEqual } from "node:crypto";

import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { getServerSupabaseConfig } from "@/lib/admin/server-auth";

// Resend delivery events (https://resend.com/docs/dashboard/webhooks).
// Resend signs with Svix: HMAC-SHA256 over "<svix-id>.<svix-timestamp>.<raw body>"
// keyed by the base64 part of RESEND_WEBHOOK_SECRET ("whsec_…"). Every event is
// logged to activity_logs; bounces, complaints and failures also raise an admin
// notification so a bad address on a quote or invoice gets noticed.
// middleware.ts excludes /api/webhooks/ from the host redirect.

const TOLERANCE_SECONDS = 5 * 60;
const ALERT_EVENTS = new Set(["email.bounced", "email.complained", "email.failed", "email.delivery_delayed"]);

function verifySignature(secret: string, id: string, timestamp: string, body: string, header: string): boolean {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();
  // The header is a space-separated list like "v1,<base64> v1,<base64>".
  return header.split(" ").some((part) => {
    const [version, signature] = part.split(",");
    if (version !== "v1" || !signature) return false;
    const given = Buffer.from(signature, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

type ResendEvent = {
  type?: string;
  created_at?: string;
  data?: {
    email_id?: string;
    from?: string;
    to?: string[] | string;
    subject?: string;
    bounce?: { message?: string; type?: string; subType?: string };
    failed?: { reason?: string };
  };
};

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "RESEND_WEBHOOK_SECRET is not configured." }, { status: 500 });

  const id = request.headers.get("svix-id");
  const timestamp = request.headers.get("svix-timestamp");
  const signature = request.headers.get("svix-signature");
  const body = await request.text();
  if (!id || !timestamp || !signature) return NextResponse.json({ error: "Missing signature headers." }, { status: 401 });

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > TOLERANCE_SECONDS) return NextResponse.json({ error: "Stale webhook." }, { status: 401 });
  if (!verifySignature(secret, id, timestamp, body, signature)) return NextResponse.json({ error: "Invalid signature." }, { status: 401 });

  let event: ResendEvent;
  try {
    event = JSON.parse(body) as ResendEvent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const config = getServerSupabaseConfig();
  if (config.error) return config.error;
  const db = createClient(config.supabaseUrl, config.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

  const type = String(event.type || "unknown");
  const data = event.data ?? {};
  const to = Array.isArray(data.to) ? data.to.join(", ") : data.to ?? "";
  const details = {
    webhook_id: id,
    email_id: data.email_id ?? null,
    to,
    from: data.from ?? null,
    subject: data.subject ?? null,
    bounce: data.bounce ?? null,
    failed: data.failed ?? null,
    occurred_at: event.created_at ?? null,
  };

  // Svix retries on failure, so a repeat of the same webhook id is a no-op.
  const seen = await db.from("activity_logs").select("id").eq("action", `resend_${type.replace(/\./g, "_")}`).contains("details", { webhook_id: id }).limit(1);
  if (seen.data?.length) return NextResponse.json({ ok: true, duplicate: true });

  await db.from("activity_logs").insert({
    actor_id: null,
    action: `resend_${type.replace(/\./g, "_")}`,
    entity_type: "email",
    entity_id: null,
    details,
  });

  if (ALERT_EVENTS.has(type)) {
    const label =
      type === "email.bounced" ? "Email bounced" : type === "email.complained" ? "Email marked as spam" : type === "email.failed" ? "Email failed to send" : "Email delivery delayed";
    const reason = data.bounce?.message || data.failed?.reason || "";
    await db.from("admin_notifications").insert({
      type: "email_delivery",
      title: `${label}: ${to || "unknown recipient"}`,
      body: [data.subject ? `Subject: ${data.subject}` : null, reason || null].filter(Boolean).join("\n") || null,
      meta: details,
    });
  }

  return NextResponse.json({ ok: true });
}
