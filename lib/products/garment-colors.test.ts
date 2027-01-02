import { describe, expect, it } from "vitest";

import { colorBackImage, colorImage, colorLabel, colorsForStyle, garmentColors, photoUrl, resolveColor } from "./garment-colors";

const attrs = {
  garment_colors: [
    { name: "Black", hex: "#111111" },
    { name: "White", hex: "#FFF" },
    { name: "Black / White", hex: "#111111", hex2: "#ffffff", styles: ["Trucker (Mesh Back)"] },
    { name: "black", hex: "#000000" }, // duplicate name
    { name: "Bad", hex: "red" },
    { hex: "#123456" },
    "junk",
  ],
};

describe("garmentColors", () => {
  it("keeps valid, unique colors and normalizes hex", () => {
    const c = garmentColors(attrs);
    expect(c.map((x) => x.name)).toEqual(["Black", "White", "Black / White"]);
    expect(c[1].hex).toBe("#ffffff");
    expect(c[2]).toMatchObject({ hex2: "#ffffff", styles: ["Trucker (Mesh Back)"] });
  });
  it("handles missing or odd attributes", () => {
    expect(garmentColors(null)).toEqual([]);
    expect(garmentColors([])).toEqual([]);
    expect(garmentColors({ garment_colors: "Black" })).toEqual([]);
  });
});

describe("colorsForStyle / resolveColor", () => {
  const c = garmentColors(attrs);
  it("limits style-only colors", () => {
    expect(colorsForStyle(c, "Dad Hat (Unstructured)").map((x) => x.name)).toEqual(["Black", "White"]);
    expect(colorsForStyle(c, "trucker (mesh back)").map((x) => x.name)).toEqual(["Black", "White", "Black / White"]);
  });
  it("keeps a valid choice, otherwise falls back to the first", () => {
    expect(resolveColor(c, "Trucker (Mesh Back)", "black / white")?.name).toBe("Black / White");
    expect(resolveColor(c, "Dad Hat (Unstructured)", "Black / White")?.name).toBe("Black");
    expect(resolveColor([], "x", "Black")).toBeNull();
  });
});

describe("photos", () => {
  const host = "https://example.supabase.co/storage/v1/object/public/artwork/products/apparel";
  const tee = `${host}/tee-black.webp`;
  const flat = `${host}/flat-bill-black.webp`;
  const c = garmentColors({
    garment_colors: [
      { name: "Black", hex: "#111", image: tee, images: { "Flat Bill Snapback": flat, "Rope Hat": "http://insecure.test/x.png", "": `${host}/blank.webp` } },
      { name: "White", hex: "#fff", image: "javascript:alert(1)", images: [`${host}/x.webp`] },
      { name: "Red", hex: "#f00", image: `${host}/red"><script>.webp` },
    ],
  });
  it("keeps https photos only", () => {
    expect(c[0].image).toBe(tee);
    expect(c[0].images).toEqual({ "Flat Bill Snapback": flat });
    expect(c[1]).toMatchObject({ image: null, images: {} });
    expect(c[2].image).not.toMatch(/["<>]/);
    expect(photoUrl("/designer/tee.png")).toBeNull();
    expect(photoUrl("https://user:pw@example.com/a.png")).toBeNull();
    expect(photoUrl("https://example.com/a b.png")).toBeNull();
  });
  it("picks the style's photo, then the default, else null", () => {
    expect(colorImage(c[0], "flat bill snapback")).toBe(flat);
    expect(colorImage(c[0], "Dad Hat (Unstructured)")).toBe(tee);
    expect(colorImage(c[0], null)).toBe(tee);
    expect(colorImage(c[1], "Flat Bill Snapback")).toBeNull();
    expect(colorImage(null, "x")).toBeNull();
  });
  it("picks the style's back photo, with no fallback to the front", () => {
    const back = "https://example.com/long-sleeve-tee-back-black.webp";
    const [k] = garmentColors({ garment_colors: [{ name: "Black", hex: "#111", image: tee, back_images: { "Long Sleeve Tee": back, "Rope Hat": "http://insecure.test/b.png" } }] });
    expect(k.back_images).toEqual({ "Long Sleeve Tee": back });
    expect(colorBackImage(k, "long sleeve tee")).toBe(back);
    expect(colorBackImage(k, "Classic Cotton Tee")).toBeNull();
    expect(colorBackImage(null, "Long Sleeve Tee")).toBeNull();
  });
  it("colors without photos still validate", () => {
    expect(garmentColors(attrs)[0]).toEqual({ name: "Black", hex: "#111111", hex2: null, styles: [], image: null, images: {}, back_images: {} });
  });
});

describe("colorLabel", () => {
  it("names hats and shirts", () => {
    expect(colorLabel("Custom Hats")).toBe("Hat Color");
    expect(colorLabel("Custom T-Shirts")).toBe("Shirt Color");
    expect(colorLabel("Yard Signs")).toBe("Sign Color");
    expect(colorLabel("Custom Design Tees")).toBe("Shirt Color");
  });
});
