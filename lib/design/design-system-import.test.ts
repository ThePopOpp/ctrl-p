import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

import {
  brandKitColors,
  hslToHex,
  matchFont,
  oklchToHex,
  parseColor,
  parseDesignSystem,
  parseJsLiteral,
  sanitizeDesignSystem,
  type ImportedDesignSystem,
} from "./design-system-import";

const root = process.cwd();
const fixtureDir = join(root, "lib/design/fixtures/design-systems");
const fixture = (name: string) => readFileSync(join(fixtureDir, name), "utf8");
const parseFixture = (name: string, opts = {}) => parseDesignSystem(fixture(name), opts);
const role = (ds: ImportedDesignSystem, r: string) => ds.colors.find((c) => c.role === r)?.value;

// The designer runs the generated browser copy; it must behave identically.
const browser = (() => {
  const window: Record<string, unknown> = {};
  runInNewContext(readFileSync(join(root, "public/designer/js/fonts.js"), "utf8"), { window });
  runInNewContext(readFileSync(join(root, "public/designer/js/design-system-import.js"), "utf8"), { window });
  return window.DNDesignSystemImport as { parseDesignSystem: typeof parseDesignSystem; sanitizeDesignSystem: typeof sanitizeDesignSystem; brandKitColors: typeof brandKitColors };
})();

describe("browser copy (public/designer/js/design-system-import.js)", () => {
  it("is up to date with the TypeScript (run node scripts/gen-design-system-import.cjs)", () => {
    const require = createRequire(import.meta.url);
    const { build, OUT } = require(join(root, "scripts/gen-design-system-import.cjs")) as { build: (r: string) => string; OUT: string };
    expect(readFileSync(join(root, OUT), "utf8")).toBe(build(root));
  });

  const files = readdirSync(fixtureDir);
  it.each(files)("parses %s exactly like the TypeScript", (file) => {
    const opts = { fileName: file.replace(/\.txt$/, ".ts") };
    const plain = (v: unknown) => JSON.parse(JSON.stringify(v));
    expect(plain(browser.parseDesignSystem(fixture(file), opts))).toEqual(plain(parseDesignSystem(fixture(file), opts)));
  });

  it("validates and picks kit colours the same way", () => {
    const ds = parseFixture("chatgpt-answer.md");
    const plain = (v: unknown) => JSON.parse(JSON.stringify(v));
    expect(plain(browser.sanitizeDesignSystem(ds))).toEqual(plain(sanitizeDesignSystem(ds)));
    expect(browser.brandKitColors(ds)).toEqual(brandKitColors(ds));
  });
});

