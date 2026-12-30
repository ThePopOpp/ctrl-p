// Prompt builders for Gemini image generation (lib/ai/gemini-image.ts).
// Pure and browser-safe. Two uses:
//   customerMockupPrompt: the customer's design (reference image 1) printed on
//     the product, photographed in a real scene.
//   productPhotoPrompt: a catalog photo of the product itself (staff).
// Both demand photorealism, true scale and material, and an exact copy of any
// supplied artwork.

export const MOCKUP_SCENES = [
  { key: "storefront_window", label: "Storefront window" },
  { key: "event_booth", label: "Event booth" },
  { key: "front_yard", label: "Front yard / lawn" },
  { key: "office_wall", label: "Office wall" },
  { key: "trade_show", label: "Trade show" },
  { key: "outdoor_street", label: "Outdoor street" },
  { key: "close_up", label: "Close-up detail" },
  { key: "studio_white", label: "Studio white background" },
] as const;

export type MockupScene = (typeof MOCKUP_SCENES)[number]["key"];

export function isMockupScene(value: unknown): value is MockupScene {
  return typeof value === "string" && MOCKUP_SCENES.some((s) => s.key === value);
}

const SCENE_SETTINGS: Record<MockupScene, string> = {
  storefront_window:
    "a real small-business storefront on a sunny afternoon, seen from the sidewalk; the product is displayed in or on the shop window, with faint natural reflections on the glass that never hide the artwork",
  event_booth:
    "an indoor community event or farmers-market booth with a folding table, tablecloth and a few blurred visitors in the background; the product is set up as part of the booth display",
  front_yard:
    "a well-kept suburban front lawn with a house softly out of focus behind; the product is placed where it would really be used outdoors, in natural daylight",
  office_wall:
    "a modern, bright office or lobby; the product is mounted or placed on/against a painted wall at a realistic height",
  trade_show:
    "a busy convention-center trade show hall with carpeted aisles, neighbouring booths and overhead lighting; the product is part of an exhibitor booth",
  outdoor_street:
    "a city sidewalk outside a café or shop, eye-level street photography in soft daylight, with the product set up where passers-by would see it",
  close_up:
    "a tight, detailed close-up of the product in a real environment, shallow depth of field, showing the print quality, edges and material surface up close",
  studio_white:
    "a seamless pure-white photo studio sweep with soft, even softbox lighting and a gentle natural contact shadow; nothing else in frame",
};

export type MockupProductInfo = {
  /** Product name, e.g. "Yard Signs". */
  name: string;
  category?: string | null;
  /** Material / stock, e.g. "4mm Coroplast", "13oz Vinyl", "16pt Matte". */
  material?: string | null;
  /** Print area size in inches. */
  widthIn?: number | null;
  heightIn?: number | null;
  /** Extra spec words worth naming (sides, finish, hardware). */
  details?: string | null;
};

const inchesText = (n: number) => `${Number(n.toFixed(2))}"`;

/** "24" × 18" (2 ft × 1.5 ft)" with a plain-language sense of scale. */
export function sizeDescription(widthIn?: number | null, heightIn?: number | null): string | null {
  const w = Number(widthIn);
  const h = Number(heightIn);
  if (!(w > 0) || !(h > 0)) return null;
  const longest = Math.max(w, h);
  const ft = (n: number) => `${Number((n / 12).toFixed(2))} ft`;
  const sense =
    longest <= 4 ? "small enough to hold between two fingers"
    : longest <= 12 ? "hand-held size, roughly the size of a sheet of letter paper or smaller"
    : longest <= 30 ? "about the size of a large poster; an adult's torso is a good scale reference"
    : longest <= 72 ? "large; roughly as tall or wide as an adult person"
    : "very large; several metres across, it dwarfs a person standing next to it";
  return `${inchesText(w)} wide × ${inchesText(h)} tall (${ft(w)} × ${ft(h)}), ${sense}`;
}

type MaterialRule = { test: RegExp; text: string };

