// Automatic replies to the contact page's forms: a branded confirmation email
// per form and one short text message. Pure and browser-safe, so the admin
// editor previews exactly what the server sends (lib/contact/autoreply-server.ts).
//
// Staff edit the wording in Admin -> Settings -> Contact replies; saved
// wording lives in contact_reply_templates (one row per key) and anything not
// saved uses the defaults below.

import { CONTACT_FORM_TYPES, CONTACT_FORMS, OFFICES, officeAddress, type ContactFormType } from "@/lib/contact/forms";

export const REPLY_TABLE = "contact_reply_templates";
export const REPLY_KEYS = [...CONTACT_FORM_TYPES, "sms"] as const;
export type ReplyKey = (typeof REPLY_KEYS)[number];

export type ReplyTemplate = {
  enabled: boolean;
  /** Email only. */
  subject: string;
  heading: string;
  /** Email: paragraphs separated by blank lines. SMS: the whole text. */
  body: string;
  cta_label: string;
  /** https:// link or a site path like /shop. */
  cta_url: string;
};

export type ReplyTemplates = Record<ReplyKey, ReplyTemplate>;

export const REPLY_LABELS: Record<ReplyKey, string> = {
  new_client: "New clients email",
  existing_client: "Existing clients email",
  affiliate: "Affiliates email",
  designer: "Designers email",
  sms: "Text message",
};

export const LIMITS = { subject: 150, heading: 150, body: 3000, sms: 320, cta_label: 40, cta_url: 300 } as const;

export const PLACEHOLDERS = ["first_name", "last_name", "company", "org_name", "org_phone", "org_email"] as const;
export type PlaceholderKey = (typeof PLACEHOLDERS)[number];

const email = (subject: string, heading: string, body: string, cta_label: string, cta_url: string): ReplyTemplate => ({
  enabled: true,
  subject,
  heading,
  body,
  cta_label,
  cta_url,
});

export const DEFAULT_REPLIES: ReplyTemplates = {
  new_client: email(
    "We received your project details",
    "Thanks, {{first_name}}. We've got your project.",
    "Your project details are with our team. A real person will review them and get back to you within one business day, usually much sooner.\n\nHave artwork or more details to share? Just reply to this email and attach them.",
    "Browse our products",
    "/shop",
  ),
  existing_client: email(
    "We received your request",
    "Thanks, {{first_name}}. Your request is in.",
    "Our service team has your request and will reach out within one business day.\n\nNeed something sooner? Call us at {{org_phone}}.",
    "View your orders",
    "/dashboard/customer/orders",
  ),
  affiliate: email(
    "You're on the Ctrl+P affiliate list",
    "Welcome aboard, {{first_name}}.",
    "Thanks for your interest in partnering with {{org_name}}. Our affiliate program is opening soon, and you'll be among the first to hear when it does.\n\nIn the meantime, take a look at what we make for businesses like yours.",
    "See what we make",
    "/shop",
  ),
  designer: email(
    "Thanks for reaching out to our design team",
    "Thanks, {{first_name}}. We'll take a look.",
    "Our design team will review your work and get back to you.\n\nReady to go further? Create your designer profile to set your rate and availability, and get booked by local businesses.",
    "Create your designer profile",
    "/designers/apply",
  ),
  sms: {
    enabled: true,
    subject: "",
    heading: "",
    body: "Ctrl+P: Thanks {{first_name}}! We received your contact information and someone from our team will be reaching out to you shortly. Reply STOP to opt out.",
    cta_label: "",
    cta_url: "",
  },
};

/** The business details the replies mention. */
export type ReplyOrg = { name: string; phone: string; email: string; website: string };

/** Used until Admin -> Settings -> Organization has them filled in. */
export const CONTACT_FALLBACK = {
  name: "Ctrl+P",
  phone: "(480) 999-9906",
  email: "hello@controlp.io",
  website: "https://controlp.io",
  hours: ["Mon – Fri 8:00 am – 6:00 pm", "Sat 9:00 am – 2:00 pm"],
};

export type ReplyPerson = {
  first_name: string;
  last_name?: string | null;
  company?: string | null;
  form_type: ContactFormType;
  /** What they sent, as label/value pairs, for the summary box. */
  summary?: Array<[string, string]>;
};

