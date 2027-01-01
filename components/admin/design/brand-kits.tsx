"use client";

// /admin/design/brands: the client brands printed on product photos (showcase)
// and offered as examples in the designer. Edit details, colors, sample words
// and logos here; scripts/plan-showcase.mjs and the product editor's Showcase
// card decide which product shows which brand.
//
// Built on CollectionView: list, table, cards (logo-forward, the default),
// board (status, industry, accent), calendar (updated / created) and a map of
// brand addresses, with stats, filters and bulk Activate / Hide.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Droplet, Eye, EyeOff, Globe, ImageIcon, ImageUp, Layers, Loader2, MapPin, Palette, Pencil, Phone, RefreshCw, ShoppingBag, X } from "lucide-react";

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
import { DetailList, muted } from "@/components/admin/collection/kit";
import { exportCsv, runEach } from "@/components/admin/orders/collection-helpers";

import { ChipPicker } from "./chip-picker";
import { designFetch, KIND_NAMES, loadDesignLibrary, readFileAsDataUrl, type AdminBrand, type DesignLibrary } from "./design-api";

const SWATCHES = ["primary", "secondary", "accent", "ink", "paper"] as const;
const NOUN: [string, string] = ["brand kit", "brand kits"];
const NO_INDUSTRY = "__none";

type BrandRow = AdminBrand & { uses: number };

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

// ─── Small pieces ─────────────────────────────────────────────────────────────

const logoOf = (b: AdminBrand) => b.logo_url || b.logo_dark_url || null;
const isLime = (b: AdminBrand) => b.accent_family === "lime";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Filter ids go in the URL (comma-separated), so keep them to letters, digits and dashes. */
const slugify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The tile behind a logo: the brand's paper color, or dark when only the dark-background logo exists. */
function logoBackground(b: AdminBrand) {
  if (!b.logo_url && b.logo_dark_url) return b.palette?.ink || "#18181b";
  return b.palette?.paper || "#ffffff";
}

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

function Swatches({ brand, size = "h-4 w-4" }: { brand: AdminBrand; size?: string }) {
  const colors = SWATCHES.filter((k) => brand.palette?.[k]);
  if (!colors.length) return muted("No colors");
  return (
    <span className="inline-flex gap-1">
      {colors.map((k) => <span key={k} title={`${k} ${brand.palette?.[k]}`} className={cn("shrink-0 rounded-full border", size)} style={{ background: brand.palette?.[k] }} />)}
    </span>
  );
}

/** Small logo tile for list rows, the board and the preview header. */
function BrandThumb({ brand }: { brand: AdminBrand }) {
  const logo = logoOf(brand);
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg border p-1" style={{ background: logoBackground(brand) }}>
      {logo ? (
        <img src={logo} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
      ) : (
        <span className="text-sm font-semibold" style={{ color: brand.palette?.ink || brand.palette?.primary || "#111" }}>{brand.name.slice(0, 1).toUpperCase()}</span>
      )}
    </span>
  );
}