describe("colour conversion", () => {
  it("converts hex shorthands and alpha", () => {
    expect(parseColor("#1E40AF")?.hex).toBe("#1e40af");
    expect(parseColor("#fff")?.hex).toBe("#ffffff");
    expect(parseColor("#0008")?.hex).toBe("#777777"); // black at 53% on white
    expect(parseColor("#00000000")).toBeNull(); // fully transparent
    expect(parseColor("#12345")).toBeNull();
    expect(parseColor("1e40af")).toBeNull();
    expect(parseColor("1e40af", { bareHex: true })?.hex).toBe("#1e40af");
  });

  it("converts rgb() / rgba() including percentages and modern syntax", () => {
    expect(parseColor("rgb(30, 64, 175)")?.hex).toBe("#1e40af");
    expect(parseColor("rgb(30 64 175 / 100%)")?.hex).toBe("#1e40af");
    expect(parseColor("rgb(100% 0% 0%)")?.hex).toBe("#ff0000");
    expect(parseColor("rgba(0, 0, 0, 0.5)")?.hex).toBe("#808080");
    expect(parseColor("rgba(0,0,0,0)")).toBeNull();
    expect(parseColor("rgba(#1c1917, 0.15)")?.hex).toBe("#dddcdc");
    expect(parseColor("rgb(14 116 144 / <alpha-value>)")?.hex).toBe("#0e7490");
  });

  it("converts hsl() and shadcn's bare HSL triplets to known values", () => {
    // shadcn defaults (slate): primary, foreground, destructive, border.
    expect(parseColor("222.2 47.4% 11.2%")?.hex).toBe("#0f172a");
    expect(parseColor("222.2 84% 4.9%")?.hex).toBe("#020817");
    expect(parseColor("0 84.2% 60.2%")?.hex).toBe("#ef4444");
    expect(parseColor("214.3 31.8% 91.4%")?.hex).toBe("#e2e8f0");
    expect(parseColor("hsl(221.2 83.2% 53.3%)")?.hex).toBe("#2563eb");
    expect(parseColor("hsl(0, 100%, 50%)")?.hex).toBe("#ff0000");
    expect(parseColor("hsla(120, 100%, 25%, 1)")?.hex).toBe("#008000");
    expect(parseColor("hsl(0.5turn 100% 50%)")?.hex).toBe("#00ffff");
    expect(hslToHex(240, 1, 0.5)).toBe("#0000ff");
  });

  it("converts oklch() / oklab() to known values", () => {
    // shadcn v4 neutral and Tailwind v4 palette values.
    expect(parseColor("oklch(1 0 0)")?.hex).toBe("#ffffff");
    expect(parseColor("oklch(0.985 0 0)")?.hex).toBe("#fafafa");
    expect(parseColor("oklch(0.205 0 0)")?.hex).toBe("#171717");
    expect(parseColor("oklch(0.145 0 0)")?.hex).toBe("#0a0a0a");
    expect(parseColor("oklch(62.3% 0.214 259.815)")?.hex).toBe("#2b7fff"); // blue-500
    expect(parseColor("oklch(0.577 0.245 27.325)")?.hex).toBe("#e7000b"); // red-600
    expect(oklchToHex(0.7, 0, 0)).toBe(parseColor("oklab(0.7 0 0)")?.hex);
    expect(parseColor("oklch(1 0 0 / 10%)")?.hex).toBe("#ffffff");
  });

  it("converts Figma 0-1 floats, DTCG colour objects, color() and named colours", () => {
    expect(parseColor({ r: 0.11764705882352941, g: 0.25098039215686274, b: 0.6862745098039216, a: 1 })?.hex).toBe("#1e40af");
    expect(parseColor({ r: 1, g: 1, b: 1 })?.hex).toBe("#ffffff");
    expect(parseColor({ r: 30, g: 64, b: 175 })?.hex).toBe("#1e40af");
    expect(parseColor({ colorSpace: "srgb", components: [1, 0, 0] })?.hex).toBe("#ff0000");
    expect(parseColor({ colorSpace: "srgb", components: [0, 0, 0], hex: "#000000", alpha: 0.5 })?.hex).toBe("#808080");
    expect(parseColor("color(srgb 0 0.5 1)")?.hex).toBe("#0080ff");
    expect(parseColor("rebeccapurple")?.hex).toBe("#663399");
    expect(parseColor("transparent")).toBeNull();
    expect(parseColor("16px")).toBeNull();
    expect(parseColor("var(--x)")).toBeNull();
  });

  it("only reads bare r g b channels when asked (CSS variables)", () => {
    expect(parseColor("30 64 175")).toBeNull();
    expect(parseColor("30 64 175", { bareRgb: true })?.hex).toBe("#1e40af");
  });
});

describe("font matching", () => {
  it("keeps fonts the designer has and maps the rest to the closest one", () => {
    expect(matchFont("playfair display")).toEqual({ font: "Playfair Display", exact: true });
    expect(matchFont("Playfair")).toEqual({ font: "Playfair Display", exact: false });
    expect(matchFont("Inter Tight")?.font).toBe("Inter");
    expect(matchFont("Helvetica Neue")?.font).toBe("Arial");
    expect(matchFont("Söhne")?.font).toBe("Inter");
    expect(matchFont("SF Mono", "mono")?.font).toBe("JetBrains Mono");
    expect(matchFont("Totally Unknown Serif", "heading")?.font).toBe("Playfair Display");
    expect(matchFont("Mystery Grotesk")).toEqual({ font: "Inter", exact: false });
    expect(matchFont("Anything", "body", ["Lato"])?.font).toBe("Lato");
  });
});

