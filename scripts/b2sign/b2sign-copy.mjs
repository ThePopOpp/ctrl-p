// Customer-facing copy for imported B2Sign products, written from the option
// structure only (sizes, materials, options, turnaround). Nothing is copied from
// B2Sign's site. Reuses the 4over helpers so both vendors read the same way.

import { designerSurfaces, features, productListFields, specifications, summarize, tags } from "../import-4over-lib.mjs";

const list = (items) => (items.length <= 2 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const orList = (items) => (items.length <= 2 ? items.join(" or ") : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`);

/** Stock values that are kit choices ("Stand + Insert", "Graphic Only"), not print materials. */
const KIT_CHOICE = /\b(stand|insert|frame|graphic|hardware|kit|only|package|set|case|bag)\b/i;

/** "10x20ft Custom Booth 03" → "10×20 ft". */
function boothSize(name) {
  const m = /(\d+)\s*x\s*(\d+)\s*ft/i.exec(name);
  return m ? `${m[1]}×${m[2]} ft` : null;
}

/** "Event Tent Frame (Hardware Only)" → "Event Tent Frame". */
const withoutHardwareOnly = (name) => name.replace(/\s*\((?:hardware|frame)\s+only\)\s*/i, " ").replace(/\s+/g, " ").trim();

/** Who it's for and what it's for, per category, one sentence. */
const CATEGORY_LINE = {
  "dry-erase": "Write on it, wipe it clean and use it again.",
  "reflective-signs": "Reflective material lights up in headlights, so it reads at night.",
  "vehicle-graphics": "Made for vehicles, applied to clean, smooth paint.",
  transfers: "Press onto shirts, bags and hats with a heat press. No weeding.",
  flags: "Made for outdoor use and sized to catch the eye from the road.",
  tents: "Sets up fast for events, markets and job sites.",
  "table-covers": "Fits a standard event table and folds for travel.",
  displays: "Built for trade shows, lobbies and events, and quick to set up.",
  "banner-stands": "Sets up in minutes and packs into its own case.",
};

/**
 * Product fields for a B2Sign import: short + long description, specifications,
 * features, tags, list fields, and designer settings.
 */
export function b2Content({ name, category, item, rows, method, quoteOnly = false }) {
  if (quoteOnly) return quoteOnlyContent(name, category);

  const s = summarize(rows, method);
  const printed = item?.printable !== false;
  const choices = s.stocks.filter((x) => KIT_CHOICE.test(x));
  const materials = s.stocks.filter((x) => !KIT_CHOICE.test(x));
  const both = s.colorspecs.some((c) => /^4\/4/.test(c));
  const single = s.colorspecs.some((c) => /^4\/0/.test(c));
  const sides = both ? (single ? "one or both sides" : "both sides") : single ? "one side" : null;
  const sizeText =
    s.method === "sq_in" && s.range
      ? `any size from ${s.range.wmin}"×${s.range.hmin}" up to ${s.range.wmax}"×${s.range.hmax}"`
      : s.baseSizes.length === 1
        ? s.baseSizes[0]
        : s.baseSizes.length
          ? `${s.baseSizes.length} sizes`
          : null;

  const sentences = [];
  if (category === "trade-show-booths") {
    const size = boothSize(name);
    sentences.push(`A ready-made ${size ? `${size} ` : ""}trade show booth layout with your graphics printed in full color.`);
    if (choices.length) sentences.push(`Order it as ${orList(choices.map((c) => c.toLowerCase()))}, so you can reuse a frame you already own.`);
  } else if (!printed && category === "supplies") {
    sentences.push(`${name}: a bulk supply for sign shops and print shops.`);
  } else if (!printed) {
    sentences.push(`${withoutHardwareOnly(name)}, sold on its own without a printed graphic.`);
    sentences.push("Use it to replace a lost or damaged part, or pair it with a new print from us.");
  } else {
    sentences.push(`${name}, printed in full color${sides ? ` on ${sides}` : ""}.`);
    if (materials.length) sentences.push(`Made on ${list(materials)}.`);
    if (choices.length) sentences.push(`Comes as ${orList(choices)}.`);
  }
  if (CATEGORY_LINE[category] && printed) sentences.push(CATEGORY_LINE[category]);
  if (s.method === "sq_in" && s.range) sentences.push(`Made to order in ${sizeText}.`);
  else if (s.baseSizes.length > 1) sentences.push(`Available in ${list(s.baseSizes.slice(0, 6))}${s.baseSizes.length > 6 ? " and more" : ""}.`);
  else if (s.baseSizes.length === 1 && /\d/.test(s.baseSizes[0])) sentences.push(`Size: ${s.baseSizes[0]}.`);
  const options = [...s.addonGroups].filter(([, labels]) => labels.size).map(([g]) => g.toLowerCase());
  if (options.length) sentences.push(`Options include ${list(options.slice(0, 5))}.`);
  const fastest = s.turnaround[0];
  if (fastest) sentences.push(`Production time: ${fastest.label.replace(/^Standard \((.*)\)$/, "$1").toLowerCase()}.`);

  const shortParts = [
    materials.length ? list(materials) : choices.length ? orList(choices) : null,
    sizeText,
    printed ? (sides ? `printed ${sides}` : "printed in full color") : category === "supplies" ? "bulk supply" : "hardware only",
  ].filter(Boolean);

  // Specs: the 4over set, with the B2Sign differences (kit choices aren't materials; unprinted items).
  const specs = specifications(s)
    .map((row) => {
      if (/^Materials?$/.test(row.label)) {
        if (!materials.length) return choices.length ? { label: "Comes as", value: choices.join(", ") } : null;
        return { label: materials.length > 1 ? "Materials" : "Material", value: materials.join(", ") };
      }
      if (row.label === "Printing") return printed ? { label: "Printing", value: row.value || "Full color" } : null;
      return row;
    })
    .filter(Boolean);
  if (materials.length && choices.length) specs.splice(1, 0, { label: "Comes as", value: choices.join(", ") });

  const designer = printed && category !== "trade-show-booths" && category !== "supplies";
  const tagSet = new Set(tags(category, null, s));
  if (!printed) tagSet.add(category === "supplies" ? "supplies" : "hardware");

  return {
    short_description: shortParts.join(" · "),
    description: sentences.join(" "),
    specifications: specs,
    features: features(s),
    tags: [...tagSet],
    lists: productListFields(s),
    customizer_enabled: designer,
    designer_surfaces: designer ? designerSurfaces(rows, s, category) : [],
  };
}

function quoteOnlyContent(name, category) {
  const lit = /lit/i.test(name);
  const metal = /metal/i.test(name);
  return {
    short_description: "Built to your design · custom quote",
    description: [
      `${name}, built to your design and size.`,
      lit ? "LED lighting is built in, so the sign reads day and night." : metal ? "Cut from metal for a clean, permanent finish indoors or out." : "",
      "Every sign is quoted individually: send us the wording, size and where it will go, and we'll reply with a price and a proof.",
    ].filter(Boolean).join(" "),
    specifications: [
      { label: "Pricing", value: "Custom quote" },
      { label: "Artwork", value: "We prepare a proof for your approval before production" },
      { label: "Production time", value: "Quoted with your sign" },
    ],
    features: [],
    tags: [category, "custom-quote"],
    lists: {},
    customizer_enabled: false,
    designer_surfaces: [],
  };
}
