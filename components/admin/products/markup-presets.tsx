"use client";

// MarkupPresetPicker: the pricing tiers (A/B/C, M1–M3) as one-click markup
// presets wherever a product's markup is set. Picking one hands back
// markup_pct + rounding_rule; the caller writes them into its own form.

import { useCallback, useEffect, useState } from "react";
import { Check, ChevronDown, Loader2, Percent } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiRequest, errorMessage } from "@/lib/pipeline/client";
import { ROUNDING_RULE_LABELS } from "@/lib/pricing/types";
import { matchPreset, type MarkupPreset } from "@/lib/products/markup-presets";
import { cn } from "@/lib/utils";

export const MARKUP_PRESETS_URL = "/api/admin/products/markup-presets";

/** Load the presets (active only unless `all`). `reload` refetches after an edit. */
export function useMarkupPresets(opts: { all?: boolean; enabled?: boolean } = {}) {
  const { all = false, enabled = true } = opts;
  const [presets, setPresets] = useState<MarkupPreset[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ presets: MarkupPreset[] }>(`${MARKUP_PRESETS_URL}${all ? "?all=1" : ""}`);
      setPresets(res.presets ?? []);
    } catch (e) {
      setError(errorMessage(e, "Couldn't load markup presets."));
    } finally {
      setLoading(false);
    }
  }, [all]);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  return { presets, setPresets, loading, error, reload };
}

type PickerProps = {
  /** The product's current markup, to tick the matching preset. */
  markupPct?: number | string | null;
  roundingRule?: string | null;
  onSelect: (preset: MarkupPreset) => void;
  disabled?: boolean;
  size?: "xs" | "sm" | "default";
  className?: string;
  /** Trigger label when nothing matches. */
  label?: string;
};

export function MarkupPresetPicker({ markupPct, roundingRule, onSelect, disabled, size = "sm", className, label = "Presets" }: PickerProps) {
  const [open, setOpen] = useState(false);
  const { presets, loading, error } = useMarkupPresets();
  const current = matchPreset(presets, markupPct, roundingRule);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size={size} disabled={disabled} className={cn("gap-1.5", className)}>
          <Percent className="h-3.5 w-3.5" aria-hidden />
          {current ? `${current.code} · ${current.name}` : label}
          <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Markup presets (pricing tiers)</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {loading ? (
          <div className="flex items-center gap-2 px-2 py-3 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
          </div>
        ) : error ? (
          <p className="px-2 py-3 text-xs text-destructive">{error}</p>
        ) : presets.length === 0 ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">No active presets.</p>
        ) : (
          presets.map((preset) => (
            <DropdownMenuItem
              key={preset.id}
              onSelect={() => onSelect(preset)}
              className="flex items-start gap-2 py-2"
            >
              <Check className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", current?.id === preset.id ? "opacity-100" : "opacity-0")} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium">
                    <span className="text-muted-foreground">{preset.code}</span> {preset.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-sm">{preset.markup_pct}%</span>
                </span>
                <span className="block text-xs text-muted-foreground">
                  ≈{preset.margin_pct}% margin · {ROUNDING_RULE_LABELS[preset.rounding_rule] ?? preset.rounding_rule}
                  {preset.min_margin_pct !== null ? ` · floor ${preset.min_margin_pct}%` : ""}
                </span>
              </span>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
