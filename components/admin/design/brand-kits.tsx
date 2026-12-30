"use client";

// /admin/design/brands: the client brands printed on product photos (showcase)
// and offered as examples in the designer. Edit details, colors, sample words
// and logos here; scripts/plan-showcase.mjs and the product editor's Showcase
// card decide which product shows which brand.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImageUp, Loader2, Phone, RefreshCw, Globe, X } from "lucide-react";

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
import { designFetch, KIND_NAMES, loadDesignLibrary, readFileAsDataUrl, type AdminBrand, type DesignLibrary } from "./design-api";

const SWATCHES = ["primary", "secondary", "accent", "ink", "paper"] as const;

type Draft = {
  name: string;
  tagline: string;
  industry: string;
  description: string;
  phone: string;
  website: string;
  address: string;
  palette: Record<(typeof SWATCHES)[number], string>;
  describe: string;
  fontDisplay: string;
  fontBody: string;
  lime: boolean;
  styles: string[];
  kinds: string[];
  samples: Record<string, { headline: string; sub: string }>;
  active: boolean;
};

const toDraft = (b: AdminBrand): Draft => ({
  name: b.name,
  tagline: b.tagline ?? "",
  industry: b.industry ?? "",
  description: b.description ?? "",
  phone: b.phone ?? "",
  website: b.website ?? "",
  address: b.address ?? "",
  palette: Object.fromEntries(SWATCHES.map((k) => [k, b.palette?.[k] ?? ""])) as Draft["palette"],
  describe: b.palette?.describe ?? "",
  fontDisplay: b.fonts?.display ?? "",
  fontBody: b.fonts?.body ?? "",
  lime: b.accent_family === "lime",
  styles: b.styles ?? [],
  kinds: b.kinds ?? [],
  samples: Object.fromEntries(Object.entries(b.samples ?? {}).map(([k, s]) => [k, { headline: s.headline ?? "", sub: s.sub ?? "" }])),
  active: b.active !== false,
});

const fromDraft = (d: Draft) => ({
  name: d.name,
  tagline: d.tagline,
  industry: d.industry,
  description: d.description,
  phone: d.phone,
  website: d.website,
  address: d.address,
  palette: { ...d.palette, describe: d.describe },
  fonts: { display: d.fontDisplay, body: d.fontBody },
  accent_family: d.lime ? "lime" : null,
  styles: d.styles,
  kinds: d.kinds,
  samples: d.samples,
  active: d.active,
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

function LogoSlot({ label, url, dark, busy, onPick, onClear }: { label: string; url: string | null | undefined; dark?: boolean; busy: boolean; onPick: (f: File) => void; onClear: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-medium">{label}</div>
      <div className={cn("relative grid h-24 place-items-center overflow-hidden rounded-lg border p-3", dark ? "bg-zinc-900" : "bg-white")}>
        {url ? <img src={url} alt="" className="max-h-[72px] max-w-full object-contain" /> : <span className={cn("text-xs", dark ? "text-zinc-400" : "text-zinc-500")}>No logo</span>}
        {busy && <div className="absolute inset-0 grid place-items-center rounded-lg bg-background/60"><Loader2 className="h-5 w-5 animate-spin" /></div>}
      </div>
      <div className="flex gap-1.5">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}><ImageUp className="h-3.5 w-3.5" />Upload</Button>
        {url && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onClear}><X className="h-3.5 w-3.5" />Remove</Button>}
      </div>
    </div>
  );
}

