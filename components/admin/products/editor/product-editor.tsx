"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Archive, ArrowLeft, Check, Copy, ExternalLink, Eye, ImageIcon, Loader2, MoreHorizontal, Palette, RotateCcw, Save, Share2, Sparkles, Trash2 } from "lucide-react";

import { QuickActionBar } from "@/components/admin/collection/quick-action-bar";
import { usePipelineSidebar } from "@/components/admin/pipeline/pipeline-shell";
import { ProductPlacementsPanel } from "@/components/admin/products/placements-panel";
import { ShareProductDialog } from "@/components/admin/products/share-product-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { errorMessage } from "@/lib/pipeline/client";
import type { VendorPriceRow } from "@/lib/pricing/product-price";
import type { AdminProduct, Json } from "@/lib/products/admin-types";
import { cn } from "@/lib/utils";

import { AdvancedTab } from "./advanced-tab";
import { bulkAction, createProduct, loadEditor, updateProduct, type EditorData } from "./api";
import { ContentTab } from "./content-tab";
import { DesignerTab } from "./designer-tab";
import { GeneratePhotoDialog } from "./generate-photo-dialog";
import { MediaTab } from "./media-tab";
import { baselinePayload, diffPayload, FormError, fromForm, newProduct, slugify, toForm, type ProductForm } from "./model";
import { OptionsTab } from "./options-tab";
import { OverviewTab } from "./overview-tab";
import { livePricing } from "./pricing";
import { PricingTab } from "./pricing-tab";
import { SeoTab } from "./seo-tab";
import { StatusBadge } from "./status-badge";
import { SummaryCard } from "./summary-card";
import { EDITOR_TABS, type EditorTab, type SetField } from "./types";

type Msg = { text: string; error?: boolean } | null;

const isTab = (v: string): v is EditorTab => EDITOR_TABS.some((t) => t.value === v);

/** Click-twice confirmation (Echo style: no pop-ups). */
function useArmed(ms = 5000) {
  const [armed, setArmed] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arm = (key: string) => {
    setArmed(key);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setArmed(null), ms);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return { armed, arm, isArmed: (key: string) => armed === key, disarm: () => setArmed(null) };
}

