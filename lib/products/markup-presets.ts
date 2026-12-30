// Markup presets: the pricing_tiers rows (A/B/C category tiers, M1–M3 margin
// bands) offered as one-click markup settings for `products`. A preset only
// fills a product's markup_pct + rounding_rule; nothing links back, so editing
// a tier later never silently reprices a product.
//
// Pure (no I/O) so the picker, the API route and the capture importer agree.

import { ROUNDING_RULES, type RoundingRule } from "@/lib/pricing/types";

export type MarkupPreset = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  markup_pct: number;
  rounding_rule: RoundingRule;
  /** Margin floor for the tier, as a percent of retail. Advisory. */
  min_margin_pct: number | null;
  /** Margin a cost marked up by markup_pct earns, before rounding. */
  margin_pct: number;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
};

export const PRESET_COLUMNS =
  "id, code, name, description, default_markup_pct, min_margin_pct, rounding_rule, is_default, is_active, sort_order";

type TierLike = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  default_markup_pct: number | string | null;
  min_margin_pct?: number | string | null;
  rounding_rule?: string | null;
  is_default?: boolean | null;
  is_active?: boolean | null;
  sort_order?: number | null;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Margin (% of retail) earned by a markup (% on cost): 75% markup → 42.86% margin. */
export function marginFromMarkupPct(markupPct: number): number {
  if (!Number.isFinite(markupPct) || markupPct <= -100) return 0;
  return round2((markupPct / (100 + markupPct)) * 100);
}

export function isRoundingRule(value: unknown): value is RoundingRule {
  return typeof value === "string" && (ROUNDING_RULES as readonly string[]).includes(value);
}

/** A pricing_tiers row as a preset. */
export function toMarkupPreset(tier: TierLike): MarkupPreset {
  const markup = num(tier.default_markup_pct) ?? 0;
  return {
    id: tier.id,
    code: tier.code,
    name: tier.name,
    description: tier.description ?? null,
    markup_pct: markup,
    rounding_rule: isRoundingRule(tier.rounding_rule) ? tier.rounding_rule : "charm_99",
    min_margin_pct: num(tier.min_margin_pct),
    margin_pct: marginFromMarkupPct(markup),
    is_default: Boolean(tier.is_default),
    is_active: tier.is_active !== false,
    sort_order: tier.sort_order ?? 0,
  };
}

/** Active presets in display order. */
export function activePresets(tiers: TierLike[]): MarkupPreset[] {
  return tiers
    .map(toMarkupPreset)
    .filter((p) => p.is_active)
    .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code));
}

/** The preset a product's current markup matches (same markup and rounding), if any. */
export function matchPreset(
  presets: MarkupPreset[],
  markupPct: number | string | null | undefined,
  roundingRule?: string | null,
): MarkupPreset | null {
  const markup = num(markupPct);
  if (markup === null) return null;
  return (
    presets.find((p) => Math.abs(p.markup_pct - markup) < 0.005 && (!roundingRule || p.rounding_rule === roundingRule)) ?? null
  );
}

export type PresetPatch = {
  name?: string;
  description?: string | null;
  default_markup_pct?: number;
  min_margin_pct?: number | null;
  rounding_rule?: RoundingRule;
  is_active?: boolean;
  sort_order?: number;
};

/** Validate an edit to a tier. Returns the clean patch or an error message. */
export function validatePresetPatch(body: Record<string, unknown>): { patch: PresetPatch } | { error: string } {
  const patch: PresetPatch = {};
  if (body.name !== undefined) {
    const name = String(body.name ?? "").trim();
    if (!name) return { error: "A name is required." };
    patch.name = name.slice(0, 80);
  }
  if (body.description !== undefined) patch.description = body.description ? String(body.description).trim().slice(0, 300) : null;
  if (body.default_markup_pct !== undefined || body.markup_pct !== undefined) {
    const pct = num(body.default_markup_pct ?? body.markup_pct);
    if (pct === null || pct < 0 || pct > 1000) return { error: "Markup must be between 0 and 1000%." };
    patch.default_markup_pct = round2(pct);
  }
  if (body.min_margin_pct !== undefined) {
    if (body.min_margin_pct === null || body.min_margin_pct === "") patch.min_margin_pct = null;
    else {
      const floor = num(body.min_margin_pct);
      if (floor === null || floor < 0 || floor >= 100) return { error: "Margin floor must be between 0 and 100%." };
      patch.min_margin_pct = round2(floor);
    }
  }
  if (body.rounding_rule !== undefined) {
    if (!isRoundingRule(body.rounding_rule)) return { error: `Rounding must be one of: ${ROUNDING_RULES.join(", ")}.` };
    patch.rounding_rule = body.rounding_rule;
  }
  if (body.is_active !== undefined) patch.is_active = Boolean(body.is_active);
  if (body.sort_order !== undefined) {
    const order = num(body.sort_order);
    if (order === null) return { error: "Sort order must be a number." };
    patch.sort_order = Math.round(order);
  }
  return { patch };
}

/** A tier code from a name: "Rush jobs" → "RUSH-JOBS". */
export function presetCode(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .toUpperCase()
      .replace(/[\s_]+/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 24) || "PRESET"
  );
}