describe("parseDesignSystem: shadcn / CSS", () => {
  it("reads a shadcn v3 theme (bare HSL, .dark block, radius, font-family rules)", () => {
    const ds = parseFixture("shadcn-v3.css");
    expect(ds.source).toBe("shadcn");
    expect(ds.name).toBe("shadcn theme");
    expect(role(ds, "primary")).toBe("#2563eb");
    expect(role(ds, "background")).toBe("#ffffff");
    expect(role(ds, "foreground")).toBe("#020817");
    expect(role(ds, "accent")).toBe("#f97316");
    expect(role(ds, "border")).toBe("#e2e8f0");
    expect(role(ds, "error")).toBe("#ef4444");
    // primary-foreground is text on primary, never the primary itself.
    expect(ds.colors.find((c) => c.name === "primary-foreground")?.role).toBeUndefined();
    expect(ds.colors.find((c) => c.name === "primary (dark)")?.value).toBe("#3b82f6");
    expect(ds.radius).toBe(12);
    expect(ds.fonts).toEqual({ heading: "Playfair Display", body: "Inter" });
    expect(ds.warnings).toEqual([]);
    // No duplicates.
    expect(new Set(ds.colors.map((c) => c.value)).size).toBe(ds.colors.length);
  });

  it("reads a shadcn v4 theme (oklch, @theme inline, var() chains, calc radius)", () => {
    const ds = parseFixture("shadcn-v4.css");
    expect(ds.source).toBe("shadcn");
    expect(role(ds, "primary")).toBe("#171717");
    expect(role(ds, "accent")).toBe("#2b7fff");
    expect(role(ds, "error")).toBe("#e7000b");
    expect(ds.radius).toBe(10);
    expect(ds.fonts.body).toBe("Geist");
    expect(ds.fonts.mono).toBe("JetBrains Mono");
    expect(ds.requestedFonts.mono).toBe("Geist Mono");
    expect(ds.warnings.some((w) => w.includes("Geist Mono"))).toBe(true);
  });

  it("reads plain CSS custom properties without selectors and reports missing variables", () => {
    const ds = parseDesignSystem("--brand: #ff5500;\n--surface: var(--missing);\n--ink: rgb(17 24 39);");
    expect(ds.source).toBe("css");
    expect(role(ds, "primary")).toBe("#ff5500");
    expect(role(ds, "foreground")).toBe("#111827");
    expect(ds.warnings.some((w) => w.includes("--missing"))).toBe(true);
  });

  it("treats prefers-color-scheme: dark and [data-theme=dark] as dark mode", () => {
    const css = ":root{--primary:#112233;--background:#ffffff}@media (prefers-color-scheme: dark){:root{--primary:#aabbcc}}[data-theme=\"dark\"]{--background:#000000}";
    const ds = parseDesignSystem(css);
    expect(role(ds, "primary")).toBe("#112233");
    expect(role(ds, "background")).toBe("#ffffff");
    expect(ds.colors.find((c) => c.name === "primary (dark)")?.value).toBe("#aabbcc");
    expect(ds.colors.find((c) => c.value === "#000000")?.role).toBeUndefined();
  });
});

