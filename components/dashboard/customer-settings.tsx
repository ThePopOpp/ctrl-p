"use client";

import { useEffect, useState } from "react";
import { Bell, KeyRound, Loader2, LogOut, Monitor, ShieldCheck, Trash2 } from "lucide-react";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CustomerShell, PageHeader, customerFetch, fmtDate, useCustomerPage } from "@/components/dashboard/customer-shell";

type NotifPrefs = {
  email_orders: boolean;
  email_proofs: boolean;
  email_invoices: boolean;
  email_shipping: boolean;
  email_marketing: boolean;
  sms_orders: boolean;
  sms_proofs: boolean;
  sms_urgent: boolean;
};

const NOTIF_DEFAULTS: NotifPrefs = {
  email_orders: true,
  email_proofs: true,
  email_invoices: true,
  email_shipping: true,
  email_marketing: false,
  sms_orders: false,
  sms_proofs: false,
  sms_urgent: false,
};

const LOCAL_KEY = "controlp_notif_prefs";

const EMAIL_OPTIONS: { key: keyof NotifPrefs; label: string; description: string }[] = [
  { key: "email_orders", label: "Order updates", description: "Status changes and production milestones" },
  { key: "email_proofs", label: "Proofs", description: "When a proof is ready for your review" },
  { key: "email_invoices", label: "Invoices & receipts", description: "Payment due reminders and confirmations" },
  { key: "email_shipping", label: "Shipping", description: "Tracking and delivery notices" },
  { key: "email_marketing", label: "News & offers", description: "New products, promotions and tips" },
];

const SMS_OPTIONS: { key: keyof NotifPrefs; label: string; description: string }[] = [
  { key: "sms_orders", label: "Order updates", description: "Status changes by text" },
  { key: "sms_proofs", label: "Proof alerts", description: "Text when a proof is ready" },
  { key: "sms_urgent", label: "Urgent only", description: "Only when we need you to act" },
];

function readLocal(): NotifPrefs {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    return raw ? { ...NOTIF_DEFAULTS, ...JSON.parse(raw) } : { ...NOTIF_DEFAULTS };
  } catch {
    return { ...NOTIF_DEFAULTS };
  }
}

