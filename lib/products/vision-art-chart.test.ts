import { createRequire } from "node:module";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { buildRetailMatrix, quoteProductPrice, type VendorPriceRow } from "@/lib/pricing/product-price";

import * as vac from "./vision-art-chart";
import {
  coerceSelection,
  evaluateSelection,
  findFrame,
  findSize,
  findSubstrate,
  FRAMES,
  frameAvailability,
  priceLines,
  QTY_TIERS,
  selectionFromParams,
  SUBSTRATES,
  sizeAvailability,
  VAC_SIZES,
  type FrameKey,
  type SubstrateKey,
} from "./vision-art-chart";

const sub = (k: SubstrateKey) => findSubstrate(k)!;
const frame = (k: FrameKey) => findFrame(k)!;
const size = (k: string) => findSize(k)!;
const params = (q: string) => new URLSearchParams(q);

describe("sizes", () => {
  it("keeps every size the product already sold and adds the standard frame sizes", () => {
    const keys = VAC_SIZES.map((s) => s.key);
    // product_variants (16x16 … 72x72), the live price lines (11x17, 18x24, 24x36) and the old builder (11x14, 16x20).
    for (const k of ["16x16", "16x24", "24x24", "24x36", "24x46", "24x60", "24x72", "36x36", "36x46", "36x60", "36x72", "46x46", "46x60", "46x72", "60x60", "60x72", "72x72", "11x17", "18x24", "11x14", "16x20"]) {
      expect(keys).toContain(k);
    }
    for (const k of ["8x10", "11x14", "12x18", "16x20", "18x24", "20x30", "24x36", "30x40", "36x48"]) expect(keys).toContain(k);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("lists sizes smallest first, portrait, with the live label format", () => {
    const areas = VAC_SIZES.map((s) => s.w * s.h);
    expect([...areas].sort((a, b) => a - b)).toEqual(areas);
    expect(VAC_SIZES.every((s) => s.w <= s.h)).toBe(true);
    expect(size("24x36").label).toBe('24" x 36"');
  });

  it("finds a size from any common spelling or orientation", () => {
    expect(findSize("24x36")?.key).toBe("24x36");
    expect(findSize("36X24")?.key).toBe("24x36");
    expect(findSize("24×36")?.key).toBe("24x36");
    expect(findSize('24" x 36"')?.key).toBe("24x36");
    expect(findSize("25x36")).toBeNull();
    expect(findSize("")).toBeNull();
  });
});

describe("framing rules", () => {
  it("coroplast, vinyl banner and acrylic can't be framed", () => {
    for (const k of ["coroplast", "vinyl-banner", "acrylic"] as SubstrateKey[]) {
      for (const f of FRAMES) {
        const a = frameAvailability(sub(k), f, size("18x24"));
        if (f.key === "none") expect(a.status).toBe("ok");
        else expect(a.status).toBe("unavailable");
      }
    }
    expect(frameAvailability(sub("coroplast"), frame("black")).reason).toBe("Coroplast can't be framed");
  });

  it("metal takes no standard frame: none, or a quoted float / custom frame", () => {
    for (const f of ["black", "white", "natural-wood", "walnut"] as FrameKey[]) {
      expect(frameAvailability(sub("metal"), frame(f)).status).toBe("unavailable");
      expect(frameAvailability(sub("metal"), frame(f)).reason).toBe("Metal can't take a standard frame");
    }
    expect(frameAvailability(sub("metal"), frame("none")).status).toBe("ok");
    expect(frameAvailability(sub("metal"), frame("float")).status).toBe("quote");
    expect(frameAvailability(sub("metal"), frame("custom")).status).toBe("quote");
  });

  it("canvas uses a float frame or none", () => {
    expect(frameAvailability(sub("canvas"), frame("none")).status).toBe("ok");
    expect(frameAvailability(sub("canvas"), frame("float"), size("24x36")).status).toBe("ok");
    for (const f of ["black", "white", "natural-wood", "walnut"] as FrameKey[]) expect(frameAvailability(sub("canvas"), frame(f)).status).toBe("unavailable");
  });

  it("paper, styrene and foam board take standard frames, not float frames", () => {
    for (const k of ["paper", "styrene", "foam-board"] as SubstrateKey[]) {
      for (const f of ["none", "black", "white", "natural-wood", "walnut"] as FrameKey[]) expect(frameAvailability(sub(k), frame(f), size("18x24")).status).toBe("ok");
      expect(frameAvailability(sub(k), frame("float")).status).toBe("unavailable");
    }
  });

  it("a custom frame is always a quote where a frame is possible", () => {
    for (const s of SUBSTRATES) {
      const a = frameAvailability(s, frame("custom"), size("18x24"));
      expect(a.status).toBe(s.frames.includes("custom") ? "quote" : "unavailable");
    }
  });

  it("frames beyond their largest size are quoted", () => {
    expect(frameAvailability(sub("paper"), frame("black"), size("36x48")).status).toBe("ok");
    expect(frameAvailability(sub("paper"), frame("black"), size("46x46")).status).toBe("quote");
    expect(frameAvailability(sub("paper"), frame("black"), size("36x72")).status).toBe("quote");
    expect(frameAvailability(sub("canvas"), frame("float"), size("46x72")).status).toBe("ok");
    expect(frameAvailability(sub("canvas"), frame("float"), size("36x46")).status).toBe("ok");
  });
});

describe("size limits", () => {
  it("coroplast is made up to 24×36 (one standard sheet) and from 12\"", () => {
    expect(sizeAvailability(sub("coroplast"), size("24x36")).status).toBe("ok");
    expect(sizeAvailability(sub("coroplast"), size("12x18")).status).toBe("ok");
    expect(sizeAvailability(sub("coroplast"), size("30x40")).status).toBe("quote");
    expect(sizeAvailability(sub("coroplast"), size("24x46")).status).toBe("quote");
    expect(sizeAvailability(sub("coroplast"), size("8x10")).status).toBe("quote");
    expect(sizeAvailability(sub("coroplast"), size("30x40")).reason).toBe("Coroplast is made up to 24×36 online; larger is quoted");
  });

  it("every size can be made online on at least one material", () => {
    for (const s of VAC_SIZES) expect(SUBSTRATES.some((m) => sizeAvailability(m, s).status === "ok")).toBe(true);
  });

  it("metal tops out at 40×60", () => {
    expect(sizeAvailability(sub("metal"), size("36x60")).status).toBe("ok");
    expect(sizeAvailability(sub("metal"), size("24x72")).status).toBe("quote");
  });
});

describe("evaluateSelection", () => {
  it("prices a standard framed print for the cart", () => {
    const ev = evaluateSelection({ size: "24x36", substrate: "paper", frame: "black", qty: 1 });
    expect(ev.mode).toBe("cart");
    expect(ev.pricing).toEqual({ print: 78.99, frame: 69.99, discountPct: 0, unit: 148.98, total: 148.98 });
    expect(ev.priceConfig).toEqual({ qty: 1, size: '24" x 36"', stock: "Premium Poster Paper (Matte or Luster)", addons: ["frame-black"] });
  });

  it("switches to a quote for a custom frame", () => {
    const ev = evaluateSelection({ size: "18x24", substrate: "paper", frame: "custom", qty: 2 });
    expect(ev.mode).toBe("quote");
    expect(ev.reasons).toEqual(["Custom frames are quoted by our framing team"]);
    expect(ev.priceConfig).toBeNull();
    expect(ev.pricing).toBeNull();
  });

  it("switches to a quote for a size outside the material's window", () => {
    const ev = evaluateSelection({ size: "36x48", substrate: "coroplast", frame: "none", qty: 1 });
    expect(ev.mode).toBe("quote");
    expect(ev.reasons[0]).toMatch(/Coroplast is made up to 24×36/);
  });

  it("rejects a frame the material can't take", () => {
    const ev = evaluateSelection({ size: "18x24", substrate: "coroplast", frame: "walnut", qty: 1 });
    expect(ev.mode).toBe("invalid");
    expect(ev.reasons).toEqual(["Coroplast can't be framed"]);
  });

  it("gives volume pricing on the print, not the frame", () => {
    const one = evaluateSelection({ size: "18x24", substrate: "canvas", frame: "float", qty: 1 }).pricing!;
    const ten = evaluateSelection({ size: "18x24", substrate: "canvas", frame: "float", qty: 10 }).pricing!;
    expect(ten.discountPct).toBe(15);
    expect(ten.frame).toBe(one.frame);
    expect(ten.print).toBeLessThan(one.print);
    expect(ten.total).toBeCloseTo(ten.unit * 10, 2);
    expect(QTY_TIERS.map((t) => t.from)).toEqual([1, 5, 10]);
  });

  it("asks for what's missing", () => {
    expect(evaluateSelection({}).mode).toBe("invalid");
    expect(evaluateSelection({ size: "nope", substrate: "paper" }).reasons).toEqual(["Choose a size"]);
  });
});

describe("coerceSelection", () => {
  it("drops a frame the new material can't take", () => {
    const r = coerceSelection({ size: "18x24", substrate: "coroplast", frame: "black", qty: 3 });
    expect(r.selection).toEqual({ size: "18x24", substrate: "coroplast", frame: "none", qty: 3 });
    expect(r.changed).toBe("Coroplast can't be framed, so the frame was removed.");
  });
  it("keeps a valid selection and fills defaults", () => {
    expect(coerceSelection({ size: "24x36", substrate: "canvas", frame: "float", qty: 1 }).changed).toBeNull();
    expect(coerceSelection({ size: "x", substrate: "y" as SubstrateKey, frame: "z" as FrameKey, qty: 0 }).selection).toEqual({ size: "18x24", substrate: "paper", frame: "none", qty: 1 });
  });
});

describe("selectionFromParams", () => {
  it("reads the product page's query params, with friendly aliases", () => {
    expect(selectionFromParams(params("size=24x36&substrate=canvas&frame=float&qty=3"))).toEqual({ size: "24x36", substrate: "canvas", frame: "float", qty: 3 });
    expect(selectionFromParams(params("size=36x24&material=Foam%20Board&frame=Natural%20Wood"))).toEqual({ size: "24x36", substrate: "foam-board", frame: "natural-wood" });
    expect(selectionFromParams(params("substrate=aluminum&frame=unframed"))).toEqual({ substrate: "metal", frame: "none" });
    expect(selectionFromParams(params("size=99x99&substrate=gold&frame=x&qty=-2"))).toEqual({});
  });
});

describe("priceLines (the database lines)", () => {
  const lines = priceLines();

  it("has one line per orderable size × material × quantity tier", () => {
    const combos = SUBSTRATES.flatMap((s) => VAC_SIZES.filter((z) => sizeAvailability(s, z).status === "ok").map((z) => `${s.key}|${z.key}`));
    expect(lines.length).toBe(combos.length * QTY_TIERS.length);
    const keys = new Set(lines.map((l) => `${l.size}|${l.stock}|${l.from}`));
    expect(keys.size).toBe(lines.length);
  });

  it("never sells a custom frame or frames an unframeable material", () => {
    for (const l of lines) {
      expect(l.addons.every((a) => a.group === "Frame" && a.price > 0)).toBe(true);
      expect(l.addons.map((a) => a.key)).not.toContain("frame-custom");
      if (["coroplast", "vinyl-banner", "acrylic"].includes(l.substrate)) expect(l.addons).toEqual([]);
      if (l.substrate === "metal") expect(l.addons).toEqual([]);
      if (l.substrate === "canvas") expect(l.addons.map((a) => a.key).every((k) => k === "frame-float")).toBe(true);
    }
  });

  it("prices exactly like checkout does once stored as cost at 100% markup", () => {
    const MARKUP = 100;
    const toCost = (retail: number) => Math.round((retail / (1 + MARKUP / 100)) * 1e6) / 1e6;
    const rows: VendorPriceRow[] = lines.map((l, i) => ({
      id: `l${i}`, product_id: "p", stock: l.stock, colorspec: null, other_specs: null, pricing_method: "fixed", fixed_size_label: l.size,
      width_min: null, width_max: null, height_min: null, height_max: null, size_step: null, qty_from: l.from, qty_to: l.to,
      rate_sq_in: null, price_each: toCost(l.retail), run_qty: null, run_total: null, max_qty: null, turnaround: l.turnaround,
      addons: l.addons.map((a) => ({ ...a, price: toCost(a.price) })), sort_order: i,
    }));
    const matrix = buildRetailMatrix(rows, { id: "p", pricing_method: "fixed", markup_pct: MARKUP, rounding_rule: "none", base_price: 0 });
    let checked = 0;
    for (const s of SUBSTRATES) for (const z of VAC_SIZES) for (const f of FRAMES) for (const qty of [1, 4, 5, 9, 10, 25]) {
      const ev = evaluateSelection({ size: z.key, substrate: s.key, frame: f.key, qty });
      const q = quoteProductPrice(matrix, ev.priceConfig ?? { qty, size: z.label, stock: s.stock, addons: f.addonKey ? [f.addonKey] : [] });
      if (ev.mode === "cart") {
        expect(q.ok, `${s.key} ${z.key} ${f.key} ${qty}`).toBe(true);
        if (q.ok) expect(q.total, `${s.key} ${z.key} ${f.key} ${qty}`).toBeCloseTo(ev.pricing!.total, 2);
        checked++;
      } else if (f.key !== "custom") {
        // Quote and invalid combinations can't be bought online. (A custom frame
        // has no add-on at all: the builder sends it to a quote, never the cart.)
        expect(q.ok, `${s.key} ${z.key} ${f.key} ${qty}`).toBe(false);
      }
    }
    expect(checked).toBeGreaterThan(500);
  });
});

describe("browser copy (public/vision-art-chart/rules.js)", () => {
  const js = createRequire(import.meta.url)(resolve(__dirname, "../../public/vision-art-chart/rules.js"));

  it("has the same catalog data", () => {
    expect(js.VAC_SIZES).toEqual(vac.VAC_SIZES);
    expect(js.SUBSTRATES).toEqual(vac.SUBSTRATES);
    expect(js.FRAMES).toEqual(vac.FRAMES);
    expect(js.QTY_TIERS).toEqual(vac.QTY_TIERS);
    expect([js.DEFAULT_SIZE, js.DEFAULT_SUBSTRATE, js.DEFAULT_FRAME, js.FRAME_GROUP, js.VAC_SLUG, js.VAC_SKU]).toEqual([vac.DEFAULT_SIZE, vac.DEFAULT_SUBSTRATE, vac.DEFAULT_FRAME, vac.FRAME_GROUP, vac.VAC_SLUG, vac.VAC_SKU]);
  });

  it("gives the same answer for every size × material × frame × tier", () => {
    for (const s of SUBSTRATES) for (const z of VAC_SIZES) for (const f of FRAMES) for (const qty of [1, 5, 10]) {
      const sel = { size: z.key, substrate: s.key, frame: f.key, qty };
      expect(js.evaluateSelection(sel)).toEqual(evaluateSelection(sel));
      expect(js.coerceSelection(sel)).toEqual(coerceSelection(sel));
      expect(js.selectionSummary(js.evaluateSelection(sel))).toBe(vac.selectionSummary(evaluateSelection(sel)));
    }
  });

  it("reads query params the same way", () => {
    for (const q of ["size=24x36&substrate=canvas&frame=float&qty=3", "size=36x24&material=Foam%20Board&frame=Natural%20Wood", "substrate=aluminum&frame=unframed", "size=99x99&substrate=gold&qty=-2", "stock=coro&quantity=12"]) {
      expect(js.selectionFromParams(params(q))).toEqual(selectionFromParams(params(q)));
    }
  });
});