export function BrandKits() {
  const [lib, setLib] = useState<DesignLibrary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AdminBrand | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [logoBusy, setLogoBusy] = useState<"light" | "dark" | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setLib(await loadDesignLibrary());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load brand kits.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const styleOptions = useMemo(() => (lib?.styles ?? []).filter((s) => !s.artwork_only).map((s) => ({ value: s.slug, label: s.name })), [lib]);
  const kindOptions = Object.entries(KIND_NAMES).filter(([k]) => k !== "art").map(([value, label]) => ({ value, label }));

  const open = (b: AdminBrand) => { setEditing(b); setDraft(toDraft(b)); setMessage(null); };
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));
  const replaceBrand = (brand: AdminBrand) => {
    setLib((l) => (l ? { ...l, brands: l.brands.map((b) => (b.id === brand.id ? brand : b)) } : l));
    setEditing(brand);
  };

  const save = async () => {
    if (!editing || !draft) return;
    setSaving(true);
    setMessage(null);
    try {
      const { brand } = await designFetch<{ brand: AdminBrand }>(`/api/admin/design/brands/${editing.id}`, { method: "PATCH", body: JSON.stringify(fromDraft(draft)) });
      replaceBrand(brand);
      setDraft(toDraft(brand));
      setMessage({ tone: "ok", text: "Saved. New product photos and designer examples use these details." });
    } catch (e) {
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "Couldn't save." });
    } finally {
      setSaving(false);
    }
  };

  const uploadLogo = async (variant: "light" | "dark", file: File | null) => {
    if (!editing) return;
    setLogoBusy(variant);
    setMessage(null);
    try {
      const data_url = file ? await readFileAsDataUrl(file) : null;
      const { brand } = await designFetch<{ brand: AdminBrand }>(`/api/admin/design/brands/${editing.id}/logo`, { method: "POST", body: JSON.stringify({ data_url, variant }) });
      replaceBrand(brand);
      setMessage({ tone: "ok", text: file ? "Logo saved." : "Logo removed." });
    } catch (e) {
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "Couldn't save the logo." });
    } finally {
      setLogoBusy(null);
    }
  };

  const brands = lib?.brands ?? [];
  const sampleKinds = draft ? ["default", ...draft.kinds] : [];

  return (
    <AdminShell crumb={["Brand Kits"]}>
      <div className="mb-5 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-[25px] font-semibold tracking-tight">Brand Kits</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Real client brands shown on product photos so every product looks different. Each product&apos;s brand and style is set in its editor (Media → Showcase).
          </p>
        </div>
        <Button variant="outline" size="icon" aria-label="Refresh" title="Refresh" onClick={() => void reload()} disabled={loading}>
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </Button>
      </div>

      {error && <Card className="mb-4 border-red-500/30"><CardContent className="p-4 text-sm text-red-600 dark:text-red-300">{error}</CardContent></Card>}
      {!lib && loading && <div className="text-sm text-muted-foreground">Loading brand kits…</div>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {brands.map((b) => {
          const uses = lib?.usage.brands[b.id] ?? 0;
          return (
            <button key={b.id} type="button" onClick={() => open(b)} className="group text-left">
              <Card className={cn("h-full overflow-hidden transition-shadow group-hover:shadow-md", !b.active && "opacity-60")}>
                <div className="grid h-28 place-items-center overflow-hidden border-b p-4" style={{ background: b.palette?.paper || "#fff" }}>
                  {b.logo_url || b.logo_dark_url ? (
                    <img src={(b.logo_url || b.logo_dark_url)!} alt={`${b.name} logo`} className="max-h-20 max-w-[80%] object-contain" />
                  ) : (
                    <span className="text-lg font-semibold" style={{ color: b.palette?.ink || b.palette?.primary || "#111" }}>{b.name}</span>
                  )}
                </div>
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{b.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{b.industry || b.tagline || "—"}</div>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {!b.active && <Badge variant="secondary">Hidden</Badge>}
                      <Badge variant="outline">{uses} product{uses === 1 ? "" : "s"}</Badge>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    {SWATCHES.map((k) => b.palette?.[k] && <span key={k} title={`${k} ${b.palette[k]}`} className="h-5 w-5 rounded-full border" style={{ background: b.palette[k] }} />)}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {b.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{b.phone}</span>}
                    {b.website && <span className="inline-flex items-center gap-1"><Globe className="h-3 w-3" />{b.website}</span>}
                  </div>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      <Sheet open={!!editing} onOpenChange={(o) => { if (!o) { setEditing(null); setDraft(null); } }}>
        <SheetContent className="overflow-y-auto sm:max-w-[640px]">
          {editing && draft && (
            <>
              <SheetHeader>
                <SheetTitle>{editing.name}</SheetTitle>
                <SheetDescription>Shown on {lib?.usage.brands[editing.id] ?? 0} product photos. Changes apply to photos generated after you save.</SheetDescription>
              </SheetHeader>

              <div className="mt-5 space-y-6 pb-24">
                <section className="grid grid-cols-2 gap-3">
                  <LogoSlot label="Logo (light backgrounds)" url={editing.logo_url} busy={logoBusy === "light"} onPick={(f) => void uploadLogo("light", f)} onClear={() => void uploadLogo("light", null)} />
                  <LogoSlot label="Logo (dark backgrounds)" url={editing.logo_dark_url} dark busy={logoBusy === "dark"} onPick={(f) => void uploadLogo("dark", f)} onClear={() => void uploadLogo("dark", null)} />
                </section>

                <section className="grid gap-3 sm:grid-cols-2">
                  <Field label="Name"><Input value={draft.name} onChange={(e) => set("name", e.target.value)} /></Field>
                  <Field label="Industry"><Input value={draft.industry} onChange={(e) => set("industry", e.target.value)} /></Field>
                  <Field label="Tagline" className="sm:col-span-2"><Input value={draft.tagline} onChange={(e) => set("tagline", e.target.value)} /></Field>
                  <Field label="Phone" hint="Printed on designs. Leave empty to use the website."><Input value={draft.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
                  <Field label="Website"><Input value={draft.website} onChange={(e) => set("website", e.target.value)} /></Field>
                  <Field label="Address" className="sm:col-span-2"><Input value={draft.address} onChange={(e) => set("address", e.target.value)} /></Field>
                  <Field label="About" className="sm:col-span-2"><Textarea rows={2} value={draft.description} onChange={(e) => set("description", e.target.value)} /></Field>
                </section>

                <section className="space-y-3">
                  <div className="text-sm font-semibold">Colors and type</div>
                  <div className="grid grid-cols-5 gap-2">
                    {SWATCHES.map((k) => (
                      <label key={k} className="space-y-1">
                        <span className="block text-[11px] capitalize text-muted-foreground">{k}</span>
                        <div className="flex items-center gap-1.5 rounded-md border px-1.5 py-1">
                          <input type="color" aria-label={`${k} color`} value={/^#[0-9a-f]{6}$/i.test(draft.palette[k]) ? draft.palette[k] : "#ffffff"} onChange={(e) => set("palette", { ...draft.palette, [k]: e.target.value.toUpperCase() })} className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0" />
                          <input aria-label={`${k} hex`} value={draft.palette[k]} placeholder="—" onChange={(e) => set("palette", { ...draft.palette, [k]: e.target.value })} className="w-full min-w-0 bg-transparent text-[11px] tabular-nums outline-none" />
                        </div>
                      </label>
                    ))}
                  </div>
                  <Field label="Colors in words" hint='What the image model reads, e.g. "navy #0D2568 with gold #C9A227 on cream".'>
                    <Input value={draft.describe} onChange={(e) => set("describe", e.target.value)} />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Display font"><Input value={draft.fontDisplay} onChange={(e) => set("fontDisplay", e.target.value)} /></Field>
                    <Field label="Body font"><Input value={draft.fontBody} onChange={(e) => set("fontBody", e.target.value)} /></Field>
                  </div>
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox checked={draft.lime} onCheckedChange={(v) => set("lime", v === true)} className="mt-0.5" />
                    <span>Lime accent<span className="block text-xs text-muted-foreground">Brands with a near-identical lime green are never placed side by side in a category.</span></span>
                  </label>
                </section>

                <section className="space-y-2">
                  <div className="text-sm font-semibold">Products it suits</div>
                  <p className="text-xs text-muted-foreground">In order of best fit. The planner picks this brand for these kinds of products first.</p>
                  <ChipPicker options={kindOptions} value={draft.kinds} onChange={(v) => set("kinds", v)} numbered />
                </section>

                <section className="space-y-2">
                  <div className="text-sm font-semibold">Preferred styles</div>
                  <p className="text-xs text-muted-foreground">In order. Each product uses the first one that suits it.</p>
                  <ChipPicker options={styleOptions} value={draft.styles} onChange={(v) => set("styles", v)} numbered />
                </section>

                <section className="space-y-3">
                  <div className="text-sm font-semibold">Sample words</div>
                  <p className="text-xs text-muted-foreground">The headline printed on each kind of product. Keep it to 6 words or fewer so the image model spells it right.</p>
                  {sampleKinds.map((k) => {
                    const s = draft.samples[k] ?? { headline: "", sub: "" };
                    const put = (patch: Partial<typeof s>) => set("samples", { ...draft.samples, [k]: { ...s, ...patch } });
                    return (
                      <div key={k} className="grid grid-cols-[96px_1fr_1fr] items-center gap-2">
                        <span className="text-xs text-muted-foreground">{k === "default" ? "Anything else" : KIND_NAMES[k] ?? k}</span>
                        <Input aria-label={`${k} headline`} placeholder="Headline" value={s.headline} onChange={(e) => put({ headline: e.target.value })} />
                        <Input aria-label={`${k} subline`} placeholder="Subline (optional)" value={s.sub} onChange={(e) => put({ sub: e.target.value })} />
                      </div>
                    );
                  })}
                </section>

                <label className="flex items-start gap-2 text-sm">
                  <Checkbox checked={draft.active} onCheckedChange={(v) => set("active", v === true)} className="mt-0.5" />
                  <span>Active<span className="block text-xs text-muted-foreground">Hidden brands aren&apos;t offered as designer examples or picked by the planner.</span></span>
                </label>
              </div>

              <div className="sticky bottom-0 -mx-6 flex items-center justify-between gap-3 border-t bg-background px-6 py-3">
                <span className={cn("text-xs", message?.tone === "error" ? "text-red-600 dark:text-red-300" : "text-muted-foreground")} role="status">{message?.text}</span>
                <div className="flex shrink-0 gap-2">
                  <Button variant="outline" onClick={() => { setEditing(null); setDraft(null); }}>Close</Button>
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
