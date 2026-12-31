import { describe, expect, it } from "vitest";

// @ts-expect-error: plain .mjs script module, no type declarations
import { b2Content } from "./b2sign-copy.mjs";

const ta = [{ key: "standard", label: "Standard (1–5 business days)", surcharge_pct: 0 }];
const row = (over: Record<string, unknown>) => ({
  vendor: "b2sign", stock: null, colorspec: null, other_specs: null, pricing_method: "fixed", fixed_size_label: null,
  width_min: null, width_max: null, height_min: null, height_max: null, size_step: null, qty_from: 1, qty_to: null,
  rate_sq_in: null, min_each: null, price_each: 10, run_qty: null, run_total: null, max_qty: null, turnaround: ta, addons: [], sort_order: 0,
  ...over,
});

describe("b2Content", () => {
  it("describes a printed custom-size product with its material and sides", () => {
    const rows = [
      row({ pricing_method: "sq_in", stock: "4mm White Coroplast", colorspec: "4/0 (single-sided)", width_min: 6, width_max: 48, height_min: 6, height_max: 36, rate_sq_in: 0.01 }),
      row({ pricing_method: "sq_in", stock: "4mm White Coroplast", colorspec: "4/4 (double-sided)", width_min: 6, width_max: 48, height_min: 6, height_max: 36, rate_sq_in: 0.02 }),
    ];
    const c = b2Content({ name: "Coroplast", category: "signage", item: { printable: true }, rows, method: "sq_in" });
    expect(c.description).toContain("printed in full color on one or both sides.");
    expect(c.description).toContain("Made on 4mm White Coroplast.");
    expect(c.short_description).toBe('4mm White Coroplast · any size from 6"×6" up to 48"×36" · printed one or both sides');
    expect(c.customizer_enabled).toBe(true);
    expect(c.designer_surfaces?.length).toBe(2);
  });

  it("treats kit choices as 'comes as', not as materials", () => {
    const rows = [row({ stock: "Stand + Insert", fixed_size_label: '36" x 92"' }), row({ stock: "Insert Only", fixed_size_label: '36" x 92"' })];
    const c = b2Content({ name: "SD Retractable", category: "banner-stands", item: { printable: true }, rows, method: "fixed" });
    expect(c.description).toContain("Comes as Stand + Insert or Insert Only.");
    expect(c.specifications.find((s: { label: string }) => s.label === "Comes as")?.value).toBe("Stand + Insert, Insert Only");
    expect(c.specifications.some((s: { label: string }) => /^Materials?$/.test(s.label))).toBe(false);
  });

  it("writes hardware copy without print claims and turns the designer off", () => {
    const c = b2Content({ name: "Event Tent Frame (Hardware Only)", category: "hardware", item: { printable: false }, rows: [row({ fixed_size_label: "10' x 10'" })], method: "fixed" });
    expect(c.description.startsWith("Event Tent Frame, sold on its own without a printed graphic.")).toBe(true);
    expect(c.description).not.toMatch(/printed in full color/);
    expect(c.specifications.some((s: { label: string }) => s.label === "Printing")).toBe(false);
    expect(c.customizer_enabled).toBe(false);
    expect(c.tags).toContain("hardware");
  });

  it("gives quote-only signs a quote request description and no designer", () => {
    const c = b2Content({ name: "Full Acrylic Face Lit", category: "channel-letters", item: {}, rows: [], method: "quote_only", quoteOnly: true });
    expect(c.short_description).toBe("Built to your design · custom quote");
    expect(c.description).toContain("LED lighting");
    expect(c.customizer_enabled).toBe(false);
  });

  it("describes booths by their footprint and frame choice, without the designer", () => {
    const rows = [row({ stock: "Graphic + Frame" }), row({ stock: "Graphic Only" })];
    const c = b2Content({ name: "10x20ft Custom Booth 07", category: "trade-show-booths", item: { printable: true }, rows, method: "fixed" });
    expect(c.description).toContain("10×20 ft trade show booth");
    expect(c.description).toContain("graphic + frame or graphic only");
    expect(c.customizer_enabled).toBe(false);
  });
});