describe("parseDesignSystem: JSON token formats", () => {
  it("reads a Figma Variables REST export (modes, aliases, 0-1 floats, FLOAT radius, STRING font)", () => {
    const ds = parseFixture("figma-variables.json");
    expect(ds.source).toBe("figma");
    expect(ds.name).toBe("Figma variables");
    expect(role(ds, "primary")).toBe("#1e40af");
    expect(role(ds, "accent")).toBe("#f59e0b");
    expect(role(ds, "background")).toBe("#ffffff");
    expect(role(ds, "foreground")).toBe("#111827");
    expect(ds.colors.find((c) => c.name === "text")?.role).toBe("foreground");
    expect(ds.colors.find((c) => c.name === "overlay")?.value).toBe("#808080");
    expect(ds.colors.find((c) => c.name === "primary (dark)")?.value).toBe("#60a5fa");
    expect(ds.radius).toBe(12);
    expect(ds.fonts).toEqual({ heading: "Montserrat", body: "Montserrat" });
  });

  it("reads a Figma plugin export with resolvedValuesByMode", () => {
    const ds = parseFixture("figma-plugin-export.json");
    expect(ds.source).toBe("figma");
    expect(ds.name).toBe("Sunrise Bakery");
    expect(role(ds, "primary")).toBe("#d94e34");
    expect(role(ds, "secondary")).toBe("#2b1b3d");
    expect(role(ds, "surface")).toBe("#fff3e0");
    expect(ds.requestedFonts.body).toBe("Proxima Nova");
    expect(ds.fonts.body).toBe("Montserrat");
    expect(ds.warnings[0]).toContain("Proxima Nova");
  });

  it("reads W3C DTCG tokens ($type inheritance, aliases, typography, dimension objects)", () => {
    const ds = parseFixture("dtcg.tokens.json");
    expect(ds.source).toBe("dtcg");
    expect(role(ds, "primary")).toBe("#1e40af");
    expect(role(ds, "secondary")).toBe("#0d9488");
    expect(role(ds, "background")).toBe("#ffffff");
    expect(ds.fonts).toEqual({ heading: "Playfair Display", body: "Open Sans" });
    expect(ds.radius).toBe(8);
    expect(ds.warnings.some((w) => w.includes("{color.palette.ink}"))).toBe(true);
  });

  it("reads Tokens Studio sets ({alias} across sets, typography, rgba(hex, a), dark set)", () => {
    const ds = parseFixture("tokens-studio.json");
    expect(ds.source).toBe("tokens-studio");
    expect(role(ds, "primary")).toBe("#15803d");
    expect(role(ds, "accent")).toBe("#f97316");
    expect(role(ds, "background")).toBe("#fafaf9");
    expect(role(ds, "foreground")).toBe("#1c1917");
    expect(role(ds, "border")).toBe("#dddcdc");
    expect(ds.colors.find((c) => c.name === "background (dark)")?.value).toBe("#0c0a09");
    expect(ds.fonts).toEqual({ heading: "Bebas Neue", body: "Lato" });
    expect(ds.radius).toBe(10);
  });

  it("reads Style Dictionary JSON ({a.b.value} references, unitless rem sizes)", () => {
    const ds = parseFixture("style-dictionary.json");
    expect(ds.source).toBe("style-dictionary");
    expect(role(ds, "primary")).toBe("#b91c1c");
    expect(role(ds, "secondary")).toBe("#0f2a4a");
    expect(role(ds, "background")).toBe("#fff8ec");
    expect(ds.fonts.body).toBe("Merriweather");
    expect(ds.radius).toBe(4);
  });

  it("reads plain JSON from an AI answer (arrays of {name, hex}, font keys)", () => {
    const json = JSON.stringify({
      name: "Peak Fitness",
      colors: [{ name: "Electric Lime", hex: "C6FF00", usage: "primary buttons" }, { name: "Charcoal", hex: "#212121", role: "text" }],
      fonts: { heading: "Anton", body: "Roboto" },
      logo: "https://example.com/peak.png",
    });
    const ds = parseDesignSystem(json);
    expect(ds.source).toBe("json");
    expect(ds.name).toBe("Peak Fitness");
    expect(ds.colors).toEqual([
      { name: "Electric Lime", value: "#c6ff00", role: "primary" },
      { name: "Charcoal", value: "#212121", role: "foreground" },
    ]);
    expect(ds.fonts).toEqual({ heading: "Anton", body: "Roboto" });
    expect(ds.logoUrl).toBe("https://example.com/peak.png");
  });

  it("accepts JSON with comments and trailing commas", () => {
    const ds = parseDesignSystem('{\n  // brand\n  "primary": "#0055ff",\n  "background": "#fff",\n}');
    expect(role(ds, "primary")).toBe("#0055ff");
    expect(role(ds, "background")).toBe("#ffffff");
  });
});

