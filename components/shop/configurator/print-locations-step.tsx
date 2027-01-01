"use client";

import { useState, type ReactNode } from "react";
import { Check, Maximize2, Sparkles } from "lucide-react";

import type { PriceAddon } from "@/lib/pricing/product-price";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

import {
  addonPriceLabel,
  groupSide,
  NONE_KEY,
  printZone,
  zoneOptionName,
  zoneSizeText,
  type AddonGroup,
  type PrintArea,
  type PrintZone,
  type ZoneSide,
} from "./options";
import { TeeZoneMap, TeeZoneViews, ZoneLegend, type NumberedZone } from "./print-zones";
import { Field, StepSection } from "./step-shell";

type Indexed = { group: AddonGroup; index: number };

const SECTIONS: { side: ZoneSide | "extras"; title: string; hint?: string }[] = [
  { side: "front", title: "Front" },
  { side: "sleeve", title: "Sleeves" },
  { side: "back", title: "Back" },
  { side: "extras", title: "Extras" },
];

const cardBase = "flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-colors focus-within:ring-2 focus-within:ring-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const cardOn = "border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900 dark:border-zinc-100 dark:bg-zinc-900 dark:ring-zinc-100";
const cardOff = "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700 dark:hover:border-zinc-500";
const cardDisabled = "cursor-not-allowed border-dashed border-zinc-200 opacity-60 dark:border-zinc-700";
const triggerCls = "h-11 rounded-xl bg-background text-left [&>span]:truncate";

const FULL_NOTE = (side: "front" | "back") => `Covers the whole ${side}; anything past the shirt's edge is trimmed.`;

/**
 * Step "Print locations & extras" (tees): a drawn front and back of the shirt
 * with every chosen location on it, and the locations as cards grouped Front /
 * Sleeves / Back, each with its own small shirt glyph, max print size and price.
 * Hovering or focusing a card previews its zone in amber.
 */
