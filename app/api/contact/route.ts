import { randomUUID } from "node:crypto";

import { after, NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  acceptsFiles,
  checkUpload,
  CONTACT_BUCKET,
  CONTACT_FORMS,
  MAX_FILES,
  safeFileName,
  validateContact,
  type ContactValues,
} from "@/lib/contact/forms";
import { sendContactReplies } from "@/lib/contact/autoreply-server";
import { publicFormLimiter, rateLimitResponse } from "@/lib/security/public-rate-limit";

function env(key: string) {
  return process.env[key] ?? "";
}

function adminDb(): SupabaseClient | null {
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

const bad = (error: string, status = 400, errors?: Record<string, string>) => NextResponse.json({ error, ...(errors ? { errors } : {}) }, { status });

export async function POST(request: Request) {
  const limited = await rateLimitResponse(request, publicFormLimiter, "contact");
  if (limited) return limited;

  const type = request.headers.get("content-type") ?? "";
  if (type.startsWith("multipart/form-data")) return formSubmission(request);
  return legacySubmission(request);
}

// ─── The contact page's four forms (multipart, optional files) ──────────────

type Attachment = { path: string; name: string; size: number; type: string };

async function formSubmission(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return bad("That form couldn't be read. Please try again.");
  }

  // A hidden field people can't see; bots fill it. Pretend it worked.
  if (String(form.get("company_website") ?? "").trim()) return NextResponse.json({ ok: true });

  let values: ContactValues = {};
  try {
    values = JSON.parse(String(form.get("payload") ?? "{}")) as ContactValues;
  } catch {
    return bad("That form couldn't be read. Please try again.");
  }
  const checked = validateContact(form.get("form_type"), values);
  if (!checked.ok) return bad("Some details need another look.", 400, checked.errors);
  const sub = checked.value;

  const files = form.getAll("files").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f && (f as File).size > 0);
  if (files.length && !acceptsFiles(sub.form_type)) return bad("This form doesn't take files.");
  if (files.length > MAX_FILES) return bad(`Attach up to ${MAX_FILES} files.`);
  for (const f of files) {
    const problem = checkUpload(f.name, f.size);
    if (problem) return bad(problem, 400, { files: problem });
  }

  const db = adminDb();
  if (!db) return bad("Messages can't be saved right now. Please call or email us.", 503);

  const id = randomUUID();
  const attachments: Attachment[] = [];
  for (const [i, f] of files.entries()) {
    const path = `contact/${id}/${i + 1}-${safeFileName(f.name)}`;
    const up = await db.storage.from(CONTACT_BUCKET).upload(path, Buffer.from(await f.arrayBuffer()), {
      contentType: f.type || "application/octet-stream",
      upsert: false,
    });
    if (up.error) {
      await removeFiles(db, attachments);
      return bad("A file couldn't be uploaded. Try again, or send it by email.", 500);
    }
    attachments.push({ path, name: f.name.slice(0, 200), size: f.size, type: f.type || "" });
  }

  const now = new Date().toISOString();
  const insert = await db.from("contact_submissions").insert({
    id,
    form_type: sub.form_type,
    first_name: sub.first_name,
    last_name: sub.last_name,
    email: sub.email,
    phone: sub.phone,
    company: sub.company,
    subject: sub.subject,
    message: sub.message,
    details: sub.details,
    attachments,
    status: "new",
    created_at: now,
  });
  if (insert.error) {
    await removeFiles(db, attachments);
    return bad("Your message couldn't be saved. Please call or email us.", 500);
  }

  // Staff see it in Communications -> Messages -> Contact Page (and
  // Affiliates). No copy goes to the messages table: its channel enum has no
  // contact-form value, so the old form's copy there never saved either.

  // The confirmation email (and a text when they gave a phone number) go out
  // after the response, so the visitor doesn't wait on Resend or Twilio. The
  // wording is edited in Admin -> Settings -> Contact replies.
  after(async () => {
    try {
      await sendContactReplies(db, id, sub);
    } catch (error) {
      console.error("[contact] auto-reply failed:", error instanceof Error ? error.message : error);
    }
  });

  return NextResponse.json({ ok: true, thanks: CONTACT_FORMS[sub.form_type].thanks });
}

async function removeFiles(db: SupabaseClient, attachments: Attachment[]) {
  if (attachments.length) await db.storage.from(CONTACT_BUCKET).remove(attachments.map((a) => a.path));
}

// ─── The original single form (JSON); the shop's quote request still uses it ─

async function legacySubmission(request: Request) {
  try {
    const body = await request.json();
    const { first_name, last_name, email, phone, company, subject, message } = body;

    if (!first_name || !email || !message) {
      return bad("Missing required fields.");
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(String(email))) {
      return bad("Invalid email address.");
    }

    const db = adminDb();
    if (db) {
      const cleanFirst = String(first_name).trim().slice(0, 80);
      const cleanLast = last_name ? String(last_name).trim().slice(0, 80) : null;
      const cleanEmail = String(email).trim().toLowerCase().slice(0, 320);
      const cleanPhone = phone ? String(phone).trim().slice(0, 40) : null;
      const cleanCompany = company ? String(company).trim().slice(0, 120) : null;
      const cleanSubject = subject ? String(subject).trim().slice(0, 200) : null;
      const cleanMessage = String(message).trim().slice(0, 8000);
      const now = new Date().toISOString();

      const fullName = [cleanFirst, cleanLast].filter(Boolean).join(" ");
      const messageSubject = cleanSubject || `Contact form — ${fullName}`;

      await Promise.all([
        db.from("contact_submissions").insert({
          first_name: cleanFirst,
          last_name: cleanLast,
          email: cleanEmail,
          phone: cleanPhone,
          company: cleanCompany,
          subject: cleanSubject,
          message: cleanMessage,
          created_at: now,
          status: "new",
        }),
        db.from("messages").insert({
          subject: messageSubject,
          body: [
            `From: ${fullName}`,
            cleanEmail,
            cleanPhone ? `Phone: ${cleanPhone}` : null,
            cleanCompany ? `Company: ${cleanCompany}` : null,
            cleanSubject ? `Re: ${cleanSubject}` : null,
            "",
            cleanMessage,
          ].filter(v => v !== null).join("\n"),
          channel: "contact_form",
          direction: "inbound",
          read_at: null,
          created_at: now,
        }),
      ]);
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
