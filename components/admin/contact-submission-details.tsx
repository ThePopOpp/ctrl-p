"use client";

import { useEffect, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { detailLabel, FORM_TYPE_LABEL, type StoredFormType } from "@/lib/contact/forms";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

// The extra answers a contact form sent (details) and its files, for the
// submission sheets in Communications -> Messages and Affiliates.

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

  if (!details.length && !fileCount) return null;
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
    </div>
  );
}