export function CustomerSettings() {
  const { data, theme, setTheme, getToken, signOut, shellProps } = useCustomerPage("Settings");
  const profile = data?.profile ?? null;

  const [prefs, setPrefs] = useState<NotifPrefs>(NOTIF_DEFAULTS);
  const [prefsStored, setPrefsStored] = useState<boolean | null>(null);
  const [prefsDirty, setPrefsDirty] = useState(false);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [deletionRequestedAt, setDeletionRequestedAt] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  function flash(text: string, tone: "ok" | "error" = "ok") {
    setToast({ tone, text });
    window.setTimeout(() => setToast(null), 4500);
  }

  useEffect(() => {
    if (!data) return;
    customerFetch<{ stored: boolean; preferences: Partial<NotifPrefs> | null; deletion_requested_at: string | null }>(getToken, "/api/dashboard/customer/preferences")
      .then((res) => {
        setPrefsStored(res.stored);
        setPrefs(res.stored && res.preferences ? { ...NOTIF_DEFAULTS, ...res.preferences } : readLocal());
        setDeletionRequestedAt(res.deletion_requested_at);
      })
      .catch(() => {
        setPrefsStored(false);
        setPrefs(readLocal());
      });
  }, [data, getToken]);

  function toggle(key: keyof NotifPrefs) {
    setPrefs((p) => ({ ...p, [key]: !p[key] }));
    setPrefsDirty(true);
  }

  async function savePrefs() {
    setPrefsSaving(true);
    try {
      window.localStorage.setItem(LOCAL_KEY, JSON.stringify(prefs));
      const res = await customerFetch<{ stored: boolean }>(getToken, "/api/dashboard/customer/preferences", { method: "PUT", body: JSON.stringify({ preferences: prefs }) });
      setPrefsStored(res.stored);
      setPrefsDirty(false);
      flash(res.stored ? "Notification preferences saved." : "Saved on this device.");
    } catch (e) {
      flash(e instanceof Error ? e.message : "Could not save your preferences.", "error");
    } finally {
      setPrefsSaving(false);
    }
  }

  return (
    <CustomerShell {...shellProps}>
      {toast && (
        <div role="status" className={cn("fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border bg-card px-5 py-3 text-sm shadow-xl", toast.tone === "error" && "border-red-500/40 text-red-700 dark:text-red-300")}>
          {toast.text}
        </div>
      )}
      {data && profile && (
        <>
          <PageHeader title="Settings" description="Notifications, security and account options." actions={<Button variant="outline" asChild><a href="/dashboard/customer/profile">Edit profile</a></Button>} />

          <div className="space-y-4">
            {/* Notifications */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base"><Bell className="h-4 w-4 text-primary" />Notifications</CardTitle>
                    <CardDescription>
                      Choose what we send you. Messages about an order you need to act on (like a failed payment) are always sent.
                      {prefsStored === false && " These choices are saved on this device for now."}
                    </CardDescription>
                  </div>
                  <Button size="sm" onClick={savePrefs} disabled={!prefsDirty || prefsSaving}>
                    {prefsSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{prefsDirty ? "Save" : "Saved"}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                {prefsStored === null ? (
                  <div className="h-24 animate-pulse rounded-lg bg-muted/60" />
                ) : (
                  <>
                    <PrefGroup title="Email" options={EMAIL_OPTIONS} prefs={prefs} onToggle={toggle} />
                    <PrefGroup title="Text messages" options={SMS_OPTIONS} prefs={prefs} onToggle={toggle} disabled={!profile.phone} />
                    {!profile.phone && (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        Add a phone number to your <a href="/dashboard/customer/profile" className="underline">profile</a> to get text updates.
                      </p>
                    )}
                  </>
                )}
              </CardContent>
            </Card>

            <SecurityCard email={profile.email} onSignOut={signOut} flash={flash} />

            {/* Appearance */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base"><Monitor className="h-4 w-4 text-primary" />Appearance</CardTitle>
                <CardDescription>How the dashboard looks on this device.</CardDescription>
              </CardHeader>
              <CardContent>
                <Select value={theme} onValueChange={(v) => setTheme(v as "light" | "dark")}>
                  <SelectTrigger className="w-40" aria-label="Theme"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="dark">Dark</SelectItem>
                    <SelectItem value="light">Light</SelectItem>
                  </SelectContent>
                </Select>
              </CardContent>
            </Card>

            <DeleteAccountCard
              email={profile.email}
              createdAt={profile.created_at ?? null}
              requestedAt={deletionRequestedAt}
              getToken={getToken}
              onRequested={(at) => { setDeletionRequestedAt(at); flash("Request sent. We'll confirm by email within 1-2 business days."); }}
              flash={flash}
            />
          </div>
        </>
      )}
    </CustomerShell>
  );
}

function PrefGroup({ title, options, prefs, onToggle, disabled }: { title: string; options: typeof EMAIL_OPTIONS; prefs: NotifPrefs; onToggle: (k: keyof NotifPrefs) => void; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled} className={cn(disabled && "opacity-60")}>
      <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(({ key, label, description }) => (
          <label key={key} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-accent/40", prefs[key] ? "border-primary/30 bg-primary/5" : "bg-background/35")}>
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={prefs[key]} onChange={() => onToggle(key)} />
            <span>
              <span className="block text-sm font-medium">{label}</span>
              <span className="block text-xs text-muted-foreground">{description}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SecurityCard({ email, onSignOut, flash }: { email: string | null; onSignOut: () => void; flash: (t: string, tone?: "ok" | "error") => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState<"" | "password" | "reset" | "others" | "all">("");
  const [error, setError] = useState("");

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("The passwords don't match.");
    const db = getSupabaseBrowserClient();
    if (!db) return setError("Sign-in isn't available right now.");
    setBusy("password");
    const { error: err } = await db.auth.updateUser({ password });
    setBusy("");
    if (err) {
      // Supabase may require a recent sign-in (or a nonce) to change the password.
      setError(/reauth|nonce|recent/i.test(err.message) ? "For security, please use \"Email me a reset link\" instead, or sign out and back in, then try again." : err.message);
      return;
    }
    setPassword("");
    setConfirm("");
    flash("Password changed.");
  }

  async function sendReset() {
    if (!email) return;
    const db = getSupabaseBrowserClient();
    if (!db) return;
    setBusy("reset");
    const { error: err } = await db.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    setBusy("");
    if (err) flash(err.message, "error");
    else flash(`We sent a reset link to ${email}.`);
  }

  async function signOutScope(scope: "others" | "global") {
    const db = getSupabaseBrowserClient();
    if (!db) return;
    setBusy(scope === "others" ? "others" : "all");
    const { error: err } = await db.auth.signOut({ scope });
    setBusy("");
    if (err) return flash(err.message, "error");
    if (scope === "global") onSignOut();
    else flash("Signed out of all other devices.");
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4 text-primary" />Security</CardTitle>
        <CardDescription>Your password and where you're signed in.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form className="grid gap-3 rounded-lg border bg-background/35 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={changePassword}>
          <label className="space-y-1 text-sm">
            <span className="text-muted-foreground">New password</span>
            <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted-foreground">Confirm new password</span>
            <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          <Button type="submit" disabled={busy === "password" || !password}>
            {busy === "password" ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}Change password
          </Button>
          {error && <p className="text-sm text-red-600 dark:text-red-300 sm:col-span-3">{error}</p>}
          <p className="text-xs text-muted-foreground sm:col-span-3">
            Signed in with Google or a magic link and never set a password? This sets one.{" "}
            <button type="button" className="underline" onClick={sendReset} disabled={busy === "reset" || !email}>Email me a reset link</button> instead.
          </p>
        </form>

        <div className="flex flex-col gap-3 rounded-lg border bg-background/35 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-sm font-medium">Other devices</div>
            <div className="text-xs text-muted-foreground">Lost a phone or used a shared computer? Sign out everywhere except here.</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => signOutScope("others")}>
              {busy === "others" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Sign out other devices
            </Button>
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => signOutScope("global")}>
              <LogOut className="h-3.5 w-3.5" />Sign out everywhere
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function DeleteAccountCard({ email, createdAt, requestedAt, getToken, onRequested, flash }: {
  email: string | null;
  createdAt: string | null;
  requestedAt: string | null;
  getToken: () => Promise<string | null>;
  onRequested: (at: string) => void;
  flash: (t: string, tone?: "ok" | "error") => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      const res = await customerFetch<{ requested_at: string }>(getToken, "/api/dashboard/customer/account/delete-request", { method: "POST", body: JSON.stringify({ reason }) });
      setSent(true);
      setOpen(false);
      onRequested(res.requested_at);
    } catch (e) {
      flash(e instanceof Error ? e.message : "Could not send your request.", "error");
    } finally {
      setBusy(false);
    }
  }

  const pending = sent || !!requestedAt;

  return (
    <Card className="border-red-500/20">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base text-red-600 dark:text-red-400"><Trash2 className="h-4 w-4" />Delete account</CardTitle>
        <CardDescription>
          {email}{createdAt && <> · customer since {fmtDate(createdAt)}</>}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {pending ? (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
            You asked us to delete your account{requestedAt ? ` on ${fmtDate(requestedAt)}` : ""}. Our team will finish any open orders or balances with you, then confirm by email.
            Changed your mind? <a className="underline" href="/dashboard/customer/messages?subject=Cancel%20my%20account%20deletion%20request">Let us know</a>.
          </p>
        ) : open ? (
          <div className="space-y-3 rounded-lg border border-red-500/20 bg-red-500/5 p-3">
            <p className="text-muted-foreground">
              This sends a deletion request to our team; nothing is deleted right away. We keep order and invoice records the law requires us to keep, and delete the rest
              (profile, saved designs, addresses) once any open orders are finished.
            </p>
            <label className="block space-y-1">
              <span className="text-muted-foreground">Anything we should know? (optional)</span>
              <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
            </label>
            <label className="block space-y-1">
              <span className="text-muted-foreground">Type <span className="font-mono font-semibold text-foreground">DELETE</span> to confirm</span>
              <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} className="max-w-48" />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="destructive" disabled={busy || confirmText.trim().toUpperCase() !== "DELETE"} onClick={submit}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Send deletion request
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground">Ask us to close your account and delete your data.</p>
            <Button size="sm" variant="outline" className="border-red-500/30 text-red-600 hover:bg-red-500/10 dark:text-red-400" onClick={() => setOpen(true)}>
              Request account deletion
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
