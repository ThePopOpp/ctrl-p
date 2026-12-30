// Pure helpers for scripts/import-4over.mjs (no I/O, no Supabase). Split out so
// the parsers and price math can be unit tested (scripts/import-4over.test.ts).
//
// The price math mirrors lib/pricing/product-price.ts + lib/pricing/calculate.ts
// exactly (applyRounding, buildRetailMatrix, fromPrice, the base part of
// quoteProductPrice). The test suite checks both agree on every imported product.

// ─── CSV (RFC 4180) ──────────────────────────────────────────────────────────

/** Parse CSV text into rows of fields. Handles quotes, "" escapes, commas and newlines inside quotes, CRLF, a BOM. */
export function parseCsv(text) {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"' && field === "") {
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\r" || c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      if (c === "\r" && src[i + 1] === "\n") i++;
    } else {
      field += c;
    }
    i++;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  // Drop blank lines (a lone empty field).
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

/** CSV text → objects keyed by the header row. */
export function csvObjects(text) {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

// ─── Small helpers ───────────────────────────────────────────────────────────

/** "All 4 Corners (Top)" → "all-4-corners-top". */
export function kebab(s) {
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[‘’“”"']/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Round to n decimals (the numeric(…, n) precision of the target column). */
export const roundTo = (v, n) => (v === null ? null : Math.round(v * 10 ** n) / 10 ** n);

const normQuotes = (s) => String(s).replace(/[“”″]/g, '"').replace(/[‘’′]/g, "'");

/** "Size: 24\" x 18\"; Coating: No Coating" → [{name:"Size", value:"24\" x 18\""}, …] */
export function parseOtherSpecs(text) {
  if (!text) return [];
  return String(text)
    .split(/;\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const i = part.indexOf(":");
      return i === -1 ? { name: part, value: "" } : { name: part.slice(0, i).trim(), value: part.slice(i + 1).trim() };
    });
}

/** '32" x 123" (12 ft Regular)' or '34 x 44' → { w: 32, h: 123 } | null */
export function parseDims(text) {
  const m = normQuotes(text ?? "").match(/(\d+(?:\.\d+)?)\s*"?\s*[xX×]\s*(\d+(?:\.\d+)?)/);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
}

const NONE_RE = /^(none|no)\b/i;
/** A "nothing extra" choice ("None", "No", "No Grommets", "None (Pole Not Included)"). */
export const isNoneLabel = (label) => NONE_RE.test(String(label ?? "").trim());

// ─── Add-ons ─────────────────────────────────────────────────────────────────

/**
 * Parse the CSV "Finishing / Add-on Options" text:
 *   "Grommets: None / All 4 Corners (+$0.48 ea) | Contour Cut: No / Yes (+$0.001876/sq in = $0.2701/sq ft)"
 * → [{ group, options: [{ label, price, unit }] }]. unit: each | sq_ft; price per piece or per sq ft.
 */
export function parseAddonText(text) {
  if (!text) return [];
  const groups = [];
  for (const rawGroup of String(text).split(/\s+\|\s+/)) {
    const g = rawGroup.trim();
    if (!g) continue;
    const i = g.indexOf(":");
    if (i === -1) continue;
    const group = g.slice(0, i).trim();
    const options = g
      .slice(i + 1)
      .split(/\s+\/\s+/)
      .map((o) => o.trim())
      .filter(Boolean)
      .map(parseAddonOption);
    if (group && options.length) groups.push({ group, options });
  }
  return groups;
}

const PRICE_RE = /\s*\(\+\$([\d.]+)(?:\s*ea|\/sq in(?:\s*=\s*\$([\d.]+)\/sq ft)?|\/sq ft)\)\s*$/i;

function parseAddonOption(text) {
  const m = text.match(PRICE_RE);
  if (!m) return { label: text, price: 0, unit: "each" };
  const label = text.slice(0, m.index).trim();
  const raw = m[0];
  if (/sq in/i.test(raw)) {
    // Price per square inch → per square foot (the unit PriceAddon uses).
    return { label, price: roundTo(Number(m[1]) * 144, 6), unit: "sq_ft" };
  }
  if (/sq ft/i.test(raw)) return { label, price: Number(m[1]), unit: "sq_ft" };
  return { label, price: Number(m[1]), unit: "each" };
}

/** 4over's own "which finishing sub-groups apply" selector; not a customer choice. */
const SELECTOR_GROUP_RE = /^finish options?$/i;

/**
 * Parsed groups → PriceAddon[] plus "included" notes.
 * - "Finish Options" selector groups are dropped.
 * - A single unpriced option is included as standard ("Grommets: Corners Only").
 * - A single priced option becomes optional: the option first (default), then "None".
 * - Otherwise "None"/"No" choices move to the front so the first option is the default.
 * Every option keeps its place in the group; the product page shows one picker per group
 * and defaults to the first option.
 */
export function addonsFromGroups(groups) {
  const addons = [];
  const included = [];
  const seen = new Set();
  for (const { group, options } of groups) {
    if (SELECTOR_GROUP_RE.test(group)) continue;
    let opts = options;
    if (opts.length === 1 && !opts[0].price) {
      included.push({ group, label: opts[0].label });
      continue;
    }
    if (opts.length === 1) {
      opts = [opts[0], { label: "None", price: 0, unit: "each" }];
    } else {
      opts = [...opts.filter((o) => isNoneLabel(o.label)), ...opts.filter((o) => !isNoneLabel(o.label))];
    }
    for (const o of opts) {
      let key = `${kebab(group)}-${kebab(o.label)}`;
      for (let n = 2; seen.has(key); n++) key = `${kebab(group)}-${kebab(o.label)}-${n}`;
      seen.add(key);
      addons.push({ key, group, label: o.label, price: o.price, unit: o.unit });
    }
  }
  return { addons, included };
}

/** Add-ons from the JSON product (oc/optNames) when the CSV has none. */
export function addonGroupsFromJson(jsonProduct) {
  if (!jsonProduct?.oc || !jsonProduct?.optNames) return [];
  const groups = [];
  for (const [gid, opts] of Object.entries(jsonProduct.oc)) {
    const group = jsonProduct.optNames[gid];
    if (!group) continue;
    const options = Object.values(opts).map((o) => {
      const amount = Number(o?.prices?.finalPrice?.amount ?? 0) || 0;
      return o.type === "f_area"
        ? { label: String(o.name), price: roundTo(amount * 144, 6), unit: "sq_ft" }
        : { label: String(o.name), price: amount, unit: "each" };
    });
    if (options.length) groups.push({ group, options });
  }
  return groups;
}

// ─── Turnaround ──────────────────────────────────────────────────────────────

/**
 * "qty up to 50: Same Business Day (+100%), Next Business Day; qty up to 499: 4 Business Days"
 * → PriceTurnaround[] in first-seen order. max_qty is the largest "up to N" tier that lists the
 * option; surcharge_pct is its "(+X%)" (0 when none is shown — the CSV already resolved it).
 */
export function parseTurnaroundText(text) {
  if (!text) return [];
  const out = new Map();
  for (const tier of String(text).split(/;\s*/)) {
    const m = tier.match(/^\s*qty up to\s+([\d,]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const maxQty = Number(m[1].replace(/,/g, ""));
    for (const raw of m[2].split(/,\s*/)) {
      const opt = raw.trim();
      if (!opt) continue;
      const pm = opt.match(/^(.*?)\s*\(\+\s*([\d.]+)\s*%\)\s*$/);
      const label = (pm ? pm[1] : opt).trim();
      const pct = pm ? Number(pm[2]) : 0;
      const key = kebab(label);
      const prev = out.get(key);
      if (prev) {
        prev.max_qty = Math.max(prev.max_qty, maxQty);
        if (!prev.surcharge_pct && pct) prev.surcharge_pct = pct;
      } else {
        out.set(key, { key, label, surcharge_pct: pct, max_qty: maxQty });
      }
    }
  }
  return [...out.values()];
}

/**
 * Turnaround from the JSON `ta` block for one variant. Availability: the variant's own
 * productAvailableOptions, else defaultAvailableOptions (flat or keyed by variant).
 * Surcharge: productTatOptions[variant][code] → defaultTatOptions[code] → globalTatPriceConfig[code].
 * Returns { options, source: "variant" | "default" } or null.
 */
export function turnaroundFromJson(ta, variantId) {
  if (!ta) return null;
  const isTierMap = (o) => o && typeof o === "object" && !Array.isArray(o) && Object.values(o).every(Array.isArray);
  const pick = (avail) => {
    if (!avail || typeof avail !== "object" || Array.isArray(avail)) return null;
    if (isTierMap(avail) && Object.keys(avail).length) return avail;
    if (variantId && isTierMap(avail[variantId])) return avail[variantId];
    return null;
  };
  const own = ta.productAvailableOptions && !Array.isArray(ta.productAvailableOptions) ? ta.productAvailableOptions[variantId] : null;
  let source = "variant";
  let tiers = isTierMap(own) ? own : null;
  if (!tiers) {
    source = "default";
    tiers = pick(ta.defaultAvailableOptions);
  }
  if (!tiers) return null;
  const labels = ta.tatOptionLabels ?? {};
  const order = ta.tatOptionOrder ?? {};
  const variantPct = ta.productTatOptions && !Array.isArray(ta.productTatOptions) ? ta.productTatOptions[variantId] : null;
  const pctFor = (code) => {
    for (const src of [variantPct, ta.defaultTatOptions, ta.globalTatPriceConfig]) {
      const v = src?.[code];
      if (v !== undefined && v !== null && v !== "") return Number(v) || 0;
    }
    return 0;
  };
  const out = new Map();
  const thresholds = Object.keys(tiers).map(Number).sort((a, b) => a - b);
  for (const t of thresholds) {
    for (const code of tiers[String(t)] ?? []) {
      const label = labels[code];
      if (!label) continue;
      const key = kebab(label);
      const prev = out.get(key);
      if (prev) prev.max_qty = Math.max(prev.max_qty, t);
      else out.set(key, { key, label, surcharge_pct: pctFor(code), max_qty: t, _order: Number(order[code] ?? 99) });
    }
  }
  const options = [...out.values()].sort((a, b) => a._order - b._order).map(({ _order, ...o }) => o);
  return options.length ? { options, source } : null;
}

// ─── Rounding + price math (mirror of lib/pricing) ──────────────────────────

export function roundCents(n) {
  if (!Number.isFinite(n)) return 0;
  const scaled = n * 100;
  const corrected = scaled >= 0 ? scaled + Number.EPSILON * Math.abs(scaled) : scaled - Number.EPSILON * Math.abs(scaled);
  return Math.round(corrected) / 100;
}

function toCharm(value, charmCents) {
  const dollars = Math.floor(value);
  const candidate = roundCents(dollars + charmCents / 100);
  return candidate >= value - 0.0001 ? candidate : roundCents(candidate + 1);
}

export function applyRounding(value, rule) {
  switch (rule) {
    case "nearest_dollar":
      return Math.round(value);
    case "nearest_five":
      return Math.round(value / 5) * 5;
    case "charm_99":
      return toCharm(value, 99);
    case "charm_95":
      return toCharm(value, 95);
    case "round_up_dollar":
      return Math.ceil(roundCents(value));
    case "none":
    default:
      return roundCents(value);
  }
}

const cents = (v) => Math.round(v * 100) / 100;

/** Vendor rows → retail lines (buildRetailMatrix's line math). */
export function retailLines(rows, markupPct, rule) {
  const factor = 1 + markupPct / 100;
  return [...rows]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((r) => {
      const each = num(r.price_each);
      const run = num(r.run_total);
      const rate = num(r.rate_sq_in);
      return {
        ...r,
        method: r.pricing_method,
        size_label: r.fixed_size_label,
        width_min: num(r.width_min),
        width_max: num(r.width_max),
        height_min: num(r.height_min),
        height_max: num(r.height_max),
        qty_from: r.qty_from ?? 1,
        rate_sq_in: rate === null ? null : rate * factor,
        price_each: each === null ? null : applyRounding(each * factor, rule),
        run_total: run === null ? null : applyRounding(run * factor, rule),
      };
    });
}

/** fromPrice() for a non-flat product with no sale (mirrors lib/pricing/product-price.ts). */
export function fromPriceOf(rows, markupPct, rule) {
  const lines = retailLines(rows, markupPct, rule);
  const minFrom = Math.min(...lines.filter((l) => l.method !== "run_size").map((l) => l.qty_from), Infinity);
  const clampTo = (v, min, max) => Math.min(max ?? v, Math.max(min ?? v, v));
  let best = null;
  for (const l of lines) {
    let unit = null;
    if (l.method === "sq_in" && l.rate_sq_in !== null && l.qty_from === minFrom) {
      unit = applyRounding(l.rate_sq_in * clampTo(12, l.width_min, l.width_max) * clampTo(18, l.height_min, l.height_max), rule);
    } else if (l.method === "fixed" && l.qty_from === minFrom) {
      unit = l.price_each;
    } else if (l.method === "run_size" && l.run_total !== null && l.run_qty) {
      unit = cents(l.run_total / l.run_qty);
    }
    if (unit !== null && (best === null || unit < best)) best = unit;
  }
  return best;
}

const matches = (want, have) => !want || !have || want === have;
const inQty = (l, qty) => qty >= l.qty_from && (l.qty_to === null || l.qty_to === undefined || qty <= l.qty_to);
const fits = (l, w, h) => {
  const ok = (x, y) =>
    (l.width_min === null || x >= l.width_min) &&
    (l.width_max === null || x <= l.width_max) &&
    (l.height_min === null || y >= l.height_min) &&
    (l.height_max === null || y <= l.height_max);
  return ok(w, h) || ok(h, w);
};

/** Base price of a configuration (quoteProductPrice without add-ons/turnaround/sale). */
export function quoteBase(rows, method, markupPct, rule, c) {
  const lines = retailLines(rows, markupPct, rule).filter((l) => matches(c.stock, l.stock) && matches(c.colorspec, l.colorspec));
  const qty = Math.floor(Number(c.qty));
  if (!lines.length) return { ok: false, error: "no line for stock/colorspec" };
  let line;
  if (method === "sq_in") {
    line = lines.filter((l) => fits(l, c.width, c.height)).find((l) => inQty(l, qty));
    if (!line) return { ok: false, error: "size/qty not available" };
    const unit = applyRounding((line.rate_sq_in ?? 0) * c.width * c.height, rule);
    return { ok: true, unit, total: cents(unit * qty), line };
  }
  const sized = lines.filter((l) => matches(c.size, l.size_label));
  if (method === "run_size") {
    line = sized.find((l) => l.run_qty === qty);
    if (!line) return { ok: false, error: "run not available" };
    return { ok: true, unit: cents((line.run_total ?? 0) / qty), total: line.run_total ?? 0, line };
  }
  line = sized.find((l) => inQty(l, qty));
  if (!line) return { ok: false, error: "qty not available" };
  return { ok: true, unit: line.price_each, total: cents((line.price_each ?? 0) * qty), line };
}

// ─── Building one product's vendor rows ──────────────────────────────────────

const METHODS = {
  "Custom size: rate x width x height (sq in)": "sq_in",
  "Fixed size: price each": "fixed",
  "Run size package (total price)": "run_size",
};
export function methodOf(csvMethod) {
  const s = String(csvMethod ?? "").trim();
  if (METHODS[s]) return METHODS[s];
  if (/^custom size/i.test(s)) return "sq_in";
  if (/^fixed size/i.test(s)) return "fixed";
  if (/^run size/i.test(s)) return "run_size";
  return null;
}

const priceKey = (r) => [r["Rate per sq in"], r["Price Each (fixed size)"], r["Run Size Total"]].join("/");

/** A spec value for a label: "-" means none. Strips a repeated size prefix from hardware names. */
function specValue(name, value, sizeText) {
  let v = normQuotes(value).trim();
  if (!v || v === "-") return `No ${name.toLowerCase()}`;
  const size = normQuotes(sizeText ?? "").trim();
  if (size && v.toLowerCase().startsWith(size.toLowerCase())) {
    const rest = v.slice(size.length).replace(/^\s*-?\s*/, "").trim();
    if (rest) v = rest;
  }
  return v;
}

/**
 * Turn one 4over product's CSV rows (+ its JSON entry) into product_vendor_prices rows.
 *
 * Variant attributes in "Other Specs" are classified by looking at rows that share stock,
 * colorspec, size and qty tier/run:
 *   - price attributes (rows differ in price): folded into the size label (fixed/run_size)
 *     or the stock label (sq_in), so the pricing engine can tell the lines apart;
 *   - free choices (same price): rows are de-duplicated and the values offered as a
 *     zero-price add-on group (e.g. "Mount Position");
 *   - everything else is determined by the size/stock and stays in other_specs.
 */
export function buildVendorRows(csvRows, jsonProduct, opts = {}) {
  const stockLabels = opts.stockLabels ?? {};
  const problems = [];
  const parsed = [];
  for (const r of csvRows) {
    const method = methodOf(r["Pricing Method"]);
    if (!method) {
      problems.push({ row: r, reason: `Unknown pricing method "${r["Pricing Method"]}"` });
      continue;
    }
    const specs = parseOtherSpecs(r["Other Specs"]);
    const attrs = Object.fromEntries(specs.map((s) => [s.name, s.value]));
    parsed.push({ r, method, specs, attrs, size: attrs.Size ?? "" });
  }
  const methods = [...new Set(parsed.map((p) => p.method))];
  if (methods.length > 1) problems.push({ row: null, reason: `Mixed pricing methods: ${methods.join(", ")}` });

  // Classify varying attributes within same-config groups.
  const groupKey = (p) => [p.r.Stock, p.r.Colorspec, p.size, p.r["Qty From"], p.r["Run Size Qty"]].join("|");
  const groups = new Map();
  for (const p of parsed) {
    const k = groupKey(p);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const priceAttrs = new Set();
  const choiceAttrs = new Set();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const names = new Set(list.flatMap((p) => p.specs.map((s) => s.name)));
    const varying = [...names].filter((n) => n !== "Size" && new Set(list.map((p) => p.attrs[n] ?? "")).size > 1);
    const pricesDiffer = new Set(list.map((p) => priceKey(p.r))).size > 1;
    for (const n of varying) (pricesDiffer ? priceAttrs : choiceAttrs).add(n);
  }
  for (const n of priceAttrs) choiceAttrs.delete(n);

  // Build rows; collapse free-choice duplicates.
  const byKey = new Map();
  const out = [];
  for (const p of parsed) {
    const r = p.r;
    const stockRaw = stockLabels[r.Stock] ?? r.Stock ?? null;
    const priceSuffix = [...priceAttrs].filter((n) => n in p.attrs).map((n) => specValue(n, p.attrs[n], p.size));
    let stock = stockRaw || null;
    let sizeLabel = p.method === "sq_in" ? null : normQuotes(p.size) || null;
    if (priceSuffix.length) {
      if (p.method === "sq_in") stock = [stock, ...priceSuffix].filter(Boolean).join(" · ");
      else sizeLabel = [sizeLabel, ...priceSuffix].filter(Boolean).join(" · ");
    }
    const lineKey = [stock, r.Colorspec, sizeLabel, r["Qty From"], r["Run Size Qty"]].join("|");
    const existing = byKey.get(lineKey);
    if (existing) {
      if (priceKey(existing._csv) !== priceKey(r)) {
        problems.push({ row: r, reason: "Two rows share a configuration but differ in price; kept the first" });
      }
      for (const n of choiceAttrs) {
        const v = p.attrs[n];
        if (v && v !== "-") existing._choices.get(n)?.add(v);
      }
      continue;
    }

    // Turnaround: the variant's own JSON availability wins (the CSV shows the product default),
    // then the CSV text, then the JSON default.
    let turnaround = [];
    const fromJson = turnaroundFromJson(jsonProduct?.ta, r["Variant ID"]);
    if (fromJson?.source === "variant") turnaround = fromJson.options;
    else if (r["Turnaround Options"]) turnaround = parseTurnaroundText(r["Turnaround Options"]);
    else if (fromJson) turnaround = fromJson.options;

    let addonGroups = parseAddonText(r["Finishing / Add-on Options"]);
    if (!addonGroups.length && !r["Finishing / Add-on Options"]) addonGroups = addonGroupsFromJson(jsonProduct);
    const { addons, included } = addonsFromGroups(addonGroups);

    const otherSpecs = p.specs
      .filter((s) => s.name !== "Size" && !priceAttrs.has(s.name) && !choiceAttrs.has(s.name))
      .filter((s) => !(s.name === "Coating" && /^no coating$/i.test(s.value)))
      .filter((s) => s.value && s.value !== "-")
      .map((s) => `${s.name}: ${normQuotes(s.value)}`);
    for (const inc of included) otherSpecs.push(`${inc.group}: ${inc.label}`);

    const oversize = parseDims(r["Oversize Freight Above (in)"]);
    const row = {
      vendor: "4over",
      vendor_sku: r["4over SKU"] || null,
      vendor_variant_id: r["Variant ID"] || null,
      vendor_product_name: r.Product,
      stock,
      colorspec: r.Colorspec || null,
      other_specs: otherSpecs.join("; ") || null,
      pricing_method: p.method,
      fixed_size_label: sizeLabel,
      width_min: roundTo(num(r["Width Min (in)"]), 2),
      width_max: roundTo(num(r["Width Max (in)"]), 2),
      height_min: roundTo(num(r["Height Min (in)"]), 2),
      height_max: roundTo(num(r["Height Max (in)"]), 2),
      size_step: roundTo(num(r["Size Step (in)"]), 2),
      qty_from: p.method === "run_size" ? null : num(r["Qty From"]) ?? 1,
      qty_to: p.method === "run_size" ? null : num(r["Qty To"]),
      rate_sq_in: p.method === "sq_in" ? roundTo(num(r["Rate per sq in"]), 6) : null,
      price_each: p.method === "fixed" ? roundTo(num(r["Price Each (fixed size)"]), 4) : null,
      run_qty: p.method === "run_size" ? num(r["Run Size Qty"]) : null,
      run_total: p.method === "run_size" ? roundTo(num(r["Run Size Total"]), 2) : null,
      max_qty: num(r["Max Qty per Set"]),
      oversize_above: oversize ? Math.max(oversize.w, oversize.h) : null,
      turnaround,
      addons,
      sort_order: 0,
      _csv: r,
      _included: included,
      _choices: new Map([...choiceAttrs].map((n) => [n, new Set(p.attrs[n] && p.attrs[n] !== "-" ? [p.attrs[n]] : [])])),
    };

    // 4over's ds.sizeLimit caps the short and long side separately; express it with
    // width_max = long side, height_max = short side (the engine accepts either orientation).
    const lim = jsonProduct?.ds?.sizeLimit;
    if (p.method === "sq_in" && lim && !Array.isArray(lim) && lim.short && lim.long) {
      const maxSide = Math.max(row.width_max ?? 0, row.height_max ?? 0);
      row.width_max = Math.min(maxSide, Number(lim.long));
      row.height_max = Math.min(maxSide, Number(lim.short));
    }

    if (p.method === "sq_in" && (row.rate_sq_in === null || row.width_min === null || row.height_min === null)) {
      problems.push({ row: r, reason: "Custom-size row is missing a rate or size range" });
      continue;
    }
    if (p.method === "fixed" && (row.price_each === null || !row.fixed_size_label)) {
      problems.push({ row: r, reason: "Fixed-size row is missing a price or size" });
      continue;
    }
    if (p.method === "run_size" && (row.run_total === null || !row.run_qty)) {
      problems.push({ row: r, reason: "Run-size row is missing a run quantity or total" });
      continue;
    }
    byKey.set(lineKey, row);
    out.push(row);
  }

  // Free choices → zero-price add-on groups ("Mount Position: Mounted From Outside").
  for (const row of out) {
    for (const [name, values] of row._choices) {
      if (values.size < 2 || row.addons.some((a) => a.group === name)) continue;
      for (const v of values) {
        const label = normQuotes(v);
        row.addons.push({ key: `${kebab(name)}-${kebab(label)}`, group: name, label, price: 0, unit: "each" });
      }
    }
  }

  return { rows: out, problems, method: methods[0] ?? null };
}

/** Sort rows (stock, colorspec, size area, qty) and number them. Mutates and returns rows. */
export function sortRows(rows) {
  const first = (key) => {
    const order = new Map();
    for (const r of rows) if (!order.has(r[key])) order.set(r[key], order.size);
    return order;
  };
  const stockOrder = first("stock");
  const colorOrder = first("colorspec");
  const area = (r) => {
    const d = parseDims(r.fixed_size_label ?? "");
    return d ? d.w * d.h : 0;
  };
  rows.sort(
    (a, b) =>
      stockOrder.get(a.stock) - stockOrder.get(b.stock) ||
      colorOrder.get(a.colorspec) - colorOrder.get(b.colorspec) ||
      area(a) - area(b) ||
      String(a.fixed_size_label ?? "").localeCompare(String(b.fixed_size_label ?? "")) ||
      (a.qty_from ?? 0) - (b.qty_from ?? 0) ||
      (a.run_qty ?? 0) - (b.run_qty ?? 0),
  );
  rows.forEach((r, i) => (r.sort_order = i));
  return rows;
}

/** The DB row (drops the helper fields that start with "_"). */
export const dbRow = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith("_")));

// ─── Customer-facing text ────────────────────────────────────────────────────

/** "4/0 (4 color front)" → "Full color, front only". */
export function colorspecLabel(cs) {
  const s = String(cs ?? "");
  const mask = /white mask|white ink/i.test(s);
  const both = /^4\/4/.test(s);
  if (/^4\/[04]/.test(s)) return `Full color${mask ? " + white ink" : ""}, ${both ? "both sides" : "front only"}`;
  return s;
}

const fmtIn = (n) => `${Number(n)}"`;
const list = (items) => (items.length <= 2 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** Summary facts about a product's rows, for descriptions, specs and the product page fields. */
export function summarize(rows, method) {
  const uniq = (xs) => [...new Set(xs.filter(Boolean))];
  const stocks = uniq(rows.map((r) => r.stock));
  const colorspecs = uniq(rows.map((r) => r.colorspec));
  const sizes = uniq(rows.map((r) => r.fixed_size_label));
  // Physical sizes without the folded-in variant ("24\" x 81\" (8 ft) · Black Sleeve" → "24\" x 81\" (8 ft)").
  const baseSizes = uniq(sizes.map((x) => x.split(" · ")[0]));
  const sq = rows.filter((r) => r.pricing_method === "sq_in");
  const range = sq.length
    ? {
        wmin: Math.min(...sq.map((r) => r.width_min)),
        wmax: Math.max(...sq.map((r) => r.width_max ?? r.width_min)),
        hmin: Math.min(...sq.map((r) => r.height_min)),
        hmax: Math.max(...sq.map((r) => r.height_max ?? r.height_min)),
      }
    : null;
  const runs = uniq(rows.map((r) => r.run_qty)).sort((a, b) => a - b);
  const turnaround = new Map();
  for (const r of rows) for (const t of r.turnaround) {
    const prev = turnaround.get(t.key);
    if (!prev || (t.max_qty ?? 0) > (prev.max_qty ?? 0)) turnaround.set(t.key, t);
  }
  const addonGroups = new Map();
  for (const r of rows) for (const a of r.addons) {
    if (!addonGroups.has(a.group)) addonGroups.set(a.group, new Set());
    if (!isNoneLabel(a.label) && a.label !== "None") addonGroups.get(a.group).add(a.label);
  }
  const included = uniq(rows.flatMap((r) => (r._included ?? []).map((i) => `${i.group}: ${i.label}`)));
  return { method, stocks, colorspecs, sizes, baseSizes, range, runs, turnaround: [...turnaround.values()], addonGroups, included };
}

const sizeRangeText = (range) => `${fmtIn(range.wmin)}×${fmtIn(range.hmin)} up to ${fmtIn(range.wmax)}×${fmtIn(range.hmax)}`;

/** Product fields the page and admin read: arrays of strings (sizes, materials, …). */
export function productListFields(s) {
  const sizes = s.method === "sq_in" && s.range ? [`Custom size: ${sizeRangeText(s.range)}`] : s.sizes;
  return {
    sizes,
    materials: s.stocks,
    print_options: s.colorspecs.map(colorspecLabel),
    turnaround_times: s.turnaround.map((t) => `${t.label}${t.surcharge_pct ? ` (+${t.surcharge_pct}%)` : ""}${t.max_qty && t.max_qty < 100000 ? ` · up to ${t.max_qty.toLocaleString("en-US")}` : ""}`),
    finishing_options: [...s.addonGroups].flatMap(([g, labels]) => [...labels].map((l) => `${g}: ${l}`)),
  };
}

/** Factual short + long descriptions from the specs (no invented claims). */
export function describe(name, s) {
  const sides = s.colorspecs.some((c) => /^4\/4/.test(c)) ? (s.colorspecs.some((c) => /^4\/0/.test(c)) ? "one or both sides" : "both sides") : "one side";
  const material = list(s.stocks);
  const sizeText =
    s.method === "sq_in" && s.range
      ? `any size from ${sizeRangeText(s.range)}`
      : s.baseSizes.length === 1
        ? s.baseSizes[0]
        : `${s.baseSizes.length} sizes`;
  const sentences = [`${name} printed in full color on ${sides}, on ${material}.`];
  if (s.method === "sq_in" && s.range) sentences.push(`Made to order in ${sizeText}.`);
  else if (s.baseSizes.length) sentences.push(`Available in ${s.baseSizes.length === 1 ? s.baseSizes[0] : list(s.baseSizes.slice(0, 6)) + (s.baseSizes.length > 6 ? " and more" : "")}.`);
  if (s.method === "run_size" && s.runs.length) sentences.push(`Sold in runs of ${s.runs[0].toLocaleString("en-US")} to ${s.runs.at(-1).toLocaleString("en-US")} pieces.`);
  const options = [...s.addonGroups].filter(([, labels]) => labels.size).map(([g]) => g.toLowerCase());
  if (options.length) sentences.push(`Options include ${list(options.slice(0, 5))}.`);
  const fastest = s.turnaround[0];
  if (fastest && sentences.length < 4) sentences.push(`Production time from ${fastest.label.toLowerCase()}.`);
  return {
    short_description: `${material} · ${sizeText} · printed ${sides}`,
    description: sentences.slice(0, 4).join(" "),
  };
}

export function specifications(s) {
  const specs = [];
  specs.push({ label: s.stocks.length > 1 ? "Materials" : "Material", value: s.stocks.join(", ") });
  specs.push({ label: "Printing", value: s.colorspecs.map(colorspecLabel).join("; ") });
  if (s.method === "sq_in" && s.range) specs.push({ label: "Size range", value: `${sizeRangeText(s.range)} (inches)` });
  else if (s.baseSizes.length) specs.push({ label: s.baseSizes.length > 1 ? "Sizes" : "Size", value: s.baseSizes.join(", ") });
  if (s.method === "run_size" && s.runs.length) specs.push({ label: "Run sizes", value: `${s.runs[0].toLocaleString("en-US")}–${s.runs.at(-1).toLocaleString("en-US")} pieces` });
  if (s.included.length) specs.push({ label: "Included", value: s.included.join("; ") });
  if (s.turnaround.length) specs.push({ label: "Production time", value: s.turnaround.map((t) => t.label).join(", ") });
  specs.push({ label: "Shipping", value: "Quoted by destination and package weight" });
  return specs;
}

export function features(s) {
  const out = [];
  for (const [group, labels] of s.addonGroups) {
    if (labels.size) out.push({ title: group, description: [...labels].join(", ") });
  }
  for (const inc of s.included) {
    const [title, ...rest] = inc.split(": ");
    out.push({ title, description: `${rest.join(": ")} (included)` });
  }
  return out;
}

export function tags(category, productType, s) {
  const t = new Set([category, productType].filter(Boolean));
  if (s.method === "sq_in") t.add("custom-size");
  if (s.colorspecs.some((c) => /^4\/4/.test(c))) t.add("double-sided");
  if (s.stocks.some((x) => /outdoor/i.test(x))) t.add("outdoor");
  if (s.stocks.some((x) => /indoor/i.test(x))) t.add("indoor");
  return [...t];
}

const PRESETS = {
  banners: [[72, 36], [96, 48], [48, 24]],
  "banner-stands": [[33, 80]],
  posters: [[24, 36], [18, 24]],
  "window-graphics": [[24, 36], [12, 18]],
  "floor-graphics": [[24, 24], [12, 12]],
  "wall-graphics": [[24, 36], [12, 12]],
  canvas: [[24, 36], [16, 20]],
  magnets: [[24, 12], [18, 12]],
  default: [[24, 18], [24, 36], [18, 12], [12, 12]],
};

/** DesignerSurface[] from the size limits (sq_in) or the fixed sizes. */
export function designerSurfaces(rows, s, category) {
  const shape = /feather/i.test(rows[0]?.vendor_product_name ?? "") ? "feather" : /teardrop/i.test(rows[0]?.vendor_product_name ?? "") ? "teardrop" : /round/i.test(rows[0]?.vendor_product_name ?? "") ? "circle" : "rect";
  const doubleSided = s.colorspecs.some((c) => /^4\/4/.test(c));
  if (s.method === "sq_in" && s.range) {
    const r = s.range;
    const inRange = (w, h) => w >= r.wmin && w <= r.wmax && h >= r.hmin && h <= r.hmax;
    const presets = PRESETS[category] ?? PRESETS.default;
    let [w, h] = presets.find(([pw, ph]) => inRange(pw, ph)) ?? presets.map(([pw, ph]) => [ph, pw]).find(([pw, ph]) => inRange(pw, ph)) ?? [r.wmin, r.hmin];
    const base = { unit: "in", shape, min_width: r.wmin, max_width: r.wmax, min_height: r.hmin, max_height: r.hmax };
    const surfaces = [{ key: "front", label: "Front", width: w, height: h, ...base }];
    if (doubleSided) surfaces.push({ key: "back", label: "Back", width: w, height: h, ...base });
    return surfaces;
  }
  const seen = new Set();
  const surfaces = [];
  // 4over lists rider sizes height × width ("6\" x 24\"" is a 24" wide strip).
  const heightFirst = /rider/i.test(rows[0]?.vendor_product_name ?? "");
  for (const label of s.baseSizes) {
    const parsed = parseDims(label);
    if (!parsed) continue;
    const d = heightFirst ? { w: parsed.h, h: parsed.w } : parsed;
    const key = `${d.w}x${d.h}`;
    if (seen.has(key)) continue;
    seen.add(key);
    surfaces.push({ key: kebab(`${d.w}x${d.h}`), label, width: d.w, height: d.h, unit: "in", shape });
  }
  return surfaces.slice(0, 24);
}
