"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Check, Download, Loader2, Shield, Truck, Zap } from "lucide-react";

import { CartProvider } from "@/lib/cart/cart-context";
import { activeSale, type RetailMatrix } from "@/lib/pricing/product-price";
import type { ReviewSet } from "@/lib/reviews/public";
import { summarizeRatings } from "@/lib/reviews/review-input";
import { ReviewsSection, StarRow, reviewCountText } from "@/components/reviews/review-list";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProductConfigurator, type PackOption } from "@/components/shop/configurator/product-configurator";
import { QuoteRequestForm } from "@/components/shop/quote-request-form";
import { isQuoteOnly } from "@/lib/products/quote-only";
import { garmentColors } from "@/lib/products/garment-colors";
import { readPrintAreas, readPrintConstraints } from "@/components/shop/configurator/options";
import { addonGroups, colorspecLabel, parseSizeInches, printGuides, uniq } from "@/components/shop/configurator/options";
import { categoryLabel } from "@/components/shop/shop-categories";
import { cn } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────
type Product = {
  id: string; sku: string; slug: string; name: string; category: string;
  tagline: string | null; description: string | null; short_description?: string | null;
  base_price: number | string | null;
  sale_price: number | string | null; sale_pct?: number | string | null;
  sale_starts_at?: string | null; sale_ends_at?: string | null;
  pricing_method?: string | null;
  featured: boolean | null;
  stock_status: string | null; photo_gallery: unknown;
  sizes: unknown; materials: unknown; print_options: unknown;
  turnaround_times: unknown; quantity_tiers: unknown; customizer_enabled: boolean | null;
  attributes?: unknown;
  designer_surfaces?: unknown; designer_constraints?: unknown;
  features?: unknown; specifications?: unknown; faqs?: unknown; tips?: unknown; file_upload_requirements?: unknown; finishing_options?: unknown;
};
type RelatedProduct = { id: string; slug: string; name: string; category: string; base_price: number | null; pricing_method?: string | null; photo_gallery: unknown };

// ─── Helpers ──────────────────────────────────────────────
const fmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
function money(n: number) { return fmt.format(n); }

function getImages(gallery: unknown): string[] {
  if (!gallery) return [];
  if (typeof gallery === "string") return [gallery];
  if (Array.isArray(gallery)) return gallery.map(String).filter(Boolean);
  if (typeof gallery === "object" && gallery !== null) {
    const vals = Object.values(gallery as Record<string, unknown>);
    return vals.flatMap((v) => Array.isArray(v) ? v.map(String) : [String(v)]).filter(Boolean);
  }
  return [];
}
const text = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "");
function toArr(v: unknown): string[] {
  if (!v) return [];
  if (Array.isArray(v)) {
    return v.map((x) => {
      if (x && typeof x === "object") { const o = x as Record<string, unknown>; return text(o.label ?? o.name ?? o.value); }
      return String(x);
    }).filter(Boolean);
  }
  if (typeof v === "object" && v !== null) return Object.values(v as Record<string, unknown>).map(String).filter(Boolean);
  if (typeof v === "string") { try { return toArr(JSON.parse(v)); } catch { return [v]; } }
  return [];
}
function parseJson(v: unknown): unknown {
  if (typeof v !== "string") return v;
  try { return JSON.parse(v); } catch { return v; }
}