describe("parseDesignSystem: Tailwind config", () => {
  it("reads theme.extend colors / fontFamily / borderRadius without running the file", () => {
    const ds = parseFixture("tailwind.config.txt", { fileName: "tailwind.config.ts" });
    expect(ds.source).toBe("tailwind");
    expect(ds.name).toBe("Tailwind theme");
    expect(role(ds, "primary")).toBe("#7c2d12");
    expect(role(ds, "accent")).toBe("#0e7490");
    expect(role(ds, "background")).toBe("#fffbf5");
    expect(role(ds, "foreground")).toBe("#1c1917");
    expect(role(ds, "error")).toBe("#dc2626");
    expect(ds.colors.find((c) => c.name === "brand-foreground")?.role).toBeUndefined();
    expect(ds.colors.find((c) => c.name === "brand-light")?.value).toBe("#fdba74");
    expect(ds.fonts).toEqual({ heading: "Abril Fatface", body: "Nunito", mono: "JetBrains Mono" });
    expect(ds.radius).toBe(6);
    expect(ds.warnings.some((w) => w.includes("colors.sky"))).toBe(true);
  });

  it("resolves hsl(var(--x)) colours when the CSS is pasted with the config", () => {
    const text = ":root { --primary: 222.2 47.4% 11.2%; --radius: 0.5rem; }\n\nmodule.exports = { theme: { extend: { colors: { primary: { DEFAULT: 'hsl(var(--primary))' } }, borderRadius: { lg: 'var(--radius)' } } } }";
    const ds = parseDesignSystem(text);
    expect(role(ds, "primary")).toBe("#0f172a");
  });

  it("never evaluates code", () => {
    const g = globalThis as Record<string, unknown>;
    delete g.__dsImportPwned;
    const ds = parseDesignSystem("module.exports = { theme: { colors: { primary: (() => { globalThis.__dsImportPwned = true; return '#000000'; })(), brand: '#123456' } } }");
    expect(g.__dsImportPwned).toBeUndefined();
    expect(role(ds, "primary")).toBe("#123456");
  });

  it("parses JS object literals safely", () => {
    expect(parseJsLiteral("{ a: 1, 'b': [\"x\", ...rest], c: foo.bar, __proto__: { evil: 1 }, d: `t` }")).toEqual({ a: 1, b: ["x"], c: { __expr: "foo.bar" }, d: "t" });
    expect(({} as Record<string, unknown>).evil).toBeUndefined();
  });
});

describe("parseDesignSystem: AI chat answers / Markdown", () => {
  it("reads a ChatGPT-style answer (labels, bold, backticks, fonts, radius, logo)", () => {
    const ds = parseFixture("chatgpt-answer.md");
    expect(ds.source).toBe("markdown");
    expect(ds.name).toBe("Desert Bloom Florist");
    expect(ds.colors.map((c) => [c.name, c.value, c.role])).toEqual([
      ["Primary", "#c2185b", "primary"],
      ["Secondary", "#2e7d32", "secondary"],
      ["Accent", "#ffb300", "accent"],
      ["Background", "#fff8f0", "background"],
      ["Text", "#212121", "foreground"],
      ["Muted gray", "#9e9e9e", "muted"],
    ]);
    expect(ds.fonts).toEqual({ heading: "Playfair Display", body: "Open Sans" });
    expect(ds.radius).toBe(12);
    expect(ds.logoUrl).toBe("https://example.com/brand/desert-bloom-logo.svg");
    expect(ds.warnings).toEqual([]);
  });

  it("reads a Claude-style answer (CSS code block + table), mapping unavailable fonts", () => {
    const ds = parseFixture("claude-answer.md");
    expect(ds.source).toBe("markdown");
    expect(ds.name).toBe("Northwind Legal");
    expect(role(ds, "primary")).toBe("#0b3d91");
    expect(role(ds, "accent")).toBe("#d93226");
    expect(role(ds, "foreground")).toBe("#111827");
    expect(role(ds, "background")).toBe("#ffffff");
    expect(ds.fonts).toEqual({ heading: "Cormorant Garamond", body: "Inter" });
    expect(ds.requestedFonts.body).toBe("Söhne");
    expect(ds.radius).toBe(4);
    expect(ds.warnings).toHaveLength(1);
  });

  it("reads a Gemini-style table (role column, name column, typography table)", () => {
    const ds = parseFixture("gemini-table.md");
    expect(ds.colors.map((c) => [c.name, c.value, c.role])).toEqual([
      ["Ocean Blue", "#0077b6", "primary"],
      ["Seafoam", "#90e0ef", "secondary"],
      ["Coral", "#ff6f59", "accent"],
      ["Shell White", "#fdfcfb", "background"],
      ["Deep Navy", "#03045e", "foreground"],
    ]);
    expect(ds.fonts).toEqual({ heading: "Montserrat", body: "Lato" });
  });

  it("guesses roles for a bare list of hex codes", () => {
    const ds = parseDesignSystem("#1E40AF, #F59E0B, #FFFFFF, #111827, #10B981");
    expect(ds.source).toBe("text");
    expect(role(ds, "primary")).toBe("#1e40af");
    expect(role(ds, "secondary")).toBe("#f59e0b");
    expect(role(ds, "accent")).toBe("#10b981");
    expect(role(ds, "background")).toBe("#ffffff");
    expect(role(ds, "foreground")).toBe("#111827");
  });

  it("ignores role words that aren't fonts and text that isn't a font", () => {
    const ds = parseDesignSystem("Body: 16px\nHeading size: 32px\nPrimary: #ff0000");
    expect(ds.fonts).toEqual({});
    expect(role(ds, "primary")).toBe("#ff0000");
  });
});

