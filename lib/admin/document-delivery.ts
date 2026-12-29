import twilio from "twilio";

import { serverEnv } from "@/lib/admin/server-auth";
import { isEmailConfigured, sendEmail } from "@/lib/email/mailer";

// Email and SMS used to deliver invoices, receipts and quotes. Shared by the
// admin "send" action (app/api/admin/payments/[paymentId]/deliver) and the MCP connector.

export function normalizePhone(value: string | null | undefined) {
  return String(value || "").replace(/[^\d+]/g, "");
}

export async function sendDocumentEmail(to: string, subject: string, body: string) {
  if (!isEmailConfigured()) {
    throw new Error("Email isn't configured: set RESEND_API_KEY (or the SMTP_* variables) to send invoice or receipt emails.");
  }
  await sendEmail({ to, subject, text: body });
}

export async function sendDocumentSms(to: string, body: string) {
  if (!serverEnv("TWILIO_ACCOUNT_SID") || !serverEnv("TWILIO_AUTH_TOKEN") || !serverEnv("TWILIO_PHONE_NUMBER")) {
    throw new Error("Twilio environment variables are required to send invoice or receipt SMS messages.");
  }

  const client = twilio(serverEnv("TWILIO_ACCOUNT_SID"), serverEnv("TWILIO_AUTH_TOKEN"));
  await client.messages.create({ from: serverEnv("TWILIO_PHONE_NUMBER"), to, body });
}
