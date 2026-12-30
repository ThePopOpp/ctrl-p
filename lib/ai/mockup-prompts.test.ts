import { describe, expect, it } from "vitest";

import {
  MOCKUP_SCENES,
  customerMockupPrompt,
  displayDescription,
  isMockupScene,
  materialDescription,
  productPhotoPrompt,
  sizeDescription,
} from "@/lib/ai/mockup-prompts";
import { nearestAspectRatio, parseDataUrl } from "@/lib/ai/gemini-image";

describe("scenes", () => {
  it("has the eight scenes and validates keys", () => {
    expect(MOCKUP_SCENES.map((s) => s.key)).toEqual([
      "storefront_window", "event_booth", "front_yard", "office_wall", "trade_show", "outdoor_street", "close_up", "studio_white",
    ]);
    expect(isMockupScene("front_yard")).toBe(true);
    expect(isMockupScene("moon")).toBe(false);
    expect(isMockupScene(null)).toBe(false);
  });
});

describe("sizeDescription", () => {
  it("states inches, feet and a sense of scale", () => {
    const s = sizeDescription(24, 18)!;
    expect(s).toContain('24" wide × 18" tall');
    expect(s).toContain("2 ft × 1.5 ft");
    expect(s).toContain("poster");
    expect(sizeDescription(3.5, 2)).toContain("fingers");
    expect(sizeDescription(96, 36)).toContain("person");
  });
  it("returns null without a usable size", () => {
    expect(sizeDescription(null, 10)).toBeNull();
    expect(sizeDescription(0, 10)).toBeNull();
  });
});

describe("materialDescription", () => {
  it("names coroplast flutes, vinyl sheen, mesh perforation and fabric weave", () => {
    expect(materialDescription({ name: "Yard Signs", material: "4mm Coroplast" })).toMatch(/flutes/);
    expect(materialDescription({ name: "13oz Banners" })).toMatch(/sheen/);
    expect(materialDescription({ name: "Mesh Banners" })).toMatch(/holes|perforated/);
    expect(materialDescription({ name: "Feather Flag" })).toMatch(/weave/);
    expect(materialDescription({ name: "Business Cards", material: "16pt Matte" })).toMatch(/paper/);
  });
  it("falls back to a generic description", () => {
    expect(materialDescription({ name: "Thing" })).toMatch(/real printed material/);
  });
});

describe("displayDescription", () => {
  it("places products the way they are used", () => {
    expect(displayDescription({ name: "Yard Signs" })).toMatch(/H-stake/);
    expect(displayDescription({ name: "A-Frame Signs" })).toMatch(/A-frame/);
    expect(displayDescription({ name: "Retractable Banner Stands" })).toMatch(/stand/);
    expect(displayDescription({ name: "13oz Banners" })).toMatch(/grommets/);
  });
});

describe("customerMockupPrompt", () => {
  const prompt = customerMockupPrompt({
    name: "Yard Signs",
    category: "signage",
    material: "4mm Coroplast",
    widthIn: 24,
    heightIn: 18,
    scene: "front_yard",
  });

  it("demands photorealism, scale and exact artwork", () => {
    expect(prompt).toMatch(/photorealistic/i);
    expect(prompt).toMatch(/natural, physically plausible lighting/);
    expect(prompt).toMatch(/Correct real-world scale/);
    expect(prompt).toMatch(/perspective/);
    expect(prompt).toMatch(/EXACTLY/);
    expect(prompt).toMatch(/No added text/);
    expect(prompt).toMatch(/watermarks/);
    expect(prompt).toContain('24" wide × 18" tall');
    expect(prompt).toMatch(/flutes/);
    expect(prompt).toMatch(/suburban front lawn/);
    expect(prompt).not.toMatch(/SECOND attached image/);
  });

  it("mentions the product reference only when one is attached", () => {
    const withRef = customerMockupPrompt({ name: "Banner", scene: "trade_show", hasProductReference: true });
    expect(withRef).toMatch(/SECOND attached image/);
  });
});

describe("productPhotoPrompt", () => {
  it("asks for a sample design without words when there is no reference", () => {
    const p = productPhotoPrompt({ product: { name: "Feather Flags", widthIn: 22, heightIn: 90 }, scene: "outdoor_street" });
    expect(p).toMatch(/no readable words/);
    expect(p).toMatch(/photorealistic/i);
    expect(p).toMatch(/weave/);
  });
  it("keeps the reference product exactly when one is attached", () => {
    const p = productPhotoPrompt({ product: { name: "Business Cards" }, scene: "studio_white", hasReference: true });
    expect(p).toMatch(/reference photo of this exact product/);
    expect(p).toMatch(/pure-white/);
  });
});

describe("gemini helpers", () => {
  it("parses data URLs", () => {
    expect(parseDataUrl("data:image/png;base64,iVBORw0KGgo=")).toEqual({ mimeType: "image/png", data: "iVBORw0KGgo=" });
    expect(parseDataUrl("https://example.com/a.png")).toBeNull();
  });
  it("picks the nearest supported aspect ratio", () => {
    expect(nearestAspectRatio(24, 18)).toBe("4:3");
    expect(nearestAspectRatio(18, 24)).toBe("3:4");
    expect(nearestAspectRatio(100, 100)).toBe("1:1");
    expect(nearestAspectRatio(96, 36)).toBe("21:9");
    expect(nearestAspectRatio(0, 5)).toBe("4:3");
  });
});

describe("productPhotoPrompt: custom scene and showcase", () => {
  it("uses staff's own scene words instead of the preset", () => {
    const p = productPhotoPrompt({ product: { name: "Yard Signs" }, scene: "studio_white", customScene: "on a desert lawn at golden hour." });
    expect(p).toContain("Scene: on a desert lawn at golden hour.");
    expect(p).not.toMatch(/seamless white/i);
  });
  it("prints the showcase design and mentions the attached logo", () => {
    const design = 'The printed artwork on the product is a sample design for the real business "Redial": a sign "Every call".';
    const withLogo = productPhotoPrompt({ product: { name: "Yard Signs" }, scene: "outdoor_street", showcase: { design, hasLogo: true } });
    expect(withLogo).toContain(design);
    expect(withLogo).toMatch(/attached image is the business's real logo/);
    expect(withLogo).not.toMatch(/generic sample design/i);
    const noLogo = productPhotoPrompt({ product: { name: "Yard Signs" }, scene: "outdoor_street", showcase: { design } });
    expect(noLogo).not.toMatch(/real logo/);
  });
});
