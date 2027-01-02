"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Clock, ExternalLink, LayoutGrid, Minus, Palette, Plus, Save, ShoppingCart, UserCheck } from "lucide-react";

import { useCart, type CartArtworkRef } from "@/lib/cart/cart-context";
import { cleanSizeQty, garmentSizes, quoteProductPrice, type PriceConfig, type PriceQuote, type RetailMatrix } from "@/lib/pricing/product-price";
import { APPAREL_PHOTO_FRAMES, styleFrontArea, teeAreaLabel, teeLocationCenter } from "@/lib/products/apparel-photos";
import { colorBackImage, colorImage, colorLabel, colorsForStyle, resolveColor, type GarmentColor } from "@/lib/products/garment-colors";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DesignerBookingModal } from "@/components/shop/designer-booking-modal";
import { cn } from "@/lib/utils";

import { ArtworkSlot, type SlotState } from "./artwork";
import {
  activeLine,
  addBusinessDays,
  addonGroups,
  addonIndex,
  addonKeysForPricing,
  addonPriceLabel,
  apparelKind,
  artworkSides,
  businessDays,
  cartLineId,
  chosenPrintAreas,
  designerLink,
  colorspecLabel,
  colorspecShort,
  customBounds,
  fitsLine,
  formatMoney,
  isDoubleSided,
  isNoneLabel,
  isPreviewable,
  NONE_KEY,
  parseSizeInches,
  pickTurnaround,
  printArea,
  qtyLimits,
  quantityRows,
  runSizes,
  selectedAddons,
  shippingChoices,
  specLabels,
  splitLocationGroups,
  specOptions,
  turnaroundOptions,
  uniq,
  wantsBackArtwork,
  configuratorSteps,
  frontPrintArea,
  fullPrintMethod,
  isFullPrint,
  methodChoices,
  pickAddon,
  printMethodInfo,
  printZone,
  printZones,
  resolveZoneConflicts,
  resumeStep,
  topUpSizes,
  visionChartLink,
  visionChartPrefill,
  zoneConflicts,
  type ArtworkSide,
  type PrintAreaSurface,
  type PrintZone,
  type ShippingChoice,
  type SpecSelection,
  type StepId,
} from "./options";
import { PrintLocationsStep } from "./print-locations-step";
import { PrintMethodPicker } from "./print-method-picker";
import type { NumberedZone } from "./print-zones";
import { Field, StepCard, StepSection, outlinePill, primaryPill } from "./step-shell";

export type ConfiguratorProduct = {
  id: string;
  sku: string;
  slug: string;
  name: string;
  category: string;
  stock_status: string | null;
  customizer_enabled: boolean | null;
  image: string | null;
  /** Legacy (flat-priced) choices, recorded with the order. */
  sizes: string[];
  materials: string[];
  printOptions: string[];
  /** Apparel: shirt / hat colors (products.attributes.garment_colors). */
  garmentColors?: GarmentColor[];
  /** Print areas in inches (products.designer_surfaces) and their bleed / safe margins. */
  printAreas?: PrintAreaSurface[];
  printConstraints?: { bleed: number; safe: number } | null;
};

/**
 * Apparel: what the product photo gallery should show for the current choice —
 * the chosen color's photo for this style (null: the normal gallery) and the
 * customer's front artwork to place on it (an uploaded image, if any).
 */
export type ApparelPreview = {
  kind: "hat" | "garment";
  style: string | null;
  photo: string | null;
  artwork: string | null;
  area: { w: number; h: number } | null;
  /** Where the area's center sits from the photo's print center, in inches (chest logos, bigger prints). */
  offset?: { x: number; y: number } | null;
  /**
   * Tees: the chosen print locations (numbered, in tee-photo px; see
   * options.ts printZones) and the one being previewed (hovered / focused).
   * showZones: draw them on the photo (the Print locations step).
   */
  zones?: NumberedZone[];
  zonePreview?: PrintZone | null;
  showZones?: boolean;
  /** The shirt color (hex) and long sleeves, for the drawn back view. */
  garmentHex?: string | null;
  longSleeve?: boolean;
  /** The color's back-view photo for this style (same frame as the front photo), else the drawn back. */
  backPhoto?: string | null;
};

/** Business-card style quantity packs (retail pack totals from /api/products/options). */
export type PackOption = { id: string; option_group: string; option_key: string; label: string; pack_total: number; sort_order: number };

/** Step titles (eyebrow) and the "Continue to …" button text. */
const STEP_NAMES: Record<StepId, { eyebrow: string; next: string }> = {
  options: { eyebrow: "Product options", next: "Product Options" },
  locations: { eyebrow: "Print locations & extras", next: "Print Locations" },
  delivery: { eyebrow: "Turnaround & shipping", next: "Turnaround & Shipping" },
  artwork: { eyebrow: "Artwork", next: "Artwork" },
};
const COMMON_SIZES: [number, number][] = [[12, 18], [18, 24], [24, 36], [36, 48], [24, 72], [36, 72], [48, 96]];
const triggerCls = "h-11 rounded-xl bg-background text-left [&>span]:truncate";
const altCard = "group block w-full rounded-xl border p-3 text-left transition-colors hover:border-zinc-400 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:border-zinc-500 dark:hover:bg-zinc-900";
const altCardOn = "border-zinc-900 ring-1 ring-zinc-900 dark:border-zinc-100 dark:ring-zinc-100";
const altCardOff = "border-zinc-200 dark:border-zinc-800";
const sizeText = (split: Record<string, number>) => Object.entries(split).map(([s, n]) => `${s}×${n}`).join(", ");
const dayFmt = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

type Draft = {
  v: 1;
  projectName: string;
  sel: Partial<SpecSelection>;
  customW: string;
  customH: string;
  qty: number;
  runQty: number | null;
  packId: string | null;
  addonSel: Record<string, string>;
  turnaroundKey: string | null;
  shipping: ShippingChoice["value"];
  legacy: { size: string | null; material: string | null; finish: string | null; sides: string };
  color?: string | null;
  sizeQty?: Record<string, number> | null;
  /** The step the draft was saved on (older drafts: none, start at the first). */
  stepId?: StepId;
  savedAt: string;
};
const draftKey = (slug: string) => `ctrlp_product_draft:${slug}`;
/** Light swatch: dark check mark. */
const isLight = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 160; };
function readDraft(slug: string): Draft | null {
  if (typeof window === "undefined") return null;
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(slug)) || "null") as Draft | null;
    return d && d.v === 1 ? d : null;
  } catch {
    return null;
  }
}

async function sessionToken(): Promise<string | null> {
  try {
    const { getSupabaseBrowserClient } = await import("@/lib/supabase/browser");
    const result = await getSupabaseBrowserClient()?.auth.getSession();
    return result?.data?.session?.access_token ?? null;
  } catch {
    return null;
  }
}

/** sign → upload straight to storage → record (see app/api/shop/artwork). */
async function uploadArtwork(file: File, token: string): Promise<{ id: string; filename: string }> {
  const headers = { "content-type": "application/json", authorization: `Bearer ${token}` };
  const signRes = await fetch("/api/shop/artwork", { method: "POST", headers, body: JSON.stringify({ action: "sign", filename: file.name, size: file.size }) });
  const sign = await signRes.json().catch(() => ({}));
  if (!signRes.ok) throw new Error(sign.error || "Upload failed.");

  const { getSupabaseBrowserClient } = await import("@/lib/supabase/browser");
  const sb = getSupabaseBrowserClient();
  if (!sb) throw new Error("Uploads aren't available right now.");
  const up = await sb.storage.from(sign.bucket).uploadToSignedUrl(sign.path, sign.token, file, { contentType: file.type || "application/octet-stream" });
  if (up.error) throw new Error(/exceed|too large|size/i.test(String(up.error.message)) ? "That file is too large to upload here. Choose “upload after purchase” and we'll collect it." : "Upload failed. Please try again.");

  const doneRes = await fetch("/api/shop/artwork", { method: "POST", headers, body: JSON.stringify({ action: "complete", path: sign.path, filename: file.name, size: file.size, mime: file.type }) });
  const done = await doneRes.json().catch(() => ({}));
  if (!doneRes.ok || !done.artwork_file) throw new Error(done.error || "Upload failed.");
  return { id: done.artwork_file.id, filename: done.artwork_file.filename };
}

