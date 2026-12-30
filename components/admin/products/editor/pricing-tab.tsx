"use client";

import { useMemo, useState } from "react";
import { History, Plus, Trash2 } from "lucide-react";

import { fmtDateTime, human, SelectField, usd } from "@/components/admin/pipeline/pipeline-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { quoteProductPrice, retailFromCost, type VendorPriceRow } from "@/lib/pricing/product-price";
import { ROUNDING_RULE_LABELS, ROUNDING_RULES, type RoundingRule } from "@/lib/pricing/types";
import { cn } from "@/lib/utils";

import { addPriceLine, removePriceLine, updatePriceLine, type PriceHistoryRow, type PriceLineFields } from "./api";
import { Field, NumberInput, Section, Select, StructuredRows, TextInput } from "./fields";
import { blankTier, parseNum, type TierRow } from "./model";
import { describeVendorRow, lineCost, lineRetail, lineUnit, livePricing, marginPct, markupToMargin, saleState, type LivePricing } from "./pricing";
import { MarkupPresetPicker } from "@/components/admin/products/markup-presets";

import type { TabProps } from "./types";

const METHODS = [
  { value: "flat", label: "Flat price", hint: "One price per piece, set by hand." },
  { value: "sq_in", label: "By area (sq in)", hint: "Vendor rate per square inch × width × height." },
  { value: "fixed", label: "Fixed sizes", hint: "Vendor price per piece for each listed size." },
  { value: "run_size", label: "Run sizes", hint: "Vendor price for packs (e.g. 250, 500, 1000 cards)." },
];
const VENDORS = [
  { value: "in_house", label: "In-house" },
  { value: "4over", label: "4over" },
  { value: "b2sign", label: "B2Sign" },
];

const pct = (n: number | null) => (n === null || !Number.isFinite(n) ? "—" : `${n.toFixed(1)}%`);
const money = (n: number | null) => (n === null || !Number.isFinite(n) ? "—" : `$${n.toFixed(2)}`);

function MarginText({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  const tone = value < 20 ? "text-destructive" : value < 35 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300";
  return <span className={cn("tabular-nums", tone)}>{pct(value)}</span>;
}

/** Saves in-house price lines; null when the product isn't saved yet. */
type LineEditor = { productId: string; markupPct: number; onRows: (rows: VendorPriceRow[]) => void };

const isInHouse = (row: VendorPriceRow) => row.vendor === "in_house";
/** Retail typed by staff → stored cost, using the markup on the form. */
const costFromRetail = (retail: number, markupPct: number) => Math.round((retail / (1 + markupPct / 100)) * 10000) / 10000;

/** Text cell that saves on Enter or blur; Escape puts the old value back. */
function InlineInput({ value, onSave, label, prefix, className, placeholder }: { value: string; onSave: (v: string) => Promise<void>; label: string; prefix?: string; className?: string; placeholder?: string }) {
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setDraft(value);
  }
  const commit = async () => {
    if (draft.trim() === value.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(draft.trim());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
      setDraft(value);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className={cn("relative", className)}>
      {prefix && <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground">{prefix}</span>}
      <Input
        aria-label={label}
        value={draft}
        placeholder={placeholder}
        disabled={saving}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setDraft(value);
        }}
        className={cn("h-7 text-xs tabular-nums", prefix && "pl-5", error && "border-destructive")}
        title={error ?? undefined}
      />
    </div>
  );
}