export function PrintLocationsStep({
  chosen, locationGroups, extraGroups, conflicts, zones, preview, frontArea, onPick, note,
  color, colorName, long, extrasTitle, onHover, fullMethod,
}: {
  /** Chosen option per group (covered groups already set to None). */
  chosen: PriceAddon[];
  locationGroups: Indexed[];
  extraGroups: Indexed[];
  /** Covered groups by index, with the reason. */
  conflicts: Map<number, string>;
  zones: NumberedZone[];
  /** The zone being previewed (hovered / focused option), amber on the map. */
  preview: PrintZone | null;
  frontArea: PrintArea | null;
  onPick: (group: string, key: string) => void;
  /** "Removed Front bottom: …" after a full print deselected zones. */
  note: string;
  color: string | null;
  colorName: string | null;
  long: boolean;
  extrasTitle: string;
  onHover: (key: string | null) => void;
  /** A print method that offers full front / back when this one doesn't: { name, onSwitch }. */
  fullMethod: { name: string; onSwitch: () => void } | null;
}) {
  const [bigOpen, setBigOpen] = useState(false);

  // One note per side (the chosen full print and its hover preview are the same spot).
  const fullZones = [...zones, ...(preview ? [preview] : [])].filter((z, i, all) => z.full && all.findIndex((y) => y.full && y.view === z.view) === i);
  const hoverHandlers = (key: string, disabled = false) => disabled ? {} : {
    onMouseEnter: () => onHover(key), onMouseLeave: () => onHover(null),
    onFocus: () => onHover(key), onBlur: () => onHover(null),
  };

  const glyph = (o: PriceAddon | null) => {
    const z = o ? printZone(o, frontArea) : null;
    return (
      <span className="h-11 w-10 shrink-0" aria-hidden>
        <TeeZoneMap mini view={z?.view ?? "front"} zones={z ? [z] : []} color={color} long={long} label="" />
      </span>
    );
  };
  const price = (o: PriceAddon) => <span className="shrink-0 text-xs font-medium tabular-nums">{addonPriceLabel(o) || "Included"}</span>;
  const details = (o: PriceAddon, title: ReactNode, reason?: string) => (
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-semibold leading-tight">{title}</span>
      {o.area && <span className="block text-xs text-muted-foreground">{zoneSizeText(o.area)}</span>}
      {reason && <span className="mt-0.5 block text-[11px] font-medium text-amber-700 dark:text-amber-400">{reason}</span>}
    </span>
  );

  /** A location with one option (Front Bottom, a sleeve…): a checkbox card. */
  const toggleCard = ({ group: g, index: i }: Indexed) => {
    const o = g.options.find((x) => x.key !== NONE_KEY && !/^(none|no)\b/i.test(x.label))!;
    const none = g.options.find((x) => x !== o)!;
    const on = chosen[i]?.key === o.key;
    const reason = conflicts.get(i);
    const sub = zoneOptionName(o.label);
    return (
      <label key={g.group} {...hoverHandlers(o.key, !!reason)}
        data-testid={`zone-option-${o.key}`}
        className={cn(cardBase, reason ? cardDisabled : cn("cursor-pointer", on ? cardOn : cardOff))}>
        {glyph(o)}
        {details(o, <>{g.group}{sub && sub.toLowerCase() !== g.group.toLowerCase() ? <span className="font-normal text-muted-foreground"> · {sub}</span> : null}</>, reason)}
        {price(o)}
        <Checkbox checked={on} disabled={!!reason} onCheckedChange={(v) => onPick(g.group, v === true ? o.key : none.key)} aria-label={`${g.group}${reason ? ` (${reason})` : ""}`} />
      </label>
    );
  };

  /** A location with several sizes (Front Print, Back Print): radio cards. */
  const radioGroup = ({ group: g, index: i }: Indexed) => {
    const reason = conflicts.get(i);
    return (
      <div key={g.group}>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground">{g.group}</div>
        <div role="radiogroup" aria-label={g.group} className="grid gap-2 sm:grid-cols-2">
          {g.options.map((o) => {
            const on = chosen[i]?.key === o.key;
            const isNone = o.key === NONE_KEY || /^(none|no)\b/i.test(o.label);
            return (
              <button key={o.key} type="button" role="radio" aria-checked={on} disabled={!!reason}
                data-testid={`zone-option-${o.key}`}
                onClick={() => onPick(g.group, o.key)} {...hoverHandlers(o.key, !!reason || isNone)}
                className={cn(cardBase, reason ? cardDisabled : on ? cardOn : cardOff)}>
                {glyph(isNone ? null : o)}
                {details(o, isNone ? `No ${g.group.toLowerCase()}` : zoneOptionName(o.label))}
                {isNone ? null : price(o)}
                {on && <Check className="h-4 w-4 shrink-0" aria-hidden />}
              </button>
            );
          })}
        </div>
        {reason && <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">{reason}</p>}
      </div>
    );
  };

  const locationCard = (x: Indexed) => {
    const real = x.group.options.filter((o) => o.key !== NONE_KEY && !/^(none|no)\b/i.test(o.label));
    return real.length === 1 && real.length < x.group.options.length ? toggleCard(x) : radioGroup(x);
  };

  const sideOf = (x: Indexed): ZoneSide | "extras" => {
    const s = groupSide(x.group);
    return s === "front" || s === "back" || s === "sleeve" ? s : "extras";
  };

  const mapBlock = (big: boolean) => (
    <>
      <TeeZoneViews zones={zones} preview={preview} color={color} long={long} size={big ? "lg" : "sm"} />
      <div className="mt-2 space-y-1">
        <ZoneLegend zones={zones} />
        {preview && (
          <p className="text-xs" style={{ color: "#b45309" }}>
            <span className="font-semibold">Preview:</span> {preview.label}, {zoneSizeText(preview.size).toLowerCase()}
          </p>
        )}
        {fullZones.map((z) => <p key={`full-${z.key}`} className="text-xs text-muted-foreground">{z.label}: {FULL_NOTE(z.view)}</p>)}
      </div>
    </>
  );

  return (
    <>
      {/* The shirt: sticky under the site header on phones, so it stays in view while choosing. */}
      <div className="sticky top-[65px] z-10 -mx-5 border-b border-zinc-200 bg-card/95 px-5 pb-2 pt-3 backdrop-blur dark:border-zinc-800 sm:-mx-7 sm:px-7 lg:static lg:mx-0 lg:rounded-xl lg:border lg:bg-zinc-50/60 lg:p-4 lg:backdrop-blur-none dark:lg:bg-zinc-900/40"
        data-testid="print-zone-map">
        {mapBlock(false)}
        <div className="mt-1 flex items-center justify-between gap-2">
          {colorName && <span className="text-[11px] text-muted-foreground">Shown on {colorName}. Sizes are the most we print; your design can be smaller.</span>}
          <button type="button" onClick={() => setBigOpen(true)} className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden">
            <Maximize2 className="h-3.5 w-3.5" aria-hidden />View print zones
          </button>
        </div>
        <p aria-live="polite" className={cn("text-xs font-medium text-amber-700 dark:text-amber-400", note ? "mt-1" : "sr-only")}>{note}</p>
      </div>

      {SECTIONS.map(({ side, title }) => {
        const locs = locationGroups.filter((x) => sideOf(x) === side);
        const extras = side === "extras" ? extraGroups : [];
        if (!locs.length && !extras.length) return null;
        return (
          <StepSection key={side} title={side === "extras" ? extrasTitle : title} hint={side === "front" ? "Priced per piece" : undefined}>
            <div className="space-y-3">
              {locs.map(locationCard)}
              {side === "front" && fullMethod && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-zinc-300 p-3 text-xs dark:border-zinc-700">
                  <span className="flex items-center gap-2"><Sparkles className="h-4 w-4 shrink-0" aria-hidden />Want it edge to edge? Full front and full back print with {fullMethod.name}.</span>
                  <button type="button" onClick={fullMethod.onSwitch} className="rounded-full border border-zinc-300 px-3 py-1 font-semibold hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-zinc-700 dark:hover:bg-zinc-800">
                    Switch to {fullMethod.name}
                  </button>
                </div>
              )}
              {extras.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {extras.map(({ group: g, index: i }) => (
                    <Field key={`${g.group}-${i}`} label={g.group}>
                      <Select value={chosen[i].key} onValueChange={(v) => onPick(g.group, v)}>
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
              )}
            </div>
          </StepSection>
        );
      })}

      <Sheet open={bigOpen} onOpenChange={setBigOpen}>
        <SheetContent className="inset-x-0 bottom-0 top-auto h-auto max-h-[90vh] overflow-y-auto rounded-t-2xl border-l-0 border-t sm:max-w-none">
          <SheetHeader>
            <SheetTitle>Your print zones</SheetTitle>
            <SheetDescription>Each dashed box is the most we print in that spot.</SheetDescription>
          </SheetHeader>
          <div className="mt-4">{mapBlock(true)}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}
