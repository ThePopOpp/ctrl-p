import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

import { DESIGN_FONTS, FONT_GROUPS, ICON_KEYS, ICONS, SHAPE_KEYS, SHAPES, SYSTEM_FONTS } from "./design-assets";

// The server's copy of the designer's fonts, shapes and icons must match the
// browser files, or the AI would be offered (or refused) the wrong names and
// the /templates previews would differ from the designer's.
// Fix a failure with: node scripts/gen-design-assets.cjs

const root = process.cwd();
const browser = (() => {
  const window: Record<string, unknown> = {};
  runInNewContext(readFileSync(join(root, "public/designer/js/fonts.js"), "utf8"), { window });
  runInNewContext(readFileSync(join(root, "public/designer/js/shapes.js"), "utf8"), { window });
  return window as { DN_FONT_GROUPS: Record<string, [string, number[]][]>; DN_SYSTEM_FONTS: string[]; DN_SHAPES: Record<string, { d: string; evenodd?: boolean }> };
})();
const plain = <T,>(v: T) => JSON.parse(JSON.stringify(v)) as T;

describe("design assets", () => {
  it("lists the same fonts, weights and groups as fonts.js", () => {
    const entries = Object.entries(browser.DN_FONT_GROUPS).flatMap(([group, list]) => list.map(([name, weights]) => ({ name, weights, group })));
    expect(plain(DESIGN_FONTS)).toEqual(plain(Object.fromEntries(entries.map((e) => [e.name, e.weights]))));
    expect(FONT_GROUPS).toEqual(Object.fromEntries(entries.map((e) => [e.name, e.group])));
    expect([...SYSTEM_FONTS]).toEqual([...browser.DN_SYSTEM_FONTS]);
  });
  it("has the same shapes as shapes.js", () => {
    expect([...SHAPE_KEYS]).toEqual(Object.keys(browser.DN_SHAPES));
    expect(plain(SHAPES)).toEqual(plain(browser.DN_SHAPES));
  });
  it("has the same icons as the designer", () => {
    const html = readFileSync(join(root, "public/designer.html"), "utf8");
    const start = html.indexOf("const iconTypes = [");
    const block = html.slice(start, html.indexOf("];", start));
    const icons = [...block.matchAll(/\['([a-z0-9-]+)','([^']*)','([^']*)'\]/g)].map((m) => [m[1], m[3]]);
    expect([...ICON_KEYS]).toEqual(icons.map(([k]) => k));
    expect(ICONS).toEqual(Object.fromEntries(icons));
  });
});
