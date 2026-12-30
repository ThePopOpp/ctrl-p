import { describe, expect, it } from "vitest";

import { validateBrandPatch, validateShowcaseInput, validateStylePatch } from "./design-input";

const UUID = "0d6f8f0e-8a3b-4b9e-9a51-6f2f6f0b1c2d";

describe("validateBrandPatch", () => {
  it("accepts and normalizes fields", () => {
    const r = validateBrandPatch(
      { name: " SIG ", website: "https://example.com/", palette: { primary: "#0d2568", paper: "", describe: "navy" }, styles: ["gilded-ledger", "gilded-ledger"], kinds: ["card"], samples: { card: { headline: "Plan", sub: "x" }, sign: { headline: "" } }, accent_family: null, active: false, ignored: 1 },
      ["gilded-ledger"],
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.values).toMatchObject({ name: "SIG", website: "example.com", palette: { primary: "#0D2568", describe: "navy" }, styles: ["gilded-ledger"], kinds: ["card"], samples: { card: { headline: "Plan", sub: "x" } }, accent_family: null, active: false });
    expect(r.values).not.toHaveProperty("ignored");
  });
  it("rejects bad values", () => {
    expect(validateBrandPatch({ name: "" }, []).ok).toBe(false);
    expect(validateBrandPatch({ palette: { primary: "navy" } }, []).ok).toBe(false);
    expect(validateBrandPatch({ styles: ["nope"] }, ["gilded-ledger"]).ok).toBe(false);
    expect(validateBrandPatch({ kinds: ["rocket"] }, []).ok).toBe(false);
    expect(validateBrandPatch({ samples: { rocket: { headline: "x" } } }, []).ok).toBe(false);
    expect(validateBrandPatch({ accent_family: "pink" }, []).ok).toBe(false);
    expect(validateBrandPatch({}, []).ok).toBe(false);
  });
});

describe("validateStylePatch", () => {
  it("accepts a recipe with {product}", () => {
    const r = validateStylePatch({ prompt_recipe: 'A {product} with "{headline}".', kinds: ["sign", "banner"], fields: ["headline"], active: true });
    expect(r.ok).toBe(true);
  });
  it("rejects recipes without {product}, with sizes, and empty kinds", () => {
    expect(validateStylePatch({ prompt_recipe: "A sign." }).ok).toBe(false);
    expect(validateStylePatch({ prompt_recipe: 'A {product} 24" wide.' }).ok).toBe(false);
    expect(validateStylePatch({ kinds: [] }).ok).toBe(false);
    expect(validateStylePatch({ fields: ["password"] }).ok).toBe(false);
  });
});

describe("validateShowcaseInput", () => {
  it("needs a style and marks the row as staff", () => {
    const r = validateShowcaseInput({ brand_kit_id: UUID, style_id: UUID, headline: " Open House ", subline: "" });
    expect(r).toMatchObject({ ok: true, values: { brand_kit_id: UUID, style_id: UUID, headline: "Open House", subline: null, source: "staff" } });
    expect(validateShowcaseInput({ brand_kit_id: UUID }).ok).toBe(false);
    expect(validateShowcaseInput({ style_id: "x" }).ok).toBe(false);
    expect(validateShowcaseInput({ style_id: UUID, headline: "one two three four five six seven eight nine" }).ok).toBe(false);
    expect(validateShowcaseInput({ style_id: UUID, brand_kit_id: null }).ok).toBe(true);
  });
});
