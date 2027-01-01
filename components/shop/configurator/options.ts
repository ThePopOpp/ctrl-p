// Pure helpers for the stepped product configurator (components/shop/configurator).
// Nothing here touches React or the DOM, so it is unit-tested in options.test.ts.
//
// Prices always come from quoteProductPrice (lib/pricing/product-price.ts), the
// same function checkout re-prices with, so what the form shows is what is charged.

import {
  quoteProductPrice,
  type PriceAddon,
  type PriceConfig,
  type PriceTurnaround,
  type RetailLine,
  type RetailMatrix,
} from "@/lib/pricing/product-price";
import { APPAREL_PHOTO_FRAMES, isTeeLocation, TEE_LOCATIONS, teeAreaLabel, teeLocationCenter } from "@/lib/products/apparel-photos";
import { FRAME_GROUP, FRAMES, findSize, findSubstrate, selectionFromParams, SUBSTRATES } from "@/lib/products/vision-art-chart";

export const uniq = <T,>(xs: (T | null | undefined)[]): T[] =>
  [...new Set(xs.filter((x): x is T => x !== null && x !== undefined && (x as unknown) !== ""))];

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const formatMoney = (n: number) => money.format(n);

// ─── Product specifications (Size → Stock → Color Spec) ────────────────────

export type SpecSelection = { size: string | null; stock: string | null; colorspec: string | null };

export type SpecOptions = {
  /** Every size the product comes in (empty for custom-size sq_in products). */
  sizes: string[];
  /** Stocks valid for the chosen size. */
  stocks: string[];
  /** Color specs valid for the chosen size and stock. */
  colorspecs: string[];
  /** The selection with stale choices replaced by the first valid one. */
  resolved: SpecSelection;
  /** Lines matching the resolved selection (all quantity tiers). */
  lines: RetailLine[];
};

const fits = (want: string | null, have: string | null) => !want || !have || want === have;

/**
 * Cascading spec filter: Size lists everything; Stock lists only stocks made in
 * that size; Color Spec only those made in that size and stock. A choice that is
 * no longer valid falls back to the first valid value, so the form never lands
 * on a combination that can't be priced.
 */
export function specOptions(matrix: RetailMatrix, sel: Partial<SpecSelection>): SpecOptions {
  const all = matrix.lines;
  const sizes = matrix.method === "sq_in" ? [] : uniq(all.map((l) => l.size_label));
  const size = sizes.length ? (sel.size && sizes.includes(sel.size) ? sel.size : sizes[0]) : null;
  const bySize = all.filter((l) => fits(size, l.size_label));

  const stocks = uniq(bySize.map((l) => l.stock));
  const stock = stocks.length ? (sel.stock && stocks.includes(sel.stock) ? sel.stock : stocks[0]) : null;
  const byStock = bySize.filter((l) => fits(stock, l.stock));

  const colorspecs = uniq(byStock.map((l) => l.colorspec));
  const colorspec = colorspecs.length ? (sel.colorspec && colorspecs.includes(sel.colorspec) ? sel.colorspec : colorspecs[0]) : null;
  const lines = byStock.filter((l) => fits(colorspec, l.colorspec));

  return { sizes, stocks, colorspecs, resolved: { size, stock, colorspec }, lines };
}

// ─── Custom size (sq_in) ───────────────────────────────────────────────────

export type SizeBounds = { wmin: number; wmax: number; hmin: number; hmax: number; step: number };

export function customBounds(lines: RetailLine[]): SizeBounds | null {
  const sized = lines.filter((l) => l.method === "sq_in");
  if (!sized.length) return null;
  return {
    wmin: Math.min(...sized.map((l) => l.width_min ?? 1)),
    wmax: Math.max(...sized.map((l) => l.width_max ?? l.width_min ?? 1)),
    hmin: Math.min(...sized.map((l) => l.height_min ?? 1)),
    hmax: Math.max(...sized.map((l) => l.height_max ?? l.height_min ?? 1)),
    step: sized[0].size_step ?? 1,
  };
}

export function fitsLine(l: RetailLine, w: number, h: number): boolean {
  const ok = (x: number, y: number) =>
    (l.width_min === null || x >= l.width_min) && (l.width_max === null || x <= l.width_max) &&
    (l.height_min === null || y >= l.height_min) && (l.height_max === null || y <= l.height_max);
  return ok(w, h) || ok(h, w);
}

const inQty = (l: RetailLine, q: number) => q >= l.qty_from && (l.qty_to === null || q <= l.qty_to);

