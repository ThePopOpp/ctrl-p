import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { DEFAULT_REPLIES, renderEmail, REPLY_KEYS, REPLY_TABLE, samplePerson, validateReply, type ReplyKey } from "@/lib/contact/autoreply";
import { loadReplyTemplates, replyOrg } from "@/lib/contact/autoreply-server";
import { isEmailConfigured, sendEmail } from "@/lib/email/mailer";
import { isMissingTableError } from "@/lib/org/settings";
import { smsNumbers } from "@/lib/pipeline/comm-server";
import { ACCOUNT_ADMIN_ROLES, ADMIN_CONSOLE_ROLES, roleIn } from "@/lib/rbac/roles";

// Admin -> Settings -> Contact replies: the confirmation email each contact
// form sends, and the one text message.
// GET: saved wording (or the defaults), the org details the preview fills in,
// and whether email and texting are set up. Any admin console role.
// PUT { key, template }: validate and save one. Owners and admins only.
// POST { action: "test", key, template }: email a sample of the (unsaved)
// template to the signed-in staff member's own address. Owners and admins.

const MIGRATION = "20270102000002_contact_reply_templates.sql";
const NOT_CREATED = `The contact_reply_templates table isn't created yet (migration ${MIGRATION}).`;
const CANT_SAVE = `${NOT_CREATED} Saving is off until it's applied.`;
const NOT_READY = `${NOT_CREATED} Showing the defaults; saving is off until it's applied.`;

const smsConfigured = () => Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && smsNumbers().length);

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request, ADMIN_CONSOLE_ROLES);
  if (verified.error) return verified.error;

  let loaded;
  try {
    loaded = await loadReplyTemplates(verified.adminClient);
  } catch {
    return jsonError("Couldn't read the contact replies. Try again.", 500);
  }

  const ids = [...new Set(Object.values(loaded.meta).map((m) => m?.updated_by).filter((v): v is string => Boolean(v)))];
  const names: Record<string, string> = {};
  if (ids.length) {
    const { data } = await verified.adminClient.from("users").select("id, full_name, email").in("id", ids);
    for (const u of (data ?? []) as Array<{ id: string; full_name?: string | null; email?: string | null }>) names[u.id] = u.full_name || u.email || "";
  }
  const meta = Object.fromEntries(
    Object.entries(loaded.meta).map(([key, m]) => [key, { updatedAt: m?.updated_at ?? null, updatedBy: m?.updated_by ? names[m.updated_by] || null : null }]),
  );

  return NextResponse.json({
    templates: loaded.templates,
    defaults: DEFAULT_REPLIES,
    meta,
    org: await replyOrg(verified.adminClient),
    tableReady: loaded.tableReady,
    notice: loaded.tableReady ? null : NOT_READY,
    canEdit: roleIn(verified.actor.role, ACCOUNT_ADMIN_ROLES),
    emailReady: isEmailConfigured(),
    smsReady: smsConfigured(),
  });
}

function readBody(body: unknown): { key: ReplyKey; template: unknown } | null {
  if (!body || typeof body !== "object") return null;
  const { key, template } = body as { key?: unknown; template?: unknown };
  if (!(REPLY_KEYS as readonly string[]).includes(String(key)) || !template || typeof template !== "object") return null;
  return { key: key as ReplyKey, template };
}

export async function PUT(request: Request) {
  const verified = await verifyAdminRequest(request, ACCOUNT_ADMIN_ROLES);
  if (verified.error) return verified.error;

  const input = readBody(await request.json().catch(() => null));
  if (!input) return jsonError("Send the reply to save.", 400);
  const checked = validateReply(input.key, input.template);
  if (!checked.ok) {
    return NextResponse.json({ error: Object.values(checked.errors)[0] ?? "Check the highlighted fields.", fieldErrors: checked.errors }, { status: 400 });
  }

  const now = new Date().toISOString();
  const { error } = await verified.adminClient
    .from(REPLY_TABLE)
    .upsert({ key: input.key, ...checked.value, updated_by: verified.actorId, updated_at: now }, { onConflict: "key" });
  if (error) return isMissingTableError(error.message) ? jsonError(CANT_SAVE, 409) : jsonError("Couldn't save. Try again.", 500);

  try {
    await verified.adminClient.from("activity_logs").insert({
      actor_id: verified.actorId,
      action: "contact_reply_updated",
      entity_type: "contact_reply_templates",
      entity_id: null,
      details: { key: input.key, enabled: checked.value.enabled },
    });
  } catch {
    /* audit is best effort */
  }

  return NextResponse.json({ ok: input.key === "sms" ? "Text message saved." : "Email saved.", template: checked.value, updatedAt: now });
}

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request, ACCOUNT_ADMIN_ROLES);
  if (verified.error) return verified.error;

  const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
  if (body?.action !== "test") return jsonError("Unknown action.", 400);
  const input = readBody(body);
  if (!input || input.key === "sms") return jsonError("Pick an email to test.", 400);
  const checked = validateReply(input.key, input.template);
  if (!checked.ok) return NextResponse.json({ error: Object.values(checked.errors)[0], fieldErrors: checked.errors }, { status: 400 });
  if (!isEmailConfigured()) return jsonError("Email isn't configured (set RESEND_API_KEY, or the SMTP_* variables).", 501);

  const { data: me } = await verified.adminClient.from("users").select("email").eq("id", verified.actorId).maybeSingle();
  const to = (me as { email?: string | null } | null)?.email?.trim();
  if (!to) return jsonError("Your account has no email address to send the test to.", 400);

  const mail = renderEmail(checked.value, samplePerson(input.key), await replyOrg(verified.adminClient));
  try {
    await sendEmail({ to, subject: `[Test] ${mail.subject}`, html: mail.html, text: mail.text });
  } catch (error) {
    return jsonError(error instanceof Error ? `The test didn't send: ${error.message}` : "The test didn't send.", 502);
  }
  return NextResponse.json({ ok: `Test sent to ${to}.` });
}
