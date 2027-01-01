import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// @ts-expect-error -- untyped build script
import { buildAll } from "./build.mjs";

type Built = { files: Map<string, string>; errors: string[]; index: Array<{ file: string; t: { name: string; subject: string } }> };
const built = buildAll() as Built;

describe("Supabase auth email templates", () => {
  it("covers all 13 Supabase templates with allowed variables only", () => {
    expect(built.errors).toEqual([]);
    expect(built.index).toHaveLength(13);
  });

  it("committed HTML matches the source (run: node supabase/templates/build.mjs)", () => {
    for (const [rel, content] of built.files) {
      const abs = path.join(__dirname, rel);
      expect(fs.existsSync(abs), rel).toBe(true);
      expect(fs.readFileSync(abs, "utf8").replace(/\r\n/g, "\n"), rel).toBe(content);
    }
  });

  it("every email is a complete, branded page with a subject", () => {
    for (const x of built.index) {
      const html = built.files.get(x.file)!;
      expect(html.startsWith("<!doctype html>"), x.file).toBe(true);
      expect(html, x.file).toContain(">ctrl</td>");
      expect(html, x.file).toContain("hello@controlp.io");
      expect(x.t.subject.trim().length, x.file).toBeGreaterThan(5);
      expect(Buffer.byteLength(html), x.file).toBeLessThan(60_000); // well under Gmail's 102 KB clip
    }
  });
});