/** Add a size (fixed-size products priced in-house). */
function AddSize({ editor, rows }: { editor: LineEditor; rows: VendorPriceRow[] }) {
  const [size, setSize] = useState("");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const template = rows.find(isInHouse);
  const add = async () => {
    const retail = price.trim() ? Number(price) : null;
    if (!size.trim()) return setError("Enter a size, e.g. 18\" x 24\".");
    if (retail !== null && (!Number.isFinite(retail) || retail < 0)) return setError("Enter a price, or leave it empty to price it later.");
    setBusy(true);
    setError(null);
    try {
      const result = await addPriceLine(editor.productId, {
        fixed_size_label: size.trim(),
        price_each: retail === null ? null : costFromRetail(retail, editor.markupPct),
        copy_from: template?.id ?? null,
      });
      editor.onRows(result.vendor_prices);
      setSize("");
      setPrice("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add the size.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs">
          <span className="text-muted-foreground">New size</span>
          <Input value={size} onChange={(e) => setSize(e.target.value)} placeholder={'18" x 24"'} className="h-8 w-40 text-xs" />
        </label>
        <label className="grid gap-1 text-xs">
          <span className="text-muted-foreground">Retail price (optional)</span>
          <Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="Set later" className="h-8 w-32 text-xs" />
        </label>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={add}><Plus className="h-3.5 w-3.5" /> Add size</Button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function VendorTable({ rows, live, editor }: { rows: VendorPriceRow[]; live: LivePricing; editor: LineEditor | null }) {
  const [stock, setStock] = useState("");
  const [color, setColor] = useState("");
  const [all, setAll] = useState(false);
  const stocks = useMemo(() => [...new Set(rows.map((r) => r.stock).filter(Boolean))] as string[], [rows]);
  const colors = useMemo(() => [...new Set(rows.map((r) => r.colorspec).filter(Boolean))] as string[], [rows]);
  const retailById = useMemo(() => new Map(live.retail.lines.map((l) => [l.id, l])), [live.retail]);
  const filtered = rows.filter((r) => (!stock || r.stock === stock) && (!color || r.colorspec === color));
  const shown = all ? filtered : filtered.slice(0, 40);
  const editable = !!editor && rows.some(isInHouse);

  const save = async (row: VendorPriceRow, changes: PriceLineFields) => {
    if (!editor) return;
    const result = await updatePriceLine(editor.productId, row.id, changes);
    editor.onRows(result.vendor_prices);
  };
  const remove = async (row: VendorPriceRow) => {
    if (!editor) return;
    if (!window.confirm(`Remove the ${describeVendorRow(row).size} line? Customers won't be able to order it.`)) return;
    try {
      const result = await removePriceLine(editor.productId, row.id);
      editor.onRows(result.vendor_prices);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Couldn't remove the line.");
    }
  };
  const saveRetail = async (row: VendorPriceRow, value: string) => {
    if (!editor) return;
    if (!value) return save(row, { price_each: null });
    const retail = Number(value.replace(/[$,]/g, ""));
    if (!Number.isFinite(retail) || retail < 0) throw new Error("Enter a price, or clear it to stop selling this line online.");
    return save(row, { price_each: costFromRetail(retail, editor.markupPct) });
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {stocks.length > 1 && (
          <SelectField aria-label="Filter by stock" value={stock} onChange={(e) => setStock(e.target.value)} className="h-8 w-auto text-xs">
            <option value="">All stocks</option>
            {stocks.map((s) => <option key={s} value={s}>{s}</option>)}
          </SelectField>
        )}
        {colors.length > 1 && (
          <SelectField aria-label="Filter by color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-auto text-xs">
            <option value="">All color specs</option>
            {colors.map((s) => <option key={s} value={s}>{s}</option>)}
          </SelectField>
        )}
        <span className="text-xs text-muted-foreground">
          {filtered.length} line{filtered.length === 1 ? "" : "s"} · {editable ? "in-house: edit a size or retail price, then press Enter" : "read-only, from the vendor import"}
        </span>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[640px] text-xs">
          <caption className="sr-only">Vendor cost lines with computed retail price and margin</caption>
          <thead className="bg-muted/50 text-left text-[10px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th scope="col" className="px-2 py-1.5 font-medium">Stock</th>
              <th scope="col" className="px-2 py-1.5 font-medium">Color</th>
              <th scope="col" className="px-2 py-1.5 font-medium">Size / range</th>
              <th scope="col" className="px-2 py-1.5 font-medium">Qty</th>
              <th scope="col" className="px-2 py-1.5 text-right font-medium">Cost</th>
              <th scope="col" className="px-2 py-1.5 text-right font-medium">Retail</th>
              <th scope="col" className="px-2 py-1.5 text-right font-medium">Margin</th>
              {editable && <th scope="col" className="w-8 px-2 py-1.5"><span className="sr-only">Remove</span></th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => {
              const { size, qty } = describeVendorRow(row);
              const cost = lineCost(row);
              const retail = lineRetail(retailById.get(row.id));
              const own = editable && isInHouse(row);
              const fixed = row.pricing_method === "fixed";
              return (
                <tr key={row.id} className="border-t">
                  <td className="px-2 py-1.5">{row.stock || "—"}</td>
                  <td className="px-2 py-1.5">{row.colorspec || "—"}</td>
                  <td className="px-2 py-1.5">
                    {own && fixed ? (
                      <InlineInput label="Size" value={row.fixed_size_label ?? ""} className="w-32" onSave={async (v) => { if (!v) throw new Error("A size can't be empty."); await save(row, { fixed_size_label: v }); }} />
                    ) : size}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums">{qty}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{money(cost)}<span className="text-muted-foreground">{lineUnit(row.pricing_method)}</span></td>
                  <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                    {own && fixed ? (
                      <InlineInput label="Retail price" prefix="$" placeholder="Not priced" value={retail === null || !cost ? "" : retail.toFixed(2)} className="ml-auto w-24" onSave={(v) => saveRetail(row, v)} />
                    ) : money(retail)}
                  </td>
                  <td className="px-2 py-1.5 text-right"><MarginText value={marginPct(retail, cost)} /></td>
                  {editable && (
                    <td className="px-2 py-1.5 text-right">
                      {own && (
                        <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label={`Remove ${size}`} onClick={() => remove(row)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {filtered.length > shown.length && (
        <Button type="button" size="xs" variant="ghost" onClick={() => setAll(true)}>Show all {filtered.length} lines</Button>
      )}
      {editable && live.retail.method === "fixed" && editor && <AddSize editor={editor} rows={rows} />}
    </div>
  );
}

function Calculator({ form, live }: { form: TabProps["form"]; live: LivePricing }) {
  const m = live.retail;
  const [qty, setQty] = useState("1");
  const [width, setWidth] = useState("24");
  const [height, setHeight] = useState("36");
  const [stock, setStock] = useState("");
  const [colorspec, setColorspec] = useState("");
  const [size, setSize] = useState("");
  const [turnaround, setTurnaround] = useState("");
  const [addons, setAddons] = useState<string[]>([]);

  const runSizes = useMemo(() => [...new Set(m.lines.map((l) => l.run_qty).filter((q): q is number => q !== null))].sort((a, b) => a - b), [m]);
  const base = {
    qty: Number(qty) || 0,
    width: parseNum(width),
    height: parseNum(height),
    stock: stock || m.stocks[0] || null,
    colorspec: colorspec || m.colorspecs[0] || null,
    size: size || m.sizes[0] || null,
  };
  const probe = quoteProductPrice(m, base);
  const line = probe.ok ? m.lines.find((l) => l.id === probe.breakdown.line_id) : undefined;
  const config = { ...base, turnaround: line?.turnaround.some((t) => t.key === turnaround) ? turnaround : null, addons: addons.filter((a) => line?.addons.some((x) => x.key === a)) };
  const retail = quoteProductPrice(m, config);
  const flat = m.method === "flat" || !m.lines.length;
  const costTotal = flat
    ? (parseNum(form.base_cost) ?? 0) * (Number(qty) || 0)
    : (() => {
        const q = quoteProductPrice(live.cost, config);
        return q.ok ? q.total : null;
      })();

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {m.method === "run_size" && runSizes.length ? (
          <Field label="Run size">
            <SelectField value={qty} onChange={(e) => setQty(e.target.value)}>
              {!runSizes.includes(Number(qty)) && <option value={qty}>{qty}</option>}
              {runSizes.map((q) => <option key={q} value={q}>{q}</option>)}
            </SelectField>
          </Field>
        ) : (
          <Field label="Quantity"><Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        )}
        {m.method === "sq_in" && (
          <>
            <Field label="Width (in)"><Input inputMode="decimal" value={width} onChange={(e) => setWidth(e.target.value)} /></Field>
            <Field label="Height (in)"><Input inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} /></Field>
          </>
        )}
        {!flat && m.stocks.length > 0 && (
          <Field label="Stock">
            <SelectField value={stock || m.stocks[0]} onChange={(e) => setStock(e.target.value)}>
              {m.stocks.map((s) => <option key={s} value={s}>{s}</option>)}
            </SelectField>
          </Field>
        )}
        {!flat && m.colorspecs.length > 0 && (
          <Field label="Color">
            <SelectField value={colorspec || m.colorspecs[0]} onChange={(e) => setColorspec(e.target.value)}>
              {m.colorspecs.map((s) => <option key={s} value={s}>{s}</option>)}
            </SelectField>
          </Field>
        )}
        {!flat && m.method !== "sq_in" && m.sizes.length > 0 && (
          <Field label="Size">
            <SelectField value={size || m.sizes[0]} onChange={(e) => setSize(e.target.value)}>
              {m.sizes.map((s) => <option key={s} value={s}>{s}</option>)}
            </SelectField>
          </Field>
        )}
        {line && line.turnaround.length > 0 && (
          <Field label="Turnaround">
            <SelectField value={config.turnaround ?? ""} onChange={(e) => setTurnaround(e.target.value)}>
              <option value="">Standard</option>
              {line.turnaround.map((t) => <option key={t.key} value={t.key}>{t.label} (+{t.surcharge_pct}%)</option>)}
            </SelectField>
          </Field>
        )}
      </div>
      {line && line.addons.length > 0 && (
        <fieldset className="flex flex-wrap gap-x-4 gap-y-1.5">
          <legend className="mb-1 text-xs font-medium text-muted-foreground">Add-ons</legend>
          {line.addons.map((a) => (
            <label key={a.key} className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={addons.includes(a.key)} onChange={(e) => setAddons((list) => (e.target.checked ? [...list, a.key] : list.filter((k) => k !== a.key)))} />
              {a.group}: {a.label} <span className="text-muted-foreground">({usd(a.price)} {a.unit === "sq_ft" ? "/sq ft" : a.unit === "lin_ft" ? "/linear ft" : a.unit === "order" ? "/order" : "ea"})</span>
            </label>
          ))}
        </fieldset>
      )}
      <div role="status" aria-live="polite" className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-4">
        {retail.ok ? (
          <>
            <div><div className="text-[10px] uppercase tracking-wide text-muted-foreground">Customer pays</div><div className="text-lg font-semibold tabular-nums">{money(retail.total)}</div><div className="text-[11px] text-muted-foreground">{money(retail.unit)} each{retail.breakdown.discount ? ` · sale −${money(retail.breakdown.discount)}` : ""}</div></div>
            <div><div className="text-[10px] uppercase tracking-wide text-muted-foreground">Our cost</div><div className="text-lg font-semibold tabular-nums">{money(costTotal)}</div></div>
            <div><div className="text-[10px] uppercase tracking-wide text-muted-foreground">Profit</div><div className="text-lg font-semibold tabular-nums">{costTotal === null ? "—" : money(retail.total - costTotal)}</div></div>
            <div><div className="text-[10px] uppercase tracking-wide text-muted-foreground">Margin</div><div className="text-lg font-semibold"><MarginText value={marginPct(retail.total, costTotal)} /></div></div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground sm:col-span-4">{retail.error}</p>
        )}
      </div>
    </div>
  );
}

function HistoryList({ rows }: { rows: PriceHistoryRow[] }) {
  if (!rows.length) return <p className="text-xs text-muted-foreground">No price changes recorded yet.</p>;
  const show = (v: unknown, key: string) => (v === null || v === undefined ? "—" : key.endsWith("_at") ? fmtDateTime(String(v)) : typeof v === "number" && /price|cost/.test(key) ? usd(v) : String(v));
  return (
    <ol className="space-y-2">
      {rows.map((h) => (
        <li key={h.id} className="rounded-lg border p-2.5 text-xs">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="text-[10px]">{human(h.source)}</Badge>
            <span className="text-muted-foreground">{fmtDateTime(h.created_at)}</span>
          </div>
          <ul className="space-y-0.5">
            {Object.keys({ ...h.old_values, ...h.new_values }).map((key) => (
              <li key={key}>
                <span className="text-muted-foreground">{human(key)}:</span> {show(h.old_values?.[key], key)} → <span className="font-medium">{show(h.new_values?.[key], key)}</span>
              </li>
            ))}
          </ul>
          {h.note && <p className="mt-1 text-muted-foreground">{h.note}</p>}
        </li>
      ))}
    </ol>
  );
}

export function PricingTab({ form, set, openTab, vendorPrices, history, onVendorPrices }: TabProps & { vendorPrices: VendorPriceRow[]; history: PriceHistoryRow[]; onVendorPrices?: (rows: VendorPriceRow[]) => void }) {
  const live = useMemo(() => livePricing(form, vendorPrices), [form, vendorPrices]);
  const markup = parseNum(form.markup_pct);
  const editor: LineEditor | null = form.id && onVendorPrices ? { productId: form.id, markupPct: markup ?? 0, onRows: onVendorPrices } : null;
  const inHouse = form.vendor === "in_house";
  const sale = saleState(live.product);
  const cost = parseNum(form.base_cost);
  const price = parseNum(form.base_price);
  const suggested = cost !== null && cost > 0 && markup !== null ? retailFromCost(cost, markup, form.rounding_rule) : null;
  const flat = form.pricing_method === "flat";

  return (
    <div className="space-y-4">
      <Section title="How it's priced">
        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Pricing method" value={form.pricing_method} onChange={(v) => set("pricing_method", v as typeof form.pricing_method)} options={METHODS} hint={METHODS.find((m) => m.value === form.pricing_method)?.hint} />
          <NumberInput label="Markup on cost" value={form.markup_pct} onChange={(v) => set("markup_pct", v)} suffix="%" hint={markup !== null ? `≈ ${markupToMargin(markup).toFixed(1)}% margin before rounding` : undefined} error={markup !== null && (markup < 0 || markup > 500) ? "0–500%" : null} />
          <Select label="Rounding" value={form.rounding_rule} onChange={(v) => set("rounding_rule", v as RoundingRule)} options={ROUNDING_RULES.map((r) => ({ value: r, label: ROUNDING_RULE_LABELS[r] }))} />
        </div>
        <MarkupPresetPicker
          markupPct={form.markup_pct}
          roundingRule={form.rounding_rule}
          onSelect={(p) => {
            set("markup_pct", String(p.markup_pct));
            set("rounding_rule", p.rounding_rule as RoundingRule);
          }}
        />
        {flat && vendorPrices.length > 0 && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-xs">This product has {vendorPrices.length} vendor price lines, but it's priced flat, so they're ignored. Choose the method that matches them to use the vendor costs.</p>
        )}
      </Section>

      {flat ? (
        <Section title="Price" description="The price per piece before any sale or quantity discount.">
          <div className="grid gap-4 sm:grid-cols-3">
            <NumberInput label="Price" prefix="$" value={form.base_price} onChange={(v) => set("base_price", v)} />
            <NumberInput label="Our cost" prefix="$" value={form.base_cost} onChange={(v) => set("base_cost", v)} hint="Never shown to customers." />
            <div className="rounded-lg border bg-muted/30 p-3 text-xs">
              <div className="text-muted-foreground">Margin</div>
              <div className="text-lg font-semibold"><MarginText value={marginPct(price, cost)} /></div>
              {suggested !== null && suggested !== price && (
                <Button type="button" size="xs" variant="outline" className="mt-1" onClick={() => set("base_price", suggested.toFixed(2))}>
                  Use {usd(suggested)} ({form.markup_pct}% markup)
                </Button>
              )}
            </div>
          </div>
        </Section>
      ) : (
        <Section
          title={inHouse ? "Price lines" : "Vendor costs"}
          description={inHouse
            ? "Your prices for each size and quantity. Retail is what the customer pays; cost is retail ÷ (1 + markup), so changing the markup later moves every retail price."
            : "Wholesale cost lines from the vendor import. Retail and margin update as you change the markup and rounding."}
        >
          {vendorPrices.length ? (
            <VendorTable rows={vendorPrices} live={live} editor={inHouse ? editor : null} />
          ) : inHouse && editor && form.pricing_method === "fixed" ? (
            <div className="space-y-3">
              <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">No sizes yet. Add the first one below.</p>
              <AddSize editor={editor} rows={vendorPrices} />
            </div>
          ) : (
            <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
              {inHouse && form.pricing_method === "fixed" ? "Save the product first, then add sizes here." : "No vendor price lines yet. Import them from the vendor price list."}
            </p>
          )}
        </Section>
      )}

      <Section title="Price calculator" description="Try a configuration to see what the customer pays and what we keep.">
        <Calculator form={form} live={live} />
      </Section>

      <Section
        title="Sale"
        action={<Badge variant="outline" className={cn(sale.tone === "live" && "border-emerald-500/40 text-emerald-700 dark:text-emerald-300", sale.tone === "scheduled" && "border-sky-500/40 text-sky-700 dark:text-sky-300", sale.tone === "ended" && "text-muted-foreground")}>{sale.label}</Badge>}
      >
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Sale type">
          {([["none", "No sale"], ["pct", "Percent off"], ["price", "Sale price"]] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={form.sale_mode === value}
              onClick={() => set("sale_mode", value)}
              className={cn("h-8 rounded-md px-3 text-sm font-medium", form.sale_mode === value ? "bg-primary text-primary-foreground" : "border bg-background text-muted-foreground hover:text-foreground")}
            >
              {label}
            </button>
          ))}
        </div>
        {form.sale_mode !== "none" && (
          <div className="grid gap-4 sm:grid-cols-3">
            {form.sale_mode === "pct" ? (
              <NumberInput label="Percent off" suffix="%" value={form.sale_pct} onChange={(v) => set("sale_pct", v)} hint="Applies to the whole order total." />
            ) : (
              <NumberInput label="Sale price (each)" prefix="$" value={form.sale_price} onChange={(v) => set("sale_price", v)} hint={flat ? "Replaces the price while the sale runs." : "Only flat products use a sale price; use percent off for vendor-priced products."} />
            )}
            <Field label="Starts"><DatePicker value={form.sale_starts_at} onChange={(v) => set("sale_starts_at", v)} placeholder="Right away" /></Field>
            <Field label="Ends"><DatePicker value={form.sale_ends_at} onChange={(v) => set("sale_ends_at", v)} placeholder="No end date" /></Field>
          </div>
        )}
      </Section>

      <Section title="Quantity discounts" description="Unit price at each quantity break (flat products).">
        <StructuredRows<TierRow>
          field={form.quantity_tiers}
          onChange={(v) => set("quantity_tiers", v)}
          onOpenAdvanced={() => openTab("advanced")}
          columns={[
            { key: "quantity", label: "From quantity", kind: "number", className: "sm:col-span-6" },
            { key: "price", label: "Unit price", kind: "number", prefix: "$", className: "sm:col-span-6" },
          ]}
          blank={blankTier}
          addLabel="Add a quantity break"
          empty="No quantity breaks."
          itemName="Quantity break"
        />
      </Section>

      <Section title="Vendor">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Vendor" value={form.vendor} onChange={(v) => set("vendor", v)} options={VENDORS} />
          <TextInput label="Vendor SKU" value={form.vendor_sku} onChange={(v) => set("vendor_sku", v)} />
          <TextInput label="Vendor product page" value={form.vendor_product_url} onChange={(v) => set("vendor_product_url", v)} type="url" placeholder="https://" />
          <TextInput label="Coupon code" value={form.coupon_code} onChange={(v) => set("coupon_code", v)} hint="Optional code tied to this product." />
        </div>
      </Section>

      <Section title="Price history" action={<History className="h-4 w-4 text-muted-foreground" aria-hidden />}>
        <HistoryList rows={history} />
      </Section>
    </div>
  );
}
