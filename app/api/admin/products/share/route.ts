import { NextResponse } from "next/server";

import { normalizePhone, sendDocumentEmail, sendDocumentSms } from "@/lib/admin/document-delivery";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";

// Share one or more products by text and/or email from the products workspace
// or the product editor. Staff only. Each channel is sent and reported on its
// own (an SMS can go out even if the email fails). Sends are recorded in
// `messages` the same way invoice/quote delivery records them, and each
// product gets a "product_shared" activity row.

const STAFF_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SMS_MAX = 1600;
const EMAIL_MAX = 10_000;

type Channel = "sms" | "email" | "both";
type ChannelResult = { channel: "sms" | "email"; to: string; ok: boolean; error?: string };

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request, STAFF_ROLES);
  if (verified.error) return verified.error;
  const { adminClient: db, actorId } = verified;

  const body = (await request.json().catch(() => null)) as {
    product_ids?: unknown;
    channel?: unknown;
    to_phone?: unknown;
    to_email?: unknown;
    message?: unknown;
    subject?: unknown;
  } | null;
  if (!body || typeof body !== "object") return jsonError("A JSON body is required.");

  const channel = String(body.channel ?? "") as Channel;
  if (!["sms", "email", "both"].includes(channel)) return jsonError("Channel must be sms, email or both.");
  const wantSms = channel === "sms" || channel === "both";
  const wantEmail = channel === "email" || channel === "both";

  const ids = Array.isArray(body.product_ids) ? [...new Set(body.product_ids.map((id) => String(id)))] : [];
  if (!ids.length) return jsonError("Pick at least one product to share.");
  if (ids.length > 50) return jsonError("Share at most 50 products at a time.");
  if (ids.some((id) => !UUID.test(id))) return jsonError("Every product id must be valid.");

  const message = String(body.message ?? "").trim();
  if (!message) return jsonError("Write a message to send.");
  if (wantSms && message.length > SMS_MAX) return jsonError(`Text messages can be at most ${SMS_MAX} characters (this one is ${message.length}).`);
  if (message.length > EMAIL_MAX) return jsonError(`The message can be at most ${EMAIL_MAX} characters.`);

  const phone = normalizePhone(String(body.to_phone ?? ""));
  const email = String(body.to_email ?? "").trim().toLowerCase();
  if (wantSms) {
    const digits = phone.replace(/\D/g, "");
    if (!digits) return jsonError("Enter a mobile number to text.");
    if (digits.length < 10 || digits.length > 15) return jsonError("That mobile number doesn't look right. Include the area code.");
  }
  if (wantEmail) {
    if (!email) return jsonError("Enter an email address.");
    if (!EMAIL.test(email) || email.length > 254) return jsonError("That email address doesn't look right.");
  }
  // US numbers without a country code: Twilio needs E.164.
  const smsTo = phone.startsWith("+") ? phone : phone.replace(/\D/g, "").length === 10 ? `+1${phone.replace(/\D/g, "")}` : `+${phone.replace(/\D/g, "")}`;

  const loaded = await db.from("products").select("id, name, slug, sku").in("id", ids);
  if (loaded.error) return jsonError(loaded.error.message, 400);
  const products = (loaded.data ?? []) as { id: string; name: string; slug: string; sku: string }[];
  if (products.length !== ids.length) return jsonError("Some of those products no longer exist. Refresh and try again.", 404);

  const subject = String(body.subject ?? "").trim().slice(0, 200) || (products.length === 1 ? `${products[0].name} from ControlP.io` : "Products from ControlP.io");

  // Link the message to a customer account when the address or number matches one.
  let userId: string | null = null;
  const lookup = wantEmail ? await db.from("users").select("id").ilike("email", email.replace(/[%_\\]/g, (c) => `\\${c}`)).limit(1).maybeSingle() : null;
  if (lookup && !lookup.error && lookup.data) userId = (lookup.data as { id: string }).id;

  const results: ChannelResult[] = [];
  if (wantSms) {
    try {
      await sendDocumentSms(smsTo, message);
      results.push({ channel: "sms", to: smsTo, ok: true });
    } catch (error) {
      results.push({ channel: "sms", to: smsTo, ok: false, error: error instanceof Error ? error.message : "The text didn't send." });
    }
  }
  if (wantEmail) {
    try {
      await sendDocumentEmail(email, subject, message);
      results.push({ channel: "email", to: email, ok: true });
    } catch (error) {
      results.push({ channel: "email", to: email, ok: false, error: error instanceof Error ? error.message : "The email didn't send." });
    }
  }

  const sent = results.filter((r) => r.ok);
  const now = new Date().toISOString();
  if (sent.length) {
    const recorded = await db.from("messages").insert(
      sent.map((r) => ({
        user_id: userId,
        order_id: null,
        channel: r.channel,
        direction: "outbound",
        subject: r.channel === "email" ? subject : null,
        body: message,
        sent_at: now,
        created_by: actorId,
      })),
    );
    if (recorded.error) console.error("[products/share] message not recorded:", recorded.error.message);
  }

  await db.from("activity_logs").insert(
    products.map((product) => ({
      actor_id: actorId,
      action: "product_shared",
      entity_type: "product",
      entity_id: product.id,
      details: {
        sku: product.sku,
        channel,
        product_count: products.length,
        results: results.map((r) => ({ channel: r.channel, to: r.to, ok: r.ok, ...(r.error ? { error: r.error } : {}) })),
      },
    })),
  );

  const status = sent.length ? 200 : 502;
  return NextResponse.json(
    {
      ok: sent.length === results.length,
      results,
      ...(sent.length ? {} : { error: results.map((r) => `${r.channel === "sms" ? "Text" : "Email"}: ${r.error}`).join(" · ") }),
    },
    { status },
  );
}
