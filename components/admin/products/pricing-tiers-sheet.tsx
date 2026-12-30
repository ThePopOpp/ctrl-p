"use client";

// PricingTiersSheet: list and edit the pricing tiers that MarkupPresetPicker
// offers. Editing a tier changes the preset only; products keep the markup
// they already have. Saving needs Owner/Admin (the API enforces it).

import { useMemo, useState } from "react";
import { Loader2, Plus, Save } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { MARKUP_PRESETS_URL, useMarkupPresets } from "@/components/admin/products/markup-presets";
import { apiRequest, errorMessage } from "@/lib/pipeline/client";
import { retailFromCost } from "@/lib/pricing/product-price";
import { ROUNDING_RULES, ROUNDING_RULE_LABELS, type RoundingRule } from "@/lib/pricing/types";
import { marginFromMarkupPct, type MarkupPreset } from "@/lib/products/markup-presets";
import { cn } from "@/lib/utils";

type Draft = { name: string; markup_pct: string; min_margin_pct: string; rounding_rule: RoundingRule; is_active: boolean };

const SAMPLE_COST = 10;

const toDraft = (p: MarkupPreset): Draft => ({
  name: p.name,
  markup_pct: String(p.markup_pct),
  min_margin_pct: p.min_margin_pct === null ? "" : String(p.min_margin_pct),
  rounding_rule: p.rounding_rule,
  is_active: p.is_active,
});

const changed = (p: MarkupPreset, d: Draft) =>
  d.name !== p.name ||
  Number(d.markup_pct) !== p.markup_pct ||
  (d.min_margin_pct === "" ? null : Number(d.min_margin_pct)) !== p.min_margin_pct ||
  d.rounding_rule !== p.rounding_rule ||
  d.is_active !== p.is_active;

