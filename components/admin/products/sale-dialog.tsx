"use client";

import { useEffect, useState } from "react";
import { CircleAlert, Loader2, Percent } from "lucide-react";

import { usd } from "@/components/admin/pipeline/pipeline-ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { AdminProduct } from "@/lib/products/admin-types";
import { errorMessage } from "@/lib/pipeline/client";

// Start a %-off sale on the ticked products, now or in a window. Dates are
// picked in the shop's local time and sent as ISO.

export type SaleInput = { pct: number; starts_at: string | null; ends_at: string | null };

const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

export function SaleDialog({
  open,
  onOpenChange,
  products,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: AdminProduct[];
  onApply: (sale: SaleInput) => Promise<void>;
}) {
  const [pct, setPct] = useState("15");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const existing = products.find((p) => Number(p.sale_pct) > 0);
    setPct(existing ? String(Number(existing.sale_pct)) : "15");
    setStarts("");
    setEnds("");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when it opens
  }, [open]);

  const value = Number(pct);
  const problem =
    !pct.trim() || !Number.isFinite(value) || value <= 0 || value >= 100
      ? "Enter a percentage between 1 and 99."
      : starts && ends && new Date(ends) <= new Date(starts)
        ? "The sale must end after it starts."
        : ends && new Date(ends).getTime() <= Date.now()
          ? "The end date is already in the past."
          : null;

  const example = products.find((p) => Number(p.base_price) > 0);
  const replacing = products.filter((p) => Number(p.sale_price) > 0).length;

  const submit = async () => {
    if (problem || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onApply({ pct: Math.round(value * 100) / 100, starts_at: toIso(starts), ends_at: toIso(ends) });
      onOpenChange(false);
    } catch (e) {
      setError(errorMessage(e, "Couldn't start the sale."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Start a sale</DialogTitle>
          <DialogDescription>
            {products.length === 1 ? products[0].name : `${products.length} products`}. Leave the dates empty to start now and run until you end it.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Percent off</span>
            <div className="relative">
              <Input autoFocus type="number" inputMode="decimal" min={1} max={99} step="any" value={pct} onChange={(e) => setPct(e.target.value)} className="pr-8" />
              <Percent className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            </div>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Starts (optional)</span>
              <Input type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Ends (optional)</span>
              <Input type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} />
            </label>
          </div>
          {example && !problem && (
            <p className="rounded-xl bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              Example: {example.name} goes from {usd(Number(example.base_price))} to{" "}
              <span className="font-medium text-foreground">{usd(Math.round(Number(example.base_price) * (1 - value / 100) * 100) / 100)}</span>
              {example.pricing_method !== "flat" ? " (and every size and quantity the same %)." : "."}
            </p>
          )}
          {replacing > 0 && <p className="text-xs text-muted-foreground">{replacing} of these have a fixed sale price; it will be replaced by this % off.</p>}
          {problem && pct.trim() && <p className="text-xs text-destructive">{problem}</p>}
          {error && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={Boolean(problem) || saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Start sale
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