/** The line that prices this configuration (its add-ons and turnarounds are offered). */
export function activeLine(method: RetailMatrix["method"], lines: RetailLine[], qty: number, w = 0, h = 0): RetailLine | undefined {
  if (!lines.length) return undefined;
  if (method === "sq_in") {
    return lines.filter((l) => fitsLine(l, w, h)).find((l) => inQty(l, qty)) ?? lines.find((l) => inQty(l, qty)) ?? lines[0];
  }
  if (method === "run_size") return lines.find((l) => l.run_qty === qty) ?? lines[0];
  return lines.find((l) => inQty(l, qty)) ?? lines[0];
}

/** Run sizes (packages) available for run_size products, ascending. */
export function runSizes(lines: RetailLine[]): number[] {
  return uniq(lines.map((l) => l.run_qty)).sort((a, b) => a - b);
}

/** The smallest quantity a line set accepts (first tier) and the most one set can be. */
export function qtyLimits(lines: RetailLine[]): { min: number; max: number | null } {
  if (!lines.length) return { min: 1, max: null };
  const min = Math.max(1, Math.min(...lines.map((l) => l.qty_from || 1)));
  const maxes = lines.map((l) => l.max_qty).filter((m): m is number => !!m);
  return { min, max: maxes.length ? Math.max(...maxes) : null };
}

// ─── Finishing options (add-on groups) ─────────────────────────────────────

/** Synthetic "None" choice for groups that have no free option. Never sent to pricing. */
export const NONE_KEY = "__none__";

export type AddonGroup = { group: string; options: PriceAddon[] };

export const isNoneLabel = (label: string) => /^(none|no)\b/i.test(label.trim());

/**
 * Add-on groups in line order. A group with no $0 option gets a leading "None"
 * so optional extras (rope, D-rings) aren't charged unless the customer picks them.
 */
export function addonGroups(line: RetailLine | undefined): AddonGroup[] {
  const groups: AddonGroup[] = [];
  for (const a of line?.addons ?? []) {
    if (a.hidden) continue; // retired: still priced for old carts, not offered
    const g = groups.find((x) => x.group === a.group);
    if (g) g.options.push(a);
    else groups.push({ group: a.group, options: [a] });
  }
  return groups.map((g) =>
    g.options.some((o) => !o.price)
      ? g
      : { ...g, options: [{ key: NONE_KEY, group: g.group, label: "None", price: 0, unit: "order" as const }, ...g.options] },
  );
}

/** The first $0 option of a group (the preselected one). */
export const defaultAddon = (g: AddonGroup): PriceAddon => g.options.find((o) => !o.price) ?? g.options[0];

const sameArea = (a: PriceAddon["area"], b: PriceAddon["area"]) =>
  !!a && !!b && a.location === b.location && a.w === b.w && a.h === b.h && (a.spot ?? null) === (b.spot ?? null);

/**
 * The chosen option per group (a stale or missing choice falls back to the
 * default). `known` (every add-on of the product by key, see addonIndex) keeps
 * a print location chosen when the print method changes and its key with it:
 * the option with the same print area is picked instead.
 */
export function selectedAddons(groups: AddonGroup[], sel: Record<string, string>, known?: Map<string, PriceAddon>): PriceAddon[] {
  return groups.map((g) => {
    const key = sel[g.group];
    const own = g.options.find((o) => o.key === key);
    if (own) return own;
    const was = key ? known?.get(key)?.area : null;
    return (was && g.options.find((o) => sameArea(o.area, was))) || defaultAddon(g);
  });
}

/** Every add-on of a matrix by key (the first line that has it). */
export function addonIndex(matrix: RetailMatrix): Map<string, PriceAddon> {
  const out = new Map<string, PriceAddon>();
  for (const l of matrix.lines) for (const a of l.addons) if (!out.has(a.key)) out.set(a.key, a);
  return out;
}

/** Add-on keys to price: the synthetic None and "None"/"No …" labels are left out. */
export function addonKeysForPricing(chosen: PriceAddon[]): string[] {
  return chosen.filter((a) => a.key !== NONE_KEY && !isNoneLabel(a.label)).map((a) => a.key);
}

// ─── Print locations (apparel add-ons with a print area) ───────────────────

/** A group of print-area options (a tee's front size, back print, sleeve…). */
export const isLocationGroup = (g: AddonGroup) => g.options.some((o) => !!o.area);

/**
 * Print-location groups first (shown as their own "Print Locations" section),
 * then the rest (neck label, packaging…), each keeping its index into `groups`.
 */
export function splitLocationGroups(groups: AddonGroup[]): { locations: { group: AddonGroup; index: number }[]; extras: { group: AddonGroup; index: number }[] } {
  const all = groups.map((group, index) => ({ group, index }));
  return { locations: all.filter((x) => isLocationGroup(x.group)), extras: all.filter((x) => !isLocationGroup(x.group)) };
}

