"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Lock, Mail, MessageSquareText, RotateCcw, Send } from "lucide-react";

import { EmailFrame, SmsBubble } from "@/components/admin/contact-reply-preview";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  CONTACT_FALLBACK,
  DEFAULT_REPLIES,
  LIMITS,
  PLACEHOLDERS,
  renderEmail,
  renderSms,
  REPLY_KEYS,
  REPLY_LABELS,
  samplePerson,
  smsSegments,
  type ReplyKey,
  type ReplyOrg,
  type ReplyTemplate,
  type ReplyTemplates,
} from "@/lib/contact/autoreply";
import { cn } from "@/lib/utils";

import { adminFetch, shortDate } from "./settings-api";

// Settings -> Contact replies: the confirmation email each contact form sends
// (/contact) and the one text message, with a live preview of exactly what
// the person receives. Saves through /api/admin/contact-replies.

type Loaded = {
  templates: ReplyTemplates;
  meta: Partial<Record<ReplyKey, { updatedAt: string | null; updatedBy: string | null }>>;
  org: ReplyOrg;
  tableReady: boolean;
  notice: string | null;
  canEdit: boolean;
  emailReady: boolean;
  smsReady: boolean;
};

const FALLBACK_ORG: ReplyOrg = { name: CONTACT_FALLBACK.name, phone: CONTACT_FALLBACK.phone, email: CONTACT_FALLBACK.email, website: CONTACT_FALLBACK.website };