const MATERIAL_RULES: MaterialRule[] = [
  { test: /coroplast|corrugated|yard sign|h-?stake/, text: "corrugated plastic (Coroplast) board: matte surface with the fine parallel internal flutes faintly visible, especially at the cut edges and in raking light" },
  { test: /mesh/, text: "perforated vinyl mesh banner: a fine grid of tiny holes lets light and wind through, visible up close, while the print still reads clearly from a distance" },
  { test: /fabric|polyester|tension|dye.?sub|feather|teardrop|flag/, text: "printed polyester fabric: soft woven texture, slight drape and natural folds, colors dyed into the weave" },
  { test: /vinyl|banner|blockout/, text: "heavy 13oz vinyl banner material: slight satin sheen, flexible, with hemmed edges and metal grommets where it is hung" },
  { test: /alumin|dibond|acm|metal/, text: "aluminum composite panel: perfectly flat, crisp clean edges and a subtle satin reflection" },
  { test: /pvc|sintra|foam ?board|gator/, text: "rigid white PVC / foam board: smooth matte surface and clean square edges with visible board thickness" },
  { test: /acrylic|plexi/, text: "clear acrylic: glossy surface, polished edges catching the light, realistic reflections" },
  { test: /canvas/, text: "gallery-wrapped canvas: visible canvas weave and the image wrapping around the wooden stretcher bar edges" },
  { test: /magnet/, text: "flexible vehicle-magnet material: slightly rounded corners, matte surface lying flat on painted metal" },
  { test: /sticker|decal|label/, text: "printed adhesive vinyl: thin, glossy or matte laminate, cleanly die-cut edge" },
  { test: /bottle|tumbler|mug/, text: "a powder-coated aluminum drinkware body: the print follows the curve of the cylinder with natural highlights" },
  { test: /hat|cap|beanie/, text: "a structured cap: the decoration sits on the fabric crown and follows its curve, with realistic stitching or print texture" },
  { test: /pt\b|card ?stock|paper|business card|matte|gloss|silk|uncoated|cotton|kraft|postcard|flyer|poster/, text: "printed paper / card stock: true paper thickness visible at the edges, a matte or glossy surface as specified, crisp trimmed edges" },
];

/** A sentence describing how the material should look, from its name and category. */
export function materialDescription(product: Pick<MockupProductInfo, "name" | "category" | "material">): string {
  const words = [product.material, product.name, product.category].filter(Boolean).join(" ").toLowerCase();
  const rule = MATERIAL_RULES.find((r) => r.test.test(words));
  const base = rule?.text ?? "the real printed material, with a believable surface texture and edges";
  return product.material ? `${product.material} — ${base}` : base;
}

const DISPLAY_RULES: MaterialRule[] = [
  { test: /a-?frame|sandwich board|sidewalk sign/, text: "standing as an A-frame sidewalk sign with the printed panel in its frame" },
  { test: /yard sign|lawn sign/, text: "pushed into the ground on a wire H-stake" },
  { test: /feather|teardrop|flag/, text: "flying on its flag pole with the base on the ground, fabric gently shaped by a breeze" },
  { test: /retractable|roll.?up|x-?stand|pop.?up|tension|step.?repeat|backdrop/, text: "set up on its display stand, standing on the floor" },
  { test: /pole banner/, text: "hanging from brackets on a street light pole" },
  { test: /banner/, text: "hung flat and taut with zip ties or bungees through its grommets" },
  { test: /table ?top/, text: "standing on a table" },
  { test: /business card|card/, text: "a few cards casually arranged, one in front at a slight angle, showing the printed face" },
  { test: /poster|print|wall art|canvas|framed/, text: "mounted on the wall at eye level" },
  { test: /bottle|tumbler|mug/, text: "standing upright on a surface, label side facing the camera" },
  { test: /hat|cap|beanie/, text: "worn or resting on a surface, decorated side facing the camera" },
  { test: /sign|board|panel/, text: "mounted or placed where a real sign of this size would go" },
];

export function displayDescription(product: Pick<MockupProductInfo, "name" | "category">): string {
  const words = [product.name, product.category].filter(Boolean).join(" ").toLowerCase();
  return DISPLAY_RULES.find((r) => r.test.test(words))?.text ?? "displayed the way this product is normally used";
}

