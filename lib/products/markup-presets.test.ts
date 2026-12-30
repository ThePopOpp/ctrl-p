import { describe, expect, it } from "vitest";

import { activePresets, marginFromMarkupPct, matchPreset, presetCode, toMarkupPreset, validatePresetPatch } from "./markup-presets";

const tier = (over: Record<string, unknown> = {}) => ({
  id: "t1",
  code: "B",
  name: "Standard",
  description: "Banners",
  default_markup_pct: "75.00",
  min_margin_pct: "35.00",
  rounding_rule: "charm_99",
  is_default: false,
  is_active: true,
  sort_order: 20,
  ...over,
});

describe("markup presets", () => {
  it("converts markup to margin", () => {
    expect(marginFromMarkupPct(75)).toBe(42.86);
    expect(marginFromMarkupPct(100)).toBe(50);
    expect(marginFromMarkupPct(0)).toBe(0);
  });

  it("maps a tier row to a preset with numeric fields", () => {
    const p = toMarkupPreset(tier());
    expect(p).toMatchObject({ code: "B", markup_pct: 75, min_margin_pct: 35, rounding_rule: "charm_99", margin_pct: 42.86, is_active: true });
    expect(toMarkupPreset(tier({ rounding_rule: "bogus", min_margin_pct: null })).rounding_rule).toBe("charm_99");
    expect(toMarkupPreset(tier({ min_margin_pct: null })).min_margin_pct).toBeNull();
  });

  it("lists active presets in order", () => {
    const list = activePresets([tier({ id: "c", code: "C", sort_order: 30 }), tier({ id: "a", code: "A", sort_order: 10 }), tier({ id: "x", code: "X", is_active: false })]);
    expect(list.map((p) => p.code)).toEqual(["A", "C"]);
  });

  it("matches the preset a product already uses", () => {
    const presets = activePresets([tier({ id: "a", code: "A", default_markup_pct: 40 }), tier()]);
    expect(matchPreset(presets, "75", "charm_99")?.code).toBe("B");
    expect(matchPreset(presets, 75, "none")).toBeNull();
    expect(matchPreset(presets, 76)).toBeNull();
    expect(matchPreset(presets, null)).toBeNull();
  });

  it("validates edits", () => {
    expect(validatePresetPatch({ markup_pct: "125", rounding_rule: "charm_95", min_margin_pct: "" })).toEqual({ patch: { default_markup_pct: 125, rounding_rule: "charm_95", min_margin_pct: null } });
    expect(validatePresetPatch({ markup_pct: -1 })).toHaveProperty("error");
    expect(validatePresetPatch({ min_margin_pct: 100 })).toHaveProperty("error");
    expect(validatePresetPatch({ rounding_rule: "up" })).toHaveProperty("error");
    expect(validatePresetPatch({ name: "  " })).toHaveProperty("error");
  });

  it("makes a code from a name", () => {
    expect(presetCode("Rush jobs!")).toBe("RUSH-JOBS");
    expect(presetCode("")).toBe("PRESET");
  });
});
