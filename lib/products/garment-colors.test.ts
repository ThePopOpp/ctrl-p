import { describe, expect, it } from "vitest";

import { colorLabel, colorsForStyle, garmentColors, resolveColor } from "./garment-colors";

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

describe("colorLabel", () => {
  it("names hats and shirts", () => {
    expect(colorLabel("Custom Hats")).toBe("Hat Color");
    expect(colorLabel("Custom T-Shirts")).toBe("Shirt Color");
    expect(colorLabel("Yard Signs")).toBe("Sign Color");
    expect(colorLabel("Custom Design Tees")).toBe("Shirt Color");
  });
});