// ─── Merging and validation ─────────────────────────────────────────────────

/** Saved rows over the defaults. Unknown keys and bad values are ignored. */
export function mergeReplies(rows: Array<Partial<ReplyTemplate> & { key: string }> | null | undefined): ReplyTemplates {
  const out = structuredClone(DEFAULT_REPLIES) as ReplyTemplates;
  for (const row of rows ?? []) {
    if (!(REPLY_KEYS as readonly string[]).includes(row.key)) continue;
    const key = row.key as ReplyKey;
    const base = out[key];
    out[key] = {
      enabled: typeof row.enabled === "boolean" ? row.enabled : base.enabled,
      subject: typeof row.subject === "string" ? row.subject : base.subject,
      heading: typeof row.heading === "string" ? row.heading : base.heading,
      body: typeof row.body === "string" && row.body.trim() ? row.body : base.body,
      cta_label: typeof row.cta_label === "string" ? row.cta_label : base.cta_label,
      cta_url: typeof row.cta_url === "string" ? row.cta_url : base.cta_url,
    };
  }
  return out;
}

export type ReplyCheck = { ok: true; value: ReplyTemplate } | { ok: false; errors: Record<string, string> };

export function validateReply(key: unknown, input: unknown): ReplyCheck {
  if (!(REPLY_KEYS as readonly string[]).includes(String(key))) return { ok: false, errors: { key: "Unknown reply." } };
  const k = key as ReplyKey;
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const s = (name: string) => (typeof src[name] === "string" ? (src[name] as string).replace(/\r\n/g, "\n").trim() : "");
  const value: ReplyTemplate = {
    enabled: src.enabled !== false,
    subject: s("subject"),
    heading: s("heading"),
    body: s("body"),
    cta_label: s("cta_label"),
    cta_url: s("cta_url"),
  };
  const errors: Record<string, string> = {};
  if (k === "sms") {
    if (!value.body) errors.body = "Write the text message.";
    else if (value.body.length > LIMITS.sms) errors.body = `Keep the text under ${LIMITS.sms} characters.`;
    value.subject = value.heading = value.cta_label = value.cta_url = "";
  } else {
    if (!value.subject) errors.subject = "Add a subject line.";
    else if (value.subject.length > LIMITS.subject) errors.subject = `Keep the subject under ${LIMITS.subject} characters.`;
    if (value.heading.length > LIMITS.heading) errors.heading = `Keep the heading under ${LIMITS.heading} characters.`;
    if (!value.body) errors.body = "Write the message.";
    else if (value.body.length > LIMITS.body) errors.body = `Keep the message under ${LIMITS.body} characters.`;
    if (value.cta_label.length > LIMITS.cta_label) errors.cta_label = `Keep the button text under ${LIMITS.cta_label} characters.`;
    if (value.cta_url.length > LIMITS.cta_url) errors.cta_url = "That link is too long.";
    else if (value.cta_url && !/^(https:\/\/[^\s]+|\/[^\s]*)$/i.test(value.cta_url)) errors.cta_url = "Use a https:// link or a site path like /shop.";
    if (value.cta_label && !value.cta_url) errors.cta_url = "Add the link for the button.";
  }
  const unknown = [value.subject, value.heading, value.body].join(" ").match(/\{\{\s*([\w]+)\s*\}\}/g)?.map((t) => t.replace(/[{}\s]/g, "")).filter((t) => !(PLACEHOLDERS as readonly string[]).includes(t));
  if (unknown?.length) errors.body = errors.body ?? `Unknown placeholder: {{${unknown[0]}}}.`;
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

// ─── Rendering ──────────────────────────────────────────────────────────────

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function values(person: ReplyPerson, org: ReplyOrg): Record<PlaceholderKey, string> {
  return {
    first_name: person.first_name?.trim() || "there",
    last_name: person.last_name?.trim() || "",
    company: person.company?.trim() || "",
    org_name: org.name || CONTACT_FALLBACK.name,
    org_phone: org.phone || CONTACT_FALLBACK.phone,
    org_email: org.email || CONTACT_FALLBACK.email,
  };
}

/** Fills {{placeholders}}; unknown ones are left out. */
export function fillReply(text: string, person: ReplyPerson, org: ReplyOrg, escape = false): string {
  const v = values(person, org);
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => {
    const raw = (v as Record<string, string>)[k] ?? "";
    return escape ? escapeHtml(raw) : raw;
  });
}

