"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ExternalLink, FileUp, HelpCircle, Palette, Pencil, Star, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CustomerShell, EmptyState, fmtDate, useCustomerSession } from "@/components/dashboard/customer-shell";
import {
  DESIGN_SYSTEM_SOURCE_LABELS,
  parseDesignSystem,
  type DesignSystemSource,
  type ImportedColor,
  type ImportedDesignSystem,
  type ImportedFonts,
} from "@/lib/design/design-system-import";
import { DESIGN_FONTS } from "@/lib/designer/design-assets";
import { cn } from "@/lib/utils";

// /dashboard/customer/design-systems: brand kits imported from a customer's
// existing design system (Figma, Tokens Studio, shadcn, Tailwind, AI chats),
// saved to their account (app/api/designer/design-systems) and opened in the
// designer (/designer.html?designSystem=<id>), whose Colors & Brand tool
// applies it.

type Saved = {
  id: string;
  name: string;
  source: string;
  colors: ImportedColor[];
  fonts: ImportedFonts;
  radius: number | null;
  logoUrl: string | null;
  warnings: string[];
  isDefault: boolean;
  createdAt: string;
};

const ACCEPT = ".json,.css,.scss,.js,.ts,.cjs,.mjs,.md,.txt";
const MAX_FILE_BYTES = 1024 * 1024;
// The designer picks this up when it opens with ?designSystem=<id> (no second fetch needed).
const HANDOFF_KEY = "dn-design-system-handoff";

const TIPS: [string, string][] = [
  ["Figma", "Export your Variables (Variables panel → export, or a plugin such as Tokens Studio or “Export Variables”) and upload the .json file."],
  ["Tokens Studio / Style Dictionary", "Export or copy your tokens JSON (all sets in one file works best)."],
  ["Claude, ChatGPT, Gemini, Grok", "Ask: “Give me my design system as CSS variables or JSON: colours with roles (primary, secondary, accent, background, text), heading and body fonts, and corner radius.” Paste the whole answer."],
  ["shadcn/ui", "Copy the theme CSS (the :root and .dark blocks from globals.css or ui.shadcn.com/themes)."],
  ["Tailwind", "Paste or upload tailwind.config.js / .ts, or the @theme block from your CSS."],
];

function useGoogleFonts(families: string[]) {
  const key = families.filter((f) => DESIGN_FONTS[f]).sort().join("|");
  useEffect(() => {
    if (!key) return;
    const id = "ds-fonts-" + key.replace(/[^a-z0-9]/gi, "").slice(0, 80);
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?${key.split("|").map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}`).join("&")}&display=swap`;
    document.head.appendChild(link);
  }, [key]);
}

function sourceLabel(source: string) {
  return DESIGN_SYSTEM_SOURCE_LABELS[source as DesignSystemSource] || source;
}

function Swatches({ colors, size = "md" }: { colors: ImportedColor[]; size?: "sm" | "md" }) {
  if (!colors.length) return <div className="text-xs text-muted-foreground">No colours</div>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((c) => (
        <div key={c.value + c.name} className="flex flex-col items-center gap-0.5" title={`${c.name} ${c.value}${c.role ? ` (${c.role})` : ""}`}>
          <span className={cn("block rounded-md border border-black/10", size === "sm" ? "h-6 w-6" : "h-9 w-9")} style={{ background: c.value }} />
          {size === "md" && <span className="max-w-[56px] truncate text-[10px] text-muted-foreground">{c.role || c.name}</span>}
        </div>
      ))}
    </div>
  );
}