/** features: strings, [{title, description}], or {key: value}. */
function toFeatures(v: unknown): { title: string; description?: string }[] {
  const raw = parseJson(v);
  if (!raw) return [];
  if (typeof raw === "string") return [{ title: raw }];
  if (Array.isArray(raw)) {
    return raw.map((x) => {
      if (typeof x === "string") return { title: x };
      const o = (x ?? {}) as Record<string, unknown>;
      return { title: text(o.title ?? o.name ?? o.label ?? o.text), description: text(o.description ?? o.value ?? o.body) || undefined };
    }).filter((f) => f.title);
  }
  if (typeof raw === "object") return Object.entries(raw as Record<string, unknown>).map(([k, val]) => ({ title: k, description: text(val) || undefined }));
  return [];
}
/** specifications: [{label, value}], {key: value}, or "Label: value" strings. */
function toSpecs(v: unknown): { label: string; value: string }[] {
  const raw = parseJson(v);
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((x) => {
      if (typeof x === "string") { const i = x.indexOf(":"); return i > 0 ? { label: x.slice(0, i).trim(), value: x.slice(i + 1).trim() } : { label: x, value: "" }; }
      const o = (x ?? {}) as Record<string, unknown>;
      return { label: text(o.label ?? o.name ?? o.key ?? o.title), value: text(o.value ?? o.description) };
    }).filter((s) => s.label);
  }
  if (typeof raw === "object") {
    return Object.entries(raw as Record<string, unknown>)
      .map(([k, val]) => ({ label: k, value: Array.isArray(val) ? val.map(text).join(", ") : text(val) }))
      .filter((s) => s.label && s.value);
  }
  return [];
}
/** faqs: [{question, answer}] or [{q, a}]. */
function toFaqs(v: unknown): { question: string; answer: string }[] {
  const raw = parseJson(v);
  if (!Array.isArray(raw)) return [];
  return raw.map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    return { question: text(o.question ?? o.q ?? o.title), answer: text(o.answer ?? o.a ?? o.body) };
  }).filter((f) => f.question);
}
/** tips / file requirements: strings, objects with text, or {key: value}. */
function toLines(v: unknown): string[] {
  const raw = parseJson(v);
  if (!raw) return [];
  if (typeof raw === "string") return raw.split("\n").map((s) => s.trim()).filter(Boolean);
  if (Array.isArray(raw)) {
    return raw.map((x) => {
      if (typeof x === "string") return x;
      const o = (x ?? {}) as Record<string, unknown>;
      const title = text(o.title ?? o.label ?? o.name);
      const body = text(o.text ?? o.description ?? o.value ?? o.body);
      return title && body ? `${title}: ${body}` : title || body;
    }).filter(Boolean);
  }
  if (typeof raw === "object") {
    return Object.entries(raw as Record<string, unknown>)
      .map(([k, val]) => {
        const label = k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
        const value = Array.isArray(val) ? val.map(text).join(", ") : typeof val === "boolean" ? (val ? "Yes" : "No") : text(val);
        return value ? `${label}: ${value}` : "";
      })
      .filter(Boolean);
  }
  return [];
}

/** Used when the pricing endpoint can't be reached: price from base_price like checkout's flat path. */
function flatMatrix(p: Product): RetailMatrix {
  return {
    product_id: p.id, method: "flat", rounding_rule: "charm_99", base_price: Number(p.base_price) || 0,
    sale: activeSale({ id: p.id, pricing_method: "flat", markup_pct: null, rounding_rule: null, base_price: p.base_price, sale_price: p.sale_price, sale_pct: p.sale_pct, sale_starts_at: p.sale_starts_at, sale_ends_at: p.sale_ends_at }),
    lines: [], stocks: [], colorspecs: [], sizes: [],
  };
}

const inch = (n: number) => `${Number(n.toFixed(3))}″`;

const tabTrigger = "rounded-none border-b-2 border-transparent px-4 py-2.5 text-sm font-medium text-muted-foreground shadow-none data-[state=active]:border-zinc-900 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-zinc-100";