/** The chosen print areas (None left out), e.g. for the summary and the artwork slots. */
export function chosenPrintAreas(chosen: PriceAddon[]): { addon: PriceAddon; area: NonNullable<PriceAddon["area"]> }[] {
  return chosen.flatMap((a) => (a.area && a.key !== NONE_KEY ? [{ addon: a, area: a.area }] : []));
}

/** "Front 14×16 in, Left sleeve 3.5×3.5 in": the chosen print locations in a few words. */
export function printLocationsText(chosen: PriceAddon[], labelOf: (area: NonNullable<PriceAddon["area"]>) => string): string {
  return chosenPrintAreas(chosen).map(({ area }) => `${labelOf(area)} ${area.w}×${area.h} in`).join(", ");
}

// ─── Print zones (where each location sits on the shirt) ───────────────────
//
// Full prints (edge to edge) carry spot "full-front" / "full-back" on their
// area ({ location: "front" | "back", w: 22, h: 30, spot }); the online
// designer uses the same spot ids.

export type PrintArea = NonNullable<PriceAddon["area"]>;

export const FULL_SPOTS = { "full-front": "front", "full-back": "back" } as const;
export type FullSpot = keyof typeof FULL_SPOTS;
export type ZoneView = "front" | "back";
export type ZoneSide = ZoneView | "sleeve" | "neck";

const fullSide = (a: Pick<PrintArea, "spot"> | null | undefined): ZoneView | null =>
  a?.spot && Object.prototype.hasOwnProperty.call(FULL_SPOTS, a.spot) ? FULL_SPOTS[a.spot as FullSpot] : null;

/** An edge-to-edge print (full front / full back)? */
export const isFullPrint = (a: Pick<PrintArea, "spot"> | null | undefined) => fullSide(a) !== null;

/** Which part of the shirt a print area is on: front, back, a sleeve or the inside neck label (null: not a tee location). */
export function zoneSide(a: PrintArea): ZoneSide | null {
  const full = fullSide(a);
  if (full) return full;
  return isTeeLocation(a.location) ? TEE_LOCATIONS[a.location].view : null;
}

/** The side a location group prints on (its options' print areas), or null for other groups. */
export function groupSide(g: AddonGroup): ZoneSide | null {
  const a = g.options.find((o) => o.area && !isFullPrint(o.area))?.area ?? g.options.find((o) => o.area)?.area;
  return a ? zoneSide(a) : null;
}

/** "Full front", "Left chest", "Back top": a print area's name. */
export function zoneLabel(a: PrintArea): string {
  const full = fullSide(a);
  if (full) return full === "front" ? "Full front" : "Full back";
  return teeAreaLabel(a);
}

const inch = (n: number) => `${Number(n.toFixed(2))}″`;
/** "Up to 12″ × 4″". */
export const zoneSizeText = (a: Pick<PrintArea, "w" | "h">) => `Up to ${inch(a.w)} × ${inch(a.h)}`;

/** An option label without its size ("Oversize (up to 14" × 16")" → "Oversize"; "Full color, up to 3.5" × 3.5"" → "Full color"). */
export function zoneOptionName(label: string): string {
  const out = label.replace(/\s*\((?:up to[^)]*|edge to edge)\)/i, "").replace(/,?\s*\bup to\b.*$/i, "").trim();
  return out || label;
}

/** A rectangle on the tee photo, in photo px (APPAREL_PHOTO_FRAMES.tee: 1200 × 1373). */
export type ZoneRect = { x: number; y: number; w: number; h: number };

const TEE = APPAREL_PHOTO_FRAMES.tee;
/**
 * The shirt body on the tee photo (and the drawn tee, traced from it), under
 * the collar to the hem. A full print covers it; anything past the shirt's edge
 * is trimmed.
 */
export const TEE_BODY_BOX: Record<ZoneView, ZoneRect> = {
  front: { x: 262, y: 200, w: 672, h: 1130 },
  back: { x: 262, y: 90, w: 672, h: 1240 },
};
/** The inside neck label, seen through the front collar. */
const NECK_LABEL_CENTER = { x: 598, y: 130 };
const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Where a print area sits on the tee photo, in photo px. `front` is the chosen
 * front print (front zone 2 sits under it).
 */
export function zoneRect(a: PrintArea, front: PrintArea | null = null): ZoneRect {
  const full = fullSide(a);
  if (full) return { ...TEE_BODY_BOX[full] };
  const w = a.w * TEE.ppi, h = a.h * TEE.ppi;
  let c = NECK_LABEL_CENTER;
  if (a.location !== "neck") {
    const d = teeLocationCenter(a, front && !isFullPrint(front) ? front : null);
    c = { x: TEE.cx + d.x * TEE.ppi, y: TEE.cy + d.y * TEE.ppi };
  }
  return { x: r1(c.x - w / 2), y: r1(c.y - h / 2), w: r1(w), h: r1(h) };
}