export function PricingTiersSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { presets, setPresets, loading, error: loadError } = useMarkupPresets({ all: true, enabled: open });
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newTier, setNewTier] = useState<Draft>({ name: "", markup_pct: "75", min_margin_pct: "", rounding_rule: "charm_99", is_active: true });

  const rows = useMemo(() => presets.map((p) => ({ preset: p, draft: drafts[p.id] ?? toDraft(p) })), [presets, drafts]);

  const edit = (id: string, base: Draft, patch: Partial<Draft>) => setDrafts((cur) => ({ ...cur, [id]: { ...base, ...patch } }));

  const payload = (d: Draft) => ({
    name: d.name,
    markup_pct: d.markup_pct,
    min_margin_pct: d.min_margin_pct === "" ? null : d.min_margin_pct,
    rounding_rule: d.rounding_rule,
    is_active: d.is_active,
  });

  const save = async (preset: MarkupPreset, draft: Draft) => {
    setSavingId(preset.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ preset: MarkupPreset }>(MARKUP_PRESETS_URL, { method: "PATCH", body: { id: preset.id, ...payload(draft) } });
      setPresets((cur) => cur.map((p) => (p.id === preset.id ? res.preset : p)));
      setDrafts((cur) => {
        const next = { ...cur };
        delete next[preset.id];
        return next;
      });
      setNotice(`Saved ${res.preset.code}. Products already using ${preset.markup_pct}% keep their markup until you apply the preset again.`);
    } catch (e) {
      setError(errorMessage(e, "Couldn't save the tier."));
    } finally {
      setSavingId(null);
    }
  };

  const create = async () => {
    setSavingId("new");
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ preset: MarkupPreset }>(MARKUP_PRESETS_URL, { method: "POST", body: payload(newTier) });
      setPresets((cur) => [...cur, res.preset]);
      setAdding(false);
      setNewTier({ name: "", markup_pct: "75", min_margin_pct: "", rounding_rule: "charm_99", is_active: true });
      setNotice(`Added ${res.preset.code}.`);
    } catch (e) {
      setError(errorMessage(e, "Couldn't add the tier."));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Pricing tiers</SheetTitle>
          <SheetDescription>
            Markup presets offered on every product. A/B/C are category tiers; M1–M3 are the margin bands. Changing a tier doesn&apos;t reprice existing products.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-3">
          {(error || loadError) && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error ?? loadError}</p>}
          {notice && <p className="rounded-md bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400">{notice}</p>}

          {loading ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading tiers…
            </p>
          ) : (
            <div className="divide-y rounded-lg border">
              {rows.map(({ preset, draft }) => {
                const dirty = changed(preset, draft);
                return (
                  <TierRow
                    key={preset.id}
                    code={preset.code}
                    isDefault={preset.is_default}
                    draft={draft}
                    onChange={(patch) => edit(preset.id, draft, patch)}
                    action={
                      <Button type="button" size="sm" variant={dirty ? "default" : "outline"} disabled={!dirty || savingId !== null} onClick={() => save(preset, draft)}>
                        {savingId === preset.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                        Save
                      </Button>
                    }
                  />
                );
              })}
              {adding && (
                <TierRow
                  code="New"
                  draft={newTier}
                  onChange={(patch) => setNewTier((cur) => ({ ...cur, ...patch }))}
                  action={
                    <div className="flex gap-1">
                      <Button type="button" size="sm" disabled={!newTier.name.trim() || savingId !== null} onClick={create}>
                        {savingId === "new" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                        Add
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
                        Cancel
                      </Button>
                    </div>
                  }
                />
              )}
            </div>
          )}

          {!adding && !loading && (
            <Button type="button" size="sm" variant="outline" onClick={() => setAdding(true)}>
              <Plus className="h-3.5 w-3.5" /> Add tier
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function TierRow({
  code,
  isDefault,
  draft,
  onChange,
  action,
}: {
  code: string;
  isDefault?: boolean;
  draft: Draft;
  onChange: (patch: Partial<Draft>) => void;
  action: React.ReactNode;
}) {
  const markup = Number(draft.markup_pct);
  const valid = draft.markup_pct !== "" && Number.isFinite(markup) && markup >= 0;
  const margin = valid ? marginFromMarkupPct(markup) : null;
  const floor = draft.min_margin_pct === "" ? null : Number(draft.min_margin_pct);
  const sample = valid ? retailFromCost(SAMPLE_COST, markup, draft.rounding_rule) : null;

  return (
    <div className={cn("grid gap-3 px-4 py-3 sm:grid-cols-[4.5rem_1fr_6rem_6rem_10rem_auto] sm:items-end", !draft.is_active && "opacity-60")}>
      <div className="space-y-1">
        <div className="text-xs font-semibold">{code}</div>
        <div className="flex flex-wrap gap-1">
          {isDefault && <Badge variant="secondary" className="text-[10px]">Default</Badge>}
          <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <input type="checkbox" checked={draft.is_active} onChange={(e) => onChange({ is_active: e.target.checked })} className="h-3 w-3" />
            Active
          </label>
        </div>
      </div>
      <Field label="Name">
        <Input value={draft.name} onChange={(e) => onChange({ name: e.target.value })} className="h-8" />
      </Field>
      <Field label="Markup %" hint={margin !== null ? `≈${margin}% margin` : "0 or more"}>
        <Input inputMode="decimal" value={draft.markup_pct} onChange={(e) => onChange({ markup_pct: e.target.value })} className={cn("h-8 tabular-nums", !valid && "border-destructive")} />
      </Field>
      <Field label="Floor %" hint={floor !== null && margin !== null && margin < floor ? "Below floor" : "Margin floor"}>
        <Input inputMode="decimal" value={draft.min_margin_pct} onChange={(e) => onChange({ min_margin_pct: e.target.value })} className="h-8 tabular-nums" placeholder="—" />
      </Field>
      <Field label="Rounding" hint={sample !== null ? `$${SAMPLE_COST} cost → $${sample.toFixed(2)}` : undefined}>
        <Select value={draft.rounding_rule} onValueChange={(v) => onChange({ rounding_rule: v as RoundingRule })}>
          <SelectTrigger className="h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROUNDING_RULES.map((rule) => (
              <SelectItem key={rule} value={rule}>
                {ROUNDING_RULE_LABELS[rule]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <div className="flex sm:justify-end">{action}</div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}
