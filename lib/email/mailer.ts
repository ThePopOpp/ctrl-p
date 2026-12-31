import nodemailer from "nodemailer";

import { integrationValueSync, warmIntegrations } from "@/lib/integrations/runtime";

// The one place the app sends email.
//
// Primary: the Resend HTTP API (RESEND_API_KEY). Fallback: SMTP (SMTP_HOST,
// SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_SECURE), used when Resend isn't
// configured or the API is unreachable / erroring on its side.
//
// Addresses:
//   from     — RESEND_FROM_EMAIL, then EMAIL_FROM, then SMTP_FROM
//   reply-to — RESEND_REPLY_TO, then EMAIL_REPLY_TO, then the from address
//
// Each value can be saved in Admin -> Settings -> Integrations, which wins
// over the Coolify variable of the same name (lib/integrations/runtime.ts).

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 15_000;

function env(name: string) {
  return (integrationValueSync(name) || "").trim();
}

export type MailMessage = {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
  /** A full "Name <addr>" or bare address. Defaults to mailFrom(). */
  from?: string;
  /** Defaults to mailReplyTo(). */
  replyTo?: string;
  cc?: string | string[];
  bcc?: string | string[];
};

export type MailResult = { messageId: string | null; provider: "resend" | "smtp" };

function resendConfigured() {
  return Boolean(env("RESEND_API_KEY"));
}

function smtpConfigured() {
  return Boolean(env("SMTP_HOST") && env("SMTP_USER") && env("SMTP_PASSWORD"));
}

/** True when at least one way of sending email is set up. */
export function isEmailConfigured() {
  return resendConfigured() || smtpConfigured();
}

/** The bare sending address, e.g. hello@controlp.io. */
export function mailFromAddress() {
  const raw = env("RESEND_FROM_EMAIL") || env("EMAIL_FROM") || env("SMTP_FROM");
  // EMAIL_FROM may already be "Name <addr>"; keep only the address.
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).trim();
}

/** The From header. Pass a display name for "Name <addr>". */
export function mailFrom(displayName?: string) {
  const raw = env("RESEND_FROM_EMAIL") || env("EMAIL_FROM") || env("SMTP_FROM");
  if (!displayName) return raw;
  const address = mailFromAddress();
  // Quote names with characters that would break the header.
  const name = /[",<>@;:]/.test(displayName) ? `"${displayName.replace(/"/g, "'")}"` : displayName;
  return address ? `${name} <${address}>` : raw;
}

export function mailReplyTo() {
  return env("RESEND_REPLY_TO") || env("EMAIL_REPLY_TO") || mailFrom();
}

function list(value: string | string[] | undefined) {
  if (!value) return undefined;
  const items = (Array.isArray(value) ? value : value.split(",")).map((v) => v.trim()).filter(Boolean);
  return items.length ? items : undefined;
}

class ResendError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}

async function sendViaResend(message: MailMessage, from: string, replyTo: string): Promise<MailResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: list(message.to),
        subject: message.subject,
        ...(message.html ? { html: message.html } : {}),
        ...(message.text ? { text: message.text } : {}),
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(list(message.cc) ? { cc: list(message.cc) } : {}),
        ...(list(message.bcc) ? { bcc: list(message.bcc) } : {}),
      }),
      signal: controller.signal,
    });
  } catch (error) {
    // Network failure or timeout: Resend never answered, so SMTP may still work.
    throw new ResendError(error instanceof Error ? error.message : "Resend could not be reached.", true);
  } finally {
    clearTimeout(timer);
  }

  const body = (await response.json().catch(() => null)) as { id?: string; message?: string; name?: string } | null;
  if (response.ok) return { messageId: body?.id ?? null, provider: "resend" };

  const detail = body?.message || body?.name || `HTTP ${response.status}`;
  // 400/422 mean the message itself is bad (address, from domain, fields);
  // SMTP would reject it too, so don't send it twice. Auth, rate-limit and
  // server errors are worth one try over SMTP.
  const retryable = response.status >= 500 || [401, 403, 429].includes(response.status);
  throw new ResendError(`Resend rejected the email: ${detail}`, retryable);
}

async function sendViaSmtp(message: MailMessage, from: string, replyTo: string): Promise<MailResult> {
  const port = Number(env("SMTP_PORT") || 465);
  const secureSetting = env("SMTP_SECURE").toLowerCase();
  const transporter = nodemailer.createTransport({
    host: env("SMTP_HOST"),
    port,
    secure: secureSetting ? ["true", "1"].includes(secureSetting) : port === 465,
    auth: { user: env("SMTP_USER"), pass: env("SMTP_PASSWORD") },
  });
  const info = await transporter.sendMail({
    from,
    to: list(message.to),
    cc: list(message.cc),
    bcc: list(message.bcc),
    replyTo: replyTo || undefined,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
  return { messageId: info.messageId ?? null, provider: "smtp" };
}

/** Send one email. Throws with a readable message when it can't be sent. */
export async function sendEmail(message: MailMessage): Promise<MailResult> {
  if (!list(message.to)) throw new Error("Email has no recipient.");
  // Make sure values saved in Settings -> Integrations are loaded before reading them.
  await warmIntegrations();
  if (!isEmailConfigured()) {
    throw new Error("Email isn't configured: set RESEND_API_KEY (or the SMTP_* variables as a fallback).");
  }

  const from = message.from || mailFrom() || env("SMTP_USER");
  if (!from) throw new Error("No sender address: set RESEND_FROM_EMAIL or EMAIL_FROM.");
  const replyTo = message.replyTo || mailReplyTo();

  if (resendConfigured()) {
    try {
      return await sendViaResend(message, from, replyTo);
    } catch (error) {
      const retryable = error instanceof ResendError && error.retryable;
      if (!retryable || !smtpConfigured()) throw error;
      console.warn(`[mailer] ${error instanceof Error ? error.message : "Resend failed"}; falling back to SMTP.`);
    }
  }
  return sendViaSmtp(message, from, replyTo);
}