/** A print location drawn on the shirt: on the front view (front, sleeves, neck label) or the back view. */
export type PrintZone = { key: string; label: string; side: ZoneSide; view: ZoneView; rect: ZoneRect; size: { w: number; h: number }; full: boolean };

/** The zone for one add-on (null without a tee print area). */
export function printZone(addon: Pick<PriceAddon, "key" | "area">, front: PrintArea | null = null): PrintZone | null {
  const a = addon.area;
  if (!a || addon.key === NONE_KEY) return null;
  const side = zoneSide(a);
  if (!side) return null;
  return { key: addon.key, label: zoneLabel(a), side, view: side === "back" ? "back" : "front", rect: zoneRect(a, front), size: { w: a.w, h: a.h }, full: isFullPrint(a) };
}

/** The chosen front print area (the front size, a chest logo or full front). */
export const frontPrintArea = (chosen: PriceAddon[]): PrintArea | null =>
  chosen.find((a) => a.key !== NONE_KEY && a.area?.location === "front")?.area ?? null;

/** Every chosen print location as a zone on the shirt, in the order chosen. */
export function printZones(chosen: PriceAddon[]): PrintZone[] {
  const front = frontPrintArea(chosen);
  return chosen.flatMap((a) => printZone(a, front) ?? []);
}

// ─── Zone conflicts (a full print covers the other zones on its side) ──────

const noneOption = (g: AddonGroup): PriceAddon | null =>
  g.options.find((o) => o.key === NONE_KEY) ?? g.options.find((o) => isNoneLabel(o.label)) ?? null;

/**
 * Groups that can't be printed with the current choice, by group index, with a
 * short reason: a full front covers front bottom and front zone 2, a full back
 * covers back top and back bottom. (The front / back size groups are one choice
 * each, so picking a full print already replaces the standard sizes and chest
 * logos.) Sleeves and the neck label are never covered.
 */
export function zoneConflicts(groups: AddonGroup[], chosen: PriceAddon[]): Map<number, string> {
  const out = new Map<number, string>();
  chosen.forEach((a, i) => {
    const side = fullSide(a.key === NONE_KEY ? null : a.area);
    if (!side) return;
    groups.forEach((g, j) => {
      if (j !== i && !out.has(j) && groupSide(g) === side && noneOption(g)) out.set(j, `Covered by your full ${side} print`);
    });
  });
  return out;
}

/** The chosen add-ons with covered groups set to None (so they are neither shown nor charged). */
export function resolveZoneConflicts(groups: AddonGroup[], chosen: PriceAddon[]): PriceAddon[] {
  const blocked = zoneConflicts(groups, chosen);
  return chosen.map((a, i) => (blocked.has(i) ? noneOption(groups[i]) ?? a : a));
}

/**
 * Choose an option of a group. Choosing a full print deselects the zones it
 * covers; `removed` names those groups (to tell the customer).
 */
export function pickAddon(
  groups: AddonGroup[],
  sel: Record<string, string>,
  group: string,
  key: string,
  known?: Map<string, PriceAddon>,
): { sel: Record<string, string>; removed: string[] } {
  const next = { ...sel, [group]: key };
  const chosen = selectedAddons(groups, next, known);
  const removed: string[] = [];
  zoneConflicts(groups, chosen).forEach((_, i) => {
    const g = groups[i];
    const none = noneOption(g);
    if (!none) return;
    if (chosen[i].key !== none.key) removed.push(g.group);
    next[g.group] = none.key;
  });
  return { sel: next, removed };
}

/**
 * Print method (color spec) of this garment that offers a full print, when the
 * chosen one doesn't (full prints are DTF only): the page offers to switch.
 */
export function fullPrintMethod(lines: RetailLine[], stock: string | null, current: string | null): string | null {
  const offers = (l: RetailLine) => l.addons.some((a) => !a.hidden && isFullPrint(a.area));
  if (lines.some((l) => l.colorspec === current && (!stock || l.stock === stock) && offers(l))) return null;
  return lines.find((l) => (!stock || l.stock === stock) && offers(l))?.colorspec ?? null;
}

/** "+$84.00 ea", "+$3.65/sq ft", "+$5.00"; "" for free options. */
export function addonPriceLabel(a: Pick<PriceAddon, "price" | "unit">): string {
  if (!a.price) return "";
  const unit = a.unit === "sq_ft" ? "/sq ft" : a.unit === "lin_ft" ? "/ft" : a.unit === "each" ? " ea" : "";
  return `+${formatMoney(a.price)}${unit}`;
}

// ─── Turnaround ────────────────────────────────────────────────────────────

