"use client";

// /admin/design/styles: the design looks customers pick in the designer's
// Styles tool and that product photos are printed in. Each style is an AI
// recipe with {placeholders}; "Generate preview" draws its tile with a real
// client brand that uses it.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { AdminShell } from "@/components/admin/shell/admin-shell";

import { ChipPicker } from "./chip-picker";
import { designFetch, KIND_NAMES, loadDesignLibrary, type AdminStyle, type DesignLibrary } from "./design-api";

const FIELDS = ["business", "headline", "sub", "contact", "phone", "website", "details", "industry"];
const FIELD_HELP: Record<string, string> = {
  business: "business name",
  headline: "main words",
  sub: "second line",
  contact: "phone, else website",
  phone: "phone",
  website: "website",
  details: "customer's extra notes",
  industry: "industry",
};

type Draft = {
  name: string;
  look: string;
  uses: string;
  palette: string;
  type_direction: string;
  prompt_recipe: string;
  kinds: string[];
  fields: string[];
  active: boolean;
  artwork_only: boolean;
};

const toDraft = (s: AdminStyle): Draft => ({
  name: s.name,
  look: s.look ?? "",
  uses: s.uses ?? "",
  palette: s.palette ?? "",
  type_direction: s.type_direction ?? "",
  prompt_recipe: s.prompt_recipe,
  kinds: s.kinds ?? [],
  fields: s.fields ?? [],
  active: s.active !== false,
  artwork_only: !!s.artwork_only,
});

