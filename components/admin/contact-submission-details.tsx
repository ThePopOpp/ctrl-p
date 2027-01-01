"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, FileText, Loader2, Mail, MessageSquareText } from "lucide-react";

import { EmailFrame } from "@/components/admin/contact-reply-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { detailLabel, FORM_TYPE_LABEL, type StoredFormType } from "@/lib/contact/forms";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

// The extra answers a contact form sent (details), its files, and the
// automatic email and text the person got back, for the submission sheets in
// Communications -> Messages and Affiliates.

export type SubmissionExtras = {
  id: string;
  form_type?: StoredFormType | null;
  details?: Record<string, unknown> | null;
  attachments?: unknown[] | null;
};

const TONES: Record<StoredFormType, string> = {
  new_client: "bg-lime-500/15 text-lime-800 dark:text-lime-300",
  existing_client: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  affiliate: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  designer: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  general: "bg-secondary text-secondary-foreground",
};

export function FormTypeBadge({ type, className }: { type?: string | null; className?: string }) {
  const t = (type && type in FORM_TYPE_LABEL ? type : "general") as StoredFormType;
  return <Badge className={cn("whitespace-nowrap", TONES[t], className)}>{FORM_TYPE_LABEL[t]}</Badge>;
}

function show(value: unknown): string {
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (value == null) return "";
  return String(value);
}

type FileLink = { name: string; size: number | null; url: string | null };

export function ContactSubmissionDetails({ submission }: { submission: SubmissionExtras }) {
  const details = Object.entries(submission.details ?? {}).filter(([, v]) => show(v).trim());
  const fileCount = Array.isArray(submission.attachments) ? submission.attachments.length : 0;
  const [files, setFiles] = useState<FileLink[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setFiles(null);
    setError("");
    if (!fileCount) return;
    let alive = true;
    (async () => {
      try {
        const session = await getSupabaseBrowserClient()?.auth.getSession();
        const token = session?.data.session?.access_token ?? "";
        const res = await fetch(`/api/admin/contact-submissions/files?id=${encodeURIComponent(submission.id)}`, { headers: { authorization: `Bearer ${token}` } });
        const data = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok) setError(data.error || "Couldn't load the files.");
        else setFiles(data.files ?? []);
      } catch {
        if (alive) setError("Couldn't load the files.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [submission.id, fileCount]);

  const isForm = Boolean(submission.form_type && submission.form_type !== "general");
  if (!details.length && !fileCount && !isForm) return null;
  return (
    <div className="mt-4 space-y-4">
      {details.length > 0 && (
        <div>
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Form answers</div>
          <dl className="grid gap-x-4 gap-y-2 rounded-xl border bg-background/40 p-4 text-sm sm:grid-cols-2">
            {details.map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-[11px] text-muted-foreground">{detailLabel(k)}</dt>
                <dd className="break-words font-medium">
                  {typeof v === "string" && /^https?:\/\//i.test(v) ? (
                    <a href={v} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">{v}</a>
                  ) : (
                    show(v)
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {fileCount > 0 && (
        <div>
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Files</div>
          {error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : !files ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Loading files…</p>
          ) : (
            <ul className="space-y-1.5">
              {files.map((f) => (
                <li key={f.name} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  {f.size != null && <span className="text-xs text-muted-foreground">{(f.size / 1024 / 1024).toFixed(1)} MB</span>}
                  {f.url && (
                    <a href={f.url} className="inline-flex items-center gap-1 text-xs font-medium underline underline-offset-2">
                      <Download className="h-3.5 w-3.5" />Download
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {isForm && <ContactSubmissionReplies id={submission.id} />}
    </div>
  );
}

// ─── Automatic replies ──────────────────────────────────────────────────────

type SentEmail = { status: "sent" | "failed" | "skipped"; at: string; subject?: string; html?: string; reason?: string };
type SentSms = { status: "sent" | "failed" | "skipped"; at: string; to?: string; body?: string; reason?: string };
type RepliesResponse = {
  sent: { email?: SentEmail; sms?: SentSms };
  current: { email: { subject: string; html: string; enabled: boolean } | null; sms: { body: string; enabled: boolean } | null } | null;
};

const STATUS: Record<SentEmail["status"], { label: string; tone: string }> = {
  sent: { label: "Sent", tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  failed: { label: "Failed", tone: "bg-red-500/10 text-red-700 dark:text-red-300" },
  skipped: { label: "Not sent", tone: "bg-secondary text-secondary-foreground" },
};

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function StatusLine({ item }: { item?: { status: SentEmail["status"]; at: string; reason?: string } }) {
  if (!item) return <Badge className="bg-secondary text-secondary-foreground">Not recorded</Badge>;
  const s = STATUS[item.status] ?? STATUS.skipped;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <Badge className={s.tone}>{s.label}</Badge>
      <span className="text-xs text-muted-foreground">{when(item.at)}</span>
      {item.reason && <span className="text-xs text-muted-foreground">· {item.reason}</span>}
    </span>
  );
}

export function ContactSubmissionReplies({ id }: { id: string }) {
  const [data, setData] = useState<RepliesResponse | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setData(null);
    setError("");
    let alive = true;
    (async () => {
      try {
        const session = await getSupabaseBrowserClient()?.auth.getSession();
        const token = session?.data.session?.access_token ?? "";
        const res = await fetch(`/api/admin/contact-submissions/replies?id=${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${token}` } });
        const body = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok) setError(body.error || "Couldn't load the replies.");
        else setData(body as RepliesResponse);
      } catch {
        if (alive) setError("Couldn't load the replies.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  const email = data?.sent.email;
  const sms = data?.sent.sms;
  // The exact email they got; for older rows, what today's wording would send.
  const shown = email?.html ? { subject: email.subject ?? "", html: email.html, recorded: true } : data?.current?.email ? { ...data.current.email, recorded: false } : null;
  const smsBody = sms?.body ?? data?.current?.sms?.body ?? "";

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Automatic replies</span>
        <Link href="/admin/settings?tab=contact-replies" className="text-xs font-medium underline underline-offset-2">Edit wording</Link>
      </div>
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : !data ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Loading replies…</p>
      ) : (
        <div className="divide-y rounded-xl border bg-background/40 text-sm">
          <div className="flex flex-wrap items-center gap-3 p-3">
            <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="truncate font-medium">{shown?.subject || "Confirmation email"}</div>
              <StatusLine item={email} />
            </div>
            {shown && (
              <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>View email</Button>
            )}
          </div>
          {(sms || smsBody) && (
            <div className="flex items-start gap-3 p-3">
              <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1 space-y-1">
                <StatusLine item={sms} />
                {smsBody && <p className="whitespace-pre-wrap break-words rounded-lg bg-muted/60 px-3 py-2 text-[13px] leading-snug">{smsBody}</p>}
              </div>
            </div>
          )}
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Confirmation email</DialogTitle>
            <DialogDescription>
              {shown?.recorded ? "Exactly as it was sent." : "No send was recorded for this submission. This is what the current wording would send."}
            </DialogDescription>
          </DialogHeader>
          {shown && <EmailFrame html={shown.html} subject={shown.subject} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