/** Turnarounds offered at this quantity and piece size (max_qty / max_sq_ft respected). */
export function turnaroundOptions(line: RetailLine | undefined, qty: number, sqFt: number | null = null): PriceTurnaround[] {
  return (line?.turnaround ?? []).filter((t) => (!t.max_qty || qty <= t.max_qty) && (!t.max_sq_ft || sqFt === null || sqFt <= t.max_sq_ft));
}

/** The chosen turnaround, or the first one without a surcharge. */
export function pickTurnaround(options: PriceTurnaround[], key: string | null): PriceTurnaround | null {
  return options.find((t) => t.key === key) ?? options.find((t) => !t.surcharge_pct) ?? options[0] ?? null;
}

/** Business days from a turnaround label ("Same Business Day" → 0, "Next Business Day" → 1, "4 Business Days" → 4). */
export function businessDays(label: string | null | undefined, fallback = 4): number {
  if (!label) return fallback;
  if (/same/i.test(label)) return 0;
  if (/next/i.test(label)) return 1;
  const m = label.match(/(\d+)/);
  return m ? Number(m[1]) : fallback;
}

export function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from);
  let left = days;
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) left--;
  }
  return d;
}

// ─── Quantity table ────────────────────────────────────────────────────────

export type QtyRow = { qty: number; unit: number; total: number; current: boolean };

/**
 * Rows for the Qty / Price per unit / Total table: the current quantity plus the
 * quantity-tier breakpoints (or the run sizes), each quoted with the same config.
 * Quantities that can't be priced are left out.
 */
export function quantityRows(matrix: RetailMatrix, config: PriceConfig, lines: RetailLine[], limit = 6): QtyRow[] {
  const breaks = matrix.method === "run_size" ? runSizes(lines) : uniq(lines.map((l) => l.qty_from)).filter((q) => q > 0);
  const qtys = uniq([config.qty, ...breaks]).sort((a, b) => a - b);
  // Keep the current row and the breakpoints nearest to it.
  const around = qtys.length > limit
    ? (() => {
        const i = qtys.indexOf(config.qty);
        const start = Math.max(0, Math.min(i - Math.floor(limit / 2), qtys.length - limit));
        return qtys.slice(start, start + limit);
      })()
    : qtys;
  const rows: QtyRow[] = [];
  for (const qty of around) {
    const q = quoteProductPrice(matrix, { ...config, qty });
    if (q.ok && q.total > 0) rows.push({ qty, unit: q.unit, total: q.total, current: qty === config.qty });
  }
  return rows;
}

/** Price per unit shown to the customer: total ÷ quantity, to the cent. */
export const pricePerUnit = (total: number, qty: number) => (qty > 0 ? Math.round((total / qty) * 100) / 100 : 0);

// ─── Sides & artwork ───────────────────────────────────────────────────────

export type ArtworkSide = "front" | "back";

/**
 * Printed on both sides? "4/4 …", "1/1", "4/1" (any back ink), or text like
 * "Double-Sided" / "Both sides". "4/0", "1/0" and "Single-Sided" are one side.
 */
export function isDoubleSided(spec: string | null | undefined): boolean {
  if (!spec) return false;
  const m = spec.trim().match(/^(\d+)\s*\/\s*(\d+)/);
  if (m) return Number(m[2]) > 0;
  return /double|both sides|two[- ]sided|2[- ]sided/i.test(spec);
}

export const artworkSides = (spec: string | null | undefined): ArtworkSide[] => (isDoubleSided(spec) ? ["front", "back"] : ["front"]);

// ─── Apparel (category "custom-merch") ─────────────────────────────────────

export type SpecLabels = { size: string; stock: string; colorspec: string; options: string };

const SIGN_LABELS: SpecLabels = { size: "Size", stock: "Stock", colorspec: "Color Spec", options: "Finishing Options" };

export const isApparel = (category: string | null | undefined) => category === "custom-merch";

/**
 * Field names for the spec pickers. Apparel price lines reuse the same columns
 * as signs (size → stock → color spec), but a shirt's "stock" is the garment
 * and its "color spec" is the print method; a hat's are the style and decoration.
 */
export function specLabels(category: string | null | undefined, name = ""): SpecLabels {
  if (!isApparel(category)) return SIGN_LABELS;
  const hat = /\b(hats?|caps?|beanies?)\b/i.test(name);
  return { size: "Size", stock: hat ? "Hat Style" : "Garment", colorspec: hat ? "Decoration" : "Print Method", options: "Extras" };
}

// ─── Print methods (tees): full color vs screen print by color count ───────

export type PrintMethodKind = "dtf" | "dtg" | "screen" | "vinyl" | "other";
export type PrintMethodInfo = { kind: PrintMethodKind; colors: number | null; name: string; blurb: string };

