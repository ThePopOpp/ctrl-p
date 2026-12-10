import nodemailer from "nodemailer";
import twilio from "twilio";

import { serverEnv } from "@/lib/admin/server-auth";

// Email and SMS used to deliver invoices, receipts and quotes. Shared by the
// admin "send" action (app/api/admin/payments/[paymentId]/deliver) and the MCP connector.

function asBoolean(value: string) {
  return value.toLowerCase() === "true" || value === "1";
}

export function normalizePhone(value: string | null | undefined) {
  return String(value || "").replace(/[^\d+]/g, "");
}

export async function sendDocumentEmail(to: string, subject: string, body: string) {
  if (!serverEnv("SMTP_HOST") || !serverEnv("SMTP_PORT") || !serverEnv("SMTP_USER") || !serverEnv("SMTP_PASSWORD")) {
    throw new Error("SMTP environment variables are required to send invoice or receipt emails.");
  }

  const transporter = nodemailer.createTransport({
    host: serverEnv("SMTP_HOST"),
    port: Number(serverEnv("SMTP_PORT") || 465),
    secure: asBoolean(serverEnv("SMTP_SECURE") || "true"),
    auth: {
      user: serverEnv("SMTP_USER"),
      pass: serverEnv("SMTP_PASSWORD"),
    },
  });

  const from = serverEnv("EMAIL_FROM") || serverEnv("SMTP_USER");
  const replyTo = serverEnv("EMAIL_REPLY_TO") || from;
  await transporter.sendMail({ from, replyTo, to, subject, text: body });
}

export async function sendDocumentSms(to: string, body: string) {
  if (!serverEnv("TWILIO_ACCOUNT_SID") || !serverEnv("TWILIO_AUTH_TOKEN") || !serverEnv("TWILIO_PHONE_NUMBER")) {
    throw new Error("Twilio environment variables are required to send invoice or receipt SMS messages.");
  }

  const client = twilio(serverEnv("TWILIO_ACCOUNT_SID"), serverEnv("TWILIO_AUTH_TOKEN"));
  await client.messages.create({ from: serverEnv("TWILIO_PHONE_NUMBER"), to, body });
}
