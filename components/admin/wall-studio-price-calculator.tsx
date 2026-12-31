"use client";

import { useEffect, useMemo, useState } from "react";
import { Calculator, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WS_CATEGORY_LABEL, type WsCategory } from "@/lib/wall-studio/types";
import {
  EMPTY_PRICE_CALC,
  ROUND_STEPS,
  calcPricePerSqft,
  marginAt,
  parsePriceCalc,
  type PriceCalcInputs,
} from "@/lib/wall-studio/price-calculator";

export type CalcDesign = {
  id: string;
  name: string;
  category: WsCategory;
  price_per_sqft: number | string;
  active: boolean;
};

// Cost inputs stay in this browser only: ws_pricing_rules is publicly readable.
const STORAGE_KEY = "ws-price-calculator-v1";
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const EXAMPLE_WALLS = [25, 100, 190];

type Field = { key: keyof PriceCalcInputs; label: string; unit: string; hint?: string };

const GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: "Materials (per sq ft)",
    fields: [
      { key: "media", label: "Print media", unit: "$", hint: "Vinyl, fabric or paper" },
      { key: "laminate", label: "Laminate", unit: "$" },
      { key: "ink", label: "Ink", unit: "$" },
      { key: "otherMaterials", label: "Other materials", unit: "$", hint: "Adhesive, tape, packaging" },
      { key: "wastePct", label: "Waste & reprints", unit: "%" },
    ],
  },
  {
    title: "Production",
    fields: [
      { key: "laborPerHour", label: "Labor rate", unit: "$/hr", hint: "Print, laminate, trim, panel" },
      { key: "sqftPerHour", label: "Sq ft per labor hour", unit: "sq ft" },
    ],
  },
  {
    title: "Other costs",
    fields: [
      { key: "designPerSqft", label: "Design / art license", unit: "$/sq ft" },
      { key: "shippingPerSqft", label: "Shipping & handling", unit: "$/sq ft" },
      { key: "overheadPct", label: "Overhead", unit: "%", hint: "Rent, equipment, software" },
    ],
  },
  {
    title: "Pricing",
    fields: [{ key: "marginPct", label: "Target profit margin", unit: "%", hint: "Share of the price you keep" }],
  },
];

function toText(input: PriceCalcInputs): Record<keyof PriceCalcInputs, string> {
  return Object.fromEntries(Object.entries(input).map(([k, v]) => [k, String(v)])) as Record<keyof PriceCalcInputs, string>;
}