function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-xs font-medium text-foreground">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function DesignStyles() {
  const [lib, setLib] = useState<DesignLibrary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<string>("all");
  const [editing, setEditing] = useState<AdminStyle | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [cardError, setCardError] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setLib(await loadDesignLibrary());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load styles.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const styles = useMemo(() => (lib?.styles ?? []).filter((s) => kind === "all" || (s.kinds ?? []).includes(kind)), [lib, kind]);
  const kindOptions = Object.entries(KIND_NAMES).map(([value, label]) => ({ value, label }));
  const replaceStyle = (style: AdminStyle) => {
    setLib((l) => (l ? { ...l, styles: l.styles.map((s) => (s.id === style.id ? style : s)) } : l));
    setEditing((e) => (e && e.id === style.id ? style : e));
  };

  const open = (s: AdminStyle) => { setEditing(s); setDraft(toDraft(s)); setMessage(null); };
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));

  const save = async () => {
    if (!editing || !draft) return;
    setSaving(true);
    setMessage(null);
    try {
      const { style } = await designFetch<{ style: AdminStyle }>(`/api/admin/design/styles/${editing.id}`, { method: "PATCH", body: JSON.stringify(draft) });
      replaceStyle(style);
      setDraft(toDraft(style));
      setMessage({ tone: "ok", text: "Saved." });
    } catch (e) {
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "Couldn't save." });
    } finally {
      setSaving(false);
    }
  };

  const preview = async (s: AdminStyle) => {
    setPreviewing((p) => new Set(p).add(s.id));
    setCardError(({ [s.id]: _drop, ...rest }) => rest);
    try {
      const { style } = await designFetch<{ style: AdminStyle }>(`/api/admin/design/styles/${s.id}/preview`, { method: "POST", body: "{}" });
      replaceStyle(style);
    } catch (e) {
      setCardError((c) => ({ ...c, [s.id]: e instanceof Error ? e.message : "Preview failed." }));
    } finally {
      setPreviewing((p) => { const n = new Set(p); n.delete(s.id); return n; });
    }
  };

  const missing = (lib?.styles ?? []).filter((s) => !s.preview_url).length;

  return (
    <AdminShell crumb={["Design Styles"]}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[25px] font-semibold tracking-tight">Design Styles</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Looks customers can pick in the designer (&ldquo;Create a yard sign in <em>Luxury Estate</em>&rdquo;) and that product photos are printed in. The existing designer templates stay as they are.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select aria-label="Filter by product kind" value={kind} onChange={(e) => setKind(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
            <option value="all">All products</option>
            {kindOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <Button variant="outline" size="icon" aria-label="Refresh" title="Refresh" onClick={() => void reload()} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </Button>
        </div>
      </div>

      {error && <Card className="mb-4 border-red-500/30"><CardContent className="p-4 text-sm text-red-600 dark:text-red-300">{error}</CardContent></Card>}
      {missing > 0 && lib && (
        <p className="mb-3 text-xs text-muted-foreground">{missing} style{missing === 1 ? " has" : "s have"} no preview yet. Each preview is one Gemini image.</p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {styles.map((s) => {
          const busy = previewing.has(s.id);
          const uses = lib?.usage.styles[s.id] ?? 0;
          return (
            <Card key={s.id} className={cn("flex flex-col overflow-hidden", !s.active && "opacity-60")}>
              <button type="button" onClick={() => open(s)} className="relative block aspect-[4/3] w-full overflow-hidden bg-muted text-left" aria-label={`Edit ${s.name}`}>
                {s.preview_url ? (
                  <img src={s.preview_url} alt={`${s.name} preview`} className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  <div className="grid h-full place-items-center p-4 text-center text-xs text-muted-foreground">{s.look || "No preview yet"}</div>
                )}
                {busy && <div className="absolute inset-0 grid place-items-center bg-background/70 text-xs"><span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Drawing preview…</span></div>}
              </button>
              <CardContent className="flex flex-1 flex-col gap-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onClick={() => open(s)} className="min-w-0 text-left">
                    <div className="truncate font-semibold">{s.name}</div>
                    <div className="line-clamp-2 text-xs text-muted-foreground">{s.uses || s.look}</div>
                  </button>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {!s.active && <Badge variant="secondary">Hidden</Badge>}
                    {s.artwork_only && <Badge variant="outline">Art only</Badge>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(s.kinds ?? []).map((k) => <span key={k} className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{KIND_NAMES[k] ?? k}</span>)}
                </div>
                {cardError[s.id] && <p className="text-xs text-red-600 dark:text-red-300">{cardError[s.id]}</p>}
                <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-muted-foreground">On {uses} product photo{uses === 1 ? "" : "s"}</span>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => void preview(s)}>
                    <Sparkles className="h-3.5 w-3.5" />{s.preview_url ? "Redo preview" : "Generate preview"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Sheet open={!!editing} onOpenChange={(o) => { if (!o) { setEditing(null); setDraft(null); } }}>
        <SheetContent className="overflow-y-auto sm:max-w-[640px]">
          {editing && draft && (
            <>
              <SheetHeader>
                <SheetTitle>{editing.name}</SheetTitle>
                <SheetDescription>Slug <code>{editing.slug}</code>. Used in designer links as <code>?style={editing.slug}</code>.</SheetDescription>
              </SheetHeader>

              <div className="mt-5 space-y-5 pb-24">
                {editing.preview_url && <img src={editing.preview_url} alt="" className="max-h-64 w-full rounded-lg border object-contain" />}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Name"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
                  <Field label="Good for"><Input value={draft.uses} onChange={(e) => set("uses", e.target.value)} /></Field>
                  <Field label="Look" className="sm:col-span-2"><Textarea rows={2} value={draft.look} onChange={(e) => set("look", e.target.value)} /></Field>
                  <Field label="Colors"><Input value={draft.palette} onChange={(e) => set("palette", e.target.value)} /></Field>
                  <Field label="Type"><Input value={draft.type_direction} onChange={(e) => set("type_direction", e.target.value)} /></Field>
                </div>

                <Field
                  label="AI recipe"
                  hint='Must include {product}. Put words to print in quotes, e.g. "{headline}"; empty ones are dropped. {colors|navy and gold} uses the brand colors, or the text after | when there are none. No sizes: the model draws any inches it sees.'
                >
                  <Textarea rows={7} value={draft.prompt_recipe} onChange={(e) => set("prompt_recipe", e.target.value)} className="font-mono text-xs" />
                </Field>

                <div className="space-y-2">
                  <div className="text-xs font-medium">Products it suits</div>
                  <ChipPicker options={Object.entries(KIND_NAMES).map(([value, label]) => ({ value, label }))} value={draft.kinds} onChange={(v) => set("kinds", v)} />
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium">Fields the designer asks for</div>
                  <ChipPicker options={FIELDS.map((f) => ({ value: f, label: `${f} · ${FIELD_HELP[f]}` }))} value={draft.fields} onChange={(v) => set("fields", v)} />
                </div>

                <div className="space-y-2">
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox checked={draft.active} onCheckedChange={(v) => set("active", v === true)} className="mt-0.5" />
                    <span>Active<span className="block text-xs text-muted-foreground">Shown in the designer and on the Templates page.</span></span>
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox checked={draft.artwork_only} onCheckedChange={(v) => set("artwork_only", v === true)} className="mt-0.5" />
                    <span>Artwork only<span className="block text-xs text-muted-foreground">Pictures with no words (wall art, canvas). No brand is printed.</span></span>
                  </label>
                </div>
              </div>

              <div className="sticky bottom-0 -mx-6 flex items-center justify-between gap-3 border-t bg-background px-6 py-3">
                <span className={cn("text-xs", message?.tone === "error" ? "text-red-600 dark:text-red-300" : "text-muted-foreground")} role="status">{message?.text}</span>
                <div className="flex shrink-0 gap-2">
                  <Button variant="outline" disabled={previewing.has(editing.id)} onClick={() => void preview(editing)}>
                    {previewing.has(editing.id) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}Preview
                  </Button>
                  <Button onClick={() => void save()} disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Save</Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </AdminShell>
  );
}