/** Big logo across the top of a card, with the palette as a strip along the bottom. */
function BrandCardMedia({ brand }: { brand: AdminBrand }) {
  const logo = logoOf(brand);
  const colors = SWATCHES.filter((k) => brand.palette?.[k]);
  return (
    <div className={cn("relative grid h-full w-full place-items-center p-6", !brand.active && "opacity-60")} style={{ background: logoBackground(brand) }}>
      {logo ? (
        <img src={logo} alt={`${brand.name} logo`} className="max-h-full max-w-[80%] object-contain" loading="lazy" />
      ) : (
        <span className="px-2 text-center text-xl font-semibold" style={{ color: brand.palette?.ink || brand.palette?.primary || "#111" }}>{brand.name}</span>
      )}
      {colors.length > 0 && (
        <div className="absolute inset-x-0 bottom-0 flex h-2">
          {colors.map((k) => <span key={k} className="flex-1" style={{ background: brand.palette?.[k] }} />)}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ brand }: { brand: AdminBrand }) {
  return brand.active ? (
    <Badge className="border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">Active</Badge>
  ) : (
    <Badge variant="secondary">Hidden</Badge>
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

// ─── The page ─────────────────────────────────────────────────────────────────

export function BrandKits() {
  const [lib, setLib] = useState<DesignLibrary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [logoBusy, setLogoBusy] = useState<"light" | "dark" | null>(null);
  /** A message for the collection's bar (e.g. after Hide / Activate in the preview). */
  const [notice, setNotice] = useState<CollectionMessage | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setLib(await loadDesignLibrary());
      setError(null);
    } catch (e) {
      setError(errorText(e) || "Couldn't load brand kits.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const rows: BrandRow[] = useMemo(() => (lib?.brands ?? []).map((b) => ({ ...b, uses: lib?.usage.brands[b.id] ?? 0 })), [lib]);
  const editing = editingId ? rows.find((b) => b.id === editingId) ?? null : null;

  const styleNames = useMemo(() => new Map((lib?.styles ?? []).map((s) => [s.slug, s.name])), [lib]);
  const styleOptions = useMemo(() => (lib?.styles ?? []).filter((s) => !s.artwork_only).map((s) => ({ value: s.slug, label: s.name })), [lib]);
  const kindOptions = Object.entries(KIND_NAMES).filter(([k]) => k !== "art").map(([value, label]) => ({ value, label }));

  /** Put a saved brand back in the list (keeps fields the route didn't send). */
  const replaceBrand = useCallback((brand: AdminBrand) => {
    setLib((l) => (l ? { ...l, brands: l.brands.map((b) => (b.id === brand.id ? { ...b, ...brand } : b)) } : l));
  }, []);

  const patchBrand = useCallback(
    async (id: string, body: Record<string, unknown>) => {
      const { brand } = await designFetch<{ brand: AdminBrand }>(`/api/admin/design/brands/${id}`, { method: "PATCH", body: JSON.stringify(body) });
      replaceBrand(brand);
      return brand;
    },
    [replaceBrand],
  );

  const patchMany = (targets: BrandRow[], body: Record<string, unknown>, verb: string) =>
    runEach(targets, (b) => patchBrand(b.id, body), { verb, noun: NOUN, label: (b) => b.name });

  const openEditor = (b: AdminBrand) => { setEditingId(b.id); setDraft(toDraft(b)); setMessage(null); };
  const closeEditor = () => { setEditingId(null); setDraft(null); };
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: value } : d));

  const save = async () => {
    if (!editing || !draft) return;
    setSaving(true);
    setMessage(null);
    try {
      const brand = await patchBrand(editing.id, fromDraft(draft));
      setDraft(toDraft(brand));
      setMessage({ tone: "ok", text: "Saved. New product photos and designer examples use these details." });
    } catch (e) {
      setMessage({ tone: "error", text: errorText(e) || "Couldn't save." });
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
      setMessage({ tone: "error", text: errorText(e) || "Couldn't save the logo." });
    } finally {
      setLogoBusy(null);
    }
  };

  // ─── Collection setup ───────────────────────────────────────────────────────

  const industries = useMemo(() => [...new Set(rows.map((b) => b.industry?.trim()).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b)), [rows]);
  const presentKinds = useMemo(() => Object.keys(KIND_NAMES).filter((k) => rows.some((b) => (b.kinds ?? []).includes(k))), [rows]);

  const columns: CollectionColumn<BrandRow>[] = [
    { id: "logo", label: "Logo", hideLabel: true, className: "w-12", cell: (b) => <BrandThumb brand={b} /> },
    {
      id: "name",
      label: "Brand",
      sort: (b) => b.name.toLowerCase(),
      className: "min-w-[12rem]",
      cell: (b) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{b.name}</div>
          <div className="truncate text-xs text-muted-foreground">{b.tagline || b.slug}</div>
        </div>
      ),
    },
    { id: "industry", label: "Industry", sort: (b) => b.industry?.toLowerCase(), cell: (b) => b.industry || muted("Not set") },
    { id: "colors", label: "Colors", cell: (b) => <Swatches brand={b} /> },
    { id: "products", label: "Products", sort: (b) => b.uses, className: "text-right tabular-nums", cell: (b) => b.uses },
    {
      id: "kinds",
      label: "Suits",
      sort: (b) => (b.kinds ?? []).length,
      cell: (b) => <span className="line-clamp-1 text-xs text-muted-foreground">{(b.kinds ?? []).map((k) => KIND_NAMES[k] ?? k).join(", ") || "—"}</span>,
    },
    { id: "phone", label: "Phone", sort: (b) => b.phone, className: "whitespace-nowrap", cell: (b) => b.phone || muted("—") },
    { id: "website", label: "Website", sort: (b) => b.website, cell: (b) => b.website || muted("—") },
    { id: "address", label: "Address", sort: (b) => b.address, cell: (b) => <span className="line-clamp-1 text-xs text-muted-foreground">{b.address || "—"}</span> },
    { id: "lime", label: "Accent", sort: (b) => (isLime(b) ? 0 : 1), cell: (b) => (isLime(b) ? <Badge variant="outline">Lime</Badge> : muted("—")) },
    { id: "status", label: "Status", sort: (b) => (b.active ? 0 : 1), cell: (b) => <StatusBadge brand={b} /> },
    { id: "updated", label: "Updated", sort: (b) => b.updated_at, className: "whitespace-nowrap text-muted-foreground", cell: (b) => formatDate(b.updated_at) ?? "—" },
  ];

  const filters: CollectionFilter<BrandRow>[] = [
    { id: "active", label: "Active", group: "Status", test: (b) => b.active },
    { id: "hidden", label: "Hidden", group: "Status", test: (b) => !b.active },
    { id: "has-logo", label: "Has logo", group: "Logo", icon: ImageIcon, test: (b) => Boolean(logoOf(b)) },
    { id: "no-logo", label: "No logo", group: "Logo", test: (b) => !logoOf(b) },
    { id: "used", label: "On products", group: "Products", icon: ShoppingBag, test: (b) => b.uses > 0 },
    { id: "unused", label: "Not on any product", group: "Products", test: (b) => b.uses === 0 },
    { id: "lime", label: "Lime accent", icon: Droplet, test: isLime },
    { id: "has-address", label: "Has address", icon: MapPin, test: (b) => Boolean(b.address) },
    ...industries.map((industry) => ({ id: `industry-${slugify(industry)}`, label: industry, group: "Industry", test: (b: BrandRow) => b.industry?.trim() === industry })),
    ...presentKinds.map((kind) => ({ id: `kind-${kind}`, label: KIND_NAMES[kind] ?? kind, group: "Suits", test: (b: BrandRow) => (b.kinds ?? []).includes(kind) })),
  ];

  const stats: CollectionStat<BrandRow>[] = [
    { id: "total", label: "Brand kits", icon: Layers, value: (shown) => shown.length, hint: (shown, all) => (shown.length === all.length ? "All brands" : `of ${all.length}`) },
    { id: "active", label: "Active", icon: Eye, tone: "good", filter: "active", value: (shown) => shown.filter((b) => b.active).length, hint: (shown) => `${shown.filter((b) => !b.active).length} hidden` },
    { id: "logo", label: "With logo", icon: ImageIcon, filter: "has-logo", value: (shown) => shown.filter((b) => logoOf(b)).length, hint: (shown) => `${shown.filter((b) => !logoOf(b)).length} missing` },
    { id: "products", label: "Products showcased", icon: ShoppingBag, value: (shown) => shown.reduce((sum, b) => sum + b.uses, 0), hint: (shown) => `on ${plural(shown.filter((b) => b.uses > 0).length, "brand")}` },
    { id: "lime", label: "Lime accent", icon: Droplet, filter: "lime", value: (shown) => shown.filter(isLime).length, hint: () => "never side by side" },
    { id: "unused", label: "Not on a product", icon: Palette, tone: "warn", filter: "unused", value: (shown) => shown.filter((b) => b.uses === 0).length, hint: () => "no showcase photos yet" },
  ];

  const boards: CollectionBoard<BrandRow>[] = [
    {
      id: "status",
      label: "Status",
      lanes: [
        { id: "active", label: "Active", tone: "text-emerald-700 dark:text-emerald-300" },
        { id: "hidden", label: "Hidden", tone: "text-muted-foreground" },
      ],
      lane: (b) => (b.active ? "active" : "hidden"),
      onMove: (targets, lane) => patchMany(targets, { active: lane === "active" }, lane === "active" ? "Activated" : "Hid"),
    },
    {
      id: "industry",
      label: "Industry",
      lanes: [...industries.map((industry) => ({ id: industry, label: industry })), { id: NO_INDUSTRY, label: "No industry" }],
      lane: (b) => b.industry?.trim() || NO_INDUSTRY,
      onMove: (targets, lane) => patchMany(targets, { industry: lane === NO_INDUSTRY ? null : lane }, "Moved"),
    },
    {
      id: "accent",
      label: "Accent family",
      lanes: [
        { id: "lime", label: "Lime accent", tone: "text-lime-700 dark:text-lime-300" },
        { id: "other", label: "Other colors" },
      ],
      lane: (b) => (isLime(b) ? "lime" : "other"),
      onMove: (targets, lane) => patchMany(targets, { accent_family: lane === "lime" ? "lime" : null }, "Updated"),
    },
  ];

  const dates: CollectionDate<BrandRow>[] = [
    { id: "updated", label: "Updated", get: (b) => b.updated_at ?? null },
    { id: "created", label: "Created", get: (b) => b.created_at ?? null },
  ];

  const actions: CollectionAction<BrandRow>[] = [
    { label: "Edit", icon: Pencil, single: true, run: (targets) => openEditor(targets[0]) },
    { label: "Activate", icon: Eye, show: (targets) => targets.some((b) => !b.active), run: (targets) => patchMany(targets.filter((b) => !b.active), { active: true }, "Activated") },
    {
      label: "Hide",
      icon: EyeOff,
      show: (targets) => targets.some((b) => b.active),
      confirm: {
        title: (targets) => (targets.length === 1 ? `Hide ${targets[0].name}?` : `Hide ${targets.length} brand kits?`),
        description: "Hidden brands aren't offered as designer examples or picked by the planner. Product photos already made stay as they are.",
        confirmLabel: "Hide",
      },
      run: (targets) => patchMany(targets.filter((b) => b.active), { active: false }, "Hid"),
    },
    {
      label: "Lime accent",
      icon: Droplet,
      more: true,
      options: [
        { value: "lime", label: "Mark as lime accent" },
        { value: "none", label: "Not lime" },
      ],
      pick: (targets, value) => patchMany(targets, { accent_family: value === "lime" ? "lime" : null }, "Updated"),
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (targets) =>
        exportCsv(
          "brand-kits",
          targets,
          [
            ["name", (b) => b.name],
            ["slug", (b) => b.slug],
            ["industry", (b) => b.industry],
            ["tagline", (b) => b.tagline],
            ["phone", (b) => b.phone],
            ["website", (b) => b.website],
            ["address", (b) => b.address],
            ["primary", (b) => b.palette?.primary],
            ["secondary", (b) => b.palette?.secondary],
            ["accent", (b) => b.palette?.accent],
            ["accent_family", (b) => b.accent_family],
            ["kinds", (b) => (b.kinds ?? []).join(" ")],
            ["styles", (b) => (b.styles ?? []).join(" ")],
            ["products", (b) => b.uses],
            ["active", (b) => b.active],
            ["updated_at", (b) => b.updated_at],
          ],
          NOUN,
        ),
    },
  ];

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

      <CollectionView<BrandRow>
        items={rows}
        loading={loading}
        error={error}
        onRetry={() => void reload()}
        storageKey="admin-design-brands"
        noun={NOUN}
        getId={(b) => b.id}
        title={(b) => b.name}
        subtitle={(b) => b.industry || b.tagline || b.slug}
        media={(b) => <BrandThumb brand={b} />}
        cardMedia={(b) => <BrandCardMedia brand={b} />}
        badge={(b) => (
          <>
            {!b.active && <Badge variant="secondary">Hidden</Badge>}
            {isLime(b) && <Badge variant="outline">Lime</Badge>}
          </>
        )}
        meta={(b) => (
          <span className="flex items-center justify-between gap-2">
            <Swatches brand={b} size="h-3.5 w-3.5" />
            <span className="inline-flex items-center gap-1 whitespace-nowrap"><ShoppingBag className="h-3 w-3" />{plural(b.uses, "product")}</span>
          </span>
        )}
        searchText={(b) =>
          [b.name, b.slug, b.tagline, b.industry, b.description, b.phone, b.website, b.address, b.palette?.describe, ...(b.kinds ?? []).map((k) => KIND_NAMES[k] ?? k), ...(b.styles ?? []).map((s) => styleNames.get(s) ?? s)]
            .filter(Boolean)
            .join(" ")
        }
        columns={columns}
        sorts={[
          { id: "order", label: "Planner order", get: (b) => b.sort ?? Number.MAX_SAFE_INTEGER },
          { id: "created", label: "Created", get: (b) => b.created_at },
        ]}
        defaultSort={{ id: "order", dir: "asc" }}
        filters={filters}
        stats={stats}
        boards={boards}
        dates={dates}
        map={{
          getLocation: (b) => (b.address ? { address: b.address } : null),
          color: (b) => (!b.active ? "#64748b" : /^#[0-9a-f]{6}$/i.test(b.palette?.primary ?? "") ? b.palette?.primary : undefined),
        }}
        actions={actions}
        message={notice}
        defaultView="cards"
        empty="No brand kits yet."
        preview={(b) => <BrandPreview brand={b} styleNames={styleNames} />}
        previewActions={(b, close) => (
          <>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await patchBrand(b.id, { active: !b.active });
                  setNotice({ text: b.active ? `${b.name} is hidden.` : `${b.name} is active.` });
                } catch (e) {
                  setNotice({ text: errorText(e), error: true });
                }
              }}
            >
              {b.active ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {b.active ? "Hide" : "Activate"}
            </Button>
            <Button onClick={() => { close(); openEditor(b); }}><Pencil className="h-4 w-4" />Edit</Button>
          </>
        )}
      />

      <Sheet open={!!editing} onOpenChange={(o) => { if (!o) closeEditor(); }}>
        <SheetContent className="overflow-y-auto sm:max-w-[640px]">
          {editing && draft && (
            <>
              <SheetHeader>
                <SheetTitle>{editing.name}</SheetTitle>
                <SheetDescription>Shown on {plural(editing.uses, "product photo")}. Changes apply to photos generated after you save.</SheetDescription>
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
                  <Button variant="outline" onClick={closeEditor}>Close</Button>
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

/** What the side sheet shows when a brand is clicked (Edit opens the full editor). */
function BrandPreview({ brand, styleNames }: { brand: BrandRow; styleNames: Map<string, string> }) {
  const samples = Object.entries(brand.samples ?? {}).filter(([, s]) => s?.headline);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid h-28 place-items-center overflow-hidden rounded-xl border bg-white p-3">
          {brand.logo_url ? <img src={brand.logo_url} alt={`${brand.name} logo`} className="max-h-20 max-w-full object-contain" /> : <span className="text-xs text-zinc-500">No light logo</span>}
        </div>
        <div className="grid h-28 place-items-center overflow-hidden rounded-xl border bg-zinc-900 p-3">
          {brand.logo_dark_url ? <img src={brand.logo_dark_url} alt={`${brand.name} logo for dark backgrounds`} className="max-h-20 max-w-full object-contain" /> : <span className="text-xs text-zinc-400">No dark logo</span>}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        {SWATCHES.filter((k) => brand.palette?.[k]).map((k) => (
          <div key={k} className="flex items-center gap-1.5 text-xs">
            <span className="h-6 w-6 rounded-full border" style={{ background: brand.palette?.[k] }} />
            <span>
              <span className="block capitalize text-muted-foreground">{k}</span>
              <span className="tabular-nums">{brand.palette?.[k]}</span>
            </span>
          </div>
        ))}
      </div>

      <DetailList
        rows={[
          ["Status", <StatusBadge key="s" brand={brand} />],
          ["Products", plural(brand.uses, "product photo")],
          ["Industry", brand.industry],
          ["Tagline", brand.tagline],
          ["Phone", brand.phone ? <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{brand.phone}</span> : null],
          ["Website", brand.website ? <span className="inline-flex items-center gap-1"><Globe className="h-3 w-3" />{brand.website}</span> : null],
          ["Address", brand.address],
          ["About", brand.description],
          ["Colors in words", brand.palette?.describe],
          ["Fonts", [brand.fonts?.display, brand.fonts?.body].filter(Boolean).join(" / ") || null],
          ["Accent", isLime(brand) ? "Lime" : null],
          ["Suits", (brand.kinds ?? []).map((k) => KIND_NAMES[k] ?? k).join(", ") || null],
          ["Styles", (brand.styles ?? []).map((s) => styleNames.get(s) ?? s).join(", ") || null],
          ["Updated", formatDate(brand.updated_at)],
          ["Created", formatDate(brand.created_at)],
        ]}
      />

      {samples.length > 0 && (
        <div className="space-y-2">
          <div className="text-sm font-semibold">Sample words</div>
          <ul className="divide-y rounded-xl border text-sm">
            {samples.map(([k, s]) => (
              <li key={k} className="grid grid-cols-[7rem_1fr] gap-2 px-3 py-2">
                <span className="text-muted-foreground">{k === "default" ? "Anything else" : KIND_NAMES[k] ?? k}</span>
                <span>
                  {s.headline}
                  {s.sub && <span className="block text-xs text-muted-foreground">{s.sub}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