/** What a print method (a tee line's color spec) is, in plain words. */
export function printMethodInfo(colorspec: string | null | undefined): PrintMethodInfo {
  const cs = String(colorspec ?? "");
  if (/screen/i.test(cs)) {
    const n = Number(cs.match(/(\d+)\s*-?\s*colou?r/i)?.[1]) || null;
    return { kind: "screen", colors: n, name: n ? `Screen print, ${n} ${n === 1 ? "color" : "colors"}` : "Screen print", blurb: "Solid spot colors. Lowest price at 24+ pieces." };
  }
  if (/\bdtf\b|direct[- ]to[- ]film/i.test(cs)) return { kind: "dtf", colors: null, name: "Full color (DTF)", blurb: "Any colors, gradients and photos. Great for small runs." };
  if (/\bdtg\b|direct[- ]to[- ]garment/i.test(cs)) return { kind: "dtg", colors: null, name: "Full color (DTG)", blurb: "Any colors, printed into the fabric. Softest on cotton." };
  if (/vinyl|\bhtv\b/i.test(cs)) return { kind: "vinyl", colors: 1, name: "1-color vinyl", blurb: "One solid color: names, numbers, simple text. No minimum." };
  return { kind: "other", colors: null, name: cs, blurb: "" };
}

/** The fewest pieces a print method takes (its first quantity tier) for this garment. */
export function methodMinimum(lines: RetailLine[], stock: string | null, colorspec: string): number {
  const own = lines.filter((l) => l.colorspec === colorspec && (!stock || l.stock === stock));
  return own.length ? Math.max(1, Math.min(...own.map((l) => l.qty_from || 1))) : 1;
}

export type MethodChoice = {
  colorspec: string;
  info: PrintMethodInfo;
  /** Minimum pieces. */
  min: number;
  /** Price per piece (front print, no extras) at this quantity, or at the minimum when below it. */
  unit: number | null;
  /** The quantity reaches the minimum. */
  available: boolean;
  /** Per piece saved against the cheapest full color method (negative: costs more); null for full color itself. */
  saving: number | null;
};

/**
 * The print methods for the chosen garment, each priced per piece at this
 * quantity with the same size split, so the savings of fewer colors show.
 */
export function methodChoices(matrix: RetailMatrix, config: PriceConfig, colorspecs: string[], qty: number): MethodChoice[] {
  const stock = config.stock ?? null;
  const unitAt = (cs: string, q: number) => {
    const r = quoteProductPrice(matrix, { ...config, colorspec: cs, qty: q, size_qty: null, addons: [], turnaround: null });
    return r.ok ? r.unit : null;
  };
  const isFull = (cs: string) => ["dtf", "dtg"].includes(printMethodInfo(cs).kind);
  return colorspecs.map((cs) => {
    const info = printMethodInfo(cs);
    const min = methodMinimum(matrix.lines, stock, cs);
    const q = Math.max(qty, min);
    const unit = unitAt(cs, q);
    // Compared with full color at the same quantity (below a minimum: at the minimum).
    const refs = isFull(cs) ? [] : colorspecs.filter(isFull).map((f) => unitAt(f, q)).filter((u): u is number => u !== null);
    const saving = refs.length && unit !== null ? Math.round((Math.min(...refs) - unit) * 100) / 100 : null;
    return { colorspec: cs, info, min, unit, available: qty >= min, saving };
  });
}

/** Size quantities raised to a minimum total: the missing pieces go on the size with the most (M when none). */
export function topUpSizes(sizeQty: Record<string, number>, min: number, fallbackSize = "M"): Record<string, number> {
  const total = Object.values(sizeQty).reduce((a, n) => a + (n > 0 ? n : 0), 0);
  if (total >= min) return sizeQty;
  const most = Object.entries(sizeQty).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallbackSize;
  return { ...sizeQty, [most]: (sizeQty[most] ?? 0) + (min - total) };
}

/** Apparel with a paid back print/decoration chosen needs back artwork too. */
export function wantsBackArtwork(category: string | null | undefined, chosen: Pick<PriceAddon, "key" | "group" | "label" | "price">[]): boolean {
  return isApparel(category) && chosen.some((a) => a.key !== NONE_KEY && !!a.price && /\bback\b/i.test(`${a.group} ${a.label}`));
}

/** "4/0 (4 color front)" → "4/0"; "4/0 with White Mask" → "4/0 + white". */
export const colorspecShort = (cs: string) => cs.split(" (")[0].replace(/ with White Mask.*$/i, " + white");

/** "4/0 (4 color front)" → "Front only (4/0)". */
export function colorspecLabel(cs: string): string {
  if (!/^\d+\s*\/\s*\d+/.test(cs)) return cs;
  const sides = isDoubleSided(cs) ? "Both sides" : "Front only";
  const white = /white mask|white ink/i.test(cs) ? " + white ink" : "";
  return `${sides}${white} (${colorspecShort(cs)})`;
}