export function ProductConfigurator({ product, matrix, packs, onPreview }: {
  product: ConfiguratorProduct;
  matrix: RetailMatrix;
  packs: PackOption[];
  /** Apparel: called when the color / style / front artwork shown in the gallery should change. */
  onPreview?: (preview: ApparelPreview | null) => void;
}) {
  const { addItem } = useCart();
  const saved = useMemo(() => readDraft(product.slug), [product.slug]);

  // The step shown; a draft resumes where it was saved (after signing in to upload, say).
  const [stepId, setStepId] = useState<StepId>(saved?.stepId && saved.projectName?.trim() ? saved.stepId : "options");
  // Print locations: the option being hovered / focused (previewed on the shirt) and a note after a full print removed zones.
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [zoneNote, setZoneNote] = useState("");
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [attempted, setAttempted] = useState(false);

  // Step 1
  const [projectName, setProjectName] = useState(saved?.projectName ?? "");
  const [sel, setSel] = useState<Partial<SpecSelection>>(saved?.sel ?? {});
  const [customW, setCustomW] = useState(saved?.customW ?? "");
  const [customH, setCustomH] = useState(saved?.customH ?? "");
  const [qtyInput, setQtyInput] = useState<number>(saved?.qty ?? 0);
  const [runQty, setRunQty] = useState<number | null>(saved?.runQty ?? null);
  const [packId, setPackId] = useState<string | null>(saved?.packId ?? null);
  const [addonSel, setAddonSel] = useState<Record<string, string>>(saved?.addonSel ?? {});
  const [turnaroundKey, setTurnaroundKey] = useState<string | null>(saved?.turnaroundKey ?? null);
  const [colorName, setColorName] = useState<string | null>(saved?.color ?? null);
  // Apparel: pieces per garment size (null = not touched yet; a default is shown).
  const [sizeQty, setSizeQty] = useState<Record<string, number> | null>(saved?.sizeQty ?? null);
  const [legacy, setLegacy] = useState(saved?.legacy ?? { size: null, material: null, finish: null, sides: "Single-Sided" });
  // Step 2
  const [shipping, setShipping] = useState<ShippingChoice["value"]>(saved?.shipping ?? "pickup");
  // Step 3
  const [signedIn, setSignedIn] = useState(false);
  const [slots, setSlots] = useState<Record<ArtworkSide, SlotState>>({ front: { status: "idle" }, back: { status: "idle" } });
  const [uploadLater, setUploadLater] = useState(false);
  const [altMode, setAltMode] = useState<"design" | "hire" | null>(null);
  const [designerOpen, setDesignerOpen] = useState(false);
  // Result
  const [added, setAdded] = useState(false);
  const [draftNote, setDraftNote] = useState(saved ? `Restored your draft from ${new Date(saved.savedAt).toLocaleDateString()}.` : "");

  useEffect(() => {
    sessionToken().then((t) => setSignedIn(!!t));
  }, []);

  // Vision Art Chart: the builder links back with ?size=18x24&substrate=paper&frame=none&qty=1;
  // start on that selection (after mount, so the server render matches).
  useEffect(() => {
    if (product.slug !== "vision-art-chart" || typeof window === "undefined") return;
    const pre = visionChartPrefill(new URLSearchParams(window.location.search));
    if (!pre) return;
    if (pre.sel.size || pre.sel.stock) setSel((s) => ({ ...s, ...pre.sel }));
    if (Object.keys(pre.addonSel).length) setAddonSel((a) => ({ ...a, ...pre.addonSel }));
    if (pre.qty) setQtyInput(pre.qty);
  }, [product.slug]);

  // ── Pricing state ──────────────────────────────────────────────────────
  const method = matrix.method;
  const isMatrix = method !== "flat" && matrix.lines.length > 0;
  const spec = specOptions(matrix, sel);
  const labels = specLabels(product.category, product.name);
  const bounds = method === "sq_in" ? customBounds(spec.lines) : null;
  // Apparel color: the choices depend on the garment / hat style.
  const colorChoices = colorsForStyle(product.garmentColors ?? [], spec.resolved.stock);
  const garment = resolveColor(product.garmentColors ?? [], spec.resolved.stock, colorName);
  const colorTitle = colorLabel(product.name);

  // Custom size: start at a common size this material can print.
  useEffect(() => {
    if (method !== "sq_in" || customW || customH || !spec.lines.length) return;
    const preset = [[24, 36] as [number, number], ...COMMON_SIZES].find(([w, h]) => spec.lines.some((l) => fitsLine(l, w, h)));
    const [w, h] = preset ?? [spec.lines[0].width_min ?? 12, spec.lines[0].height_min ?? 12];
    setCustomW(String(w));
    setCustomH(String(h));
  }, [method, customW, customH, spec.lines]);

  const wIn = parseFloat(customW) || 0;
  const hIn = parseFloat(customH) || 0;
  const presets = bounds ? COMMON_SIZES.filter(([w, h]) => spec.lines.some((l) => fitsLine(l, w, h))) : [];

  const qtyPacks = packs.filter((o) => o.option_group === "quantity");
  const usePacks = !isMatrix && product.category === "print" && qtyPacks.length > 0;
  const pack = usePacks ? qtyPacks.find((p) => p.id === packId) ?? qtyPacks[0] : null;
  const packQty = pack ? parseInt(pack.option_key, 10) || 1 : null;

  // Apparel sizes (S, M, L… priced in bands like "S – XL"): customers split the quantity by size.
  const apparelSizes = isMatrix && method === "fixed" ? garmentSizes(matrix.sizes) : null;
  const sizeMode = !!apparelSizes;

  const runs = method === "run_size" ? runSizes(spec.lines) : [];
  const effRun = runQty && runs.includes(runQty) ? runQty : runs[0] ?? null;
  const limits = qtyLimits(spec.lines);
  const freeQty = Math.max(limits.min, Math.floor(qtyInput) || limits.min);
  const defaultSize = apparelSizes?.find((s) => s.size === "M")?.size ?? apparelSizes?.[0]?.size;
  const effSizeQty: Record<string, number> = sizeQty ?? (defaultSize ? { [defaultSize]: limits.min } : {});
  const sizeSplit = cleanSizeQty(effSizeQty, apparelSizes);
  const sizeTotal = sizeSplit ? Object.values(sizeSplit).reduce((a, n) => a + n, 0) : 0;
  const firstBand = sizeSplit && apparelSizes ? apparelSizes.find((s) => s.size in sizeSplit)?.band ?? null : null;
  const setSizeCount = (size: string, n: number) =>
    setSizeQty((prev) => ({ ...(prev ?? effSizeQty), [size]: Math.max(0, Math.min(100_000, Math.floor(n) || 0)) }));

  const qty = sizeMode ? sizeTotal : isMatrix && method === "run_size" ? effRun ?? 1 : packQty ?? freeQty;
  const lockQty = (isMatrix && method === "run_size") || usePacks || sizeMode;

  const line = isMatrix ? activeLine(method, spec.lines, sizeMode ? Math.max(qty, limits.min) : qty, wIn, hIn) : undefined;
  const groups = addonGroups(line);
  const knownAddons = useMemo(() => addonIndex(matrix), [matrix]);
  // A full front / back print covers the other zones on its side: those count as None.
  const rawChosen = selectedAddons(groups, addonSel, knownAddons);
  const conflicts = zoneConflicts(groups, rawChosen);
  const chosen = resolveZoneConflicts(groups, rawChosen);
  const { locations: locationGroups, extras: extraGroups } = splitLocationGroups(groups);
  // Tees get a Print locations step (locations + extras); turnaround then joins shipping.
  const steps = configuratorSteps(locationGroups.length > 0);
  const hasLocStep = steps.includes("locations");
  const step = resumeStep(steps, stepId);
  const stepNo = steps.indexOf(step) + 1;
  const nextStep = steps[stepNo] ?? null;
  const prevStep = stepNo > 1 ? steps[stepNo - 2] : null;
  // Apparel print locations: the chosen front size and the other locations (back, sleeves…).
  const printAreas = chosenPrintAreas(chosen);
  const frontPrint = printAreas.find((p) => p.area.location === "front")?.area ?? null;
  const backPrint = printAreas.find((p) => p.area.location === "back")?.area ?? null;
  const otherLocations = printAreas.filter((p) => !["front", "back"].includes(p.area.location));
  const turnarounds = turnaroundOptions(line, qty, method === "sq_in" && wIn > 0 && hIn > 0 ? (wIn * hIn) / 144 : null);
  const turnaround = pickTurnaround(turnarounds, turnaroundKey);

  // Legacy flat products
  const legacySize = !isMatrix ? (legacy.size && product.sizes.includes(legacy.size) ? legacy.size : product.sizes[0] ?? null) : null;
  const legacyMaterial = !isMatrix ? (legacy.material && product.materials.includes(legacy.material) ? legacy.material : product.materials[0] ?? null) : null;
  const finishOptions = product.printOptions.filter((o) => /gloss|matte|satin|soft/i.test(o));
  const legacyFinish = !isMatrix && finishOptions.length ? (legacy.finish && finishOptions.includes(legacy.finish) ? legacy.finish : finishOptions[0]) : null;
  const hasSidesOption = !isMatrix && product.printOptions.some((o) => /double/i.test(o));

  const config: PriceConfig = isMatrix
    ? {
        qty,
        stock: spec.resolved.stock,
        colorspec: spec.resolved.colorspec,
        ...(method === "sq_in" ? { width: wIn, height: hIn } : { size: sizeMode ? firstBand ?? spec.resolved.size : spec.resolved.size }),
        ...(sizeMode ? { size_qty: sizeSplit } : {}),
        addons: addonKeysForPricing(chosen),
        turnaround: turnaround?.key ?? null,
        ...(garment ? { color: garment.name } : {}),
      }
    : { qty };

  // Same function checkout uses, so the price shown is the price charged.
  const noPrice = "This product doesn't have an online price yet. Please contact us for a quote.";
  let quote: PriceQuote;
  if (usePacks && pack && packQty) {
    const total = Number(pack.pack_total) || 0;
    quote = total > 0
      ? { ok: true, unit: Number((total / packQty).toFixed(2)), total, breakdown: { base: total, addons: [], turnaround: null, discount: 0, line_id: null, sq_ft: null } }
      : { ok: false, error: noPrice };
  } else if (sizeMode && !sizeTotal) {
    quote = { ok: false, error: "Enter a quantity for at least one size." };
  } else {
    quote = quoteProductPrice(matrix, config);
    if (quote.ok && !quote.total) quote = { ok: false, error: noPrice };
    // Every turnaround has a quantity cap and this quantity is over all of them.
    if (quote.ok && line?.turnaround.length && !turnarounds.length) {
      const cap = Math.max(...line.turnaround.map((t) => t.max_qty ?? Infinity));
      quote = { ok: false, error: `We can make up to ${cap.toLocaleString()} per set online. For more, add another set or contact us for a quote.` };
    }
    // Apparel under the print method's minimum (screen print: 24): say so plainly.
    if (!quote.ok && sizeMode && sizeTotal < limits.min) {
      quote = { ok: false, error: `${printMethodInfo(spec.resolved.colorspec).name} starts at ${limits.min} pieces. Add more, or choose full color.` };
    }
  }
  const subtotal = quote.ok ? quote.total : 0;
  const originalPrice = quote.ok && quote.breakdown.discount > 0 ? Number((quote.total + quote.breakdown.discount).toFixed(2)) : null;

  const qtyRows = isMatrix && !sizeMode ? quantityRows(matrix, config, spec.lines) : [];
  // Apparel: per-band unit prices at each quantity break (the combined total picks the row).
  const bands = sizeMode ? spec.sizes : [];
  const bandUnit = (band: string, q: number) => {
    const r = quoteProductPrice(matrix, { ...config, size: band, size_qty: null, qty: q });
    return r.ok ? r.unit : null;
  };
  const tierQty = Math.max(qty, limits.min);
  const bandRows = sizeMode
    ? (() => {
        const breaks = uniq(spec.lines.map((l) => l.qty_from)).filter((q) => q > 0).sort((a, b) => a - b);
        const cur = [...breaks].reverse().find((b) => b <= tierQty) ?? breaks[0];
        const i = Math.max(0, breaks.indexOf(cur));
        const start = Math.max(0, Math.min(i - 2, breaks.length - 6));
        return breaks.slice(start, start + 6).map((b) => ({ qty: b, current: b === cur, units: bands.map((band) => bandUnit(band, b)) }));
      })()
    : [];
  const bandBase = sizeMode ? Math.min(...bands.map((b) => bandUnit(b, tierQty) ?? Infinity)) : 0;
  const bandExtra = (band: string) => { const u = bandUnit(band, tierQty); return u !== null && Number.isFinite(bandBase) ? Number((u - bandBase).toFixed(2)) : 0; };
  const pickRow = (q: number) => (method === "run_size" ? setRunQty(q) : !lockQty ? setQtyInput(q) : undefined);
  const rowsClickable = isMatrix && (method === "run_size" || !lockQty);
  const shipDate = addBusinessDays(new Date(), businessDays(turnaround?.label, 4));

  const doubleSided = isMatrix ? isDoubleSided(spec.resolved.colorspec) : hasSidesOption && /double/i.test(legacy.sides);
  const sides = isMatrix
    ? wantsBackArtwork(product.category, chosen) ? (["front", "back"] as ArtworkSide[]) : artworkSides(spec.resolved.colorspec)
    : doubleSided ? (["front", "back"] as ArtworkSide[]) : (["front"] as ArtworkSide[]);
  const printSize = isMatrix
    ? method === "sq_in" ? (wIn > 0 && hIn > 0 ? { w: wIn, h: hIn } : null) : parseSizeInches(spec.resolved.size)
    : parseSizeInches(legacySize);

  // Apparel prints in a fixed area (12×14 front on a tee); other products use their size.
  const kind = apparelKind(product.category, product.name);
  // A style can have its own front area (beanie: the front cuff, 4.5×2).
  const styleFront = (side: ArtworkSide) => (side === "front" ? styleFrontArea(kind, spec.resolved.stock) : null);
  const chosenSide = (side: ArtworkSide) => { const a = side === "front" ? frontPrint : backPrint; return a ? { w: a.w, h: a.h } : null; };
  const sideSize = (side: ArtworkSide) =>
    kind ? styleFront(side) ?? chosenSide(side) ?? printArea(product.printAreas ?? [], side, kind) ?? printSize : printSize ?? printArea(product.printAreas ?? [], side, null);
  const sideGuides = kind ? product.printConstraints ?? undefined : undefined;

  const shippingOpts = shippingChoices(subtotal);
  const ship = shippingOpts.find((s) => s.value === shipping) ?? shippingOpts[0];

  const outOfStock = product.stock_status === "out_of_stock";
  const projectOk = projectName.trim().length > 0;
  const step1Ok = projectOk && quote.ok;

  // ── Artwork ────────────────────────────────────────────────────────────
  const uploadedRefs: CartArtworkRef[] = sides
    .map((s) => slots[s])
    .flatMap((st, i) => (st.status === "done" ? [{ ...st.ref, side: sides[i] }] : []));
  const allUploaded = uploadedRefs.length === sides.length;
  const anyUploading = sides.some((s) => slots[s].status === "uploading");
  const artworkMode: "upload" | "later" | "design" | "hire" | null =
    allUploaded ? "upload" : uploadLater ? "later" : altMode;
  const step3Ok = !!artworkMode && !anyUploading;

  // Apparel: the gallery shows the chosen color in this style, with the front artwork on it.
  const front = slots.front;
  const frontArt = front.status !== "idle" && front.status !== "error" ? front.previewUrl : null;
  const frontArea = kind ? sideSize("front") : null;
  const previewPhoto = kind ? colorImage(garment, spec.resolved.stock) : null;
  const previewStyle = spec.resolved.stock ?? null;
  const frontCenter = kind === "garment" && frontPrint && !isFullPrint(frontPrint) ? teeLocationCenter(frontPrint) : null;
  // A full front covers the shirt body: the artwork preview fills it.
  const TEE = APPAREL_PHOTO_FRAMES.tee;
  const fullFront = kind === "garment" && frontPrint && isFullPrint(frontPrint) ? printZone({ key: "front", area: frontPrint })?.rect ?? null : null;
  const areaW = fullFront ? fullFront.w / TEE.ppi : frontArea?.w ?? null;
  const areaH = fullFront ? fullFront.h / TEE.ppi : frontArea?.h ?? null;
  const offX = fullFront ? (fullFront.x + fullFront.w / 2 - TEE.cx) / TEE.ppi : frontCenter?.x ?? 0;
  const offY = fullFront ? (fullFront.y + fullFront.h / 2 - TEE.cy) / TEE.ppi : frontCenter?.y ?? 0;

  // Tee print zones: every chosen location, numbered, and the one being hovered / focused.
  const frontAreaChosen = frontPrintArea(chosen);
  const zones: NumberedZone[] = kind === "garment" ? printZones(chosen).map((z, i) => ({ ...z, n: i + 1 })) : [];
  const hoverAddon = hoverKey && step === "locations" ? groups.flatMap((g, i) => (conflicts.has(i) ? [] : g.options)).find((o) => o.key === hoverKey) ?? null : null;
  const zonePreview = kind === "garment" && hoverAddon ? printZone(hoverAddon, frontAreaChosen) : null;
  const showZones = kind === "garment" && step === "locations";
  const zonesKey = JSON.stringify(zones);
  const zonePreviewKey = JSON.stringify(zonePreview);
  const garmentHex = garment?.hex ?? null;
  const longSleeve = /long sleeve/i.test(spec.resolved.stock ?? "");
  const backPhoto = kind === "garment" ? colorBackImage(garment, spec.resolved.stock) : null;
  useEffect(() => {
    if (!onPreview) return;
    onPreview(kind ? {
      kind, style: previewStyle, photo: previewPhoto, artwork: frontArt, area: areaW && areaH ? { w: areaW, h: areaH } : null, offset: { x: offX, y: offY },
      zones: JSON.parse(zonesKey) as NumberedZone[], zonePreview: JSON.parse(zonePreviewKey) as PrintZone | null, showZones, garmentHex, longSleeve, backPhoto,
    } : null);
  }, [onPreview, kind, previewStyle, previewPhoto, frontArt, areaW, areaH, offX, offY, zonesKey, zonePreviewKey, showZones, garmentHex, longSleeve, backPhoto]);

  async function handleFile(side: ArtworkSide, file: File) {
    const previewUrl = isPreviewable(file) ? URL.createObjectURL(file) : null;
    const prev = slots[side];
    if (prev.status !== "idle" && prev.previewUrl) URL.revokeObjectURL(prev.previewUrl);
    setSlots((s) => ({ ...s, [side]: { status: "uploading", fileName: file.name, previewUrl } }));
    const token = await sessionToken();
    if (!token) {
      setSignedIn(false);
      setSlots((s) => ({ ...s, [side]: { status: "error", fileName: file.name, previewUrl, error: "Please sign in again to upload." } }));
      return;
    }
    if (prev.status === "done") void removeUploaded(prev.ref.artwork_file_id, token);
    try {
      const f = await uploadArtwork(file, token);
      setSlots((s) => ({ ...s, [side]: { status: "done", previewUrl, ref: { side, artwork_file_id: f.id, filename: f.filename } } }));
      setUploadLater(false);
    } catch (e) {
      setSlots((s) => ({ ...s, [side]: { status: "error", fileName: file.name, previewUrl, error: e instanceof Error ? e.message : "Upload failed." } }));
    }
  }

  async function removeUploaded(id: string, token?: string | null) {
    const t = token ?? (await sessionToken());
    if (!t) return;
    await fetch(`/api/shop/artwork?id=${encodeURIComponent(id)}`, { method: "DELETE", headers: { authorization: `Bearer ${t}` } }).catch(() => null);
  }

  function clearSlot(side: ArtworkSide) {
    const prev = slots[side];
    if (prev.status !== "idle" && prev.previewUrl) URL.revokeObjectURL(prev.previewUrl);
    if (prev.status === "done") void removeUploaded(prev.ref.artwork_file_id);
    setSlots((s) => ({ ...s, [side]: { status: "idle" } }));
  }

  // ── Summary ────────────────────────────────────────────────────────────
  const optionParts = uniq<string>(
    isMatrix
      ? [
          method === "sq_in" ? `${wIn}×${hIn} in` : sizeMode ? (sizeSplit ? sizeText(sizeSplit) : null) : spec.resolved.size,
          spec.resolved.stock,
          garment?.name ?? null,
          spec.resolved.colorspec ? colorspecShort(spec.resolved.colorspec) : null,
          ...chosen.filter((a) => a.key !== NONE_KEY && !isNoneLabel(a.label)).map((a) => (/^yes$/i.test(a.label) ? a.group : a.label)),
          turnaround?.label ?? null,
        ]
      : [pack?.label, legacySize, legacyMaterial, legacyFinish, hasSidesOption ? legacy.sides : null],
  );
  const summary = [projectName.trim() ? `Project: ${projectName.trim().slice(0, 60)}` : null, ...optionParts].filter(Boolean).join(" · ");

  const summaryRows: { label: string; value: string }[] = [
    { label: "Project / P.O.", value: projectName.trim() || "—" },
    ...(isMatrix
      ? [
          ...(method === "sq_in" ? [{ label: "Size", value: `${wIn}″ × ${hIn}″` }]
            : sizeMode ? [{ label: "Sizes", value: sizeSplit ? sizeText(sizeSplit) : "—" }]
            : spec.resolved.size ? [{ label: "Size", value: spec.resolved.size }] : []),
          ...(spec.resolved.stock ? [{ label: labels.stock, value: spec.resolved.stock }] : []),
          ...(garment ? [{ label: colorTitle, value: garment.name }] : []),
          ...(spec.resolved.colorspec ? [{ label: labels.colorspec, value: colorspecLabel(spec.resolved.colorspec) }] : []),
          ...groups.flatMap((g, i) => (locationGroups.some((l) => l.index === i) && !chosen[i].area ? [] : [{ label: g.group, value: `${chosen[i].label}${chosen[i].price ? ` (${addonPriceLabel(chosen[i])})` : ""}` }])),
        ]
      : [
          ...(pack ? [{ label: "Pack", value: pack.label }] : []),
          ...(legacySize ? [{ label: "Size", value: legacySize }] : []),
          ...(legacyMaterial ? [{ label: "Material", value: legacyMaterial }] : []),
          ...(legacyFinish ? [{ label: "Finish", value: legacyFinish }] : []),
          ...(hasSidesOption ? [{ label: "Printed sides", value: legacy.sides }] : []),
        ]),
    { label: "Quantity", value: qty.toLocaleString() },
    ...(turnaround ? [{ label: "Turnaround", value: `${turnaround.label} · ships by ${dayFmt(shipDate)}` }] : []),
  ];

  // ── Actions ────────────────────────────────────────────────────────────
  function go(to: StepId) {
    setDirection(steps.indexOf(to) > steps.indexOf(step) ? "forward" : "back");
    setStepId(to);
    setAttempted(false);
    setHoverKey(null);
    setZoneNote("");
    if (typeof window !== "undefined") document.getElementById("product-configurator")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function saveDraft(note = true) {
    const d: Draft = {
      v: 1, projectName, sel: spec.resolved, customW, customH, qty: freeQty, runQty: effRun, packId: pack?.id ?? null,
      addonSel, turnaroundKey: turnaround?.key ?? null, shipping, legacy, color: garment?.name ?? null, sizeQty: sizeMode ? effSizeQty : null, stepId: step, savedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(draftKey(product.slug), JSON.stringify(d));
      if (note) setDraftNote("Draft saved on this device. Come back any time to finish it.");
    } catch {
      if (note) setDraftNote("Couldn't save a draft in this browser.");
    }
  }

  function discardDraft() {
    try { localStorage.removeItem(draftKey(product.slug)); } catch { /* ignore */ }
    setDraftNote("");
  }

  function handleAddToCart() {
    if (outOfStock || !quote.ok || !step1Ok || !step3Ok || qty < 1) return;
    const artwork = artworkMode === "upload" ? uploadedRefs : [];
    addItem({
      product_id: product.id,
      name: product.name,
      sku: product.sku,
      unit_price: Number((quote.total / qty).toFixed(2)),
      image: previewPhoto ?? product.image, // apparel: the chosen color's photo
      quantity: qty,
      line_id: cartLineId(product.id, config, summary, lockQty, artwork.map((a) => a.artwork_file_id)),
      config,
      summary: summary || undefined,
      lock_quantity: lockQty || undefined,
      project_name: projectName.trim(),
      artwork: artwork.length ? artwork : undefined,
      artwork_mode: artworkMode ?? undefined,
      shipping_pref: shipping,
    });
    try { localStorage.setItem("ctrlp_shipping_pref", shipping); } catch { /* ignore */ }
    discardDraft();
    setAdded(true);
  }

  function configureAnother() {
    setAdded(false);
    setSlots({ front: { status: "idle" }, back: { status: "idle" } });
    setUploadLater(false);
    setAltMode(null);
    setProjectName("");
    go("options");
  }

  // The designer opens on this selection (size, material, sides, color, quantity, options);
  // screen print / vinyl also pass the number of ink colors (?colors) for its color check.
  const inkColors = kind && isMatrix ? printMethodInfo(spec.resolved.colorspec).colors : null;
  const designerHref = designerLink(product.slug, isMatrix ? config : null, doubleSided, inkColors);
  // Vision Art Chart: its own step-by-step chart builder (public/vision-art-chart.html).
  const isVisionChart = product.slug === "vision-art-chart";
  const chartHref = visionChartLink(isMatrix ? config : { qty, size: legacySize });

  /** Choose an add-on option; a full print deselects the zones it covers (and says so). */
  function pickOption(group: string, key: string) {
    const r = pickAddon(groups, addonSel, group, key, knownAddons);
    setAddonSel(r.sel);
    const names = r.removed.map((g) => g.toLowerCase());
    setZoneNote(names.length ? `Removed ${names.join(" and ")}: the full print covers ${names.length === 1 ? "it" : "them"}.` : "");
  }

  // Tee print methods as cards (full color vs screen print by color count), priced at this quantity.
  const methods = kind === "garment" && isMatrix && spec.colorspecs.length > 1 ? methodChoices(matrix, config, spec.colorspecs, qty) : [];
  const chooseMethod = (cs: string) => setSel((s) => ({ ...s, colorspec: cs }));
  const fullCs = hasLocStep ? fullPrintMethod(matrix.lines, spec.resolved.stock, spec.resolved.colorspec) : null;
  const fullMethod = fullCs ? { name: printMethodInfo(fullCs).name, onSwitch: () => chooseMethod(fullCs) } : null;
  const nextLabel = nextStep === "delivery" && !hasLocStep ? "Proceed to Shipping" : nextStep ? `Continue to ${STEP_NAMES[nextStep].next}` : "";

  const turnaroundSection = turnarounds.length > 0 && (
    <StepSection title="Turnaround Time" hint="Production time, before shipping">
      <div role="radiogroup" aria-label="Turnaround time" className="grid gap-2 sm:grid-cols-2">
        {turnarounds.map((t) => {
          const active = turnaround?.key === t.key;
          const base = quoteProductPrice(matrix, { ...config, turnaround: null });
          const withT = quoteProductPrice(matrix, { ...config, turnaround: t.key });
          const extra = base.ok && withT.ok ? Number((withT.total - base.total).toFixed(2)) : 0;
          return (
            <button key={t.key} type="button" role="radio" aria-checked={active} onClick={() => setTurnaroundKey(t.key)}
              className={cn("flex items-start gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active ? "border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900 dark:border-zinc-100 dark:bg-zinc-900 dark:ring-zinc-100" : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700 dark:hover:border-zinc-500")}>
              <span className={cn("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border", active ? "border-zinc-900 dark:border-zinc-100" : "border-zinc-300 dark:border-zinc-600")}>
                {active && <span className="h-2 w-2 rounded-full bg-zinc-900 dark:bg-zinc-100" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{t.label}</span>
                <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="h-3 w-3" />Ships by {dayFmt(addBusinessDays(new Date(), businessDays(t.label, 4)))}
                </span>
              </span>
              <span className="text-xs font-medium tabular-nums">{extra > 0 ? `+${formatMoney(extra)}` : "Included"}</span>
            </button>
          );
        })}
      </div>
    </StepSection>
  );

  // ── Footer pieces ──────────────────────────────────────────────────────
  const priceBlock = (
    <div className="min-w-0">
      {quote.ok ? (
        <>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold tabular-nums">{formatMoney(subtotal)}</span>
            {originalPrice !== null && <span className="text-sm text-muted-foreground line-through">{formatMoney(originalPrice)}</span>}
          </div>
          <div className="text-xs text-muted-foreground">{qty.toLocaleString()} × {formatMoney(quote.unit)} each</div>
        </>
      ) : (
        <p role="alert" className="max-w-[240px] text-xs font-medium text-destructive">{quote.error}</p>
      )}
    </div>
  );

  const draftRow = (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <button type="button" onClick={() => saveDraft()} className="inline-flex items-center gap-1.5 font-medium hover:text-foreground">
        <Save className="h-3.5 w-3.5" />Save as draft
      </button>
      {draftNote && (
        <span className="flex items-center gap-2">
          {draftNote}
          {saved && <button type="button" onClick={discardDraft} className="underline underline-offset-2 hover:text-foreground">Discard</button>}
        </span>
      )}
    </div>
  );

  // ── Added state ────────────────────────────────────────────────────────
  if (added) {
    return (
      <section id="product-configurator" className="rounded-2xl border border-zinc-200 bg-card p-7 text-center shadow-sm dark:border-zinc-800">
        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"><Check className="h-6 w-6" /></div>
        <h2 className="text-2xl font-bold tracking-tight">Added to your cart</h2>
        <p className="mt-1 text-sm text-muted-foreground">{product.name} · {summary}</p>
        {artworkMode === "later" && <p className="mt-2 text-sm text-muted-foreground">After checkout we&apos;ll email you a link to upload your artwork.</p>}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={configureAnother} className={outlinePill}>Configure another</button>
          <a href="/cart" className={primaryPill}><ShoppingCart className="h-4 w-4" />View cart &amp; check out</a>
        </div>
      </section>
    );
  }

  return (
    <div id="product-configurator" className="scroll-mt-24">
      {step === "options" && (
        <StepCard
          eyebrow={STEP_NAMES.options.eyebrow}
          title={`Configure your ${product.name}`}
          step={stepNo}
          total={steps.length}
          direction={direction}
          footer={
            <>
              <div className="flex items-center justify-between gap-4">
                {priceBlock}
                <button type="button" className={primaryPill} disabled={outOfStock} onClick={() => { setAttempted(true); if (step1Ok && nextStep) go(nextStep); }}>
                  {nextLabel}<ArrowRight className="h-4 w-4" />
                </button>
              </div>
              {outOfStock && <p className="mt-2 text-xs font-medium text-destructive">Currently out of stock.</p>}
              {attempted && !projectOk && <p role="alert" className="mt-2 text-xs font-medium text-destructive">Add a project name or P.O. to continue.</p>}
              {draftRow}
            </>
          }
        >
          <Field label="Project Name / P.O. *" htmlFor="cfg-project">
            <Input
              id="cfg-project"
              value={projectName}
              maxLength={80}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="e.g. Spring Open House or PO-10432"
              aria-invalid={attempted && !projectOk}
              className={cn("h-11 rounded-xl", attempted && !projectOk && "border-destructive focus-visible:ring-destructive")}
            />
          </Field>

          <StepSection title="Product Specifications">
            <div className="grid gap-3 sm:grid-cols-2">
              {sizeMode && apparelSizes && (
                <Field label="Sizes & quantities" className="sm:col-span-2">
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {apparelSizes.map(({ size, band }) => {
                      const n = effSizeQty[size] ?? 0;
                      const extra = bandExtra(band);
                      return (
                        <label key={size} className={cn("rounded-xl border bg-background p-2 text-center transition-colors",
                          n > 0 ? "border-zinc-900 ring-1 ring-zinc-900 dark:border-zinc-100 dark:ring-zinc-100" : "border-zinc-200 dark:border-zinc-700")}>
                          <span className="block text-sm font-semibold">{size}</span>
                          <span className="block h-4 text-[10px] text-muted-foreground">{extra > 0 ? `+${formatMoney(extra)} ea` : ""}</span>
                          <input type="number" min={0} inputMode="numeric" aria-label={`${size} quantity`} placeholder="0"
                            value={n || ""} onChange={(e) => setSizeCount(size, Number(e.target.value))}
                            className="mt-1 h-9 w-full rounded-lg border border-input bg-transparent text-center text-sm font-semibold [appearance:textfield] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                        </label>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Enter how many of each size. Quantity discounts use your combined total{limits.min > 1 ? ` (minimum ${limits.min})` : ""}.
                  </p>
                </Field>
              )}
              {isMatrix && method !== "sq_in" && spec.sizes.length > 0 && !sizeMode && (
                <Field label={labels.size} className="sm:col-span-2">
                  <Select value={spec.resolved.size ?? ""} onValueChange={(v) => setSel((s) => ({ ...s, size: v }))}>
                    <SelectTrigger className={triggerCls} aria-label="Size"><SelectValue placeholder="Choose a size" /></SelectTrigger>
                    <SelectContent className="max-h-80">
                      {spec.sizes.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              {isMatrix && spec.stocks.length > 0 && (
                <Field label={labels.stock} className="sm:col-span-2">
                  <Select value={spec.resolved.stock ?? ""} onValueChange={(v) => setSel((s) => ({ ...s, stock: v }))}>
                    <SelectTrigger className={triggerCls} aria-label={labels.stock}><SelectValue /></SelectTrigger>
                    <SelectContent className="max-h-80">
                      {spec.stocks.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              {isMatrix && colorChoices.length > 0 && garment && (
                <Field label={`${colorTitle}: ${garment.name}`} className="sm:col-span-2">
                  <div role="radiogroup" aria-label={colorTitle} className="flex flex-wrap gap-2">
                    {colorChoices.map((c) => {
                      const active = c.name === garment.name;
                      // Swatches look like fabric: the color sampled from its photo, with soft light and shade.
                      return (
                        <button
                          key={c.name}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={c.name}
                          title={c.name}
                          onClick={() => setColorName(c.name)}
                          className={cn(
                            "relative h-9 w-9 overflow-hidden rounded-full border shadow-sm outline-none ring-offset-2 ring-offset-background transition focus-visible:ring-2 focus-visible:ring-ring",
                            active ? "ring-2 ring-zinc-900 dark:ring-zinc-100" : "hover:scale-105",
                          )}
                          style={{ background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,.24), rgba(255,255,255,0) 55%), linear-gradient(to bottom, rgba(0,0,0,0) 55%, rgba(0,0,0,.14)), ${c.hex2 ? `linear-gradient(135deg, ${c.hex} 50%, ${c.hex2} 50%)` : c.hex}` }}
                        >
                          {active && <Check className={cn("absolute inset-0 m-auto h-4 w-4", isLight(c.hex) ? "text-zinc-900" : "text-white")} />}
                        </button>
                      );
                    })}
                  </div>
                </Field>
              )}
              {methods.length > 0 ? (
                <Field label={labels.colorspec} className="sm:col-span-2">
                  <PrintMethodPicker
                    choices={methods}
                    current={spec.resolved.colorspec}
                    qty={qty}
                    onChoose={chooseMethod}
                    onTopUp={sizeMode ? (min) => setSizeQty(topUpSizes(effSizeQty, min, defaultSize)) : null}
                  />
                </Field>
              ) : isMatrix && spec.colorspecs.length > 0 && (
                <Field label={labels.colorspec} className="sm:col-span-2">
                  <Select value={spec.resolved.colorspec ?? ""} onValueChange={(v) => setSel((s) => ({ ...s, colorspec: v }))}>
                    <SelectTrigger className={triggerCls} aria-label={labels.colorspec}><SelectValue /></SelectTrigger>
                    <SelectContent className="max-h-80">
                      {spec.colorspecs.map((c) => <SelectItem key={c} value={c}>{colorspecLabel(c)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              )}

              {/* Custom size (sq_in) */}
              {isMatrix && method === "sq_in" && bounds && (
                <div className="sm:col-span-2">
                  <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                    <Field label={`Width (in) · ${bounds.wmin}–${Math.max(bounds.wmax, bounds.hmax)}`} htmlFor="cfg-w">
                      <Input id="cfg-w" type="number" inputMode="decimal" min={bounds.wmin} max={Math.max(bounds.wmax, bounds.hmax)} step={bounds.step}
                        value={customW} onChange={(e) => setCustomW(e.target.value)} className="h-11 rounded-xl" />
                    </Field>
                    <span className="pb-3 text-sm text-muted-foreground">×</span>
                    <Field label={`Height (in) · ${bounds.hmin}–${Math.max(bounds.wmax, bounds.hmax)}`} htmlFor="cfg-h">
                      <Input id="cfg-h" type="number" inputMode="decimal" min={bounds.hmin} max={Math.max(bounds.wmax, bounds.hmax)} step={bounds.step}
                        value={customH} onChange={(e) => setCustomH(e.target.value)} className="h-11 rounded-xl" />
                    </Field>
                  </div>
                  {presets.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {presets.map(([w, h]) => {
                        const active = (wIn === w && hIn === h) || (wIn === h && hIn === w);
                        return (
                          <button key={`${w}x${h}`} type="button" onClick={() => { setCustomW(String(w)); setCustomH(String(h)); }}
                            className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                              active ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900" : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700")}>
                            {w}×{h}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {wIn > 0 && hIn > 0 && <p className="mt-1.5 text-xs text-muted-foreground">{((wIn * hIn) / 144).toFixed(1)} sq ft each</p>}
                </div>
              )}

              {/* Legacy (flat) products */}
              {!isMatrix && product.sizes.length > 0 && (
                <Field label="Size">
                  <Select value={legacySize ?? ""} onValueChange={(v) => setLegacy((l) => ({ ...l, size: v }))}>
                    <SelectTrigger className={triggerCls} aria-label="Size"><SelectValue /></SelectTrigger>
                    <SelectContent className="max-h-80">{product.sizes.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
              )}
              {!isMatrix && product.materials.length > 0 && (
                <Field label="Stock">
                  <Select value={legacyMaterial ?? ""} onValueChange={(v) => setLegacy((l) => ({ ...l, material: v }))}>
                    <SelectTrigger className={triggerCls} aria-label="Stock"><SelectValue /></SelectTrigger>
                    <SelectContent className="max-h-80">{product.materials.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
              )}
              {!isMatrix && finishOptions.length > 0 && (
                <Field label="Finish">
                  <Select value={legacyFinish ?? ""} onValueChange={(v) => setLegacy((l) => ({ ...l, finish: v }))}>
                    <SelectTrigger className={triggerCls} aria-label="Finish"><SelectValue /></SelectTrigger>
                    <SelectContent>{finishOptions.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
              )}
              {hasSidesOption && (
                <Field label="Color Spec">
                  <Select value={legacy.sides} onValueChange={(v) => setLegacy((l) => ({ ...l, sides: v }))}>
                    <SelectTrigger className={triggerCls} aria-label="Printed sides"><SelectValue /></SelectTrigger>
                    <SelectContent>{["Single-Sided", "Double-Sided"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
              )}
            </div>
            {isMatrix && line?.other_specs && <p className="mt-2 text-xs text-muted-foreground">{line.other_specs}</p>}
          </StepSection>

          <StepSection title="Quantity" hint={limits.max && !lockQty ? `Up to ${limits.max.toLocaleString()} per set` : undefined}>
            {sizeMode ? (
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-zinc-200 px-4 py-3 dark:border-zinc-800">
                <span className="text-lg font-bold tabular-nums">{sizeTotal.toLocaleString()}</span>
                <span className="text-sm text-muted-foreground">{sizeTotal === 1 ? "piece" : "pieces"}{sizeSplit ? ` · ${sizeText(sizeSplit)}` : ""}</span>
              </div>
            ) : usePacks ? (
              <Select value={pack?.id ?? ""} onValueChange={setPackId}>
                <SelectTrigger className={triggerCls} aria-label="Quantity"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-80">
                  {qtyPacks.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}<span className="ml-2 text-muted-foreground">{formatMoney(Number(p.pack_total) || 0)}</span></SelectItem>)}
                </SelectContent>
              </Select>
            ) : isMatrix && method === "run_size" ? (
              <Select value={effRun ? String(effRun) : ""} onValueChange={(v) => setRunQty(Number(v))}>
                <SelectTrigger className={triggerCls} aria-label="Quantity"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-80">
                  {runs.map((r) => {
                    const q = quoteProductPrice(matrix, { ...config, qty: r });
                    return <SelectItem key={r} value={String(r)}>{r.toLocaleString()} pcs{q.ok ? <span className="ml-2 text-muted-foreground">{formatMoney(q.total)}</span> : null}</SelectItem>;
                  })}
                </SelectContent>
              </Select>
            ) : (
              <div className="flex h-11 w-40 items-center overflow-hidden rounded-xl border border-input">
                <button type="button" onClick={() => setQtyInput(Math.max(limits.min, freeQty - 1))} aria-label="Decrease quantity" className="grid h-full w-11 place-items-center hover:bg-zinc-100 dark:hover:bg-zinc-800"><Minus className="h-3.5 w-3.5" /></button>
                <input type="number" min={limits.min} max={limits.max ?? undefined} inputMode="numeric" aria-label="Quantity" value={freeQty}
                  onChange={(e) => setQtyInput(Math.max(limits.min, Math.floor(Number(e.target.value) || limits.min)))}
                  className="h-full min-w-0 flex-1 bg-transparent text-center text-sm font-semibold [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                <button type="button" onClick={() => setQtyInput(freeQty + 1)} aria-label="Increase quantity" className="grid h-full w-11 place-items-center hover:bg-zinc-100 dark:hover:bg-zinc-800"><Plus className="h-3.5 w-3.5" /></button>
              </div>
            )}

            {sizeMode ? (
              <div className="mt-3 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-sm">
                  <thead className="bg-zinc-50 text-xs text-muted-foreground dark:bg-zinc-900/60">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-left font-medium">Qty</th>
                      {bands.map((b) => <th key={b} scope="col" className="px-3 py-2 text-right font-medium">{b}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {bandRows.map((r) => (
                      <tr key={r.qty} className={cn(r.current && "bg-zinc-100/80 font-semibold dark:bg-zinc-800/60")}>
                        <td className="px-3 py-2 tabular-nums">{r.qty.toLocaleString()}+{r.current && <span className="ml-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">your price</span>}</td>
                        {r.units.map((u, i) => <td key={bands[i]} className="px-3 py-2 text-right tabular-nums">{u === null ? "—" : formatMoney(u)}</td>)}
                      </tr>
                    ))}
                    {!quote.ok && (
                      <tr><td colSpan={bands.length + 1} className="px-3 py-2 text-xs text-destructive">{quote.error}</td></tr>
                    )}
                  </tbody>
                </table>
                <p className="border-t border-zinc-200 px-3 py-2 text-[11px] text-muted-foreground dark:border-zinc-800">Price per piece, including the options you&apos;ve chosen.</p>
              </div>
            ) : (
            <div className="mt-3 overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-xs text-muted-foreground dark:bg-zinc-900/60">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left font-medium">Qty</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Price Per Unit</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Total Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {(qtyRows.length ? qtyRows : quote.ok ? [{ qty, unit: quote.unit, total: quote.total, current: true }] : []).map((r) => (
                    <tr key={r.qty}
                      onClick={rowsClickable && !r.current ? () => pickRow(r.qty) : undefined}
                      className={cn(r.current ? "bg-zinc-100/80 font-semibold dark:bg-zinc-800/60" : rowsClickable && "cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-900")}>
                      <td className="px-3 py-2 tabular-nums">{r.qty.toLocaleString()}{r.current && <span className="ml-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">selected</span>}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMoney(r.unit)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMoney(r.total)}</td>
                    </tr>
                  ))}
                  {!quote.ok && (
                    <tr><td colSpan={3} className="px-3 py-2 text-xs text-destructive">{quote.error}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            )}
          </StepSection>

          {!hasLocStep && extraGroups.length > 0 && (
            <StepSection title={labels.options}>
              <div className="grid gap-3 sm:grid-cols-2">
                {extraGroups.map(({ group: g, index: i }) => (
                  <Field key={`${g.group}-${i}`} label={g.group}>
                    <Select value={chosen[i].key} onValueChange={(v) => pickOption(g.group, v)}>
                      <SelectTrigger className={triggerCls} aria-label={g.group}><SelectValue /></SelectTrigger>
                      <SelectContent className="max-h-80">
                        {g.options.map((o) => (
                          <SelectItem key={o.key} value={o.key}>
                            {o.label}{o.price ? <span className="ml-2 text-muted-foreground">{addonPriceLabel(o)}</span> : null}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                ))}
              </div>
            </StepSection>
          )}

          {!hasLocStep && turnaroundSection}
        </StepCard>
      )}

      {step === "locations" && (
        <StepCard
          eyebrow={STEP_NAMES.locations.eyebrow}
          title="Where should we print?"
          description="Pick as many spots as you like. Each one shows on the shirt at its real size."
          step={stepNo}
          total={steps.length}
          direction={direction}
          footer={
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                {priceBlock}
                <div className="flex items-center gap-2">
                  {prevStep && <button type="button" className={outlinePill} onClick={() => go(prevStep)}><ArrowLeft className="h-4 w-4" />Back</button>}
                  <button type="button" className={primaryPill} onClick={() => { setAttempted(true); if (quote.ok && nextStep) go(nextStep); }}>
                    Continue<ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {draftRow}
            </>
          }
        >
          <PrintLocationsStep
            chosen={chosen}
            locationGroups={locationGroups}
            extraGroups={extraGroups}
            conflicts={conflicts}
            zones={zones}
            preview={zonePreview}
            frontArea={frontAreaChosen}
            onPick={pickOption}
            note={zoneNote}
            color={garment?.hex ?? null}
            colorName={garment?.name ?? null}
            long={longSleeve}
            extrasTitle={labels.options}
            onHover={setHoverKey}
            fullMethod={fullMethod}
          />
        </StepCard>
      )}

      {step === "delivery" && (
        <StepCard
          eyebrow={hasLocStep ? STEP_NAMES.delivery.eyebrow : "Sets & shipping"}
          title={hasLocStep ? "When and how should we deliver?" : "How should we get it to you?"}
          description={`This order is 1 set of ${qty.toLocaleString()} ${qty === 1 ? "piece" : "pieces"}. Need different artwork per set? Add each set to your cart separately.`}
          step={stepNo}
          total={steps.length}
          direction={direction}
          footer={
            <>
              <div className="flex items-center justify-between gap-3">
                {prevStep && <button type="button" className={outlinePill} onClick={() => go(prevStep)}><ArrowLeft className="h-4 w-4" />Back</button>}
                <button type="button" className={primaryPill} onClick={() => { if (quote.ok && nextStep) go(nextStep); }}>{nextLabel}<ArrowRight className="h-4 w-4" /></button>
              </div>
              {!quote.ok && <p role="alert" className="mt-2 text-xs font-medium text-destructive">{quote.error}</p>}
              {draftRow}
            </>
          }
        >
          {hasLocStep && turnaroundSection}

          <Field label="Shipping type">
            <Select value={ship.value} onValueChange={(v) => setShipping(v as ShippingChoice["value"])}>
              <SelectTrigger className={triggerCls} aria-label="Shipping type"><SelectValue /></SelectTrigger>
              <SelectContent>
                {shippingOpts.map((s) => (
                  <SelectItem key={s.value} value={s.value}>{s.label}<span className="ml-2 text-muted-foreground">{s.priceLabel}</span></SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1.5 text-xs text-muted-foreground">{ship.description}</p>
          </Field>

          <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="tabular-nums">{formatMoney(subtotal)}</dd></div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Shipping</dt>
                <dd className="tabular-nums">{ship.price === 0 ? "Free" : "Quoted after order"}</dd>
              </div>
              <div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-bold dark:border-zinc-800">
                <dt>Total</dt><dd className="tabular-nums">{formatMoney(subtotal + (ship.price ?? 0))}</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-muted-foreground">
              Tax is calculated at checkout.{ship.price === null ? " Delivery charges for this option are quoted by our team after you order — nothing extra is charged online." : ""}
            </p>
          </div>

          <Accordion type="single" collapsible className="rounded-xl border border-zinc-200 px-4 dark:border-zinc-800">
            <AccordionItem value="summary" className="border-0">
              <AccordionTrigger className="py-3 text-sm font-semibold">Product Options Summary</AccordionTrigger>
              <AccordionContent>
                <dl className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
                  {summaryRows.map((r) => (
                    <div key={r.label} className="flex justify-between gap-4 py-1.5">
                      <dt className="text-muted-foreground">{r.label}</dt>
                      <dd className="text-right font-medium">{r.value}</dd>
                    </div>
                  ))}
                </dl>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </StepCard>
      )}

      {step === "artwork" && (
        <StepCard
          eyebrow="Artwork"
          title="Upload Artwork"
          description={sides.length === 2 ? "This product prints on both sides — upload a front and a back." : "This product prints on one side — upload your front artwork."}
          step={stepNo}
          total={steps.length}
          direction={direction}
          footer={
            <>
              <div className="flex items-center justify-between gap-3">
                {prevStep && <button type="button" className={outlinePill} onClick={() => go(prevStep)}><ArrowLeft className="h-4 w-4" />Back</button>}
                <div className="flex items-center gap-3">
                  <div className="hidden text-right sm:block">{priceBlock}</div>
                  <button type="button" className={primaryPill} disabled={outOfStock || !quote.ok || !step3Ok} onClick={() => { setAttempted(true); handleAddToCart(); }}>
                    <ShoppingCart className="h-4 w-4" />Add to cart
                  </button>
                </div>
              </div>
              {!step3Ok && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {anyUploading ? "Waiting for your upload to finish…" : "Upload your artwork, choose to upload it after purchase, or pick another option below."}
                </p>
              )}
              {draftRow}
            </>
          }
        >
          <div className="space-y-3">
            {sides.map((side) => (
              <ArtworkSlot
                key={side}
                side={side}
                state={slots[side]}
                size={sideSize(side)}
                guides={sideGuides}
                signedIn={signedIn}
                signInHref={`/login?redirect=${encodeURIComponent(`/shop/${product.slug}`)}`}
                onSignIn={() => saveDraft(false)}
                onFile={(f) => void handleFile(side, f)}
                onClear={() => clearSlot(side)}
              />
            ))}
          </div>

          {otherLocations.length > 0 && (
            <p className="rounded-xl bg-zinc-50 p-3 text-xs text-muted-foreground dark:bg-zinc-900">
              Also printing on: {otherLocations.map((p) => `${teeAreaLabel(p.area)} (${p.area.w}″ × ${p.area.h}″)`).join(", ")}. Design those in the online designer, or send that artwork after your purchase.
            </p>
          )}

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
            <Checkbox checked={uploadLater} onCheckedChange={(v) => { setUploadLater(v === true); if (v === true) setAltMode(null); }} className="mt-0.5" />
            <span>
              <span className="block text-sm font-medium">I will upload my artwork after I complete my purchase</span>
              <span className="block text-xs text-muted-foreground">We&apos;ll email you a link. Production starts once your file is approved.</span>
            </span>
          </label>

          <StepSection title="Other ways to get artwork">
            <div className={cn("grid gap-2", product.customizer_enabled || isVisionChart ? "sm:grid-cols-2" : "")}>
              {isVisionChart ? (
                <a href={chartHref} target="_blank" rel="noopener noreferrer" data-testid="vision-chart-builder"
                  onClick={() => { setAltMode("design"); setUploadLater(false); }}
                  className={cn(altCard, altMode === "design" ? altCardOn : altCardOff)}>
                  <span className="flex items-center gap-2 text-sm font-semibold"><LayoutGrid className="h-4 w-4" />Vision Art Chart Builder</span>
                  <span className="mt-1 block text-xs text-muted-foreground">Build your chart online with our step-by-step chart builder.</span>
                  <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold underline-offset-2 group-hover:underline">
                    <ExternalLink className="h-3.5 w-3.5" />Open the chart builder
                  </span>
                </a>
              ) : product.customizer_enabled && (
                <a href={designerHref} target="_blank" rel="noopener noreferrer"
                  onClick={() => { setAltMode("design"); setUploadLater(false); }}
                  className={cn(altCard, altMode === "design" ? altCardOn : altCardOff)}>
                  <span className="flex items-center gap-2 text-sm font-semibold"><Palette className="h-4 w-4" />Design Online</span>
                  <span className="mt-1 block text-xs text-muted-foreground">Add text, logos and layouts in our free browser designer.</span>
                  <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold underline-offset-2 group-hover:underline">
                    <ExternalLink className="h-3.5 w-3.5" />Launch designer
                  </span>
                </a>
              )}
              <button type="button" onClick={() => { setAltMode("hire"); setUploadLater(false); setDesignerOpen(true); }}
                className={cn(altCard, altMode === "hire" ? altCardOn : altCardOff)}>
                <span className="flex items-center gap-2 text-sm font-semibold"><UserCheck className="h-4 w-4" />Hire Designer</span>
                <span className="mt-1 block text-xs text-muted-foreground">One of our designers makes print-ready artwork for you. From $100/hr.</span>
                <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold underline-offset-2 group-hover:underline">
                  Book a designer session →
                </span>
              </button>
            </div>
          </StepSection>

          <a href="/resources" className="inline-block text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">File prep guide →</a>
        </StepCard>
      )}

      <DesignerBookingModal open={designerOpen} onClose={() => setDesignerOpen(false)} />
    </div>
  );
}
