// Server side of the contact page's automatic replies: loads the saved wording,
// sends the confirmation email and text, and records what went out on the
// submission (contact_submissions.replies) so staff can see it.

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  CONTACT_FALLBACK,
  mergeReplies,
  renderEmail,
  renderSms,
  REPLY_KEYS,
  REPLY_TABLE,
  submissionSummary,
  type ReplyKey,
  type ReplyOrg,
  type ReplyPerson,
  type ReplyTemplates,
} from "@/lib/contact/autoreply";
import type { CleanSubmission } from "@/lib/contact/forms";
import { isEmailConfigured, sendEmail } from "@/lib/email/mailer";
import { loadOrgSettings, isMissingTableError } from "@/lib/org/settings";
import { sendSmsMessage, toE164 } from "@/lib/pipeline/comm-server";

export const REPLY_COLUMNS = "key, enabled, subject, heading, body, cta_label, cta_url, updated_at, updated_by";

export type ReplyMeta = Partial<Record<ReplyKey, { updated_at: string | null; updated_by: string | null }>>;

export async function loadReplyTemplates(db: SupabaseClient): Promise<{ templates: ReplyTemplates; meta: ReplyMeta; tableReady: boolean }> {
  const { data, error } = await db.from(REPLY_TABLE).select(REPLY_COLUMNS);
  if (error) {
    // Before the migration runs, everything uses the defaults.
    if (isMissingTableError(error.message)) return { templates: mergeReplies([]), meta: {}, tableReady: false };
    throw new Error(error.message);
  }
  const rows = (data ?? []) as Array<Record<string, unknown> & { key: string }>;
  const meta: ReplyMeta = {};
  for (const row of rows) {
    if ((REPLY_KEYS as readonly string[]).includes(row.key)) {
      meta[row.key as ReplyKey] = { updated_at: (row.updated_at as string) ?? null, updated_by: (row.updated_by as string) ?? null };
    }
  }
  return { templates: mergeReplies(rows), meta, tableReady: true };
}

export async function replyOrg(db?: SupabaseClient): Promise<ReplyOrg> {
  try {
    const org = await loadOrgSettings(db ? { db } : {});
    return {
      name: org.name?.trim() || CONTACT_FALLBACK.name,
      phone: org.phone?.trim() || CONTACT_FALLBACK.phone,
      email: org.contact_email?.trim() || CONTACT_FALLBACK.email,
      website: org.website?.trim() || CONTACT_FALLBACK.website,
    };
  } catch {
    return { name: CONTACT_FALLBACK.name, phone: CONTACT_FALLBACK.phone, email: CONTACT_FALLBACK.email, website: CONTACT_FALLBACK.website };
  }
}

/** What went out, stored on contact_submissions.replies. */
export type SentReplies = {
  email?:
    | { status: "sent"; at: string; subject: string; html: string; provider: string; id: string | null }
    | { status: "failed" | "skipped"; at: string; subject?: string; html?: string; reason: string };
  sms?:
    | { status: "sent"; at: string; to: string; body: string; sid: string }
    | { status: "failed" | "skipped"; at: string; to?: string; body?: string; reason: string };
};

export function personFor(sub: Pick<CleanSubmission, "first_name" | "last_name" | "company" | "form_type" | "message" | "details">): ReplyPerson {
  return {
    first_name: sub.first_name,
    last_name: sub.last_name,
    company: sub.company,
    form_type: sub.form_type,
    summary: submissionSummary(sub),
  };
}

/**
 * Sends the confirmation email (and a text when they gave a phone number),
 * then records the outcome on the submission. Never throws: a failed send
 * must not lose the submission itself.
 */
export async function sendContactReplies(db: SupabaseClient, id: string, sub: CleanSubmission): Promise<SentReplies> {
  const at = () => new Date().toISOString();
  const out: SentReplies = {};
  let templates: ReplyTemplates;
  try {
    templates = (await loadReplyTemplates(db)).templates;
  } catch {
    templates = mergeReplies([]);
  }
  const org = await replyOrg(db);
  const person = personFor(sub);

  const emailTask = (async () => {
    const template = templates[sub.form_type];
    if (!template.enabled) return void (out.email = { status: "skipped", at: at(), reason: "This form's email is turned off." });
    const mail = renderEmail(template, person, org);
    if (!isEmailConfigured()) return void (out.email = { status: "skipped", at: at(), subject: mail.subject, html: mail.html, reason: "Email isn't configured." });
    try {
      const sent = await sendEmail({ to: sub.email, subject: mail.subject, html: mail.html, text: mail.text });
      out.email = { status: "sent", at: at(), subject: mail.subject, html: mail.html, provider: sent.provider, id: sent.messageId };
    } catch (error) {
      out.email = { status: "failed", at: at(), subject: mail.subject, html: mail.html, reason: error instanceof Error ? error.message.slice(0, 300) : "Send failed." };
    }
  })();

  const smsTask = (async () => {
    if (!sub.phone) return;
    const to = toE164(sub.phone);
    const template = templates.sms;
    if (!template.enabled) return void (out.sms = { status: "skipped", at: at(), to, reason: "The text message is turned off." });
    const body = renderSms(template, person, org);
    const sent = await sendSmsMessage({ to: sub.phone, body });
    out.sms = sent.ok
      ? { status: "sent", at: at(), to: sent.to, body, sid: sent.sid }
      : { status: sent.status === 501 ? "skipped" : "failed", at: at(), to, body, reason: sent.error.slice(0, 300) };
  })();

  await Promise.allSettled([emailTask, smsTask]);

  const saved = await db.from("contact_submissions").update({ replies: out }).eq("id", id);
  if (saved.error && !/replies/.test(saved.error.message)) {
    console.error("[contact] couldn't record auto-replies:", saved.error.message);
  }
  return out;
}