/** "24\" x 81\" (8 ft) · Black Sleeve" → { w: 24, h: 81 }; "3.5 x 2" → { w: 3.5, h: 2 }. */
export function parseSizeInches(label: string | null | undefined): { w: number; h: number } | null {
  if (!label) return null;
  const m = label.match(/(\d+(?:\.\d+)?)\s*(?:"|″|''|in\.?|inch(?:es)?)?\s*[x×X]\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  return w > 0 && h > 0 ? { w, h } : null;
}

/** Apparel kind, same rule as the designer's genApparelKind (public/designer.html). */
export function apparelKind(category: string | null | undefined, name: string | null | undefined): "hat" | "garment" | null {
  if (!isApparel(category)) return null;
  const n = String(name ?? "");
  if (/bottle|tumbler|mug/i.test(n)) return null;
  return /\b(hats?|caps?|beanies?)\b/i.test(n) ? "hat" : "garment";
}

export type PrintAreaSurface = { key: string; label?: string; width: number; height: number };

/** Apparel back print areas in inches; matches APPAREL_AREAS in the designer. */
const APPAREL_BACK: Record<"hat" | "garment", { w: number; h: number }> = { garment: { w: 12, h: 14 }, hat: { w: 4, h: 1.75 } };

/** Designer surfaces (products.designer_surfaces), keeping only well-formed inch rectangles. */
export function readPrintAreas(raw: unknown): PrintAreaSurface[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((s) => {
    const o = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
    const width = Number(o.width);
    const height = Number(o.height);
    if (typeof o.key !== "string" || !(width > 0) || !(height > 0) || (o.unit && o.unit !== "in")) return [];
    return [{ key: o.key, label: typeof o.label === "string" ? o.label : undefined, width, height }];
  });
}

/** Bleed / safe margins from products.designer_constraints; null when not set. */
export function readPrintConstraints(raw: unknown): { bleed: number; safe: number } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const bleed = Number(o.bleed_in);
  const safe = Number(o.safe_in);
  return Number.isFinite(bleed) && bleed >= 0 && Number.isFinite(safe) && safe >= 0 ? { bleed, safe } : null;
}

/**
 * The print area for one artwork side, in inches: the product's own designer
 * surface for that side, else (apparel back) the standard back area, else null.
 */
export function printArea(areas: PrintAreaSurface[], side: ArtworkSide, kind: "hat" | "garment" | null): { w: number; h: number } | null {
  const own = areas.find((a) => a.key === side);
  if (own) return { w: own.width, h: own.height };
  if (side === "back" && kind) return APPAREL_BACK[kind];
  return null;
}

/**
 * Print guides in inches: bleed outside the cut line and the text-safe margin
 * inside it. Large format (any side over 24") uses 0.5" bleed and a 1" safe
 * margin; smaller print uses the standard 1/8" and 1/8".
 */
export function printGuides(w: number, h: number): { bleed: number; safe: number } {
  return Math.max(w, h) > 24 ? { bleed: 0.5, safe: 1 } : { bleed: 0.125, safe: 0.125 };
}

const PREVIEW_EXT = /\.(png|jpe?g|gif|webp)$/i;
const PREVIEW_MIME = /^image\/(png|jpe?g|gif|webp)$/i;
export const ARTWORK_ACCEPT = ".pdf,.ai,.eps,.png,.jpg,.jpeg,.tif,.tiff";
const ARTWORK_EXT = /\.(pdf|ai|eps|png|jpe?g|tiff?)$/i;

/** Can the browser draw this file? (PNG/JPG yes; PDF, AI, EPS, TIF show the file name.) */
export const isPreviewable = (f: { name: string; type?: string }) => PREVIEW_MIME.test(f.type ?? "") || PREVIEW_EXT.test(f.name);
export const isAcceptedArtwork = (name: string) => ARTWORK_EXT.test(name);

// ─── Shipping (mirrors checkout: no carrier rates are computed anywhere) ───

/** "Free economy shipping on orders $75+" — the threshold the shop advertises. */
export const FREE_SHIPPING_MIN = 75;

export type ShippingChoice = {
  /** checkout's shipping_method values. */
  value: "pickup" | "local_delivery" | "ship" | "install";
  label: string;
  description: string;
  /** null: not charged online — our team quotes it after the order. */
  price: number | null;
  priceLabel: string;
};

export function shippingChoices(subtotal: number): ShippingChoice[] {
  const freeShip = subtotal >= FREE_SHIPPING_MIN;
  return [
    { value: "pickup", label: "Store pickup", description: "Chandler, AZ — we'll email when it's ready", price: 0, priceLabel: "Free" },
    {
      value: "ship",
      label: "Shipping",
      description: freeShip ? "Free economy shipping (6–8 business days, continental US)" : `Free on orders over ${formatMoney(FREE_SHIPPING_MIN)}; otherwise quoted after your order`,
      price: freeShip ? 0 : null,
      priceLabel: freeShip ? "Free" : "Quoted",
    },
    { value: "local_delivery", label: "Local delivery", description: "Delivered to your address in the Phoenix area", price: null, priceLabel: "Quoted" },
    { value: "install", label: "Installation", description: "We deliver and install it for you", price: null, priceLabel: "Quoted" },
  ];
}

// ─── Cart line ─────────────────────────────────────────────────────────────

/** Short stable hash for cart line ids. */
export function shortHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * Same options → same cart line, whatever the quantity (the cart steps it),
 * except runs and packs, whose quantity is part of what's being bought. A
 * different project or different artwork is always a separate line.
 */
export function cartLineId(productId: string, config: PriceConfig, summary: string, lockQty: boolean, extra: unknown = null): string {
  const keyed = lockQty ? config : { ...config, qty: undefined };
  return `${productId}:${shortHash(JSON.stringify({ config: keyed, summary, extra }))}`;
}

/**
 * The online designer, opened on this selection: public/designer.html reads
 * ?config (a PriceConfig) and starts on the same size, material, sides, color,
 * quantity and options. sides=2 stays for the older built-in designers.
 * colors: the ink colors a screen print / vinyl allows (1–4), for the
 * designer's color-count check; left off for full color.
 */
export function designerLink(slug: string, config: PriceConfig | null, doubleSided = false, colors: number | null = null): string {
  const params = new URLSearchParams({ product: slug });
  if (doubleSided) params.set("sides", "2");
  if (colors && colors > 0) params.set("colors", String(colors));
  if (config) {
    const keep = Object.fromEntries(
      Object.entries(config).filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)),
    );
    if (Object.keys(keep).length) params.set("config", JSON.stringify(keep));
  }
  return `/designer.html?${params.toString()}`;
}