export function ProductEditor({ id, onName }: { id: string; onName?: (name: string) => void }) {
  const router = useRouter();
  const isNew = id === "new";
  const { collapsed } = usePipelineSidebar();

  const [data, setData] = useState<EditorData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [original, setOriginal] = useState<Partial<AdminProduct>>({});
  const [form, setForm] = useState<ProductForm | null>(null);
  const [baselineForm, setBaselineForm] = useState<ProductForm | null>(null);
  const [baseline, setBaseline] = useState<Record<string, Json>>({});
  const [tab, setTab] = useState<EditorTab>("overview");
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const confirm = useArmed();

  // ── Load ──────────────────────────────────────────────────────────────────
  const reset = useCallback((product: Partial<AdminProduct>) => {
    const next = toForm(product);
    setOriginal(product);
    setForm(next);
    setBaselineForm(next);
    setBaseline(baselinePayload(next, product));
  }, []);

  useEffect(() => {
    let alive = true;
    setLoadError(null);
    loadEditor(id)
      .then((result) => {
        if (!alive) return;
        setData(result);
        reset(result.product ?? newProduct());
      })
      .catch((error) => alive && setLoadError(errorMessage(error, "Couldn't load the product.")));
    return () => {
      alive = false;
    };
  }, [id, reset]);

  // The tab lives in the URL hash so a refresh or a shared link lands on it.
  useEffect(() => {
    const fromHash = window.location.hash.slice(1);
    if (isTab(fromHash)) setTab(fromHash);
  }, []);
  const openTab = useCallback((next: EditorTab) => {
    setTab(next);
    window.history.replaceState(null, "", `#${next}`);
  }, []);

  useEffect(() => {
    if (form) onName?.(form.name || (isNew ? "New product" : "Untitled"));
  }, [form?.name, isNew, onName]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Editing ──────────────────────────────────────────────────────────────
  const update = useCallback((fn: (f: ProductForm) => ProductForm) => setForm((f) => (f ? fn(f) : f)), []);
  const set: SetField = useCallback((key, value) => setForm((f) => (f ? { ...f, [key]: value } : f)), []);

  const dirty = useMemo(() => Boolean(form && baselineForm && JSON.stringify(form) !== JSON.stringify(baselineForm)), [form, baselineForm]);
  const vendorPrices = useMemo(() => data?.vendor_prices ?? [], [data]);
  // In-house price line saved: show the new lines and the history row it logged.
  const onVendorPrices = useCallback((rows: VendorPriceRow[]) => {
    setData((d) => (d ? { ...d, vendor_prices: rows } : d));
    if (!isNew) loadEditor(id).then((fresh) => setData((d) => (d ? { ...d, history: fresh.history } : d))).catch(() => undefined);
  }, [id, isNew]);
  const live = useMemo(() => (form ? livePricing(form, vendorPrices) : null), [form, vendorPrices]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // ── Save ─────────────────────────────────────────────────────────────────
  const save = useCallback(async () => {
    if (!form || saving) return;
    let payload: Record<string, Json>;
    const snapshot = form;
    try {
      const prepared = isNew && !form.sku.trim() ? { ...form, sku: slugify(form.slug || form.name) } : form;
      payload = fromForm(prepared, original);
    } catch (error) {
      if (error instanceof FormError) {
        if (isTab(error.tab)) openTab(error.tab);
        setMsg({ text: error.message, error: true });
        return;
      }
      throw error;
    }

    setSaving(true);
    setMsg(null);
    try {
      if (isNew) {
        const { product } = await createProduct(payload);
        setBaselineForm(form); // not dirty while we navigate
        setMsg({ text: "Product created." });
        router.replace(`/admin/products/${product.id}`);
        return;
      }
      const changes = diffPayload(payload, baseline);
      if (!Object.keys(changes).length) {
        setBaselineForm(snapshot);
        setMsg({ text: "No changes to save." });
        return;
      }
      const { product } = await updateProduct(id, changes);
      setOriginal(product);
      setBaseline(payload);
      setBaselineForm(snapshot);
      setMsg({ text: "Saved." });
      // Price edits add a history row; refresh it quietly.
      if (["base_price", "base_cost", "sale_pct", "sale_price", "sale_starts_at", "sale_ends_at", "markup_pct", "rounding_rule", "pricing_method"].some((k) => k in changes)) {
        loadEditor(id).then((fresh) => setData((d) => (d ? { ...d, history: fresh.history } : d))).catch(() => undefined);
      }
    } catch (error) {
      setMsg({ text: errorMessage(error, "Couldn't save."), error: true });
    } finally {
      setSaving(false);
    }
  }, [form, saving, isNew, original, baseline, id, router, openTab]);

  // Cmd/Ctrl+S saves.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  // ── Actions ──────────────────────────────────────────────────────────────
  const act = async (action: "duplicate" | "archive" | "delete") => {
    if (isNew || busy) return;
    if (action === "duplicate" && dirty) {
      setMsg({ text: "Save your changes first: Duplicate copies the saved product.", error: true });
      return;
    }
    if ((action === "delete" || action === "archive") && !confirm.isArmed(action)) {
      confirm.arm(action);
      setMsg({ text: action === "delete" ? "Click Delete again to delete this product." : "Click Archive again to hide this product from the shop." });
      return;
    }
    confirm.disarm();
    setBusy(action);
    setMsg(null);
    try {
      const result = await bulkAction(id, action);
      if (action === "duplicate") {
        if (result.new_id) {
          router.push(`/admin/products/${result.new_id}`);
          return;
        }
        setMsg({ text: "Duplicated. Find the copy in Products." });
      } else if (action === "delete") {
        setBaselineForm(form);
        router.push("/admin/products");
        return;
      } else {
        const fresh = await loadEditor(id);
        setData(fresh);
        if (fresh.product) {
          // Keep unsaved edits; take the new status from the server.
          const status = fresh.product.status;
          setOriginal(fresh.product);
          setForm((f) => (f ? { ...f, status } : f));
          setBaselineForm((b) => (b ? { ...b, status } : b));
          setBaseline((b) => ({ ...b, status }));
        }
        setMsg({ text: "Archived. It's hidden from the shop." });
      }
    } catch (error) {
      setMsg({ text: errorMessage(error, `Couldn't ${action} the product.`), error: true });
    } finally {
      setBusy(null);
    }
  };

  /** The photo endpoint saves to the product itself: take those fields from the server without touching other edits. */
  const photoSaved = async () => {
    try {
      const fresh = await loadEditor(id);
      if (!fresh.product) return;
      const server = toForm(fresh.product);
      const pick = (f: ProductForm): ProductForm => ({ ...f, image_url: server.image_url, gallery: server.gallery, mockup_base_image_url: server.mockup_base_image_url });
      setOriginal(fresh.product);
      setForm((f) => (f ? pick(f) : f));
      if (baselineForm) {
        const nextBase = pick(baselineForm);
        setBaselineForm(nextBase);
        setBaseline(baselinePayload(nextBase, fresh.product));
      }
    } catch {
      setMsg({ text: "The photo was generated. Reload to see it.", error: false });
    }
  };

  const leave = (event: React.MouseEvent) => {
    if (dirty && !confirm.isArmed("leave")) {
      event.preventDefault();
      confirm.arm("leave");
      setMsg({ text: "You have unsaved changes. Click Products again to leave without saving.", error: true });
    }
  };

  // ── Render ───────────────────────────────────────────────────────────────
  if (loadError) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-destructive/40 bg-card p-6 text-center">
        <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-destructive" />
        <p className="font-medium">{loadError}</p>
        <Button asChild variant="outline" className="mt-4"><Link href="/admin/products"><ArrowLeft className="h-4 w-4" /> Back to products</Link></Button>
      </div>
    );
  }
  if (!form || !data || !live) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground" role="status">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading product…
      </div>
    );
  }

  const deleted = Boolean(original.deleted_at);
  const shopHref = form.slug ? `/shop/${encodeURIComponent(form.slug)}` : null;
  const designerHref = form.slug ? `/designer.html?product=${encodeURIComponent(form.slug)}` : null;
  const tabProps = { form, set, update, openTab };

  return (
    <div className="pb-32" style={{ ["--admin-sidebar-width" as string]: collapsed ? "76px" : "238px" }}>
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="icon-sm" className={cn(confirm.isArmed("leave") && "bg-destructive/10 text-destructive")}>
          <Link href="/admin/products" onClick={leave} aria-label="Back to products"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg border bg-secondary/40">
          {form.image_url ? <img src={form.image_url} alt="" className="h-full w-full object-cover" /> : <ImageIcon className="h-5 w-5 text-muted-foreground" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-lg font-semibold">{form.name || (isNew ? "New product" : "Untitled product")}</h1>
            <StatusBadge status={form.status} deleted={deleted} />
            {dirty && <span className="text-xs text-amber-700 dark:text-amber-300">Unsaved changes</span>}
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {form.sku ? `SKU ${form.sku}` : "No SKU yet"}
            {form.category ? ` · ${form.category}` : ""}
            {original.updated_at ? ` · updated ${new Date(original.updated_at).toLocaleString()}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {shopHref && !isNew && (
            <Button asChild size="sm" variant="outline">
              <a href={shopHref} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" /> View on site</a>
            </Button>
          )}
          {designerHref && !isNew && (
            <Button asChild size="sm" variant="outline">
              <a href={designerHref} target="_blank" rel="noreferrer"><Palette className="h-3.5 w-3.5" /> Open in designer</a>
            </Button>
          )}
        </div>
      </div>

      {data.warnings.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs" role="status">
          {data.warnings.map((w) => <p key={w}>{w}</p>)}
        </div>
      )}
      {deleted && <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs">This product was deleted. It's kept for order history and isn't shown anywhere.</div>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Tabs value={tab} onValueChange={(v) => isTab(v) && openTab(v)} className="min-w-0">
          <div className="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
            <TabsList className="w-max">
              {EDITOR_TABS.map((t) => <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>)}
            </TabsList>
          </div>
          <TabsContent value="overview"><OverviewTab {...tabProps} categories={data.categories} productTypes={data.product_types} /></TabsContent>
          <TabsContent value="media"><MediaTab {...tabProps} onGenerate={() => setPhotoOpen(true)} canGenerate={!isNew} productId={isNew ? null : id} /></TabsContent>
          <TabsContent value="pricing"><PricingTab {...tabProps} vendorPrices={vendorPrices} history={data.history} onVendorPrices={onVendorPrices} /></TabsContent>
          <TabsContent value="options"><OptionsTab {...tabProps} /></TabsContent>
          <TabsContent value="content"><ContentTab {...tabProps} /></TabsContent>
          <TabsContent value="designer"><DesignerTab {...tabProps} /></TabsContent>
          <TabsContent value="seo"><SeoTab {...tabProps} /></TabsContent>
          <TabsContent value="placements">{isNew ? <p className="text-sm text-muted-foreground">Save the product first.</p> : <ProductPlacementsPanel productId={id} />}</TabsContent>
          <TabsContent value="advanced"><AdvancedTab {...tabProps} /></TabsContent>
        </Tabs>

        <div className="lg:sticky lg:top-16 lg:self-start">
          <SummaryCard form={form} live={live} vendorRowCount={vendorPrices.length} openTab={openTab} />
        </div>
      </div>

      <QuickActionBar
        count={0}
        persistent
        label={
          <span className="flex max-w-[14rem] items-center gap-2">
            <span className="truncate">{form.name || "New product"}</span>
            {saving ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" aria-label="Saving" /> : dirty ? <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" title="Unsaved changes" aria-label="Unsaved changes" /> : <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-label="All changes saved" />}
          </span>
        }
        message={msg}
      >
        <Button size="sm" onClick={() => void save()} disabled={saving || (!dirty && !isNew)} title="Save (Ctrl+S)">
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          {isNew ? "Create product" : saving ? "Saving…" : "Save"}
        </Button>
        {dirty && !isNew && (
          <Button size="sm" variant="ghost" onClick={() => baselineForm && setForm(baselineForm)} title="Discard unsaved changes">
            <RotateCcw className="h-3.5 w-3.5" /> Discard
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => setShareOpen(true)} disabled={isNew}>
          <Share2 className="h-3.5 w-3.5" /> Share
        </Button>
        {shopHref && (
          <Button asChild size="sm" variant="outline" className={cn(isNew && "pointer-events-none opacity-50")}>
            <a href={shopHref} target="_blank" rel="noreferrer" aria-disabled={isNew}><Eye className="h-3.5 w-3.5" /> Preview</a>
          </Button>
        )}
        {designerHref && (
          <Button asChild size="sm" variant="outline" className={cn("hidden sm:inline-flex", isNew && "pointer-events-none opacity-50")}>
            <a href={designerHref} target="_blank" rel="noreferrer" aria-disabled={isNew}><Palette className="h-3.5 w-3.5" /> Designer</a>
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => setPhotoOpen(true)} disabled={isNew} className="hidden sm:inline-flex">
          <Sparkles className="h-3.5 w-3.5" /> Generate photo
        </Button>
        <Button size="sm" variant={confirm.isArmed("archive") ? "destructive" : "ghost"} onClick={() => void act("archive")} disabled={isNew || !!busy || form.status === "archived"} className="hidden md:inline-flex">
          {busy === "archive" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
          {confirm.isArmed("archive") ? "Click to archive" : "Archive"}
        </Button>
        <Button size="sm" variant={confirm.isArmed("delete") ? "destructive" : "ghost"} onClick={() => void act("delete")} disabled={isNew || !!busy} className="hidden md:inline-flex">
          {busy === "delete" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
          {confirm.isArmed("delete") ? "Click to delete" : "Delete"}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label="More actions" disabled={isNew}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onSelect={() => void act("duplicate")}><Copy className="h-4 w-4" /> Duplicate</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setPhotoOpen(true)} className="sm:hidden"><Sparkles className="h-4 w-4" /> Generate photo</DropdownMenuItem>
            {designerHref && (
              <DropdownMenuItem asChild className="sm:hidden"><a href={designerHref} target="_blank" rel="noreferrer"><Palette className="h-4 w-4" /> Open in designer</a></DropdownMenuItem>
            )}
            <DropdownMenuSeparator className="md:hidden" />
            <DropdownMenuItem onSelect={(e) => { e.preventDefault(); void act("archive"); }} disabled={form.status === "archived"} className="md:hidden">
              <Archive className="h-4 w-4" /> {confirm.isArmed("archive") ? "Click again to archive" : "Archive"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={(e) => { e.preventDefault(); void act("delete"); }} className="text-destructive md:hidden">
              <Trash2 className="h-4 w-4" /> {confirm.isArmed("delete") ? "Click again to delete" : "Delete"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </QuickActionBar>

      {!isNew && (
        <ShareProductDialog open={shareOpen} onOpenChange={setShareOpen} products={[{ id, name: form.name, slug: form.slug, image_url: form.image_url || null }]} />
      )}
      <GeneratePhotoDialog open={photoOpen} onOpenChange={setPhotoOpen} productId={isNew ? null : id} onGenerated={() => void photoSaved()} />
    </div>
  );
}