describe("parseDesignSystem: limits and edge cases", () => {
  it("warns on empty or unreadable input", () => {
    expect(parseDesignSystem("").warnings[0]).toMatch(/couldn't find any colours/);
    expect(parseDesignSystem("hello there").colors).toEqual([]);
    expect(parseDesignSystem(null).colors).toEqual([]);
  });

  it("keeps at most 24 colours, roles and mid shades first", () => {
    const shades = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
    const palette: Record<string, Record<string, string>> = {};
    ["red", "green", "blue", "amber"].forEach((hue, h) => {
      palette[hue] = {};
      shades.forEach((s, i) => { palette[hue][s] = hslToHex(h * 90, 0.7, 0.95 - i * 0.09); });
    });
    const ds = parseDesignSystem(JSON.stringify({ colors: { primary: "#0000aa", ...palette } }));
    expect(ds.colors).toHaveLength(24);
    expect(ds.colors[0]).toEqual({ name: "primary", value: "#0000aa", role: "primary" });
    expect(ds.colors.slice(1, 9).every((c) => /-(500|600)$/.test(c.name))).toBe(true);
    expect(ds.warnings[0]).toMatch(/Found 41 colours; kept the 24/);
  });

  it("uses the given name, then the file name", () => {
    expect(parseDesignSystem("--primary: #000; --bg: #fff;", { name: "Mine" }).name).toBe("Mine");
    expect(parseDesignSystem("--primary: #000; --bg: #fff;", { fileName: "acme-brand.css" }).name).toBe("Acme Brand");
  });
});

describe("brand kit + validation", () => {
  it("picks the five kit colours by role", () => {
    const ds = parseFixture("shadcn-v3.css");
    expect(brandKitColors(ds)).toEqual(["#2563eb", "#f97316", "#020817", "#ffffff", "#64748b"]);
    // shadcn v4: secondary (#f5f5f5) and foreground (#0a0a0a) are near-duplicates of background / primary.
    expect(brandKitColors(parseFixture("shadcn-v4.css"))).toEqual(["#171717", "#2b7fff", "#ffffff", "#f54900", "#e7000b"]);
    expect(brandKitColors(parseFixture("chatgpt-answer.md"))).toEqual(["#c2185b", "#2e7d32", "#ffb300", "#212121", "#fff8f0"]);
    expect(brandKitColors({ colors: [{ name: "a", value: "#111111" }, { name: "b (dark)", value: "#222222" }] })).toEqual(["#111111"]);
  });

  it("sanitizes a browser payload", () => {
    const res = sanitizeDesignSystem({
      name: "  Acme\n Co  ",
      source: "evil",
      colors: [{ name: "Primary", value: "#ABC", role: "primary" }, { name: "Dup", value: "#aabbcc", role: "primary" }, { name: "Bad", value: "javascript:alert(1)" }, { name: "x", value: "#123456", role: "nope" }],
      fonts: { heading: "playfair display", body: "Comic Sans" },
      radius: "12.345",
      logoUrl: "javascript:alert(1)",
      warnings: ["a", 5],
    });
    expect(res.value).toEqual({
      name: "Acme Co",
      source: "text",
      colors: [{ name: "Primary", value: "#aabbcc", role: "primary" }, { name: "x", value: "#123456" }],
      fonts: { heading: "Playfair Display" },
      radius: 12.35,
      logoUrl: null,
      warnings: ["a"],
    });
    expect(sanitizeDesignSystem({ name: "x", colors: [] }).error).toBeTruthy();
    expect(sanitizeDesignSystem("nope").error).toBeTruthy();
    expect(sanitizeDesignSystem({ colors: Array.from({ length: 40 }, (_, i) => ({ name: String(i), value: hslToHex(i * 9, 0.5, 0.5) })) }).value?.colors).toHaveLength(24);
    expect(sanitizeDesignSystem({ colors: [{ value: "#000" }], logoUrl: "https://cdn.example.com/logo.png" }).value?.logoUrl).toBe("https://cdn.example.com/logo.png");
    expect(sanitizeDesignSystem({ colors: [{ value: "#000" }], logoUrl: "http://insecure.example.com/logo.png" }).value?.logoUrl).toBeNull();
  });
});