// ─── Main Product Content ─────────────────────────────────
function ProductDetailContent({ slug, reviews }: { slug: string; reviews: ReviewSet }) {
  const [product, setProduct] = useState<Product | null>(null);
  const [matrix, setMatrix] = useState<RetailMatrix | null>(null);
  const [packs, setPacks] = useState<PackOption[]>([]);
  const [related, setRelated] = useState<RelatedProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeImg, setActiveImg] = useState(0);

  useEffect(() => {
    fetch(`/api/products?slug=${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then(async (data) => {
        const p: Product | undefined = data.products?.[0];
        if (!p) { setError("Product not found."); return; }
        setProduct(p);

        const [pricingR, optR, relR] = await Promise.all([
          fetch(`/api/products/${p.id}/pricing`).catch(() => null),
          fetch(`/api/products/options?product_id=${p.id}`).catch(() => null),
          fetch(`/api/products?category=${encodeURIComponent(p.category)}&limit=8`).catch(() => null),
        ]);

        // Retail price matrix (never cost). Falls back to the flat base price.
        let m: RetailMatrix = flatMatrix(p);
        if (pricingR?.ok) {
          const pd = await pricingR.json().catch(() => null);
          if (pd?.pricing) m = pd.pricing as RetailMatrix;
        }
        setMatrix(m);

        if (optR?.ok) {
          const optD = await optR.json().catch(() => ({}));
          setPacks(optD.options ?? []);
        }

        if (relR?.ok) {
          const relD = await relR.json().catch(() => ({}));
          setRelated((relD.products ?? []).filter((x: RelatedProduct) => x.slug !== slug).slice(0, 4));
        }
      })
      .catch(() => setError("Could not load product."))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  if (error || !product) return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4">
      <div className="mb-4 text-4xl">🖨️</div>
      <h1 className="mb-2 text-xl font-bold">{error || "Product not found"}</h1>
      <Button variant="outline" asChild><a href="/shop"><ArrowLeft className="mr-2 h-4 w-4" />Back to shop</a></Button>
    </div>
  );

  const images = getImages(product.photo_gallery);
  const isOutOfStock = product.stock_status === "out_of_stock";
  const m = matrix ?? flatMatrix(product);
  const isMatrix = m.method !== "flat" && m.lines.length > 0;

  const productSizes = toArr(product.sizes);
  const productMaterials = toArr(product.materials);
  const productPrintOptions = toArr(product.print_options);

  const descLines = (product.description || "").split("\n").filter(Boolean);
  const features = toFeatures(product.features);
  const specs = toSpecs(product.specifications);
  const faqs = toFaqs(product.faqs);
  const tips = toLines(product.tips);
  const fileRequirements = toLines(product.file_upload_requirements);

  // Specs derived from the price matrix (what can actually be ordered).
  const matrixSpecs: { label: string; value: string }[] = isMatrix
    ? [
        ...(m.method === "sq_in"
          ? (() => {
              const ls = m.lines.filter((l) => l.method === "sq_in");
              const wmin = Math.min(...ls.map((l) => l.width_min ?? 1));
              const wmax = Math.max(...ls.map((l) => l.width_max ?? 1));
              const hmin = Math.min(...ls.map((l) => l.height_min ?? 1));
              const hmax = Math.max(...ls.map((l) => l.height_max ?? 1));
              return [{ label: "Sizes", value: `Custom — ${wmin}–${wmax}″ wide × ${hmin}–${hmax}″ high` }];
            })()
          : m.sizes.length ? [{ label: "Sizes", value: m.sizes.join(" · ") }] : []),
        ...(m.stocks.length ? [{ label: "Stock", value: m.stocks.join(" · ") }] : []),
        ...(m.colorspecs.length ? [{ label: "Color spec", value: m.colorspecs.map(colorspecLabel).join(" · ") }] : []),
        ...(() => {
          const groups = new Map<string, string[]>();
          for (const l of m.lines) for (const g of addonGroups(l)) groups.set(g.group, uniq([...(groups.get(g.group) ?? []), ...g.options.map((o) => o.label)]));
          return [...groups].map(([group, labels]) => ({ label: group, value: labels.join(" · ") }));
        })(),
        ...(() => {
          const t = uniq(m.lines.flatMap((l) => l.turnaround.map((x) => x.label)));
          return t.length ? [{ label: "Turnaround", value: t.join(" · ") }] : [];
        })(),
      ]
    : [];

  // Templates: finished size → file size with bleed, per orderable size.
  const templateSizes = uniq([...(isMatrix ? m.sizes : productSizes)])
    .map((label) => ({ label, size: parseSizeInches(label) }))
    .filter((x): x is { label: string; size: { w: number; h: number } } => !!x.size)
    .slice(0, 20);

  const label = categoryLabel(product.category);
  // Stars by the title only for this product's own reviews, never the shop's.
  const productRating = reviews.scope === "product" ? summarizeRatings(reviews.reviews.map((r) => r.rating)) : null;

  return (
    <div className="min-h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto max-w-[1280px] px-4 py-4">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
          <a href="/" className="hover:text-foreground">Home</a>
          <span>/</span>
          <a href="/shop" className="hover:text-foreground">Shop</a>
          <span>/</span>
          <a href={`/shop?category=${encodeURIComponent(product.category)}`} className="hover:text-foreground">{label}</a>
          <span>/</span>
          <span className="text-foreground">{product.name}</span>
        </nav>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)]">
          {/* ── Left: gallery, pinned beside the order form on large screens ── */}
          <div className="min-w-0 space-y-6 lg:sticky lg:top-24 lg:self-start">
            <div className="flex gap-3">
              {images.length > 1 && (
                <div className="hidden shrink-0 flex-col gap-2 sm:flex">
                  {images.slice(0, 6).map((img, i) => (
                    <button key={i} type="button" onClick={() => setActiveImg(i)} aria-label={`Show image ${i + 1}`}
                      className={cn("h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition-colors", activeImg === i ? "border-zinc-900 dark:border-zinc-100" : "border-zinc-200 opacity-60 hover:opacity-100 dark:border-zinc-700")}>
                      <img src={img} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
              <div className="relative flex-1">
                {product.featured && (
                  <span className="absolute left-3 top-3 z-10 inline-flex items-center rounded-full bg-emerald-500 px-2.5 py-0.5 text-xs font-semibold text-white">Best Seller</span>
                )}
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border bg-zinc-50 dark:bg-zinc-900">
                  {images.length ? (
                    <img src={images[activeImg] ?? images[0]} alt={product.name} className="h-full w-full object-cover" />
                  ) : (
                    <svg className="h-16 w-16 text-muted-foreground/30" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 21V9" /></svg>
                  )}
                </div>
                {images.length > 1 && (
                  <div className="mt-2 flex gap-2 overflow-x-auto sm:hidden">
                    {images.slice(0, 6).map((img, i) => (
                      <button key={i} type="button" onClick={() => setActiveImg(i)} aria-label={`Show image ${i + 1}`}
                        className={cn("h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2", activeImg === i ? "border-zinc-900 dark:border-zinc-100" : "border-zinc-200 dark:border-zinc-700")}>
                        <img src={img} alt="" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

          </div>

          {/* ── Right: header + stepped configurator ── */}
          <div className="min-w-0 space-y-4">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                {label} · SKU {product.sku.toUpperCase()}
              </div>
              <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{product.name}</h1>
              <div className="mt-1.5 flex items-center gap-3">
                {productRating && (
                  <a href="#reviews" className="flex items-center gap-1.5 hover:underline">
                    <StarRow rating={productRating.average} />
                    <span className="text-sm font-semibold">{productRating.average.toFixed(1)}</span>
                    <span className="text-sm text-muted-foreground">{reviewCountText(reviews.reviews)}</span>
                  </a>
                )}
                {!isOutOfStock && (
                  <span className="flex items-center gap-1 text-xs font-medium text-emerald-600">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />In stock
                  </span>
                )}
              </div>
              {product.tagline && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{product.tagline}</p>}
            </div>

            {isQuoteOnly(product.attributes) ? (
              <QuoteRequestForm product={{ name: product.name, sku: product.sku, slug: product.slug }} />
            ) : (
            <ProductConfigurator
              product={{
                id: product.id, sku: product.sku, slug: product.slug, name: product.name, category: product.category,
                stock_status: product.stock_status, customizer_enabled: product.customizer_enabled, image: images[0] || null,
                sizes: productSizes, materials: productMaterials, printOptions: productPrintOptions,
                garmentColors: garmentColors(product.attributes),
                printAreas: readPrintAreas(product.designer_surfaces),
                printConstraints: readPrintConstraints(product.designer_constraints),
              }}
              matrix={m}
              packs={packs}
            />
            )}

            <div className="grid grid-cols-3 gap-2 pb-4 pt-2 text-center text-[11px] text-muted-foreground">
              {[
                { icon: <Truck className="mx-auto mb-1 h-4 w-4" />, text: "Free shipping", sub: "orders $75+" },
                { icon: <Zap className="mx-auto mb-1 h-4 w-4" />, text: "Rush available", sub: "on many products" },
                { icon: <Shield className="mx-auto mb-1 h-4 w-4" />, text: "Print guarantee", sub: "or reprint free" },
              ].map((b, i) => (
                <div key={i} className="flex flex-col items-center">
                  {b.icon}
                  <div className="font-medium text-foreground">{b.text}</div>
                  <div>{b.sub}</div>
                </div>
              ))}
            </div>
          </div>
        </div>


        {/* ── Description, specs, templates, FAQ, shipping ── */}
        <div className="mt-12 max-w-4xl">
          <Tabs defaultValue="description">
            <TabsList className="h-auto w-full justify-start overflow-x-auto rounded-none border-b bg-transparent p-0">
              <TabsTrigger value="description" className={tabTrigger}>Description</TabsTrigger>
              <TabsTrigger value="specs" className={tabTrigger}>Specs</TabsTrigger>
              <TabsTrigger value="templates" className={tabTrigger}>Templates</TabsTrigger>
              {faqs.length > 0 && <TabsTrigger value="faqs" className={tabTrigger}>FAQ</TabsTrigger>}
              <TabsTrigger value="shipping" className={tabTrigger}>Shipping</TabsTrigger>
            </TabsList>

            <TabsContent value="description" className="pt-4">
              {descLines.length > 0 || features.length > 0 ? (
                <div className="space-y-5">
                  {descLines.length > 0 && (
                    <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                      {descLines.map((l, i) => <p key={i}>{l}</p>)}
                    </div>
                  )}
                  {features.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-sm font-semibold">Features</h4>
                      <ul className="space-y-2 text-sm">
                        {features.map((f, i) => (
                          <li key={i} className="flex items-start gap-2 text-muted-foreground">
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                            <span><span className="font-medium text-foreground">{f.title}</span>{f.description && <> — {f.description}</>}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{product.tagline || `Custom ${product.name.toLowerCase()}, printed in-house and checked before it ships.`}</p>
              )}
              {tips.length > 0 && (
                <div className="mt-5 rounded-xl border p-4">
                  <h4 className="mb-2 text-sm font-semibold">Tips</h4>
                  <ul className="space-y-1.5 text-xs text-muted-foreground">
                    {tips.map((t, i) => <li key={i} className="flex items-start gap-2"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{t}</li>)}
                  </ul>
                </div>
              )}
            </TabsContent>

            <TabsContent value="specs" className="pt-4">
              {[...specs, ...matrixSpecs].length > 0 ? (
                <table className="w-full text-sm">
                  <tbody>
                    {[...specs, ...matrixSpecs].map((s, i) => (
                      <tr key={`${s.label}-${i}`} className="border-b last:border-0">
                        <th scope="row" className="w-1/3 py-2.5 pr-4 text-left align-top font-semibold">{s.label}</th>
                        <td className="py-2.5 text-muted-foreground">{s.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
              {!isMatrix && (
                <div className="mt-4 grid gap-5 sm:grid-cols-2">
                  {[
                    { title: "Sizes", items: productSizes },
                    { title: "Materials", items: productMaterials },
                    { title: "Print options", items: productPrintOptions },
                    { title: "Turnaround", items: toArr(product.turnaround_times) },
                    { title: "Finishing", items: toArr(product.finishing_options) },
                  ].filter((s) => s.items.length > 0).map(({ title, items }) => (
                    <div key={title}>
                      <h4 className="mb-2 text-sm font-semibold">{title}</h4>
                      <div className="flex flex-wrap gap-1.5">
                        {uniq(items).map((item) => <span key={item} className="rounded-full border bg-secondary/50 px-2.5 py-0.5 text-xs">{item}</span>)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {!specs.length && !matrixSpecs.length && !productSizes.length && !productMaterials.length && !productPrintOptions.length && (
                <p className="text-sm text-muted-foreground">Specifications for this product are coming soon. Contact us with any questions.</p>
              )}
            </TabsContent>

            <TabsContent value="templates" className="space-y-4 pt-4">
              {templateSizes.length > 0 && (
                <div className="overflow-hidden rounded-xl border">
                  <table className="w-full text-sm">
                    <thead className="bg-zinc-50 text-xs text-muted-foreground dark:bg-zinc-900/60">
                      <tr>
                        <th scope="col" className="px-3 py-2 text-left font-medium">Size</th>
                        <th scope="col" className="px-3 py-2 text-left font-medium">File size (with bleed)</th>
                        <th scope="col" className="px-3 py-2 text-left font-medium">Keep text inside</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {templateSizes.map(({ label: l, size }) => {
                        const g = printGuides(size.w, size.h);
                        return (
                          <tr key={l}>
                            <td className="px-3 py-2">{l}</td>
                            <td className="px-3 py-2 tabular-nums text-muted-foreground">{inch(size.w + 2 * g.bleed)} × {inch(size.h + 2 * g.bleed)}</td>
                            <td className="px-3 py-2 tabular-nums text-muted-foreground">{inch(g.safe)} from the cut</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="rounded-xl border p-4">
                <h4 className="mb-3 text-sm font-semibold">{fileRequirements.length ? "File requirements" : "Design guidelines"}</h4>
                <ul className="space-y-1.5 text-xs text-muted-foreground">
                  {(fileRequirements.length ? fileRequirements : [
                    "Add bleed on all sides (0.125″ for small print, 0.5″ for large format)",
                    "Keep text and logos inside the safe area",
                    "Outline fonts or embed them in your PDF",
                    "Images at 150 DPI or more at full size",
                    "CMYK color mode; PDF, AI, EPS, TIF, PNG or JPG",
                  ]).map((g, i) => (
                    <li key={i} className="flex items-start gap-2"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{g}</li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" className="gap-2 text-xs" asChild>
                    <a href="/templates"><Download className="h-3.5 w-3.5" />Download templates</a>
                  </Button>
                  <Button variant="ghost" size="sm" className="text-xs" asChild><a href="/resources">File prep guide</a></Button>
                </div>
              </div>
            </TabsContent>

            {faqs.length > 0 && (
              <TabsContent value="faqs" className="pt-2">
                <Accordion type="single" collapsible>
                  {faqs.map((f, i) => (
                    <AccordionItem key={i} value={`faq-${i}`}>
                      <AccordionTrigger className="text-left text-sm font-semibold">{f.question}</AccordionTrigger>
                      <AccordionContent className="whitespace-pre-line text-sm text-muted-foreground">{f.answer}</AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </TabsContent>
            )}

            <TabsContent value="shipping" className="space-y-4 pt-4 text-sm text-muted-foreground">
              {[
                { title: "Free economy shipping", body: "Orders over $75 qualify for free economy shipping (6–8 business days) to addresses in the continental US." },
                { title: "Rush options", body: "Faster turnaround is available on many products — pick it in Turnaround Time. Production time is in business days, before shipping." },
                { title: "Local pickup", body: "Pick up from our Chandler, Arizona shop — no shipping required. Choose Store pickup when you order." },
                { title: "Returns & reprints", body: "If there's a defect in color, print quality or materials, we'll reprint it free. Custom orders are non-refundable, but we'll always make it right." },
              ].map(({ title, body }) => (
                <div key={title} className="border-b pb-4 last:border-0">
                  <h4 className="mb-1 font-semibold text-foreground">{title}</h4>
                  <p>{body}</p>
                </div>
              ))}
            </TabsContent>
          </Tabs>
        </div>

        {/* ── Reviews (real ones only; renders nothing when there are none) ── */}
        <ReviewsSection reviews={reviews.reviews} scope={reviews.scope} className="mt-12 border-t pt-8" />

        {/* ── Related products ────────────────────────── */}
        {related.length > 0 && (
          <div className="mt-12 border-t pb-4 pt-8">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-bold">You might also like</h2>
              <a href={`/shop?category=${encodeURIComponent(product.category)}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                See all {label.toLowerCase()} →
              </a>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {related.map((rp) => {
                const rpImg = getImages(rp.photo_gallery)[0];
                return (
                  <a key={rp.id} href={`/shop/${rp.slug}`} className="group block overflow-hidden rounded-xl border transition-all hover:shadow-md">
                    <div className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-zinc-50 dark:bg-zinc-900">
                      {rpImg ? (
                        <img src={rpImg} alt={rp.name} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                      ) : (
                        <svg className="h-10 w-10 text-muted-foreground opacity-20" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 21V9" /></svg>
                      )}
                    </div>
                    <div className="p-3">
                      <div className="mb-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">{categoryLabel(rp.category)}</div>
                      <div className="text-sm font-semibold leading-snug underline-offset-2 group-hover:underline">{rp.name}</div>
                      {rp.base_price ? (
                        <div className="mt-0.5 text-sm text-muted-foreground"><span className="text-xs">From</span> {money(Number(rp.base_price))}</div>
                      ) : null}
                    </div>
                  </a>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ProductDetailPage({ slug, reviews = { scope: "business", reviews: [] } }: { slug: string; reviews?: ReviewSet }) {
  return (
    <CartProvider>
      <ProductDetailContent slug={slug} reviews={reviews} />
    </CartProvider>
  );
}