const PHOTO_RULES = [
  "Ultra-photorealistic photograph, indistinguishable from a real DSLR photo: natural, physically plausible lighting and shadows, true-to-life colors, realistic depth of field and lens perspective.",
  "Correct real-world scale: size the product exactly as stated relative to people, doors, furniture and surroundings.",
  "Accurate perspective and geometry: the printed surface keeps its true proportions (no stretching), and it bends, drapes or reflects only the way the real material would.",
  "Show realistic material texture and edges as described.",
  "No added text, captions, logos, watermarks, borders, mock UI or brand names anywhere in the image other than what is in the supplied artwork.",
];

const FIDELITY_RULES = [
  "The FIRST attached image is the customer's exact print-ready artwork. Reproduce it on the printed surface EXACTLY: every word spelled identically, same fonts, same layout, same colors, same logos and images, same proportions and crop.",
  "Do not redraw, restyle, translate, simplify, add to or remove anything from the artwork. Do not invent extra text. If text is small, keep it sharp and legible rather than changing it.",
  "The artwork fills the whole printable face of the product edge to edge, oriented upright exactly as supplied.",
];

export type CustomerMockupInput = MockupProductInfo & { scene: MockupScene; hasProductReference?: boolean };

/** Prompt for the customer's design photographed on the product in a scene. */
export function customerMockupPrompt(input: CustomerMockupInput): string {
  const size = sizeDescription(input.widthIn, input.heightIn);
  const lines = [
    `Create a photorealistic product photograph of a custom-printed ${input.name}${input.category ? ` (${input.category})` : ""}.`,
    `Product: ${input.name}${size ? `, printed area ${size}` : ""}.`,
    `Material: ${materialDescription(input)}.`,
    input.details ? `Specification: ${input.details}.` : null,
    `How it is shown: ${displayDescription(input)}.`,
    `Scene: ${SCENE_SETTINGS[input.scene]}.`,
    ...FIDELITY_RULES,
    input.hasProductReference
      ? "The SECOND attached image shows the blank product (shape, hardware, construction). Match that physical product exactly and place the artwork on its printable face."
      : null,
    ...PHOTO_RULES,
    "Keep the printed artwork the clear focal point, unobstructed and in sharp focus.",
  ];
  return lines.filter(Boolean).join("\n");
}

export type ProductPhotoInput = {
  product: MockupProductInfo;
  scene: MockupScene;
  /** Staff-typed setting; replaces the preset scene. */
  customScene?: string | null;
  hasReference?: boolean;
  /** Branded sample artwork (lib/design/showcase.ts showcaseArt); replaces the generic sample design. */
  showcase?: { design: string; hasLogo?: boolean } | null;
};

/** Prompt for a catalog photo of the product (no customer artwork). */
export function productPhotoPrompt({ product, scene, customScene, hasReference, showcase }: ProductPhotoInput): string {
  const size = sizeDescription(product.widthIn, product.heightIn);
  const lines = [
    `Create a photorealistic e-commerce product photograph of ${product.name}${product.category ? ` (${product.category})` : ""}, as sold by a professional print and sign shop.`,
    size ? `Size: ${size}.` : null,
    `Material: ${materialDescription(product)}.`,
    product.details ? `Specification: ${product.details}.` : null,
    `How it is shown: ${displayDescription(product)}.`,
    `Scene: ${customScene?.trim() ? customScene.trim().replace(/\.$/, "") : SCENE_SETTINGS[scene]}.`,
    showcase
      ? [
          showcase.design,
          showcase.hasLogo ? "The attached image is the business's real logo: reproduce it faithfully in the artwork (same shape, letters and colors), sized like a real logo, not distorted." : null,
          "The sample artwork is a professional, finished design that fits the product's shape and is printed crisply on its printable face.",
        ].filter(Boolean).join("\n")
      : hasReference
      ? "The attached image is a reference photo of this exact product. Keep its shape, construction, hardware and any printed artwork exactly the same (same text, logos and colors); only improve the photography and setting."
      : "Print a tasteful, generic sample design on the product: simple abstract shapes and color blocks only, with no readable words, no letters, no numbers and no logos.",
    ...PHOTO_RULES,
    "Professional catalog quality: the product is centered, fully visible and in sharp focus.",
  ];
  return lines.filter(Boolean).join("\n");
}
