"use client";

// /admin/design/styles: the design looks customers pick in the designer's
// Styles tool and that product photos are printed in. Each style is an AI
// recipe with {placeholders}; "Generate preview" draws its tile with a real
// client brand that uses it.
//
// Built on CollectionView: list, table, cards (preview-forward, the default),
// board (status, words vs artwork, preview) and calendar (updated / created),
// with stats, filters and bulk Activate / Hide / Generate preview. Styles have
// no location, so there's no map view.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Eye, EyeOff, ImageIcon, ImageOff, Layers, Loader2, Paintbrush, Palette, Pencil, RefreshCw, ShoppingBag, Sparkles, Type } from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import {
  CollectionView,
  errorText,
  type CollectionAction,
  type CollectionBoard,
  type CollectionColumn,
  type CollectionDate,
  type CollectionFilter,
  type CollectionMessage,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { DetailList, IconTile, muted } from "@/components/admin/collection/kit";
import { exportCsv, runEach } from "@/components/admin/orders/collection-helpers";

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
const NOUN: [string, string] = ["style", "styles"];

/** `products`: how many products show this style on their photos. */
type StyleRow = AdminStyle & { products: number };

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

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const kindList = (s: AdminStyle) => (s.kinds ?? []).map((k) => KIND_NAMES[k] ?? k).join(", ");