const same = (a: ReplyTemplate, b: ReplyTemplate) =>
  a.enabled === b.enabled && a.subject === b.subject && a.heading === b.heading && a.body === b.body && a.cta_label === b.cta_label && a.cta_url === b.cta_url;

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children}
      {hint && <p className="text-xs leading-5 text-muted-foreground">{hint}</p>}
      {error && <p className="text-xs leading-5 text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

export function ContactRepliesTab() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<ReplyTemplates>(() => structuredClone(DEFAULT_REPLIES));
  const [active, setActive] = useState<ReplyKey>("new_client");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await adminFetch("/api/admin/contact-replies");
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return setLoadError((body as { error?: string }).error || `Couldn't load contact replies (${res.status}).`);
      const data = body as Loaded;
      setLoaded(data);
      setDrafts(structuredClone(data.templates));
    } catch {
      setLoadError("Couldn't reach the server.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const draft = drafts[active];
  const saved = loaded?.templates[active] ?? DEFAULT_REPLIES[active];
  const dirty = !same(draft, saved);
  const isSms = active === "sms";
  const canEdit = Boolean(loaded?.canEdit && loaded.tableReady);
  const readOnly = !canEdit;
  const org = loaded?.org ?? FALLBACK_ORG;

  const preview = useMemo(() => {
    const person = samplePerson(active);
    return isSms ? { sms: renderSms(draft, person, org) } : { email: renderEmail(draft, person, org) };
  }, [active, draft, isSms, org]);

  const setField = <K extends keyof ReplyTemplate>(key: K, value: ReplyTemplate[K]) => {
    setDrafts((d) => ({ ...d, [active]: { ...d[active], [key]: value } }));
    setErrors((e) => {
      if (!(key in e)) return e;
      const next = { ...e };
      delete next[key as string];
      return next;
    });
    setMsg({});
  };

  const pick = (key: ReplyKey) => {
    setActive(key);
    setErrors({});
    setMsg({});
  };

  const insert = (token: string) => {
    const text = `{{${token}}}`;
    const el = bodyRef.current;
    const body = draft.body;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    setField("body", body.slice(0, start) + text + body.slice(end));
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + text.length, start + text.length);
    });
  };

  const send = async (method: "PUT" | "POST") => {
    setBusy(method === "PUT" ? "save" : "test");
    setMsg({});
    try {
      const res = await adminFetch("/api/admin/contact-replies", {
        method,
        body: JSON.stringify(method === "PUT" ? { key: active, template: draft } : { action: "test", key: active, template: draft }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: string; error?: string; fieldErrors?: Record<string, string>; template?: ReplyTemplate; updatedAt?: string };
      if (!res.ok) {
        setErrors(body.fieldErrors ?? {});
        setMsg({ error: body.error || `Request failed (${res.status}).` });
        return;
      }
      if (method === "PUT" && body.template) {
        const next = body.template;
        setDrafts((d) => ({ ...d, [active]: next }));
        setLoaded((l) => (l ? { ...l, templates: { ...l.templates, [active]: next }, meta: { ...l.meta, [active]: { updatedAt: body.updatedAt ?? null, updatedBy: "you" } } } : l));
      }
      setMsg({ ok: body.ok || "Done." });
    } catch {
      setMsg({ error: "Couldn't reach the server." });
    } finally {
      setBusy(null);
    }
  };

  if (!loaded) {
    return (
      <Card>
        <CardContent className="p-5 text-sm text-muted-foreground">{loadError ?? "Loading contact replies..."}</CardContent>
      </Card>
    );
  }

  const meta = loaded.meta[active];
  const segments = isSms ? smsSegments(preview.sms ?? "") : 0;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><Mail className="h-4 w-4" /> Contact replies</CardTitle>
        <CardDescription>
          When someone sends one of the four forms on the contact page, they get a confirmation email for that form. If they gave a phone number, they also get one short text. Edit the wording here; the preview shows exactly what they receive.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {loaded.notice && <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">{loaded.notice}</div>}
        {!loaded.canEdit && (
          <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Only owners and admins can change the replies. You can view them here.
          </div>
        )}
        {(!loaded.emailReady || !loaded.smsReady) && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
            {!loaded.emailReady && <p>Email isn&apos;t configured on this server, so confirmation emails won&apos;t send (set RESEND_API_KEY, or the SMTP_* variables).</p>}
            {!loaded.smsReady && <p>Texting isn&apos;t configured on this server, so confirmation texts won&apos;t send (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and a Twilio number).</p>}
          </div>
        )}

        <div role="tablist" aria-label="Replies" className="flex flex-wrap gap-2">
          {REPLY_KEYS.map((key) => {
            const t = drafts[key];
            const changed = !same(t, loaded.templates[key]);
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active === key}
                onClick={() => pick(key)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors",
                  active === key ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-muted",
                )}
              >
                {key === "sms" ? <MessageSquareText className="h-3.5 w-3.5" /> : <Mail className="h-3.5 w-3.5" />}
                {REPLY_LABELS[key]}
                <span className={cn("h-1.5 w-1.5 rounded-full", t.enabled ? "bg-emerald-500" : "bg-zinc-400")} title={t.enabled ? "On" : "Off"} />
                {changed && <span className="text-[11px] opacity-70">edited</span>}
              </button>
            );
          })}
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="min-w-0 space-y-4">
            <label className="flex items-center gap-2.5 text-sm font-medium">
              <input type="checkbox" className="h-4 w-4 accent-[#65a30d]" checked={draft.enabled} disabled={readOnly} onChange={(e) => setField("enabled", e.target.checked)} />
              {isSms ? "Text people who give a phone number" : "Send this email"}
            </label>

            {!isSms && (
              <>
                <Field id="cr-subject" label="Subject" error={errors.subject}>
                  <Input id="cr-subject" value={draft.subject} maxLength={LIMITS.subject} readOnly={readOnly} onChange={(e) => setField("subject", e.target.value)} className={cn(errors.subject && "border-red-500/60")} />
                </Field>
                <Field id="cr-heading" label="Heading" error={errors.heading}>
                  <Input id="cr-heading" value={draft.heading} maxLength={LIMITS.heading} readOnly={readOnly} onChange={(e) => setField("heading", e.target.value)} className={cn(errors.heading && "border-red-500/60")} />
                </Field>
              </>
            )}

            <Field
              id="cr-body"
              label={isSms ? "Text message" : "Message"}
              error={errors.body}
              hint={
                isSms ? (
                  <>
                    {(preview.sms ?? "").length} / {LIMITS.sms} characters with a sample name · {segments} {segments === 1 ? "segment" : "segments"}. Keep &quot;Reply STOP to opt out&quot; so carriers deliver it.
                  </>
                ) : (
                  "Leave a blank line between paragraphs. A summary of what they sent appears under the message."
                )
              }
            >
              <Textarea
                id="cr-body"
                ref={bodyRef}
                rows={isSms ? 4 : 8}
                value={draft.body}
                maxLength={isSms ? LIMITS.sms : LIMITS.body}
                readOnly={readOnly}
                onChange={(e) => setField("body", e.target.value)}
                className={cn("resize-y", errors.body && "border-red-500/60")}
              />
            </Field>
            {!readOnly && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                Insert:
                {PLACEHOLDERS.map((p) => (
                  <button key={p} type="button" onClick={() => insert(p)} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground/80 hover:bg-muted/70">
                    {`{{${p}}}`}
                  </button>
                ))}
              </div>
            )}

            {!isSms && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="cr-cta-label" label="Button text" error={errors.cta_label} hint="Leave empty for no button.">
                  <Input id="cr-cta-label" value={draft.cta_label} maxLength={LIMITS.cta_label} readOnly={readOnly} onChange={(e) => setField("cta_label", e.target.value)} className={cn(errors.cta_label && "border-red-500/60")} />
                </Field>
                <Field id="cr-cta-url" label="Button link" error={errors.cta_url} hint="A site path like /shop, or a full https:// link.">
                  <Input id="cr-cta-url" value={draft.cta_url} maxLength={LIMITS.cta_url} readOnly={readOnly} onChange={(e) => setField("cta_url", e.target.value)} className={cn(errors.cta_url && "border-red-500/60")} />
                </Field>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t pt-4">
              <Button type="button" disabled={readOnly || !dirty || busy !== null} onClick={() => void send("PUT")}>
                {busy === "save" ? "Saving..." : "Save"}
              </Button>
              <Button type="button" variant="outline" disabled={readOnly || !dirty || busy !== null} onClick={() => { setDrafts((d) => ({ ...d, [active]: saved })); setErrors({}); setMsg({}); }}>
                Discard changes
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={readOnly || same(draft, DEFAULT_REPLIES[active]) || busy !== null}
                onClick={() => { setDrafts((d) => ({ ...d, [active]: structuredClone(DEFAULT_REPLIES[active]) })); setErrors({}); setMsg({}); }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Use the default wording
              </Button>
              {!isSms && loaded.canEdit && loaded.emailReady && (
                <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => void send("POST")} title="Emails this version (saved or not) to your own address">
                  <Send className="mr-1.5 h-3.5 w-3.5" /> {busy === "test" ? "Sending..." : "Send me a test"}
                </Button>
              )}
            </div>
            <div aria-live="polite" className="min-h-5 text-sm">
              {msg.ok && <p className="text-emerald-700 dark:text-emerald-400">{msg.ok}</p>}
              {msg.error && <p className="text-red-600 dark:text-red-400">{msg.error}</p>}
              {!msg.ok && !msg.error && (
                <p className="text-xs text-muted-foreground">
                  {meta?.updatedAt ? `Last saved ${shortDate(meta.updatedAt)}${meta.updatedBy ? ` by ${meta.updatedBy}` : ""}.` : "Using the default wording."}
                  {dirty && " You have unsaved changes."}
                </p>
              )}
            </div>
          </div>

          <div className="min-w-0 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Preview {!draft.enabled && <span className="ml-1 normal-case tracking-normal text-amber-700 dark:text-amber-400">(turned off, nothing is sent)</span>}
            </p>
            {isSms ? (
              <div className="rounded-xl border bg-muted/30 p-6">
                <SmsBubble body={preview.sms ?? ""} />
              </div>
            ) : (
              preview.email && <EmailFrame html={preview.email.html} subject={preview.email.subject} />
            )}
            <p className="text-xs text-muted-foreground">Shown with a sample person, Alex Rivera. Your business details come from Settings → Organization.</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
