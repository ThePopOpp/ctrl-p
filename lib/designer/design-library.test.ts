import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { resolveFont, sanitizeElement } from "./design-elements";

// The designer's Templates and Styles libraries (public/designer/library/*.json):
// every element must be one the designer can draw, with fonts, shapes and icons
// from the shared lists, so the AI edit/layout validators accept them too.

type Design = { id: string; name: string; category: string; ar: number; bg?: string; tags: string[]; elements: Record<string, unknown>[] };
type Library = { categories: { id: string; name: string }[]; designs: Design[] };

const load = (kind: string) => JSON.parse(readFileSync(join(process.cwd(), "public/designer/library", `${kind}.json`), "utf8")) as Library;
const SAFE_PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/;
const PHONE = /\(\d{3}\)\s?\d{3}-\d{4}/;

describe.each(["templates", "styles"])("%s library", (kind) => {
  const lib = load(kind);
  it("has categories, each with designs", () => {
    expect(lib.categories.length).toBeGreaterThan(10);
    for (const c of lib.categories) expect(lib.designs.filter((d) => d.category === c.id).length, c.id).toBeGreaterThanOrEqual(5);
  });
  it("has unique ids, known categories and sane aspect ratios", () => {
    const ids = new Set<string>();
    const cats = new Set(lib.categories.map((c) => c.id));
    for (const d of lib.designs) {
      expect(ids.has(d.id), d.id).toBe(false);
      ids.add(d.id);
      expect(cats.has(d.category), d.id).toBe(true);
      expect(d.ar, d.id).toBeGreaterThan(0.2);
      expect(d.ar, d.id).toBeLessThan(6);
      expect(d.name.length, d.id).toBeGreaterThan(1);
      expect(d.elements.length, d.id).toBeGreaterThanOrEqual(2);
    }
  });
  it("only uses elements, fonts, shapes and icons the designer can draw", () => {
    for (const d of lib.designs) {
      for (const [i, el] of d.elements.entries()) {
        const where = `${d.id} element ${i}`;
        if (el.type === "path" && typeof el.d === "string") {
          expect(SAFE_PATH.test(el.d), where).toBe(true);
          continue;
        }
        expect(sanitizeElement(el), where).not.toBeNull();
        if (el.type === "text") expect(resolveFont(el.font), `${where} font ${String(el.font)}`).not.toBeNull();
      }
    }
  });
  it("uses only placeholder phone numbers", () => {
    for (const d of lib.designs) {
      for (const el of d.elements) {
        const text = typeof el.text === "string" ? el.text : "";
        if (PHONE.test(text)) expect(/\(555\)|555-01\d\d/.test(text), `${d.id}: ${text}`).toBe(true);
      }
    }
  });
});