export function WallStudioPriceCalculator({
  designs,
  onApply,
}: {
  designs: CalcDesign[];
  onApply: (rows: CalcDesign[], price: number) => Promise<{ text: string; error?: boolean }>;
}) {
  const [text, setText] = useState(() => toText(EMPTY_PRICE_CALC));
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) setText(toText(parsePriceCalc(JSON.parse(saved))));
    } catch {
      /* ignore bad saved data */
    }
    setLoaded(true);
  }, []);

  const inputs = useMemo(() => parsePriceCalc(text), [text]);
  const result = useMemo(() => calcPricePerSqft(inputs), [inputs]);

  useEffect(() => {
    if (loaded) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs));
  }, [inputs, loaded]);

  // Default selection: every wall wrap design, once designs arrive.
  useEffect(() => {
    if (designs.length && !selected.size) setSelected(new Set(designs.filter((d) => d.category === "wall_wrap").map((d) => d.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designs]);

  const chosen = designs.filter((d) => selected.has(d.id));
  const hasCost = result.cost > 0;

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function apply() {
    if (!chosen.length || !hasCost) return;
    const ok = window.confirm(`Set ${money.format(result.price)}/sq ft on ${chosen.length} design${chosen.length === 1 ? "" : "s"}? Customers see the new price right away.`);
    if (!ok) return;
    setApplying(true);
    try {
      setMessage(await onApply(chosen, result.price));
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : "Could not update prices.", error: true });
    } finally {
      setApplying(false);
    }
  }

  const rows: [string, number][] = [
    ["Materials", result.materials],
    [`Waste (${inputs.wastePct}%)`, result.waste],
    ["Production labor", result.labor],
    ["Design / art license", result.design],
    ["Shipping & handling", result.shipping],
    [`Overhead (${inputs.overheadPct}%)`, result.overhead],
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base"><Calculator className="h-4 w-4" />Price per sq ft calculator</CardTitle>
              <CardDescription>
                Enter what one square foot costs to make, then the margin you want. Installation is quoted separately under Installation pricing.
                Your numbers are saved in this browser only.
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={() => setText(toText(EMPTY_PRICE_CALC))}>
              <RotateCcw className="h-4 w-4" />Reset
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {GROUPS.map((g) => (
            <div key={g.title}>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</div>
              <div className="grid gap-3 sm:grid-cols-3">
                {g.fields.map((f) => (
                  <label key={f.key} className="block">
                    <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{f.label} ({f.unit})</span>
                    <Input
                      value={text[f.key]}
                      onChange={(e) => setText((p) => ({ ...p, [f.key]: e.target.value }))}
                      inputMode="decimal"
                      aria-label={`${f.label} (${f.unit})`}
                    />
                    {f.hint && <span className="mt-1 block text-[11px] text-muted-foreground">{f.hint}</span>}
                  </label>
                ))}
                {g.title === "Pricing" && (
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Round price up to</span>
                    <Select value={String(inputs.roundTo)} onValueChange={(v) => setText((p) => ({ ...p, roundTo: v }))}>
                      <SelectTrigger aria-label="Round price up to"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {ROUND_STEPS.map((s) => (
                          <SelectItem key={s} value={String(s)}>{s === 0 ? "No rounding" : `Next ${money.format(s)}`}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Suggested price</CardDescription>
            <div className="text-3xl font-semibold tabular-nums" aria-live="polite">
              {hasCost ? `${money.format(result.price)}` : "—"}<span className="text-base font-normal text-muted-foreground"> / sq ft</span>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <table className="w-full tabular-nums">
              <tbody>
                {rows.map(([label, v]) => (
                  <tr key={label} className="text-muted-foreground">
                    <td className="py-0.5">{label}</td>
                    <td className="py-0.5 text-right">{money.format(v)}</td>
                  </tr>
                ))}
                <tr className="border-t font-medium">
                  <td className="pt-1.5">Cost per sq ft</td>
                  <td className="pt-1.5 text-right">{money.format(result.cost)}</td>
                </tr>
                <tr className="font-medium">
                  <td className="py-0.5">Profit per sq ft</td>
                  <td className="py-0.5 text-right">{money.format(result.profit)}</td>
                </tr>
                <tr className="text-muted-foreground">
                  <td className="py-0.5">Margin / markup</td>
                  <td className="py-0.5 text-right">{hasCost ? `${result.marginPct}% / ${result.markupPct}%` : "—"}</td>
                </tr>
              </tbody>
            </table>
            {hasCost && (
              <div>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Customer pays (print only)</div>
                <ul className="space-y-0.5 tabular-nums">
                  {EXAMPLE_WALLS.map((sq) => (
                    <li key={sq} className="flex justify-between">
                      <span className="text-muted-foreground">{sq} sq ft{sq === 25 ? " (minimum)" : ""}</span>
                      <span>{money.format(result.price * sq)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Apply to designs</CardTitle>
            <CardDescription>Margin shown is at each design&apos;s current price.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <ul className="max-h-72 space-y-1 overflow-y-auto pr-1">
              {designs.map((d) => {
                const current = Number(d.price_per_sqft);
                return (
                  <li key={d.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 hover:bg-secondary/50">
                      <input type="checkbox" checked={selected.has(d.id)} onChange={() => toggle(d.id)} className="h-4 w-4" />
                      <span className="min-w-0 flex-1 truncate">
                        {d.name}
                        <span className="text-xs text-muted-foreground"> · {WS_CATEGORY_LABEL[d.category]}{d.active ? "" : " · inactive"}</span>
                      </span>
                      <span className="text-right tabular-nums">
                        {money.format(current)}
                        {hasCost && (
                          <span className={`block text-[11px] ${current < result.cost ? "text-destructive" : "text-muted-foreground"}`}>
                            {marginAt(current, result.cost)}% margin
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <Button className="w-full" onClick={apply} disabled={applying || !chosen.length || !hasCost}>
              {applying ? "Updating…" : hasCost ? `Set ${money.format(result.price)}/sq ft on ${chosen.length} design${chosen.length === 1 ? "" : "s"}` : "Enter costs to set a price"}
            </Button>
            {message && <p className={`text-xs ${message.error ? "text-destructive" : "text-muted-foreground"}`}>{message.text}</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
