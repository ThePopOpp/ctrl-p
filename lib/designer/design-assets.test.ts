import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

import { DESIGN_FONTS, ICON_KEYS, SHAPE_KEYS, SYSTEM_FONTS } from "./design-assets";

// The server's copy of the designer's fonts, shapes and icons must match the
// browser files, or the AI would be offered (or refused) the wrong names.

const root = process.cwd();
const browser = (() => {
  const window: Record<string, unknown> = {};
  runInNewContext(readFileSync(join(root, "public/designer/js/fonts.js"), "utf8"), { window });
  runInNewContext(readFileSync(join(root, "public/designer/js/shapes.js"), "utf8"), { window });
  return window as { DN_FONT_GROUPS: Record<string, [string, number[]][]>; DN_SYSTEM_FONTS: string[]; DN_SHAPES: Record<string, unknown> };
})();

describe("design assets", () => {
  it("lists the same fonts and weights as fonts.js", () => {
    const fonts = Object.fromEntries(Object.values(browser.DN_FONT_GROUPS).flat().map(([name, weights]) => [name, weights]));
    expect(JSON.parse(JSON.stringify(DESIGN_FONTS))).toEqual(JSON.parse(JSON.stringify(fonts)));
    expect([...SYSTEM_FONTS]).toEqual([...browser.DN_SYSTEM_FONTS]);
  });
  it("lists the same shapes as shapes.js", () => {
    expect([...SHAPE_KEYS]).toEqual(Object.keys(browser.DN_SHAPES));
  });
  it("lists the same icons as the designer", () => {
    const html = readFileSync(join(root, "public/designer.html"), "utf8");
    const start = html.indexOf("const iconTypes = [");
    const block = html.slice(start, html.indexOf("];", start));
    const keys = [...block.matchAll(/\['([a-z0-9-]+)','/g)].map((m) => m[1]);
    expect([...ICON_KEYS]).toEqual(keys);
  });
});