function formatDate(value: string | null | undefined) {
  if (!value) return null;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-xs font-medium text-foreground">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

function StatusBadge({ style }: { style: AdminStyle }) {
  return style.active ? (
    <Badge className="border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">Active</Badge>
  ) : (
    <Badge variant="secondary">Hidden</Badge>
  );
}

function StyleThumb({ style }: { style: AdminStyle }) {
  if (!style.preview_url) return <IconTile icon={Palette} />;
  return (
    <span className="block h-9 w-9 shrink-0 overflow-hidden rounded-lg border bg-muted">
      <img src={style.preview_url} alt="" className="h-full w-full object-cover" loading="lazy" />
    </span>
  );
}

function StyleCardMedia({ style, busy }: { style: AdminStyle; busy: boolean }) {
  return (
    <div className={cn("relative h-full w-full", !style.active && "opacity-60")}>
      {style.preview_url ? (
        <img src={style.preview_url} alt={`${style.name} preview`} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <div className="grid h-full place-items-center p-4 text-center text-xs text-muted-foreground">{style.look || "No preview yet"}</div>
      )}
      {busy && (
        <div className="absolute inset-0 grid place-items-center bg-background/70 text-xs">
          <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Drawing preview…</span>
        </div>
      )}
    </div>
  );
}

// ─── The page ─────────────────────────────────────────────────────────────────

export function DesignStyles() {
  const [lib, setLib] = useState<DesignLibrary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [cardError, setCardError] = useState<Record<string, string>>({});
  /** A message for the collection's bar (e.g. when a batch of previews finishes). */
  const [notice, setNotice] = useState<CollectionMessage | null>(null);
  const busyRef = useRef<Set<string>>(new Set());

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setLib(await loadDesignLibrary());
      setError(null);
    } catch (e) {
      setError(errorText(e) || "Couldn't load styles.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const rows: StyleRow[] = useMemo(() => (lib?.styles ?? []).map((s) => ({ ...s, products: lib?.usage.styles[s.id] ?? 0 })), [lib]);
  const editing = editingId ? rows.find((s) => s.id === editingId) ?? null : null;

  /** Put a saved style back in the list (keeps fields the route didn't send). */
  const replaceStyle = useCallback((style: AdminStyle) => {
    setLib((l) => (l ? { ...l, styles: l.styles.map((s) => (s.id === style.id ? { ...s, ...style } : s)) } : l));
  }, []);

  const patchStyle = useCallback(
    async (id: string, body: Record<string, unknown>) => {
      const { style } = await designFetch<{ style: AdminStyle }>(`/api/admin/design/styles/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      replaceStyle(style);
      return style;
    },
    [replaceStyle],
  );

  const patchMany = (targets: StyleRow[], body: Record<string, unknown>, verb: string) =>
    runEach(targets, (s) => patchStyle(s.id, body), { verb, noun: NOUN, label: (s) => s.name });

  const openEditor = (s: AdminStyle) => { setEditingId(s.id); setDraft(toDraft(s)); setMessage(null); };
  const closeEditor = () => { setEditingId(null); setDraft(null); };
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));

  const save = async () => {
    if (!editing || !draft) return;
    setSaving(true);
    setMessage(null);
    try {
      const style = await patchStyle(editing.id, draft);
      setDraft(toDraft(style));
      setMessage({ tone: "ok", text: "Saved." });
    } catch (e) {
      setMessage({ tone: "error", text: errorText(e) || "Couldn't save." });
    } finally {
      setSaving(false);
    }
  };

  /** Draws one style's preview tile (one Gemini image). Returns an error message, or null when it worked. */
  const preview = useCallback(
    async (s: AdminStyle): Promise<string | null> => {
      if (busyRef.current.has(s.id)) return null;
      busyRef.current.add(s.id);
      setPreviewing((p) => new Set(p).add(s.id));
      setCardError(({ [s.id]: _drop, ...rest }) => rest);
      try {
        const { style } = await designFetch<{ style: AdminStyle }>(`/api/admin/design/styles/${s.id}/preview`, { method: "POST", body: "{}" });
        replaceStyle(style);
        return null;
      } catch (e) {
        const text = errorText(e) || "Preview failed.";
        setCardError((c) => ({ ...c, [s.id]: text }));
        return text;
      } finally {
        busyRef.current.delete(s.id);
        setPreviewing((p) => { const n = new Set(p); n.delete(s.id); return n; });
      }
    },
    [replaceStyle],
  );

  /** Draws previews one after another in the background; the cards show their progress. */
  const previewMany = async (targets: StyleRow[]) => {
    let ok = 0;
    const failed: string[] = [];
    for (const s of targets) {
      const problem = await preview(s);
      if (problem) failed.push(`${s.name}: ${problem}`);
      else ok += 1;
    }
    const parts = [ok ? `Drew ${plural(ok, "preview")}.` : "", failed.length ? `${failed.length} failed (${failed[0]}).` : ""].filter(Boolean);
    setNotice({ text: parts.join(" ") || "Nothing changed.", error: ok === 0 && failed.length > 0 });
  };

  // ─── Collection setup ───────────────────────────────────────────────────────

  const presentKinds = useMemo(() => Object.keys(KIND_NAMES).filter((k) => rows.some((s) => (s.kinds ?? []).includes(k))), [rows]);

  const columns: CollectionColumn<StyleRow>[] = [
    { id: "thumb", label: "Preview", hideLabel: true, className: "w-12", cell: (s) => <StyleThumb style={s} /> },
    {
      id: "name",
      label: "Style",
      sort: (s) => s.name.toLowerCase(),
      className: "min-w-[12rem]",
      cell: (s) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{s.name}</div>
          <div className="truncate text-xs text-muted-foreground">{s.slug}</div>
        </div>
      ),
    },
    { id: "uses", label: "Good for", sort: (s) => s.uses?.toLowerCase(), cell: (s) => <span className="line-clamp-2 text-xs">{s.uses || s.look || "—"}</span> },
    { id: "kinds", label: "Products it suits", sort: (s) => (s.kinds ?? []).length, cell: (s) => <span className="line-clamp-1 text-xs text-muted-foreground">{kindList(s) || "—"}</span> },
    { id: "fields", label: "Fields", sort: (s) => (s.fields ?? []).length, className: "text-right tabular-nums", cell: (s) => (s.fields ?? []).length },
    { id: "products", label: "Products", sort: (s) => s.products, className: "text-right tabular-nums", cell: (s) => s.products },
    { id: "has-preview", label: "Preview", sort: (s) => (s.preview_url ? 0 : 1), cell: (s) => (s.preview_url ? "Yes" : <span className="text-amber-700 dark:text-amber-300">Missing</span>) },
    { id: "type", label: "Type", sort: (s) => (s.artwork_only ? 1 : 0), cell: (s) => (s.artwork_only ? <Badge variant="outline">Art only</Badge> : muted("With words")) },
    { id: "status", label: "Status", sort: (s) => (s.active ? 0 : 1), cell: (s) => <StatusBadge style={s} /> },
    { id: "updated", label: "Updated", sort: (s) => s.updated_at, className: "whitespace-nowrap text-muted-foreground", cell: (s) => formatDate(s.updated_at) ?? "—" },
  ];

  const filters: CollectionFilter<StyleRow>[] = [
    { id: "active", label: "Active", group: "Status", test: (s) => s.active },
    { id: "hidden", label: "Hidden", group: "Status", test: (s) => !s.active },
    { id: "has-preview", label: "Has preview", group: "Preview", icon: ImageIcon, test: (s) => Boolean(s.preview_url) },
    { id: "no-preview", label: "Needs preview", group: "Preview", icon: ImageOff, test: (s) => !s.preview_url },
    { id: "artwork", label: "Artwork only", group: "Type", test: (s) => Boolean(s.artwork_only) },
    { id: "words", label: "With words", group: "Type", test: (s) => !s.artwork_only },
    { id: "used", label: "On products", group: "Products", icon: ShoppingBag, test: (s) => s.products > 0 },
    { id: "unused", label: "Not on any product", group: "Products", test: (s) => s.products === 0 },
    ...presentKinds.map((kind) => ({ id: `kind-${kind}`, label: KIND_NAMES[kind] ?? kind, group: "Suits", test: (s: StyleRow) => (s.kinds ?? []).includes(kind) })),
  ];

  const stats: CollectionStat<StyleRow>[] = [
    { id: "total", label: "Styles", icon: Layers, value: (shown) => shown.length, hint: (shown, all) => (shown.length === all.length ? "All styles" : `of ${all.length}`) },
    { id: "active", label: "Active", icon: Eye, tone: "good", filter: "active", value: (shown) => shown.filter((s) => s.active).length, hint: (shown) => `${shown.filter((s) => !s.active).length} hidden` },
    { id: "preview", label: "With preview", icon: ImageIcon, filter: "has-preview", value: (shown) => shown.filter((s) => s.preview_url).length },
    { id: "no-preview", label: "Needs preview", icon: ImageOff, tone: "warn", filter: "no-preview", value: (shown) => shown.filter((s) => !s.preview_url).length, hint: () => "one Gemini image each" },
    { id: "artwork", label: "Artwork only", icon: Paintbrush, filter: "artwork", value: (shown) => shown.filter((s) => s.artwork_only).length, hint: () => "no words or brand" },
    { id: "products", label: "Products showcased", icon: ShoppingBag, value: (shown) => shown.reduce((sum, s) => sum + s.products, 0), hint: (shown) => `in ${plural(shown.filter((s) => s.products > 0).length, "style")}` },
  ];

  const boards: CollectionBoard<StyleRow>[] = [
    {
      id: "status",
      label: "Status",
      lanes: [
        { id: "active", label: "Active", tone: "text-emerald-700 dark:text-emerald-300" },
        { id: "hidden", label: "Hidden", tone: "text-muted-foreground" },
      ],
      lane: (s) => (s.active ? "active" : "hidden"),
      onMove: (targets, lane) => patchMany(targets, { active: lane === "active" }, lane === "active" ? "Activated" : "Hid"),
    },
    {
      id: "type",
      label: "Words or artwork",
      lanes: [
        { id: "words", label: "With words" },
        { id: "artwork", label: "Artwork only" },
      ],
      lane: (s) => (s.artwork_only ? "artwork" : "words"),
      onMove: (targets, lane) => patchMany(targets, { artwork_only: lane === "artwork" }, "Moved"),
    },
    {
      id: "preview",
      label: "Preview",
      lanes: [
        { id: "has", label: "Has preview" },
        { id: "needs", label: "Needs preview", tone: "text-amber-700 dark:text-amber-300" },
      ],
      lane: (s) => (s.preview_url ? "has" : "needs"),
    },
  ];

  const dates: CollectionDate<StyleRow>[] = [
    { id: "updated", label: "Updated", get: (s) => s.updated_at ?? null },
    { id: "created", label: "Created", get: (s) => s.created_at ?? null },
  ];

  const actions: CollectionAction<StyleRow>[] = [
    { label: "Edit", icon: Pencil, single: true, run: (targets) => openEditor(targets[0]) },
    {
      label: "Generate preview",
      icon: Sparkles,
      disabled: (targets) => (targets.every((s) => previewing.has(s.id)) ? "Already drawing" : false),
      confirm: {
        title: (targets) => (targets.length === 1 ? `Draw a new preview for ${targets[0].name}?` : `Draw ${targets.length} new previews?`),
        description: (targets) => `Each preview is one Gemini image and takes up to a minute. ${targets.length > 1 ? "They're drawn one after another; you can keep working meanwhile." : ""}`,
        confirmLabel: "Generate",
      },
      clearOnSuccess: true,
      run: (targets) => {
        const todo = targets.filter((s) => !previewing.has(s.id));
        void previewMany(todo);
        return `Drawing ${plural(todo.length, "preview")}…`;
      },
    },
    { label: "Activate", icon: Eye, show: (targets) => targets.some((s) => !s.active), run: (targets) => patchMany(targets.filter((s) => !s.active), { active: true }, "Activated") },
    {
      label: "Hide",
      icon: EyeOff,
      show: (targets) => targets.some((s) => s.active),
      confirm: {
        title: (targets) => (targets.length === 1 ? `Hide ${targets[0].name}?` : `Hide ${targets.length} styles?`),
        description: "Hidden styles aren't shown in the designer or on the Templates page. Product photos already made stay as they are.",
        confirmLabel: "Hide",
      },
      run: (targets) => patchMany(targets.filter((s) => s.active), { active: false }, "Hid"),
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (targets) =>
        exportCsv(
          "design-styles",
          targets,
          [
            ["name", (s) => s.name],
            ["slug", (s) => s.slug],
            ["good_for", (s) => s.uses],
            ["look", (s) => s.look],
            ["colors", (s) => s.palette],
            ["type", (s) => s.type_direction],
            ["kinds", (s) => (s.kinds ?? []).join(" ")],
            ["fields", (s) => (s.fields ?? []).join(" ")],
            ["artwork_only", (s) => Boolean(s.artwork_only)],
            ["preview_url", (s) => s.preview_url],
            ["products", (s) => s.products],
            ["active", (s) => s.active],
            ["updated_at", (s) => s.updated_at],
          ],
          NOUN,
        ),
    },
  ];

  return (
    <AdminShell crumb={["Design Styles"]}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[25px] font-semibold tracking-tight">Design Styles</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Looks customers can pick in the designer (&ldquo;Create a yard sign in <em>Luxury Estate</em>&rdquo;) and that product photos are printed in. The existing designer templates stay as they are.
          </p>
        </div>
        <Button variant="outline" size="icon" aria-label="Refresh" title="Refresh" onClick={() => void reload()} disabled={loading}>
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </Button>
      </div>

      <CollectionView<StyleRow>
        items={rows}
        loading={loading}
        error={error}
        onRetry={() => void reload()}
        storageKey="admin-design-styles"
        noun={NOUN}
        getId={(s) => s.id}
        title={(s) => s.name}
        subtitle={(s) => s.uses || s.look}
        media={(s) => <StyleThumb style={s} />}
        cardMedia={(s) => <StyleCardMedia style={s} busy={previewing.has(s.id)} />}
        badge={(s) => (
          <>
            {!s.active && <Badge variant="secondary">Hidden</Badge>}
            {s.artwork_only && <Badge variant="outline">Art only</Badge>}
            {previewing.has(s.id) && <Badge variant="outline" className="gap-1"><Loader2 className="h-3 w-3 animate-spin" />Drawing</Badge>}
          </>
        )}
        meta={(s) => (
          <span className="block space-y-1">
            <span className="flex items-center gap-1"><ShoppingBag className="h-3 w-3" />On {plural(s.products, "product photo")}</span>
            {cardError[s.id] && <span className="block text-red-600 dark:text-red-300">{cardError[s.id]}</span>}
          </span>
        )}
        searchText={(s) => [s.name, s.slug, s.look, s.uses, s.palette, s.type_direction, kindList(s)].filter(Boolean).join(" ")}
        columns={columns}
        sorts={[
          { id: "order", label: "Display order", get: (s) => s.sort ?? Number.MAX_SAFE_INTEGER },
          { id: "created", label: "Created", get: (s) => s.created_at },
        ]}
        defaultSort={{ id: "order", dir: "asc" }}
        filters={filters}
        stats={stats}
        boards={boards}
        dates={dates}
        actions={actions}
        message={notice}
        defaultView="cards"
        empty="No design styles yet."
        preview={(s) => <StylePreview style={s} busy={previewing.has(s.id)} error={cardError[s.id]} />}
        previewActions={(s, close) => (
          <>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await patchStyle(s.id, { active: !s.active });
                  setNotice({ text: s.active ? `${s.name} is hidden.` : `${s.name} is active.` });
                } catch (e) {
                  setNotice({ text: errorText(e), error: true });
                }
              }}
            >
              {s.active ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {s.active ? "Hide" : "Activate"}
            </Button>
            <Button variant="outline" disabled={previewing.has(s.id)} onClick={() => void preview(s)}>
              {previewing.has(s.id) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {s.preview_url ? "Redo preview" : "Generate preview"}
            </Button>
            <Button onClick={() => { close(); openEditor(s); }}><Pencil className="h-4 w-4" />Edit</Button>
          </>
        )}
      />

      <Sheet open={!!editing} onOpenChange={(o) => { if (!o) closeEditor(); }}>
        <SheetContent className="overflow-y-auto sm:max-w-[640px]">
          {editing && draft && (
            <>
              <SheetHeader>
                <SheetTitle>{editing.name}</SheetTitle>
                <SheetDescription>Slug <code>{editing.slug}</code>. Used in designer links as <code>?style={editing.slug}</code>.</SheetDescription>
              </SheetHeader>

              <div className="mt-5 space-y-5 pb-24">
                {editing.preview_url && <img src={editing.preview_url} alt="" className="max-h-64 w-full rounded-lg border object-contain" />}
                {cardError[editing.id] && <p className="text-xs text-red-600 dark:text-red-300">{cardError[editing.id]}</p>}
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

/** What the side sheet shows when a style is clicked (Edit opens the full editor). */
function StylePreview({ style, busy, error }: { style: StyleRow; busy: boolean; error?: string }) {
  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-xl border bg-muted">
        {style.preview_url ? (
          <img src={style.preview_url} alt={`${style.name} preview`} className="max-h-80 w-full object-contain" />
        ) : (
          <div className="grid h-40 place-items-center p-4 text-center text-sm text-muted-foreground">No preview yet. Generate one below (one Gemini image).</div>
        )}
        {busy && (
          <div className="absolute inset-0 grid place-items-center bg-background/70 text-xs">
            <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Drawing preview…</span>
          </div>
        )}
      </div>
      {error && <p className="text-xs text-red-600 dark:text-red-300">{error}</p>}

      <DetailList
        rows={[
          ["Status", <StatusBadge key="s" style={style} />],
          ["Products", `On ${plural(style.products, "product photo")}`],
          ["Good for", style.uses],
          ["Look", style.look],
          ["Colors", style.palette],
          ["Type", style.type_direction ? <span className="inline-flex items-center gap-1"><Type className="h-3 w-3" />{style.type_direction}</span> : null],
          ["Suits", kindList(style) || null],
          ["Fields", (style.fields ?? []).join(", ") || null],
          ["Artwork only", style.artwork_only ? "Yes: no words or brand" : "No"],
          ["Designer link", <code key="c" className="text-xs">?style={style.slug}</code>],
          ["Updated", formatDate(style.updated_at)],
          ["Created", formatDate(style.created_at)],
        ]}
      />

      <div className="space-y-1.5">
        <div className="text-sm font-semibold">AI recipe</div>
        <pre className="whitespace-pre-wrap break-words rounded-xl border bg-muted/40 p-3 font-mono text-xs">{style.prompt_recipe}</pre>
      </div>
    </div>
  );
}