export function absoluteUrl(url: string, website: string): string {
  if (/^https:\/\//i.test(url)) return url;
  const base = (/^https:\/\//i.test(website) ? website : CONTACT_FALLBACK.website).replace(/\/+$/, "");
  return `${base}${url.startsWith("/") ? url : `/${url}`}`;
}

export function renderSms(template: ReplyTemplate, person: ReplyPerson, org: ReplyOrg): string {
  return fillReply(template.body, person, org).replace(/\s+\n/g, "\n").trim().slice(0, LIMITS.sms);
}

/** Texts are billed per 160-character segment (70 with emoji or other non-GSM characters). */
export function smsSegments(text: string): number {
  const unicode = /[^\x20-\x7E\n\r£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¡ÄÖÑÜ§¿äöñüà€]/.test(text);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  return text.length <= single ? 1 : Math.ceil(text.length / multi);
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

function logo(): string {
  // The site's wordmark in HTML, so it shows even when images are blocked.
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="border:2px solid #ffffff;border-radius:6px;padding:3px 9px;font:700 15px/1 'Courier New',monospace;color:#ffffff;letter-spacing:1px">ctrl</td>
<td style="padding:0 6px;font:700 16px/1 ${FONT};color:#ffffff">+</td>
<td style="background:#a3e635;border:2px solid #a3e635;border-radius:6px;padding:3px 8px;font:800 15px/1 ${FONT};color:#18181b">P</td>
</tr></table>`;
}

export type RenderedEmail = { subject: string; html: string; text: string };

export function renderEmail(template: ReplyTemplate, person: ReplyPerson, org: ReplyOrg): RenderedEmail {
  const subject = fillReply(template.subject, person, org).replace(/\s+/g, " ").trim();
  const heading = fillReply(template.heading, person, org, true);
  const paragraphs = fillReply(template.body, person, org)
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const ctaUrl = template.cta_url ? absoluteUrl(template.cta_url, org.website) : "";
  const cta = template.cta_label && ctaUrl ? { label: escapeHtml(template.cta_label), url: escapeHtml(ctaUrl) } : null;
  const summary = (person.summary ?? []).filter(([, v]) => v && v.trim()).slice(0, 10);
  const site = escapeHtml((org.website || CONTACT_FALLBACK.website).replace(/\/+$/, ""));
  const phone = escapeHtml(org.phone || CONTACT_FALLBACK.phone);
  const mail = escapeHtml(org.email || CONTACT_FALLBACK.email);
  const name = escapeHtml(org.name || CONTACT_FALLBACK.name);

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:${FONT};color:#18181b">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(paragraphs[0]?.slice(0, 140) ?? "")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border:1px solid #e4e4e7;border-radius:14px;overflow:hidden">
<tr><td style="background:#18181b;padding:20px 28px">${logo()}</td></tr>
<tr><td style="padding:32px 28px 8px">
${heading ? `<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;font-weight:700;letter-spacing:-0.3px;color:#18181b">${heading}</h1>` : ""}
${paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15.5px;line-height:1.6;color:#3f3f46">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("\n")}
</td></tr>
${
  summary.length
    ? `<tr><td style="padding:6px 28px 4px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fafafa;border:1px solid #e4e4e7;border-radius:10px">
<tr><td colspan="2" style="padding:12px 16px 4px;font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#71717a">What you sent us</td></tr>
${summary
  .map(
    ([k, v], i) =>
      `<tr><td style="padding:7px 16px;${i < summary.length - 1 ? "border-bottom:1px solid #f0f0f1;" : ""}font-size:13px;color:#71717a;vertical-align:top;width:40%">${escapeHtml(k)}</td><td style="padding:7px 16px;${i < summary.length - 1 ? "border-bottom:1px solid #f0f0f1;" : ""}font-size:13.5px;color:#18181b;vertical-align:top">${escapeHtml(v.length > 240 ? `${v.slice(0, 240)}…` : v)}</td></tr>`,
  )
  .join("\n")}
<tr><td colspan="2" style="height:6px"></td></tr>
</table></td></tr>`
    : ""
}
${
  cta
    ? `<tr><td style="padding:22px 28px 6px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#18181b;border-radius:10px"><a href="${cta.url}" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none">${cta.label} &rarr;</a></td></tr></table></td></tr>`
    : ""
}
<tr><td style="padding:18px 28px 28px;font-size:13.5px;line-height:1.6;color:#71717a">Questions? Call <a href="tel:${escapeHtml(phone.replace(/[^\d+]/g, ""))}" style="color:#18181b">${phone}</a> or just reply to this email.</td></tr>
<tr><td style="background:#fafafa;border-top:1px solid #e4e4e7;padding:20px 28px;font-size:12px;line-height:1.6;color:#71717a">
<strong style="color:#18181b">${name}</strong> &middot; Signs, banners, wraps and print<br>
${OFFICES.map((o) => `${escapeHtml(o.area)}: ${escapeHtml(officeAddress(o))}`).join("<br>")}<br>
<a href="tel:${escapeHtml(phone.replace(/[^\d+]/g, ""))}" style="color:#71717a">${phone}</a> &middot; <a href="mailto:${mail}" style="color:#71717a">${mail}</a> &middot; <a href="${site}" style="color:#71717a">${site.replace(/^https:\/\//, "")}</a><br>
<span style="color:#a1a1aa">You're getting this because you contacted us at ${site.replace(/^https:\/\//, "")}/contact.</span>
</td></tr>
</table>
</td></tr></table>
</body></html>`;

  const text = [
    fillReply(template.heading, person, org),
    "",
    ...paragraphs.flatMap((p) => [p, ""]),
    ...(summary.length ? ["What you sent us:", ...summary.map(([k, v]) => `- ${k}: ${v}`), ""] : []),
    ...(cta ? [`${template.cta_label}: ${ctaUrl}`, ""] : []),
    `Questions? Call ${org.phone || CONTACT_FALLBACK.phone} or reply to this email.`,
    "",
    `${org.name || CONTACT_FALLBACK.name}`,
    ...OFFICES.map((o) => `${o.area}: ${officeAddress(o)}`),
  ]
    .join("\n")
    .trim();

  return { subject, html, text };
}

/** The "What you sent us" rows: the form's own fields, in order, without contact details or files. */
export function submissionSummary(sub: {
  form_type: ContactFormType;
  company?: string | null;
  message?: string | null;
  details?: Record<string, unknown> | null;
}): Array<[string, string]> {
  const spec = CONTACT_FORMS[sub.form_type];
  if (!spec) return [];
  const skip = new Set(["first_name", "last_name", "email", "phone", "files"]);
  const rows: Array<[string, string]> = [];
  for (const field of spec.fields) {
    if (skip.has(field.key)) continue;
    const raw = field.key === "company" ? sub.company : field.key === "message" ? sub.message : sub.details?.[field.key];
    const value = Array.isArray(raw) ? raw.filter((v) => typeof v === "string").join(", ") : typeof raw === "string" ? raw : "";
    if (value.trim()) rows.push([field.label, value.trim()]);
  }
  return rows;
}

/** A sample person for the admin preview. */
export function samplePerson(key: ReplyKey): ReplyPerson {
  const form_type: ContactFormType = key === "sms" ? "new_client" : key;
  const summaries: Record<ContactFormType, Array<[string, string]>> = {
    new_client: [["What do you need?", "Banners, Signs"], ["Quantity", "2"], ["Needed by", "2027-02-14"], ["Project details", "Grand opening banners for our new bakery."]],
    existing_client: [["Order or invoice number", "CP-10482"], ["Request type", "Reorder"], ["Request details", "Same yard signs as last spring, 50 more please."]],
    affiliate: [["Partner type", "Agency or reseller"], ["Who do you work with?", "Small businesses, Real estate"]],
    designer: [["Portfolio link", "https://example.com/portfolio"], ["Specialties", "Logos & Branding, Signs"]],
  };
  return { first_name: "Alex", last_name: "Rivera", company: "Rivera Bakery", form_type, summary: summaries[form_type] };
}