/**
 * The Vision Art Chart builder (public/vision-art-chart.html), opened on this
 * selection, in its own params (lib/products/vision-art-chart.ts):
 * ?size=24x36&substrate=paper&frame=black&qty=2.
 */
export function visionChartLink(config: PriceConfig | null): string {
  const params = new URLSearchParams();
  const size = findSize(config?.size || (config?.width && config?.height ? `${config.width}x${config.height}` : null));
  if (size) params.set("size", size.key);
  const substrate = SUBSTRATES.find((s) => s.stock === config?.stock);
  if (substrate) params.set("substrate", substrate.key);
  if (size || substrate) params.set("frame", FRAMES.find((f) => f.addonKey && config?.addons?.includes(f.addonKey))?.key ?? "none");
  if (config?.qty) params.set("qty", String(config.qty));
  const q = params.toString();
  return `/vision-art-chart.html${q ? `?${q}` : ""}`;
}

/**
 * The product page opened from the builder (/shop/vision-art-chart?size=18x24&substrate=paper&frame=none&qty=1):
 * the size label, material stock, Frame add-on choice (NONE_KEY for no frame)
 * and quantity to start on; null when the URL names none of them.
 */
export function visionChartPrefill(params: { get(name: string): string | null }): {
  sel: { size?: string; stock?: string };
  addonSel: Record<string, string>;
  qty: number | null;
} | null {
  const s = selectionFromParams(params);
  if (!s.size && !s.substrate && !s.frame && !s.qty) return null;
  const sel: { size?: string; stock?: string } = {};
  const size = findSize(s.size);
  if (size) sel.size = size.label;
  const sub = findSubstrate(s.substrate);
  if (sub) sel.stock = sub.stock;
  const addonSel: Record<string, string> = {};
  if (s.frame === "none") addonSel[FRAME_GROUP] = NONE_KEY;
  else if (s.frame) {
    const key = FRAMES.find((f) => f.key === s.frame)?.addonKey;
    if (key) addonSel[FRAME_GROUP] = key;
  }
  return { sel, addonSel, qty: s.qty ?? null };
}

// ─── Steps ─────────────────────────────────────────────────────────────────

export type StepId = "options" | "locations" | "delivery" | "artwork";

/**
 * The configurator's steps. Products with print locations (tees) get their own
 * "Print locations & extras" step, and their turnaround moves to the delivery
 * step; every other product keeps options → delivery → artwork.
 */
export function configuratorSteps(hasLocations: boolean): StepId[] {
  return hasLocations ? ["options", "locations", "delivery", "artwork"] : ["options", "delivery", "artwork"];
}

/** A step to resume on (a restored draft), or the first step when this flow doesn't have it. */
export function resumeStep(steps: StepId[], id: string | null | undefined): StepId {
  return steps.find((s) => s === id) ?? steps[0];
}
