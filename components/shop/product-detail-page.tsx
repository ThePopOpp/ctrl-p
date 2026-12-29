"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Check, ChevronDown, Download, ExternalLink, Loader2, Minus,
  Palette, Plus, Shield, Star, Tag, Truck, Upload, UserCheck, Zap,
} from "lucide-react";

import { CartProvider, useCart } from "@/lib/cart/cart-context";
import {
  activeSale, quoteProductPrice,
  type PriceAddon, type PriceConfig, type PriceQuote, type PriceTurnaround, type RetailLine, type RetailMatrix,
} from "@/lib/pricing/product-price";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { DesignerBookingModal } from "@/components/shop/designer-booking-modal";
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
  features?: unknown; specifications?: unknown; faqs?: unknown; tips?: unknown; file_upload_requirements?: unknown; finishing_options?: unknown;
};
type ProductOption = { id: string; option_group: string; option_key: string; label: string; /** Retail pack total, computed server-side (never cost). */ pack_total: number; sort_order: number };
type RelatedProduct = { id: string; slug: string; name: string; category: string; base_price: number | null; photo_gallery: unknown };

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

/** "4/0 (4 color front)" → "Front only"; "4/4 with White Mask Both Sides" → "Both sides + white ink". */
function colorspecLabel(cs: string): string {
  if (!/^4\/[04]/.test(cs)) return cs;
  return `${/^4\/4/.test(cs) ? "Both sides" : "Front only"}${/white mask|white ink/i.test(cs) ? " + white ink" : ""}`;
}
/** "4/0 (4 color front)" → "4/0"; "4/0 with White Mask" → "4/0 + white". */
const colorspecShort = (cs: string) => cs.split(" (")[0].replace(/ with White Mask.*$/i, " + white");
const isNoneLabel = (label: string) => /^(none|no)\b/i.test(label.trim());
const isDoubleSided = (cs: string | null | undefined) => !!cs && /^4\/4/.test(cs);

/** Short stable hash for cart line ids. */
function shortHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}


const COMMON_SIZES: [number, number][] = [[12, 18], [18, 24], [24, 36], [36, 48], [24, 72], [36, 72], [48, 96]];
function fitsLine(l: RetailLine, w: number, h: number) {
  const ok = (x: number, y: number) =>
    (l.width_min === null || x >= l.width_min) && (l.width_max === null || x <= l.width_max) &&
    (l.height_min === null || y >= l.height_min) && (l.height_max === null || y <= l.height_max);
  return ok(w, h) || ok(h, w);
}
const inQty = (l: RetailLine, q: number) => q >= l.qty_from && (l.qty_to === null || q <= l.qty_to);
const uniq = <T,>(xs: (T | null | undefined)[]) => [...new Set(xs.filter((x): x is T => x !== null && x !== undefined && x !== ""))];

/** Business days from a turnaround label ("Same Business Day" → 0, "Next Business Day" → 1, "4 Business Days" → 4). */
function businessDays(label: string | null | undefined, fallback = 4): number {
  if (!label) return fallback;
  if (/same/i.test(label)) return 0;
  if (/next/i.test(label)) return 1;
  const m = label.match(/(\d+)/);
  return m ? Number(m[1]) : fallback;
}
function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) left--;
  }
  return d;
}

/** Used when the pricing endpoint can't be reached: price from base_price like checkout's flat path. */
function flatMatrix(p: Product): RetailMatrix {
  return {
    product_id: p.id, method: "flat", rounding_rule: "charm_99", base_price: Number(p.base_price) || 0,
    sale: activeSale({ id: p.id, pricing_method: "flat", markup_pct: null, rounding_rule: null, base_price: p.base_price, sale_price: p.sale_price, sale_pct: p.sale_pct, sale_starts_at: p.sale_starts_at, sale_ends_at: p.sale_ends_at }),
    lines: [], stocks: [], colorspecs: [], sizes: [],
  };
}

function addonPriceLabel(a: PriceAddon) {
  if (!a.price) return "";
  return ` (+${money(a.price)}${a.unit === "sq_ft" ? "/sq ft" : a.unit === "each" ? " ea" : ""})`;
}
function turnaroundLabel(t: PriceTurnaround) {
  return `${t.label}${t.surcharge_pct ? ` (+${t.surcharge_pct}%)` : ""}`;
}

// ─── Sub-components ───────────────────────────────────────
function Stars({ rating, count, size = "sm" }: { rating: number; count?: number; size?: "sm" | "lg" }) {
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} className={cn(size === "lg" ? "h-5 w-5" : "h-3.5 w-3.5",
            i <= Math.round(rating) ? "fill-amber-400 text-amber-400" : "fill-zinc-200 text-zinc-200 dark:fill-zinc-600 dark:text-zinc-600")} />
        ))}
      </div>
      <span className={cn("font-semibold", size === "lg" ? "text-lg" : "text-sm")}>{rating}</span>
      {count !== undefined && <span className="text-sm text-muted-foreground">{count.toLocaleString()} reviews</span>}
    </div>
  );
}

function ReviewBar({ stars, count, total }: { stars: number; count: number; total: number }) {
  const pct = total ? (count / total) * 100 : 0;
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-3 text-right">{stars}</span>
      <Star className="h-3 w-3 fill-amber-400 text-amber-400 shrink-0" />
      <div className="flex-1 h-2 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
        <div className="h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-4 text-right text-muted-foreground">{count}</span>
    </div>
  );
}

const MOCK_REVIEWS = [
  { initials: "KD", name: "Kristy Dale", verified: true, stars: 5, age: "3 days ago", title: "Perfect for our grand opening", body: "Ordered a 4×8 banner for our new location. Print quality was outstanding, colors matched our brand exactly, and it arrived 2 days early. Already ordered 3 more for other locations.", helpful: 24 },
  { initials: "MG", name: "Mike Gauthier", verified: true, stars: 5, age: "1 week ago", title: "Held up through monsoon season", body: "Bought a 3×6 banner for a community event 6 months ago and it's been out in the Arizona sun and storms ever since. Still looks brand new. These guys know their materials.", helpful: 18 },
  { initials: "TW", name: "Tina Westinghouse", verified: true, stars: 4, age: "2 weeks ago", title: "Great quality, rush order came through", body: "Ordered at 1:45pm and it was ready for pickup the same afternoon. Pricing was fair and the banner looked pro. Knocked one star only because the grommets were slightly uneven on one side.", helpful: 9 },
];
const MOCK_RATINGS = { avg: 4.9, total: 312, dist: [262, 38, 8, 2, 2] };

