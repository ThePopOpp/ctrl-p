"use client";

// Product editor → Media: which client brand and design style this product's
// sample photo shows (product_showcase). Saving marks it as chosen by staff so
// the planner script keeps it; "Make a new photo" opens the generate dialog,
// which prints this brand by default.

import { useEffect, useMemo, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";

import { productKind } from "@/lib/ai/design-prompts";
import { brandSample, type BrandKit } from "@/lib/design/showcase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { designFetch, KIND_NAMES } from "@/components/admin/design/design-api";

import { Section } from "./fields";

type Choice = { id: string; slug: string; name: string; kinds: string[] | null; active: boolean };
type BrandChoice = Choice & Pick<BrandKit, "logo_url" | "samples" | "tagline" | "styles" | "palette">;
type StyleChoice = Choice & { artwork_only: boolean; preview_url: string | null };
type Row = { brand_kit_id: string | null; style_id: string | null; headline: string | null; subline: string | null; source: "planner" | "staff"; image_url: string | null; generated_at: string | null };

const selectClass = "h-9 w-full rounded-md border bg-background px-2 text-sm";

export function ShowcaseCard({ productId, productName, category, onGenerate }: { productId: string | null; productName: string; category: string; onGenerate: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [brands, setBrands] = useState<BrandChoice[]>([]);
  const [styles, setStyles] = useState<StyleChoice[]>([]);
  const [row, setRow] = useState<Row | null>(null);
  const [brandId, setBrandId] = useState("");
  const [styleId, setStyleId] = useState("");
  const [headline, setHeadline] = useState("");
  const [subline, setSubline] = useState("");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!productId) return;
    let cancelled = false;
    designFetch<{ showcase: Row | null; brands: BrandChoice[]; styles: StyleChoice[] }>(`/api/admin/products/${productId}/showcase`)
      .then((d) => {
        if (cancelled) return;
        setBrands(d.brands);
        setStyles(d.styles);
        setRow(d.showcase);
        setBrandId(d.showcase?.brand_kit_id ?? "");
        setStyleId(d.showcase?.style_id ?? "");
        setHeadline(d.showcase?.headline ?? "");
        setSubline(d.showcase?.subline ?? "");
        setLoaded(true);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "Couldn't load the showcase."));
    return () => { cancelled = true; };
  }, [productId]);

  const kind = productKind({ category, productName: productName || "product" });
  const brand = brands.find((b) => b.id === brandId) ?? null;
  const style = styles.find((s) => s.id === styleId) ?? null;
  const sample = brand ? brandSample(brand as BrandKit, kind) : null;
  const [fits, others] = useMemo(() => {
    const usable = styles.filter((s) => s.active || s.id === styleId).filter((s) => (brandId ? !s.artwork_only : true));
    const fit = (s: StyleChoice) => !!kind && (s.kinds ?? []).includes(kind);
    return [usable.filter(fit), usable.filter((s) => !fit(s))];
  }, [styles, styleId, brandId, kind]);

  if (!productId) {
    return (
      <Section title="Showcase" description="The client brand printed on this product's sample photo.">
        <p className="text-sm text-muted-foreground">Save the product first.</p>
      </Section>
    );
  }

  const save = async () => {
    setSaving(true);
    setStatus("");
    try {
      const d = await designFetch<{ showcase: Row }>(`/api/admin/products/${productId}/showcase`, {
        method: "PUT",
        body: JSON.stringify({ brand_kit_id: brandId || null, style_id: styleId || null, headline, subline }),
      });
      setRow(d.showcase);
      setStatus("Saved. Make a new photo to see it.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const dirty = !!row
    ? (row.brand_kit_id ?? "") !== brandId || (row.style_id ?? "") !== styleId || (row.headline ?? "") !== headline || (row.subline ?? "") !== subline
    : !!styleId;

  return (
    <Section
      title="Showcase"
      description={
        <>
          The client brand and style printed on this product&apos;s sample photo, so products don&apos;t all look alike.{" "}
          <a href="/admin/design/brands" className="underline underline-offset-2">Brand kits</a> · <a href="/admin/design/styles" className="underline underline-offset-2">Styles</a>
        </>
      }
      action={
        <Button type="button" size="sm" variant="outline" onClick={onGenerate} disabled={!row?.style_id || dirty} title={dirty ? "Save the showcase first" : row?.style_id ? "Generate a photo printed with this brand" : "Choose a style first"}>
          <Sparkles className="h-3.5 w-3.5" /> Make a new photo
        </Button>
      }
    >
      {error && <p className="text-sm text-red-600 dark:text-red-300">{error}</p>}
      {!loaded && !error && <p className="text-sm text-muted-foreground"><Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin" />Loading…</p>}
      {loaded && (
        <div className="grid gap-4 md:grid-cols-[1fr_200px]">
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium">Brand</span>
                <select aria-label="Showcase brand" className={selectClass} value={brandId} onChange={(e) => setBrandId(e.target.value)}>
                  <option value="">No brand (artwork only)</option>
                  {brands.filter((b) => b.active || b.id === brandId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium">Style</span>
                <select aria-label="Showcase style" className={selectClass} value={styleId} onChange={(e) => setStyleId(e.target.value)}>
                  <option value="">Choose a style…</option>
                  {fits.length > 0 && <optgroup label={`Suits ${kind ? KIND_NAMES[kind]?.toLowerCase() ?? kind : "this product"}`}>{fits.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>}
                  {others.length > 0 && <optgroup label="Other styles">{others.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>}
                </select>
              </label>
            </div>
            {brand && !style?.artwork_only && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium">Headline</span>
                  <Input value={headline} placeholder={sample?.headline || "The brand's sample words"} onChange={(e) => setHeadline(e.target.value)} />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium">Second line</span>
                  <Input value={subline} placeholder={sample?.sub || "Optional"} onChange={(e) => setSubline(e.target.value)} />
                </label>
                <p className="text-[11px] text-muted-foreground sm:col-span-2">Leave empty to use the brand&apos;s sample words for this kind of product. Keep it short: 8 words at most.</p>
              </div>
            )}
            <div className="flex items-center gap-3">
              <Button type="button" size="sm" onClick={() => void save()} disabled={saving || !styleId || !dirty}>
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Save showcase
              </Button>
              <span className="text-xs text-muted-foreground" role="status">
                {status || (row ? (row.source === "staff" ? "Chosen by staff." : "Picked automatically. Saving keeps your choice.") : "Not set yet.")}
              </span>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-medium">Last showcase photo</div>
            {row?.image_url ? (
              <a href={row.image_url} target="_blank" rel="noreferrer"><img src={row.image_url} alt="Showcase photo" className="aspect-[4/3] w-full rounded-lg border object-cover" /></a>
            ) : style?.preview_url ? (
              <img src={style.preview_url} alt={`${style.name} preview`} className="aspect-[4/3] w-full rounded-lg border object-cover opacity-80" />
            ) : (
              <div className="grid aspect-[4/3] place-items-center rounded-lg border bg-muted text-center text-[11px] text-muted-foreground">No photo yet</div>
            )}
          </div>
        </div>
      )}
    </Section>
  );
}