function FontSample({ fonts, requested }: { fonts: ImportedFonts; requested?: ImportedFonts }) {
  if (!fonts.heading && !fonts.body && !fonts.mono) return <div className="text-xs text-muted-foreground">No fonts</div>;
  const row = (label: string, family?: string, wanted?: string, sample = "The quick brown fox") =>
    family ? (
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate text-base" style={{ fontFamily: `'${family}', sans-serif` }}>{sample}</span>
        <span className="shrink-0 text-[11px] text-muted-foreground">
          {label}: {family}
          {wanted && wanted !== family ? <span className="text-amber-600 dark:text-amber-400"> (for {wanted})</span> : null}
        </span>
      </div>
    ) : null;
  return (
    <div className="space-y-1">
      {row("Heading", fonts.heading, requested?.heading, "Heading Aa")}
      {fonts.body !== fonts.heading || !fonts.heading ? row("Body", fonts.body, requested?.body) : null}
      {row("Mono", fonts.mono, requested?.mono, "0123 code")}
    </div>
  );
}

function Preview({ ds }: { ds: ImportedDesignSystem }) {
  useGoogleFonts([ds.fonts.heading, ds.fonts.body, ds.fonts.mono].filter(Boolean) as string[]);
  return (
    <div className="space-y-3 rounded-lg border bg-background/35 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-medium">{ds.name}</div>
        <div className="text-[11px] text-muted-foreground">
          Read as {sourceLabel(ds.source)} · {ds.colors.length} colour{ds.colors.length === 1 ? "" : "s"}
          {ds.radius !== undefined ? ` · ${ds.radius}px corners` : ""}
        </div>
      </div>
      <Swatches colors={ds.colors} />
      <FontSample fonts={ds.fonts} requested={ds.requestedFonts} />
      {ds.logoUrl && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={ds.logoUrl} alt="Logo" className="h-10 w-10 rounded border bg-white object-contain" /> Logo found
        </div>
      )}
      {ds.warnings.length > 0 && (
        <ul className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-xs text-amber-700 dark:text-amber-300">
          {ds.warnings.map((w) => (
            <li key={w} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CustomerDesignSystems() {
  const { data, state, errorMessage, theme, setTheme, messages, setMessages, bookings, getToken, signOut } = useCustomerSession();
  const notifRef = useRef<HTMLDivElement>(null);
  const [notifOpen, setNotifOpen] = useState(false);

  const [systems, setSystems] = useState<Saved[]>([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [name, setName] = useState("");
  const [showTips, setShowTips] = useState(false);
  const [saving, setSaving] = useState(false);

  const parsed = useMemo(() => (text.trim() ? parseDesignSystem(text, { fileName, name: name.trim() || undefined }) : null), [text, fileName, name]);
  const usable = !!parsed && (parsed.colors.length > 0 || !!parsed.fonts.body || !!parsed.fonts.heading);

  useGoogleFonts(systems.flatMap((s) => [s.fonts.heading, s.fonts.body].filter(Boolean) as string[]));

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const token = await getToken();
    if (!token) throw new Error("Your session has expired. Sign in again.");
    const res = await fetch(path, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(init.headers || {}) } });
    const payload = await res.json().catch(() => ({}));
    if (res.status === 503) setAvailable(false);
    if (!res.ok) throw new Error(payload.error || "Something went wrong.");
    return payload;
  }, [getToken]);

  const sessionReady = !!data;
  useEffect(() => {
    if (!sessionReady) return;
    let cancelled = false;
    (async () => {
      try {
        const payload = await api("/api/designer/design-systems");
        if (cancelled) return;
        setSystems(payload.designSystems ?? []);
        setAvailable(payload.available !== false);
      } catch (e) {
        if (!cancelled) setNotice({ tone: "error", text: (e as Error).message });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [sessionReady, api]);

  async function openNotifications() {
    setNotifOpen((o) => !o);
    const unread = messages.filter((m) => !m.read_at && m.direction === "outbound");
    if (!unread.length) return;
    setMessages((prev) => prev.map((m) => (!m.read_at && m.direction === "outbound" ? { ...m, read_at: new Date().toISOString() } : m)));
    const token = await getToken();
    if (!token) return;
    await fetch("/api/dashboard/customer/notifications/read", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ ids: unread.map((m) => m.id) }),
    }).catch(() => null);
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { setNotice({ tone: "error", text: "That file is over 1 MB. Export only your colour and font tokens." }); return; }
    setText(await file.text());
    setFileName(file.name);
    setNotice(null);
  }

  async function save() {
    if (!parsed || !usable) return;
    setSaving(true);
    setNotice(null);
    try {
      const payload = await api("/api/designer/design-systems", { method: "POST", body: JSON.stringify({ designSystem: parsed, sourceText: text.slice(0, 200000) }) });
      setSystems((prev) => {
        const next = payload.designSystem.isDefault ? prev.map((s) => ({ ...s, isDefault: false })) : prev;
        return [payload.designSystem, ...next];
      });
      setText(""); setFileName(""); setName("");
      setNotice({ tone: "ok", text: `Saved “${payload.designSystem.name}”. Open it in the designer to use it.` });
    } catch (e) {
      setNotice({ tone: "error", text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function patch(id: string, body: Record<string, unknown>) {
    setBusyId(id);
    try {
      const payload = await api(`/api/designer/design-systems/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      setSystems((prev) => prev.map((s) => (s.id === id ? payload.designSystem : body.isDefault === true ? { ...s, isDefault: false } : s)));
      return true;
    } catch (e) {
      setNotice({ tone: "error", text: (e as Error).message });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function remove(s: Saved) {
    if (!window.confirm(`Delete “${s.name}”? Designs you already made keep their colours.`)) return;
    setBusyId(s.id);
    try {
      await api(`/api/designer/design-systems/${s.id}`, { method: "DELETE" });
      const payload = await api("/api/designer/design-systems");
      setSystems(payload.designSystems ?? []);
    } catch (e) {
      setNotice({ tone: "error", text: (e as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  function openInDesigner(s: Saved) {
    try { window.localStorage.setItem(HANDOFF_KEY, JSON.stringify({ ...s, savedAt: Date.now() })); } catch { /* the designer fetches it instead */ }
    window.location.href = `/designer.html?designSystem=${encodeURIComponent(s.id)}`;
  }

  const unreadMessages = messages.filter((m) => !m.read_at && m.direction === "outbound");
  const upcomingBookings = bookings.filter((b) => new Date(b.start_time) >= new Date());

  return (
    <CustomerShell
      profile={data?.profile}
      unreadCount={unreadMessages.length}
      upcomingBookingsCount={upcomingBookings.length}
      theme={theme}
      onThemeChange={() => setTheme(theme === "dark" ? "light" : "dark")}
      onSignOut={signOut}
      activePage="Design Systems"
      state={state}
      errorMessage={errorMessage}
      messages={messages}
      onOpenNotifications={openNotifications}
      notifOpen={notifOpen}
      notifRef={notifRef}
      onCloseNotif={() => setNotifOpen(false)}
    >
      {data && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base"><FileUp className="h-4 w-4 text-primary" />Import a design system</CardTitle>
              <CardDescription>Paste or upload your colours and fonts from Figma, Tokens Studio, shadcn, Tailwind or an AI chat. We turn them into a brand kit for the designer.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <button type="button" onClick={() => setShowTips((v) => !v)} className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
                <HelpCircle className="h-3.5 w-3.5" />Where do I get this?
              </button>
              {showTips && (
                <ul className="space-y-1.5 rounded-lg border bg-background/35 p-3 text-xs text-muted-foreground">
                  {TIPS.map(([k, v]) => <li key={k}><span className="font-medium text-foreground">{k}:</span> {v}</li>)}
                </ul>
              )}
              <Textarea
                value={text}
                onChange={(e) => { setText(e.target.value); if (!e.target.value) setFileName(""); }}
                placeholder={":root {\n  --primary: #1E40AF;\n  --background: #FFFFFF;\n}\n\nor: Primary: #1E40AF · Heading font: Playfair Display"}
                className="min-h-[180px] font-mono text-xs"
                spellCheck={false}
                aria-label="Design system text"
              />
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent">
                  <FileUp className="h-3.5 w-3.5" />Upload file
                  <input type="file" accept={ACCEPT} className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                {fileName && <span className="text-xs text-muted-foreground">{fileName}</span>}
                <span className="text-[11px] text-muted-foreground">.json .css .js .ts .md .txt</span>
              </div>
              {parsed && (
                <>
                  <label className="block text-xs font-medium text-muted-foreground">
                    Name
                    <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={parsed.name} maxLength={120} className="mt-1" />
                  </label>
                  <Preview ds={parsed} />
                  <Button onClick={save} disabled={!usable || saving || !available} className="w-full">
                    {saving ? "Saving…" : "Save design system"}
                  </Button>
                </>
              )}
              {!available && (
                <p className="text-xs text-muted-foreground">Saving to your account isn&apos;t switched on yet. You can still import it in the designer (Colors &amp; Brand → Import design system), which keeps it in this browser.</p>
              )}
              {notice && (
                <div role={notice.tone === "error" ? "alert" : "status"} className={cn("rounded-md p-2 text-xs", notice.tone === "error" ? "bg-red-500/10 text-red-600 dark:text-red-400" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400")}>
                  {notice.text}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base"><Palette className="h-4 w-4 text-primary" />My design systems</CardTitle>
              <CardDescription>Your default opens first in the designer&apos;s Colors &amp; Brand tool.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {loading ? (
                <div className="text-sm text-muted-foreground">Loading…</div>
              ) : systems.length === 0 ? (
                <EmptyState text="No design systems yet. Import one to keep your colours and fonts ready for every product." />
              ) : (
                systems.map((s) => (
                  <div key={s.id} className={cn("rounded-lg border p-3", s.isDefault && "border-primary/40 bg-primary/5")}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {renaming?.id === s.id ? (
                          <form className="flex items-center gap-1.5" onSubmit={async (e) => { e.preventDefault(); if (await patch(s.id, { name: renaming.name })) setRenaming(null); }}>
                            <Input value={renaming.name} onChange={(e) => setRenaming({ id: s.id, name: e.target.value })} maxLength={120} className="h-8" autoFocus />
                            <Button type="submit" size="sm" variant="outline" aria-label="Save name" disabled={busyId === s.id}><Check className="h-3.5 w-3.5" /></Button>
                            <Button type="button" size="sm" variant="ghost" aria-label="Cancel" onClick={() => setRenaming(null)}><X className="h-3.5 w-3.5" /></Button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium">{s.name}</span>
                            {s.isDefault && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">Default</span>}
                          </div>
                        )}
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {sourceLabel(s.source)} · {fmtDate(s.createdAt)}{s.radius !== null ? ` · ${s.radius}px corners` : ""}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" className="gap-1.5" onClick={() => openInDesigner(s)}><ExternalLink className="h-3.5 w-3.5" />Open in designer</Button>
                        {!s.isDefault && (
                          <Button size="sm" variant="outline" className="gap-1.5" disabled={busyId === s.id} onClick={() => void patch(s.id, { isDefault: true })}><Star className="h-3.5 w-3.5" />Set default</Button>
                        )}
                        <Button size="sm" variant="ghost" aria-label={`Rename ${s.name}`} onClick={() => setRenaming({ id: s.id, name: s.name })}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" aria-label={`Delete ${s.name}`} disabled={busyId === s.id} onClick={() => void remove(s)}><Trash2 className="h-3.5 w-3.5 text-red-500" /></Button>
                      </div>
                    </div>
                    <div className="mt-3 grid gap-3 md:grid-cols-[auto_minmax(0,1fr)] md:items-center">
                      <Swatches colors={s.colors.slice(0, 12)} size="sm" />
                      <FontSample fonts={s.fonts} />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </CustomerShell>
  );
}