// ─── Upload Zone ──────────────────────────────────────────
function UploadZone({ file, onFile }: { file: File | null; onFile: (f: File) => void }) {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDrag(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  }, [onFile]);

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={onDrop}
      onClick={() => inputRef.current?.click()}
      className={cn(
        "border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors",
        drag ? "border-primary bg-primary/5" : "border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500"
      )}
    >
      <input ref={inputRef} type="file" className="hidden" accept=".pdf,.ai,.eps,.png,.jpg,.jpeg" onChange={(e) => { if (e.target.files?.[0]) onFile(e.target.files[0]); }} />
      {file ? (
        <div className="flex items-center justify-center gap-2 text-sm font-medium text-primary">
          <Check className="h-5 w-5" /> {file.name}
        </div>
      ) : (
        <>
          <Upload className="mx-auto mb-2 h-8 w-8 text-muted-foreground/50" />
          <p className="text-sm font-medium text-muted-foreground">Drop your file here or <span className="text-primary underline">browse</span></p>
          <p className="mt-1 text-xs text-muted-foreground">PDF, AI, EPS, PNG, JPG up to 250MB</p>
        </>
      )}
    </div>
  );
}

// ─── Main Product Content ─────────────────────────────────
function ProductDetailContent({ slug }: { slug: string }) {
  const { addItem } = useCart();

  const [product, setProduct] = useState<Product | null>(null);
  const [matrix, setMatrix] = useState<RetailMatrix | null>(null);
  const [options, setOptions] = useState<ProductOption[]>([]);
  const [related, setRelated] = useState<RelatedProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Gallery
  const [activeImg, setActiveImg] = useState(0);

  // Configurator — vendor price matrix (sizes, materials, add-ons, turnaround)
  const [stock, setStock] = useState<string | null>(null);
  const [colorspec, setColorspec] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [customW, setCustomW] = useState("");
  const [customH, setCustomH] = useState("");
  const [runQty, setRunQty] = useState<number | null>(null);
  const [addonSel, setAddonSel] = useState<Record<string, string>>({});
  const [turnaroundKey, setTurnaroundKey] = useState<string | null>(null);
  // Configurator — simple products (legacy choices, quantity packs)
  const [sizeIdx, setSizeIdx] = useState(0);
  const [matIdx, setMatIdx] = useState(0);
  const [finish, setFinish] = useState<string | null>(null);
  const [sides, setSides] = useState("Single-Sided");
  const [selectedQtyTier, setSelectedQtyTier] = useState<ProductOption | null>(null);
  const [quantity, setQuantity] = useState(1);

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadFileBack, setUploadFileBack] = useState<File | null>(null);
  const [artworkMode, setArtworkMode] = useState<"upload" | "design" | "hire" | null>(null);
  const [designerModalOpen, setDesignerModalOpen] = useState(false);

  // Cart
  const [added, setAdded] = useState(false);

  // Tabs
  const [tab, setTab] = useState<"description" | "specifications" | "faqs" | "shipping" | "reviews">("description");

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
        if (m.method === "sq_in" && m.lines.length) {
          const first = m.lines[0];
          const preset = [[24, 36] as [number, number], ...COMMON_SIZES].find(([w, h]) => m.lines.some((l) => l.stock === first.stock && fitsLine(l, w, h)));
          const [w, h] = preset ?? [first.width_min ?? 12, first.height_min ?? 12];
          setCustomW(String(w));
          setCustomH(String(h));
        }

        if (optR?.ok) {
          const optD = await optR.json().catch(() => ({}));
          const opts: ProductOption[] = optD.options ?? [];
          setOptions(opts);
          const qtyOpts = opts.filter((o) => o.option_group === "quantity");
          if (qtyOpts.length) setSelectedQtyTier(qtyOpts[0]);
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
  const method = m.method;
  const isMatrix = method !== "flat" && m.lines.length > 0;

  // ── Vendor matrix: narrow the lines by each choice; a stale choice falls back to the first valid one.
  const stocks = m.stocks;
  const effStock = stock && stocks.includes(stock) ? stock : stocks[0] ?? null;
  const linesForStock = m.lines.filter((l) => !effStock || !l.stock || l.stock === effStock);
  const colorspecs = uniq(linesForStock.map((l) => l.colorspec));
  const effColorspec = colorspec && colorspecs.includes(colorspec) ? colorspec : colorspecs[0] ?? null;
  const linesSC = linesForStock.filter((l) => !effColorspec || !l.colorspec || l.colorspec === effColorspec);
  const sizesAvail = method === "sq_in" ? [] : uniq(linesSC.map((l) => l.size_label));
  const effSize = method === "sq_in" ? null : size && sizesAvail.includes(size) ? size : sizesAvail[0] ?? null;
  const linesSized = method === "sq_in" ? linesSC : linesSC.filter((l) => !effSize || l.size_label === effSize);
  const runs = method === "run_size" ? uniq(linesSized.map((l) => l.run_qty)).sort((a, b) => a - b) : [];
  const effRun = runQty && runs.includes(runQty) ? runQty : runs[0] ?? null;

  // ── Simple products: legacy quantity packs (business cards) and informational choices.
  const qtyOptions = options.filter((o) => o.option_group === "quantity");
  const usePacks = !isMatrix && product.category === "print" && qtyOptions.length > 0;
  const tier = usePacks ? (selectedQtyTier ?? qtyOptions[0]) : null;
  const packQty = tier ? parseInt(tier.option_key, 10) || 1 : null;
  const productSizes = toArr(product.sizes);
  const productMaterials = toArr(product.materials);
  const productPrintOptions = toArr(product.print_options);
  const hasSidesOption = productPrintOptions.some((o) => o.toLowerCase().includes("double"));
  const finishOptions = productPrintOptions.filter((o) => /gloss|matte|satin|soft/i.test(o));
  const legacySize = !isMatrix ? productSizes[sizeIdx] ?? productSizes[0] ?? null : null;
  const legacyMaterial = !isMatrix ? productMaterials[matIdx] ?? productMaterials[0] ?? null : null;
  const legacyFinish = !isMatrix && finishOptions.length ? (finish && finishOptions.includes(finish) ? finish : finishOptions[0]) : null;

  const qty = isMatrix && method === "run_size" ? effRun ?? 1 : packQty ?? quantity;

  // ── Custom size (sq_in)
  const wIn = parseFloat(customW) || 0;
  const hIn = parseFloat(customH) || 0;
  const bounds = method === "sq_in" && linesSC.length
    ? {
        wmin: Math.min(...linesSC.map((l) => l.width_min ?? 0)),
        wmax: Math.max(...linesSC.map((l) => l.width_max ?? 0)),
        hmin: Math.min(...linesSC.map((l) => l.height_min ?? 0)),
        hmax: Math.max(...linesSC.map((l) => l.height_max ?? 0)),
        step: linesSC[0].size_step ?? 1,
      }
    : null;
  const presets = bounds ? COMMON_SIZES.filter(([w, h]) => linesSC.some((l) => fitsLine(l, w, h))) : [];

  // The line that will price this configuration (its add-ons and turnaround are offered).
  const activeLine: RetailLine | undefined = !isMatrix
    ? undefined
    : method === "sq_in"
      ? linesSC.filter((l) => fitsLine(l, wIn, hIn)).find((l) => inQty(l, qty)) ?? linesSC.find((l) => inQty(l, qty)) ?? linesSC[0]
      : method === "run_size"
        ? linesSized.find((l) => l.run_qty === qty) ?? linesSized[0]
        : linesSized.find((l) => inQty(l, qty)) ?? linesSized[0];

  const addonGroups: { group: string; options: PriceAddon[] }[] = [];
  for (const a of activeLine?.addons ?? []) {
    const g = addonGroups.find((x) => x.group === a.group);
    if (g) g.options.push(a);
    else addonGroups.push({ group: a.group, options: [a] });
  }
  // One choice per group; the first option is the default (the import puts "None" first).
  const selectedAddons = addonGroups.map((g) => g.options.find((o) => o.key === addonSel[g.group]) ?? g.options[0]);
  const chosenAddons = selectedAddons.filter((a) => !isNoneLabel(a.label));

  const turnarounds = (activeLine?.turnaround ?? []).filter((t) => !t.max_qty || qty <= t.max_qty);
  const effTurnaround = turnarounds.find((t) => t.key === turnaroundKey) ?? turnarounds.find((t) => !t.surcharge_pct) ?? turnarounds[0] ?? null;

  const config: PriceConfig = isMatrix
    ? {
        qty,
        stock: effStock,
        colorspec: effColorspec,
        ...(method === "sq_in" ? { width: wIn, height: hIn } : { size: effSize }),
        addons: chosenAddons.map((a) => a.key),
        turnaround: effTurnaround?.key ?? null,
      }
    : { qty };

  // Same function checkout uses, so the price shown is the price charged.
  let quote: PriceQuote;
  if (usePacks && tier && packQty) {
    const total = Number(tier.pack_total) || 0;
    quote = total > 0
      ? { ok: true, unit: Number((total / packQty).toFixed(2)), total, breakdown: { base: total, addons: [], turnaround: null, discount: 0, line_id: null, sq_ft: null } }
      : { ok: false, error: "This product doesn't have an online price yet. Please contact us for a quote." };
  } else {
    quote = quoteProductPrice(m, config);
    if (quote.ok && !quote.total) quote = { ok: false, error: "This product doesn't have an online price yet. Please contact us for a quote." };
  }
  const totalPrice = quote.ok ? quote.total : 0;
  const originalPrice = quote.ok && quote.breakdown.discount > 0 ? Number((quote.total + quote.breakdown.discount).toFixed(2)) : null;

  const priceLabel = !quote.ok
    ? ""
    : isMatrix && method === "sq_in"
      ? `${wIn}" × ${hIn}" · ${((wIn * hIn) / 144).toFixed(1)} sq ft · ${money(quote.unit)} each`
      : isMatrix && method === "run_size"
        ? `${qty.toLocaleString()} pcs · ${money(quote.unit)} each`
        : tier
          ? tier.label
          : qty > 1 ? `${money(quote.unit)} each` : "";

  const doubleSided = isMatrix ? isDoubleSided(effColorspec) : sides.toLowerCase().includes("double");

  const summary = uniq<string>(
    isMatrix
      ? [
          method === "sq_in" ? `${wIn}×${hIn} in` : effSize,
          effStock,
          effColorspec ? colorspecShort(effColorspec) : null,
          ...chosenAddons.map((a) => (/^yes$/i.test(a.label) ? a.group : a.label)),
          effTurnaround?.surcharge_pct ? effTurnaround.label : null,
        ]
      : [tier?.label, legacySize, legacyMaterial, legacyFinish, hasSidesOption ? sides : null],
  ).join(" · ");

  const lockQty = (isMatrix && method === "run_size") || usePacks;

  function handleAddToCart() {
    if (isOutOfStock || !quote.ok || !product) return;
    addItem({
      product_id: product.id,
      name: product.name,
      sku: product.sku,
      unit_price: Number((quote.total / qty).toFixed(2)),
      image: images[0] || null,
      quantity: qty,
      // Same options → same cart line, whatever the quantity (the cart steps it),
      // except runs and packs, whose quantity is part of what's being bought.
      line_id: `${product.id}:${shortHash(JSON.stringify({ config: lockQty ? config : { ...config, qty: undefined }, summary }))}`,
      config,
      summary: summary || undefined,
      lock_quantity: lockQty || undefined,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2500);
  }

  // Estimated delivery from the production time
  const today = new Date();
  const shipDate = addBusinessDays(today, businessDays(effTurnaround?.label, 4));
  const delivDate = new Date(shipDate); delivDate.setDate(shipDate.getDate() + 2);
  const dayFmt = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  const descLines = (product.description || "").split("\n").filter(Boolean);
  const features = toFeatures(product.features);
  const specs = toSpecs(product.specifications);
  const faqs = toFaqs(product.faqs);
  const tips = toLines(product.tips);
  const fileRequirements = toLines(product.file_upload_requirements);
  const designerHref = product.slug === "vision-art-chart"
    ? "https://controlp.io/vision-art-chart.html"
    : `/designer.html?product=${encodeURIComponent(product.slug)}${doubleSided ? "&sides=2" : ""}`;
  const choiceCls = (active: boolean) => cn("rounded-lg border px-2.5 py-2 text-left text-xs transition-colors",
    active ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900" : "border-zinc-200 dark:border-zinc-700 hover:border-zinc-400");

  const categoryLabel: Record<string, string> = {
    banners: "Large Format Banner", signage: "Sign", displays: "Display", print: "Business Card", flags: "Flag", "wall-art": "Wall Art", "custom-merch": "Custom Merch", "custom-art": "Custom Art",
    "yard-signs": "Yard Sign", "rigid-signs": "Sign", "banner-stands": "Banner Stand", "window-graphics": "Window Graphic", "floor-graphics": "Floor Graphic",
    "wall-graphics": "Wall Graphic", posters: "Poster", canvas: "Canvas", magnets: "Magnet", tents: "Event Tent", "table-covers": "Table Cover", "real-estate": "Real Estate", "a-frames": "A-Frame",
  };

  return (
    <>
    <div className="min-h-screen bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">

      <div className="mx-auto max-w-[1280px] px-4 py-4">
        {/* Breadcrumb */}
        <nav className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
          <a href="/" className="hover:text-foreground">Home</a>
          <span>/</span>
          <a href="/shop" className="hover:text-foreground">Shop</a>
          <span>/</span>
          <a href={`/shop?category=${product.category}`} className="capitalize hover:text-foreground">{product.category}</a>
          <span>/</span>
          <span className="text-foreground">{product.name}</span>
        </nav>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[520px_1fr]">
          {/* ── Left: Image Gallery ──────────────────── */}
          <div className="flex gap-3">
            {/* Vertical thumbnails */}
            <div className="hidden sm:flex flex-col gap-2 shrink-0">
              {images.length ? images.slice(0, 5).map((img, i) => (
                <button key={i} onClick={() => setActiveImg(i)} className={cn("h-16 w-16 rounded-lg border-2 overflow-hidden shrink-0 transition-colors", activeImg === i ? "border-zinc-900 dark:border-zinc-100" : "border-zinc-200 dark:border-zinc-700 opacity-60 hover:opacity-100")}>
                  <img src={img} alt="" className="h-full w-full object-cover" />
                </button>
              )) : [0, 1, 2, 3].map((i) => (
                <div key={i} className={cn("h-16 w-16 rounded-lg border-2 overflow-hidden shrink-0 flex items-center justify-center bg-zinc-50 dark:bg-zinc-800", i === 0 ? "border-zinc-900 dark:border-zinc-100" : "border-zinc-200 dark:border-zinc-700 opacity-40")}>
                  <div className="w-8 h-6 border border-zinc-300 dark:border-zinc-600 rounded flex items-center justify-center">
                    <div className="w-6 h-4 border border-zinc-300 dark:border-zinc-600 rounded-sm bg-zinc-100 dark:bg-zinc-700 relative">
                      <div className="absolute inset-x-1 top-1 h-0.5 bg-zinc-300 dark:bg-zinc-500 rounded" />
                      <div className="absolute inset-x-1 top-2.5 h-0.5 bg-zinc-300 dark:bg-zinc-500 rounded" />
                    </div>
                  </div>
                </div>
              ))}
              {product.featured && (
                <button className="h-16 w-16 rounded-lg border-2 border-zinc-200 dark:border-zinc-700 overflow-hidden shrink-0 flex items-center justify-center bg-zinc-50 dark:bg-zinc-800 opacity-60 relative">
                  <div className="text-[8px] text-muted-foreground flex items-center justify-center text-center leading-tight px-1">▶ 0:43</div>
                </button>
              )}
            </div>

            {/* Main image */}
            <div className="flex-1 relative">
              {product.featured && (
                <div className="absolute left-3 top-3 z-10">
                  <span className="inline-flex items-center rounded-full bg-emerald-500 px-2.5 py-0.5 text-xs font-semibold text-white">Best Seller</span>
                </div>
              )}
              <div className="absolute right-3 top-3 z-10 flex gap-2">
                <button className="h-8 w-8 rounded-full bg-white/90 dark:bg-zinc-800/90 border flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" /></svg>
                </button>
                <button className="h-8 w-8 rounded-full bg-white/90 dark:bg-zinc-800/90 border flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8M16 6l-4-4-4 4M12 2v13" /></svg>
                </button>
              </div>

              <div className="aspect-[4/3] rounded-xl border bg-zinc-50 dark:bg-zinc-900 overflow-hidden flex items-center justify-center">
                {images.length ? (
                  <img src={images[activeImg]} alt={product.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex flex-col items-center justify-center gap-3">
                    <div className="w-40 h-24 border-2 border-zinc-300 dark:border-zinc-600 rounded-lg flex items-center justify-center bg-zinc-100 dark:bg-zinc-800">
                      <div className="w-32 h-16 border border-zinc-300 dark:border-zinc-600 rounded bg-zinc-50 dark:bg-zinc-700 relative">
                        <div className="absolute inset-x-3 top-3 h-1 bg-zinc-300 dark:bg-zinc-500 rounded" />
                        <div className="absolute inset-x-3 top-6 h-1 bg-zinc-300 dark:bg-zinc-500 rounded" />
                        <div className="absolute left-2 top-1.5 w-1.5 h-1.5 rounded-full border border-zinc-400" />
                        <div className="absolute right-2 top-1.5 w-1.5 h-1.5 rounded-full border border-zinc-400" />
                        <div className="absolute left-2 bottom-1.5 w-1.5 h-1.5 rounded-full border border-zinc-400" />
                        <div className="absolute right-2 bottom-1.5 w-1.5 h-1.5 rounded-full border border-zinc-400" />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* View larger */}
              <button className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground ml-auto mr-0">
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
                View larger
              </button>
            </div>
          </div>

          {/* ── Right: Configurator ──────────────────── */}
          <div>
            {/* Product header */}
            <div className="mb-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">
                {categoryLabel[product.category] || product.category} · SKU {product.sku.toUpperCase()}
              </div>
              <h1 className="text-2xl font-bold leading-tight">{product.name}</h1>
              <div className="mt-1.5 flex items-center gap-3">
                <Stars rating={MOCK_RATINGS.avg} count={MOCK_RATINGS.total} />
                {!isOutOfStock && (
                  <span className="flex items-center gap-1 text-xs font-medium text-emerald-600">
                    <div className="h-1.5 w-1.5 rounded-full bg-emerald-500" />In stock
                  </span>
                )}
              </div>
              {product.tagline && <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{product.tagline}</p>}
            </div>

            <div className="space-y-4">
              {/* ── Size: custom (sq_in) ── */}
              {isMatrix && method === "sq_in" && bounds && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-semibold">Size</span>
                    <span className="text-xs text-muted-foreground">
                      {bounds.wmin}–{bounds.wmax}&quot; × {bounds.hmin}–{bounds.hmax}&quot;
                    </span>
                  </div>
                  {presets.length > 0 && (
                    <div className="grid grid-cols-4 gap-1.5 mb-2">
                      {presets.map(([w, h]) => {
                        const active = (wIn === w && hIn === h) || (wIn === h && hIn === w);
                        return (
                          <button key={`${w}x${h}`} onClick={() => { setCustomW(String(w)); setCustomH(String(h)); }}
                            className={cn("rounded-lg border px-2 py-2.5 text-center text-sm font-medium transition-colors",
                              active ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900" : "border-zinc-200 dark:border-zinc-700 hover:border-zinc-400"
                            )}>
                            <div className="font-semibold">{w}×{h}</div>
                            <div className="text-[10px] opacity-60">in</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-2">
                    <input type="number" inputMode="decimal" aria-label="Width in inches" min={bounds.wmin} max={Math.max(bounds.wmax, bounds.hmax)} step={bounds.step}
                      value={customW} onChange={(e) => setCustomW(e.target.value)} placeholder="W" className="h-8 w-20 rounded-lg border bg-background px-2.5 text-sm text-center" />
                    <span className="text-xs text-muted-foreground">W in</span>
                    <input type="number" inputMode="decimal" aria-label="Height in inches" min={bounds.hmin} max={Math.max(bounds.wmax, bounds.hmax)} step={bounds.step}
                      value={customH} onChange={(e) => setCustomH(e.target.value)} placeholder="H" className="h-8 w-20 rounded-lg border bg-background px-2.5 text-sm text-center" />
                    <span className="text-xs text-muted-foreground">H in</span>
                    {wIn > 0 && hIn > 0 && <span className="ml-auto text-xs text-muted-foreground">{((wIn * hIn) / 144).toFixed(1)} sq ft</span>}
                  </div>
                </div>
              )}

              {/* ── Size: fixed sizes ── */}
              {isMatrix && method !== "sq_in" && sizesAvail.length > 0 && (
                <div>
                  <div className="mb-2 text-sm font-semibold">Size</div>
                  {sizesAvail.length <= 6 ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      {sizesAvail.map((s) => (
                        <button key={s} onClick={() => setSize(s)} className={choiceCls(effSize === s)}>
                          <div className="font-semibold text-[12px] leading-tight">{s}</div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="relative">
                      <select value={effSize ?? ""} onChange={(e) => setSize(e.target.value)} aria-label="Size"
                        className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-background px-3 py-2.5 pr-8 text-sm appearance-none cursor-pointer">
                        {sizesAvail.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
                    </div>
                  )}
                </div>
              )}

              {/* ── Material (stock) ── */}
              {isMatrix && stocks.length > 1 && (
                <div>
                  <div className="mb-2 text-sm font-semibold">Material</div>
                  <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(stocks.length, 2)}, 1fr)` }}>
                    {stocks.map((s) => (
                      <button key={s} onClick={() => setStock(s)} className={choiceCls(effStock === s)}>
                        <div className="font-semibold text-[12px] leading-tight">{s}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {isMatrix && stocks.length === 1 && (
                <div className="text-sm"><span className="font-semibold">Material:</span> <span className="text-muted-foreground">{stocks[0]}</span></div>
              )}

              {/* ── Printed sides (colorspec) ── */}
              {isMatrix && colorspecs.length > 1 && (
                <div>
                  <div className="mb-2 text-sm font-semibold">Printed sides</div>
                  <div className="grid grid-cols-2 gap-2">
                    {colorspecs.map((c) => (
                      <button key={c} onClick={() => setColorspec(c)}
                        className={cn("rounded-lg border py-2.5 text-sm font-medium transition-colors",
                          effColorspec === c ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900" : "border-zinc-200 dark:border-zinc-700 hover:border-zinc-400"
                        )}>
                        {colorspecLabel(c)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {isMatrix && colorspecs.length === 1 && (
                <div className="text-sm"><span className="font-semibold">Printing:</span> <span className="text-muted-foreground">Full color, {colorspecLabel(colorspecs[0]).toLowerCase()}</span></div>
              )}

              {/* ── Options (add-ons): one choice per group ── */}
              {isMatrix && addonGroups.some((g) => g.options.length > 1) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {addonGroups.filter((g) => g.options.length > 1).map((g, i) => {
                    const sel = selectedAddons[addonGroups.indexOf(g)] ?? g.options[0];
                    return (
                      <div key={`${g.group}-${i}`}>
                        <div className="mb-2 text-sm font-semibold">{g.group}</div>
                        <div className="relative">
                          <select value={sel.key} aria-label={g.group}
                            onChange={(e) => setAddonSel((prev) => ({ ...prev, [g.group]: e.target.value }))}
                            className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-background px-3 py-2.5 pr-8 text-sm appearance-none cursor-pointer">
                            {g.options.map((o) => <option key={o.key} value={o.key}>{o.label}{addonPriceLabel(o)}</option>)}
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {isMatrix && activeLine?.other_specs && (
                <p className="text-xs text-muted-foreground">{activeLine.other_specs}</p>
              )}

              {/* ── Simple products: sizes / material / finish / sides (recorded with the order) ── */}
              {!isMatrix && productSizes.length > 0 && (
                <div>
                  <div className="mb-2 text-sm font-semibold">Size</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {productSizes.map((s, i) => (
                      <button key={s} onClick={() => setSizeIdx(i)}
                        className={cn("rounded-lg border px-2 py-2.5 text-center text-sm font-medium transition-colors",
                          legacySize === s ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900" : "border-zinc-200 dark:border-zinc-700 hover:border-zinc-400"
                        )}>
                        <div className="font-semibold">{s}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* ── Print / Quantity packs (business cards) ── */}
              {usePacks && (
                <div>
                  <div className="mb-2 text-sm font-semibold">Quantity</div>
                  <div className="space-y-1">
                    {qtyOptions.map((opt, i) => {
                      const packTotal = Number(opt.pack_total) || 0;
                      const n = parseInt(opt.option_key, 10) || 1;
                      const perUnit = packTotal / n;
                      const first = qtyOptions[0];
                      const firstPerUnit = (Number(first.pack_total) || 0) / (parseInt(first.option_key, 10) || 1);
                      const savings = i === 0 || !firstPerUnit ? 0 : Math.round((1 - perUnit / firstPerUnit) * 100);
                      const isRec = i === Math.floor(qtyOptions.length / 2);
                      return (
                        <button key={opt.id} onClick={() => setSelectedQtyTier(opt)}
                          className={cn("w-full flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm transition-colors",
                            tier?.id === opt.id ? "border-zinc-900 dark:border-zinc-100 bg-zinc-50 dark:bg-zinc-900 ring-1 ring-zinc-900 dark:ring-zinc-100" : "border-zinc-200 dark:border-zinc-700 hover:border-zinc-400"
                          )}>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold w-14">{n.toLocaleString()}</span>
                            <span className="text-muted-foreground text-xs">{money(perUnit)}/unit</span>
                            {isRec && <span className="text-[10px] bg-primary/10 text-primary border border-primary/20 rounded px-1.5 py-0.5 font-medium">Recommended</span>}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold">{money(packTotal)}</span>
                            {savings > 0 && <span className="text-[11px] text-emerald-600 font-medium">{savings}% off</span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!isMatrix && productMaterials.length > 0 && (
                <div>
                  <div className="mb-2 text-sm font-semibold">Material</div>
                  <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(productMaterials.length, 3)}, 1fr)` }}>
                    {productMaterials.map((mat, i) => (
                      <button key={mat} onClick={() => setMatIdx(i)} className={choiceCls(legacyMaterial === mat)}>
                        <div className="font-semibold text-[12px] leading-tight">{mat}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!isMatrix && finishOptions.length > 0 && (
                <div>
                  <div className="mb-2 text-sm font-semibold">Finish</div>
                  <div className="flex gap-2">
                    {finishOptions.map((f) => (
                      <button key={f} onClick={() => setFinish(f)}
                        className={cn("flex-1 rounded-lg border py-2 text-sm font-medium transition-colors",
                          legacyFinish === f ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900" : "border-zinc-200 dark:border-zinc-700 hover:border-zinc-400"
                        )}>
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!isMatrix && hasSidesOption && (
                <div>
                  <div className="mb-2 text-sm font-semibold">Printed sides</div>
                  <div className="grid grid-cols-2 gap-2">
                    {["Single-Sided", "Double-Sided"].map((s) => (
                      <button key={s} onClick={() => setSides(s)}
                        className={cn("rounded-lg border py-2.5 text-sm font-medium transition-colors",
                          sides === s ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900" : "border-zinc-200 dark:border-zinc-700 hover:border-zinc-400"
                        )}>
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* ── Quantity + Turnaround ── */}
              {!usePacks && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="mb-2 text-sm font-semibold">Quantity</div>
                    {isMatrix && method === "run_size" ? (
                      <div className="relative">
                        <select value={effRun ?? ""} onChange={(e) => setRunQty(Number(e.target.value))} aria-label="Quantity"
                          className="w-full h-10 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-background px-3 pr-8 text-sm appearance-none cursor-pointer">
                          {runs.map((r) => {
                            const q = quoteProductPrice(m, { ...config, qty: r });
                            return <option key={r} value={r}>{r.toLocaleString()} pcs{q.ok ? ` — ${money(q.total)}` : ""}</option>;
                          })}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
                      </div>
                    ) : (
                      <div className="flex h-10 items-center rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden">
                        <button onClick={() => setQuantity(Math.max(1, quantity - 1))} aria-label="Decrease quantity" className="h-full w-10 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 border-r border-zinc-200 dark:border-zinc-700">
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input type="number" min={1} inputMode="numeric" aria-label="Quantity" value={quantity}
                          onChange={(e) => setQuantity(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                          className="h-full min-w-0 flex-1 bg-transparent text-center text-sm font-semibold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                        <button onClick={() => setQuantity(quantity + 1)} aria-label="Increase quantity" className="h-full w-10 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 border-l border-zinc-200 dark:border-zinc-700">
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  {turnarounds.length > 0 && (
                    <div>
                      <div className="mb-2 text-sm font-semibold">Production time</div>
                      <div className="relative">
                        <select value={effTurnaround?.key ?? ""} onChange={(e) => setTurnaroundKey(e.target.value)} aria-label="Production time"
                          className="w-full h-10 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-background px-3 pr-8 text-sm appearance-none cursor-pointer">
                          {turnarounds.map((t) => <option key={t.key} value={t.key}>{turnaroundLabel(t)}</option>)}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── Artwork ── */}
              <div>
                <div className="mb-3 text-sm font-semibold">How would you like to create your design?</div>
                <div className={cn("grid gap-2 mb-3", product.customizer_enabled ? "grid-cols-3" : "grid-cols-2")}>
                  {([
                    { id: "upload" as const, Icon: Upload, label: "Upload Artwork", sub: "PDF, AI, PNG, JPG" },
                    ...(product.customizer_enabled ? [{ id: "design" as const, Icon: Palette, label: "Design Online", sub: "Free browser tool" }] : []),
                    { id: "hire" as const, Icon: UserCheck, label: "Hire Designer", sub: "From $85" },
                  ]).map(({ id, Icon, label, sub }) => (
                    <button
                      key={id}
                      onClick={() => setArtworkMode(id)}
                      className={cn(
                        "flex flex-col items-center gap-1.5 rounded-xl border p-3 text-center transition-all",
                        artworkMode === id
                          ? "border-zinc-900 dark:border-zinc-100 bg-zinc-50 dark:bg-zinc-800"
                          : "border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500"
                      )}
                    >
                      <Icon className={cn("h-5 w-5", artworkMode === id ? "text-zinc-900 dark:text-zinc-100" : "text-muted-foreground")} />
                      <div className={cn("text-xs font-semibold leading-tight", artworkMode === id ? "text-zinc-900 dark:text-zinc-100" : "text-zinc-600 dark:text-zinc-400")}>{label}</div>
                      <div className="text-[10px] text-muted-foreground">{sub}</div>
                    </button>
                  ))}
                </div>

                {artworkMode === "upload" && (
                  <div className="space-y-3">
                    <div>
                      {doubleSided && (
                        <div className="mb-1 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Front side</div>
                      )}
                      <UploadZone file={uploadFile} onFile={setUploadFile} />
                    </div>
                    {doubleSided && (
                      <div>
                        <div className="mb-1 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Back side</div>
                        <UploadZone file={uploadFileBack} onFile={setUploadFileBack} />
                      </div>
                    )}
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>PDF, AI, EPS, PNG, JPG · 300 DPI · CMYK</span>
                      <a href="/resources" className="underline underline-offset-2 hover:text-foreground">File prep guide →</a>
                    </div>
                  </div>
                )}

                {artworkMode === "design" && product.customizer_enabled && (
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900/60 p-5 text-center">
                    <Palette className="mx-auto mb-2 h-8 w-8 text-muted-foreground/60" />
                    <div className="mb-1 font-semibold text-sm">Open our online designer</div>
                    <p className="mb-4 text-xs text-muted-foreground leading-relaxed">
                      Add text, upload logos, choose layouts, and preview your design live — no software required.
                    </p>
                    <a
                      href={designerHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-white dark:text-zinc-900 hover:bg-zinc-700 dark:hover:bg-zinc-200 transition-colors"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Launch Designer
                    </a>
                    <p className="mt-2 text-[10px] text-muted-foreground">Opens in a new tab · Your cart is saved</p>
                  </div>
                )}

                {artworkMode === "hire" && (
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 p-4">
                    <div className="mb-1 font-semibold text-sm">Hire a designer — from $100/hr</div>
                    <p className="mb-3 text-xs text-muted-foreground leading-relaxed">
                      Book a session with one of our designers. They'll create print-ready artwork matched to your brand, with direct communication throughout.
                    </p>
                    <ul className="mb-4 space-y-1.5">
                      {[
                        "Logo placement & brand matching",
                        "Print-ready file delivered",
                        "Direct communication with your designer",
                        "Sessions from 1 to 4 hours",
                      ].map((item) => (
                        <li key={item} className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          {item}
                        </li>
                      ))}
                    </ul>
                    <button
                      onClick={() => setDesignerModalOpen(true)}
                      className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 px-4 py-2.5 text-sm font-semibold text-white dark:text-zinc-900 hover:bg-zinc-700 dark:hover:bg-zinc-200 transition-colors"
                    >
                      <UserCheck className="h-4 w-4" />
                      Book a designer session →
                    </button>
                  </div>
                )}

                {artworkMode === null && (
                  <p className="text-xs text-muted-foreground text-center">Select an option above to continue</p>
                )}
              </div>

              {/* ── Estimated Total ── */}
              <div className="rounded-xl border bg-zinc-50 dark:bg-zinc-900 p-4">
                <div className="flex items-center justify-between mb-0.5">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Estimated total</span>
                  {priceLabel && <span className="text-xs text-muted-foreground">{priceLabel}</span>}
                </div>
                {quote.ok ? (
                  <div className="flex items-baseline gap-2">
                    <div className="text-3xl font-bold">{money(totalPrice)}</div>
                    {originalPrice !== null && (
                      <>
                        <span className="text-base text-muted-foreground line-through">{money(originalPrice)}</span>
                        <span className="text-xs font-semibold text-emerald-600">Save {money(originalPrice - totalPrice)}</span>
                      </>
                    )}
                  </div>
                ) : (
                  <p role="alert" className="mt-1 text-sm font-medium text-destructive">{quote.error}</p>
                )}
                <div className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
                  <svg className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13" rx="2" /><path d="M16 8h5l3 4v3h-8V8z" /><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" /></svg>
                  Ships by <strong className="text-foreground">{dayFmt(shipDate)}</strong>
                  <span className="mx-1">·</span>
                  Delivered <strong className="text-foreground">{dayFmt(delivDate)}</strong>
                </div>
              </div>

              {/* ── CTAs ── */}
              {isOutOfStock ? (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive font-medium text-center">Currently out of stock</div>
              ) : (
                <div className="space-y-2">
                  <Button size="default" onClick={handleAddToCart} disabled={!quote.ok}
                    className={cn("w-full text-base font-semibold gap-2 transition-all", added ? "bg-emerald-600 hover:bg-emerald-700 text-white" : "bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200")}>
                    {added ? <><Check className="h-5 w-5" />Added to cart!</> : <><Tag className="h-4 w-4" />Add to cart</>}
                  </Button>
                  <Button variant="outline" size="sm" className="w-full text-xs">Save as draft</Button>
                </div>
              )}

              {/* ── Trust badges ── */}
              <div className="grid grid-cols-3 gap-2 text-center text-[11px] text-muted-foreground pt-1">
                {[
                  { icon: <Truck className="mx-auto mb-1 h-4 w-4" />, text: "Free shipping", sub: "orders $75+" },
                  { icon: <Zap className="mx-auto mb-1 h-4 w-4" />, text: "Rush available", sub: "same-day" },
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
        </div>

        {/* ── Tabs ───────────────────────────────────── */}
        <div className="mt-10 border-t">
          <div className="flex gap-0 overflow-x-auto">
            {(["description", "specifications", ...(faqs.length ? ["faqs" as const] : []), "shipping", "reviews"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)}
                className={cn("px-5 py-3.5 text-sm font-medium capitalize whitespace-nowrap transition-colors border-b-2",
                  tab === t ? "border-zinc-900 dark:border-zinc-100 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                )}>
                {t === "reviews" ? `Reviews (${MOCK_RATINGS.total})` : t === "faqs" ? "FAQs" : t.charAt(0).toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>

          <div className="py-8">
            {tab === "description" && (
              <div className="grid gap-10 lg:grid-cols-[1fr_300px]">
                <div>
                  {descLines.length > 0 || features.length > 0 ? (
                    <div className="space-y-6">
                      {descLines.length > 0 && (
                        <div className="prose prose-sm dark:prose-invert max-w-none space-y-3 text-muted-foreground">
                          {descLines.map((l, i) => <p key={i}>{l}</p>)}
                        </div>
                      )}
                      {features.length > 0 && (
                        <div>
                          <h4 className="mb-2 font-semibold text-sm">Features</h4>
                          <ul className="space-y-2 text-sm">
                            {features.map((f, i) => (
                              <li key={i} className="flex items-start gap-2 text-muted-foreground">
                                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                                <span>
                                  <span className="font-medium text-foreground">{f.title}</span>
                                  {f.description && <> — {f.description}</>}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div>
                      <h3 className="mb-3 text-lg font-bold">Built to last through any weather.</h3>
                      <p className="text-sm text-muted-foreground mb-4">
                        Our flagship {product.name.toLowerCase()} is printed with UV-stable eco-solvent inks, making it ideal for both indoor and outdoor use. The material is rip-resistant, waterproof, and engineered to hold vibrant color for up to 2 years outdoors.
                      </p>
                      <h4 className="mb-2 font-semibold text-sm">What&apos;s included</h4>
                      <ul className="space-y-1.5 text-sm">
                        {["Full-bleed custom print on your choice of material", "Nickel-plated brass grommets (standard) or custom pattern", "Reinforced hemming on all four sides (add-on)", "Free file proof within 4 business hours", "100% reprint guarantee on color or print defects"].map((item, i) => (
                          <li key={i} className="flex items-start gap-2 text-muted-foreground"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                <div className="space-y-4">
                  <div className="rounded-xl border p-4">
                    <h4 className="mb-3 text-sm font-semibold">{fileRequirements.length ? "File requirements" : "Design guidelines"}</h4>
                    <ul className="space-y-1.5 text-xs text-muted-foreground">
                      {(fileRequirements.length ? fileRequirements : ["Add 0.5\" bleed on all sides", "Outline all fonts to paths", "Embed all images at 150 DPI+", "CMYK color mode for print", "Save as PDF, AI, or EPS"]).map((g, i) => (
                        <li key={i} className="flex items-start gap-2"><span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{g}</li>
                      ))}
                    </ul>
                    <Button variant="outline" size="sm" className="mt-3 w-full gap-2 text-xs">
                      <Download className="h-3.5 w-3.5" />Download templates
                    </Button>
                  </div>
                  {tips.length > 0 && (
                    <div className="rounded-xl border p-4">
                      <h4 className="mb-3 text-sm font-semibold">Tips</h4>
                      <ul className="space-y-1.5 text-xs text-muted-foreground">
                        {tips.map((t, i) => (
                          <li key={i} className="flex items-start gap-2"><span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{t}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="rounded-xl border p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">CP</div>
                      <div className="text-sm font-semibold">Need help designing?</div>
                    </div>
                    <p className="text-xs text-muted-foreground mb-3">Our team designs from $85. Fast turnaround, unlimited revisions until you&apos;re happy.</p>
                    <Button size="sm" className="w-full bg-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 text-white text-xs">Request design help</Button>
                  </div>
                </div>
              </div>
            )}

            {tab === "specifications" && (
              <div className="space-y-8">
                {specs.length > 0 && (
                  <table className="w-full max-w-3xl text-sm">
                    <tbody>
                      {specs.map((s, i) => (
                        <tr key={`${s.label}-${i}`} className="border-b last:border-0">
                          <th scope="row" className="w-1/3 py-2.5 pr-4 text-left align-top font-semibold">{s.label}</th>
                          <td className="py-2.5 text-muted-foreground">{s.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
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
                {specs.length === 0 && !productSizes.length && !productMaterials.length && !productPrintOptions.length && !toArr(product.turnaround_times).length && (
                  <p className="text-sm text-muted-foreground">Specifications for this product are coming soon. Contact us with any questions.</p>
                )}
              </div>
            )}

            {tab === "faqs" && faqs.length > 0 && (
              <Accordion type="single" collapsible className="max-w-3xl">
                {faqs.map((f, i) => (
                  <AccordionItem key={i} value={`faq-${i}`}>
                    <AccordionTrigger className="text-left text-sm font-semibold">{f.question}</AccordionTrigger>
                    <AccordionContent className="text-sm text-muted-foreground whitespace-pre-line">{f.answer}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            )}

            {tab === "shipping" && (
              <div className="max-w-2xl space-y-4 text-sm text-muted-foreground">
                {[
                  { title: "Free economy shipping", body: "Orders over $75 qualify for free economy shipping (6–8 business days) to addresses in the continental US." },
                  { title: "Rush & same-day options", body: "Rush production (1–2 days) and same-day (order by 2pm) are available for most products. Expedited shipping upgrades are available at checkout." },
                  { title: "Returns & reprints", body: "We stand behind every order with our print guarantee. If there's a defect in color, print quality, or materials, we'll reprint it free. Custom orders are non-refundable but we'll always make it right." },
                  { title: "Local pickup", body: "Pick up from our Chandler, Arizona shop — no shipping required. Select 'Local Pickup' at checkout." },
                ].map(({ title, body }) => (
                  <div key={title} className="border-b pb-4 last:border-0">
                    <h4 className="mb-1 font-semibold text-foreground">{title}</h4>
                    <p>{body}</p>
                  </div>
                ))}
              </div>
            )}

            {tab === "reviews" && (
              <div className="grid gap-10 lg:grid-cols-[240px_1fr]">
                {/* Rating summary */}
                <div>
                  <div className="text-5xl font-bold mb-1">{MOCK_RATINGS.avg}</div>
                  <Stars rating={MOCK_RATINGS.avg} size="lg" />
                  <div className="mt-1 text-sm text-muted-foreground">Based on {MOCK_RATINGS.total} verified reviews</div>
                  <div className="mt-4 space-y-1.5">
                    {[5, 4, 3, 2, 1].map((s, i) => (
                      <ReviewBar key={s} stars={s} count={MOCK_RATINGS.dist[i]} total={MOCK_RATINGS.total} />
                    ))}
                  </div>
                  <Button variant="outline" size="sm" className="mt-4 w-full text-xs">Write a review</Button>
                </div>

                {/* Review list */}
                <div>
                  <div className="mb-4 flex items-center gap-2">
                    {["All (312)", "With photos (87)", "Verified (289)"].map((f) => (
                      <button key={f} className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", f.startsWith("All") ? "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100" : "border-zinc-200 dark:border-zinc-700 text-muted-foreground hover:border-zinc-400")}>{f}</button>
                    ))}
                  </div>
                  <div className="space-y-6">
                    {MOCK_REVIEWS.map((r, i) => (
                      <div key={i} className="border-b pb-6 last:border-0">
                        <div className="flex items-start gap-3">
                          <div className="h-9 w-9 rounded-full bg-primary/20 text-primary flex items-center justify-center text-sm font-bold shrink-0">{r.initials}</div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm">{r.name}</span>
                              {r.verified && <span className="text-[10px] bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 rounded px-1.5 py-0.5 font-medium">Verified</span>}
                              <span className="text-xs text-muted-foreground">· {r.age}</span>
                            </div>
                            <Stars rating={r.stars} />
                            <p className="mt-1.5 font-semibold text-sm">{r.title}</p>
                            <p className="mt-1 text-sm text-muted-foreground">{r.body}</p>
                            <button className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                              <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3H14z" /><path d="M7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3" /></svg>
                              Helpful ({r.helpful})
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <Button variant="outline" className="mt-4 w-full text-sm">Load 12 more reviews</Button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Related products ────────────────────────── */}
        {related.length > 0 && (
          <div className="border-t pt-8 pb-4">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-xl font-bold">You might also like</h2>
              <a href={`/shop?category=${product.category}`} className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1 capitalize">
                See all {product.category} →
              </a>
            </div>
            <div className="grid gap-4 grid-cols-2 sm:grid-cols-4">
              {related.map((rp) => {
                const rpImg = getImages(rp.photo_gallery)[0];
                return (
                  <a key={rp.id} href={`/shop/${rp.slug}`} className="group block rounded-xl border overflow-hidden hover:shadow-md transition-all">
                    <div className="aspect-[4/3] bg-zinc-50 dark:bg-zinc-900 overflow-hidden flex items-center justify-center">
                      {rpImg ? (
                        <img src={rpImg} alt={rp.name} className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      ) : (
                        <div className="opacity-20">
                          <svg className="h-10 w-10 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 21V9" /></svg>
                        </div>
                      )}
                    </div>
                    <div className="p-3">
                      <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-0.5">{categoryLabel[rp.category] || rp.category}</div>
                      <div className="text-sm font-semibold leading-snug group-hover:underline underline-offset-2">{rp.name}</div>
                      {rp.base_price && <div className="mt-0.5 text-sm text-muted-foreground">From {money(Number(rp.base_price))}</div>}
                    </div>
                  </a>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>

    <DesignerBookingModal
      open={designerModalOpen}
      onClose={() => setDesignerModalOpen(false)}
    />
    </>
  );
}

export function ProductDetailPage({ slug }: { slug: string }) {
  return (
    <CartProvider>
      <ProductDetailContent slug={slug} />
    </CartProvider>
  );
}
