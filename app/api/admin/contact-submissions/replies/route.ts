import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { renderEmail, renderSms } from "@/lib/contact/autoreply";
import { loadReplyTemplates, personFor, replyOrg } from "@/lib/contact/autoreply-server";
import { CONTACT_FORM_TYPES, type ContactFormType } from "@/lib/contact/forms";

// GET ?id=<submission id>: the automatic replies for one contact submission.
//   sent:    what actually went out (contact_submissions.replies), including
//            the email's HTML exactly as it was sent.
//   current: what today's wording (Settings -> Contact replies) would send
//            this person, for rows from before replies were recorded.
export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;

  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return jsonError("A submission id is required.", 400);

  const base = "id, form_type, first_name, last_name, company, message, details, phone";
  let row = await verified.adminClient.from("contact_submissions").select(`${base}, replies`).eq("id", id).maybeSingle();
  // Before migration 20270102000002 there's no replies column.
  if (row.error && /replies/.test(row.error.message)) row = await verified.adminClient.from("contact_submissions").select(base).eq("id", id).maybeSingle();
  if (row.error) return jsonError("Couldn't load the replies.", 500);
  if (!row.data) return jsonError("Submission not found.", 404);

  const data = row.data as Record<string, unknown>;
  const sent = data.replies && typeof data.replies === "object" ? data.replies : {};

  let current: { email: { subject: string; html: string; enabled: boolean } | null; sms: { body: string; enabled: boolean } | null } | null = null;
  const formType = String(data.form_type ?? "");
  if ((CONTACT_FORM_TYPES as readonly string[]).includes(formType)) {
    try {
      const { templates } = await loadReplyTemplates(verified.adminClient);
      const org = await replyOrg(verified.adminClient);
      const person = personFor({
        form_type: formType as ContactFormType,
        first_name: String(data.first_name ?? ""),
        last_name: String(data.last_name ?? ""),
        company: (data.company as string | null) ?? null,
        message: String(data.message ?? ""),
        details: (data.details as Record<string, string | string[]>) ?? {},
      });
      const t = templates[formType as ContactFormType];
      const mail = renderEmail(t, person, org);
      current = {
        email: { subject: mail.subject, html: mail.html, enabled: t.enabled },
        sms: data.phone ? { body: renderSms(templates.sms, person, org), enabled: templates.sms.enabled } : null,
      };
    } catch {
      current = null;
    }
  }

  return NextResponse.json({ sent, current });
}
