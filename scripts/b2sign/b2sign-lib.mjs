// B2Sign → product_vendor_prices (wholesale COST rows), from the sampled quotes
// in data/b2sign/costs/*.json and the option structure in data/b2sign/catalog.json.
//
// Pure functions only (scripts/b2sign/b2sign-lib.test.ts covers them). The
// importer script does the I/O.
//
// How B2Sign prices, as sampled on 2026-12-30:
//   custom-size products  unit = max(area × rate, minimum), per piece; minimums
//                         can step down with quantity (adhesive vinyl)
//   finishing options     a flat amount per piece, per sq ft, or per linear foot
//                         of some edges (webbing and rope run the perimeter) — told
//                         apart by sampling three differently shaped sizes and
//                         fitting each model
//   "# of sides"          its own rate and minimum → our colorspec 4/0 vs 4/4
//   same day              +100%, up to 10 pieces and 120"×120"

export const TOL = 0.011;
const cents = (n) => Math.round(n * 100) / 100;
const close = (a, b, tol = TOL) => Math.abs(a - b) <= tol + Math.abs(b) * 0.002;
const area = (w, h) => (w * h) / 144;

/** Edge sets a linear-foot option can run along, most common first. */
export const EDGE_SETS = [
  { w: 2, h: 2 }, // all four sides
  { w: 1 }, // top only / bottom only
  { w: 2 }, // top and bottom
  { h: 1 }, // one side edge
  { h: 2 }, // left and right
  { w: 1, h: 2 },
  { w: 2, h: 1 },
];
const linFt = (e, w, h) => ((e.w ?? 0) * w + (e.h ?? 0) * h) / 12;

/**
 * What an option costs, from its price difference at several sizes.
 * points: [{ w, h, d }] (inches; d = option total − default total, qty 1).
 * → { unit: "none" } | { unit: "each", price } | { unit: "sq_ft", price } |
 *   { unit: "lin_ft", price, edges } | { unit: "unknown", samples }
 */
export function fitOptionCost(points) {
  const pts = points.filter((p) => Number.isFinite(p.d) && p.w > 0 && p.h > 0);
  if (!pts.length) return { unit: "unknown", samples: points };
  if (pts.every((p) => close(p.d, 0))) return { unit: "none" };
  const models = [
    { unit: "each", x: () => 1 },
    { unit: "sq_ft", x: (p) => area(p.w, p.h) },
    ...EDGE_SETS.map((edges) => ({ unit: "lin_ft", edges, x: (p) => linFt(edges, p.w, p.h) })),
  ];
  // Need two distinct x values to tell a rate from a flat amount; with one point, flat wins.
  for (const m of models) {
    const big = pts.reduce((a, b) => (m.x(b) > m.x(a) ? b : a));
    const x = m.x(big);
    if (!x) continue;
    const rate = big.d / x;
    if (pts.every((p) => close(rate * m.x(p), p.d, TOL * 2))) {
      const price = m.unit === "each" ? cents(rate) : Math.round(rate * 10000) / 10000;
      return m.unit === "lin_ft" ? { unit: "lin_ft", price, edges: m.edges } : { unit: m.unit, price };
    }
  }
  return { unit: "unknown", samples: pts };
}

/**
 * Rate and minimum per quantity, from the default-option size ladders.
 * ladders: [{ w, h, quotes: [{ qty: [n], subtotal }] }] → [{ qty, rate, min }]
 * rate = the highest $/sq ft among the sizes above the smallest (they agree for
 * area-priced products; coroplast gets cheaper per sq ft as pieces fill a sheet,
 * which we can't model, so we never price below cost); min = the per-piece floor
 * seen on the smallest size (null when the smallest size is priced by area).
 * The result carries `varies` when sizes disagree on the rate.
 */
export function rateAndMinByQty(ladders) {
  const sized = ladders.filter((l) => l.w > 0 && l.h > 0 && l.quotes?.length);
  if (!sized.length) return [];
  const big = sized.reduce((a, b) => (area(b.w, b.h) > area(a.w, a.h) ? b : a));
  const small = sized.reduce((a, b) => (area(b.w, b.h) < area(a.w, a.h) ? b : a));
  const rated = sized.length > 1 ? sized.filter((l) => l !== small) : sized;
  const out = [];
  for (const q of big.quotes) {
    const qty = q.qty[0];
    // Sizes held at the minimum (same unit price as the smallest size) say nothing about the rate.
    const floor = small.quotes.find((y) => y.qty[0] === qty);
    const floorUnit = floor ? floor.subtotal / qty : null;
    const rates = rated.map((l) => {
      const x = l.quotes.find((y) => y.qty[0] === qty);
      if (!x || (l !== big && floorUnit !== null && Math.abs(x.subtotal / qty - floorUnit) < 0.011)) return null;
      return x.subtotal / qty / area(l.w, l.h);
    }).filter((r) => r !== null);
    const rate = Math.max(...rates);
    if (Math.min(...rates) < rate * 0.97) out.varies = true;
    const s = small.quotes.find((x) => x.qty[0] === qty);
    const unitSmall = s ? s.subtotal / qty : null;
    const byArea = rate * area(small.w, small.h);
    out.push({ qty, rate: Math.round(rate * 10000) / 10000, min: unitSmall !== null && unitSmall > byArea + 0.02 ? cents(unitSmall) : null });
  }
  return out;
}

/**
 * Collapse per-quantity (rate, min) samples into tiers: [{ qty_from, qty_to, rate, min }].
 * The ladder samples 1, 2, 5, 10…; a tier runs from its sampled quantity to the
 * next change − 1 (B2Sign's own breaks sit on those quantities: 1, 2–9, 10+).
 */
export function qtyTiers(samples, fallbackMin = null) {
  const tiers = [];
  for (const s of [...samples].sort((a, b) => a.qty - b.qty)) {
    const min = s.min ?? fallbackMin;
    const last = tiers[tiers.length - 1];
    if (last && close(last.rate, s.rate, 0.0001) && (last.min ?? null) === (min ?? null)) continue;
    if (last) last.qty_to = s.qty - 1;
    tiers.push({ qty_from: s.qty, qty_to: null, rate: s.rate, min });
  }
  return tiers;
}

/** Turnaround choices from the qty-1 samples. */
export function turnaroundsFrom(baseTotal, samples, opts = {}) {
  const out = [{ key: "standard", label: "Standard (1–5 business days)", surcharge_pct: 0 }];
  const same = samples.find((t) => t.turnaround === "v0" && t.quotes?.[0]);
  if (same && baseTotal > 0) {
    const pct = Math.round((same.quotes[0].subtotal / baseTotal - 1) * 100);
    if (pct > 0) out.push({ key: "same-day", label: "Same day (order by noon PT)", surcharge_pct: pct, max_qty: 10, ...(opts.sized ? { max_sq_ft: 100 } : {}) });
  }
  return out;
}

const SIDES_LABEL = { 1: "4/0 (single-sided)", 2: "4/4 (double-sided)", "-2": "4/4 (two pieces back to back)" };
/** colorspec label for a "# of sides" option. */
export const colorspecFor = (opt) => SIDES_LABEL[opt.key] ?? opt.label;

/** Size limits for custom-size products: prefer what ships (dropship), then single-sided. */
export function sizeLimitsOf(sizeAttr) {
  const pick = (rules) => {
    if (!rules?.length) return null;
    const by = (pred) => rules.find((r) => Array.isArray(r.match) && r.match.some(pred));
    const r = by((m) => m.key === "_shipping" && m.value === "dropship") || by((m) => m.key === "sides" && String(m.value) === "1") || rules.find((x) => !x.match?.length) || rules[0];
    const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(String(r.value || ""));
    return m ? [Number(m[1]), Number(m[2])] : null;
  };
  return { min: pick(sizeAttr?.props?.min) ?? [1, 1], max: pick(sizeAttr?.props?.max) };
}

/** A clean option label for our add-on lists. */
export const cleanLabel = (s) => String(s ?? "").replace(/\s+/g, " ").replace(/\s*\(w x h\)\s*/i, "").trim();

// ─── Product → cost rows ─────────────────────────────────────────────────────

const SKIP_COMPONENTS = new Set(["size", "hidden", "price_break", "custom", "channel_letter", "metal_sign", "stock_flag"]);
const usableOpt = (o) => !/^_v\d+$/.test(o.key) && !o.disabled && o.visible !== false && !["custom", "divider", "text", "option_group"].includes(o.component);
const defaultOpt = (a) => (a.options.find((o) => o.default && usableOpt(o)) || a.options.find(usableOpt) || a.options[0])?.key;
const qtyTotal = (quotes, n) => quotes?.find((q) => q.qty?.[0] === n)?.subtotal ?? null;
const titleCase = (s) => String(s).replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const groupLabel = (a) => cleanLabel(a.label) || titleCase(a.key);
const isSizeSelect = (a) => a.component === "select" && /size|width|^table$/i.test(a.key);
const sameSize = (a, b) => Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1];

/** Option samples (first pass + pass-3 retries), keyed attr|option → [{ size, quotes }]. */
function optionSamples(cost, presetSized = false) {
  const m = new Map();
  const add = (attr, option, size, quotes) => {
    if (!quotes?.length) return;
    const k = `${attr}|${option}`;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push({ size, quotes });
  };
  // Preset-size products (coroplast): the first passes priced B2Sign's default preset whatever
  // size was sent, so only samples taken at real custom sizes (pass 7) say anything.
  if (!presetSized || !cost.pass7) {
    for (const o of cost.options ?? []) add(o.attr, o.option, o.size, o.quotes);
    for (const o of cost.shape3?.options ?? []) if (o.quote) add(o.attr, o.option, cost.shape3.size, [o.quote]);
  }
  for (const r of cost.pass3?.retries ?? []) add(r.attr, r.option, r.size, r.quotes);
  for (const o of cost.pass7?.options ?? []) add(o.attr, o.option, o.size, o.quotes);
  return m;
}

/** Default-option total at a size and quantity, from whatever ladder has it. */
function baseAt(cost, size, qty) {
  const ladders = [...(cost.pass3?.custom_sizes ?? []), ...(cost.sizes ?? [])];
  const hit = ladders.find((l) => (size ? sameSize(l.size, size) : !l.size || !Array.isArray(l.size)) && qtyTotal(l.quotes, qty) !== null);
  if (hit) return qtyTotal(hit.quotes, qty);
  if (cost.shape3?.base?.subtotal != null && sameSize(cost.shape3.size, size) && qty === 1) return cost.shape3.base.subtotal;
  // Not sampled at this size: max(area × rate, minimum) from the default ladders.
  if (Array.isArray(size)) {
    const lad = ladders.filter((l) => Array.isArray(l.size) && l.quotes?.length).map((l) => ({ w: l.size[0], h: l.size[1], quotes: l.quotes }));
    const s = rateAndMinByQty(lad).find((x) => x.qty === qty);
    if (s) return cents(Math.max(s.rate * area(size[0], size[1]), s.min ?? 0) * qty);
  }
  return null;
}

/** How one option is charged, from its samples against the default totals. */
export function optionCost(cost, samples, sized) {
  if (!samples?.length) return { unit: "unknown", why: "not sampled" };
  if (sized) {
    const pts = samples
      .map((s) => { const t = qtyTotal(s.quotes, 1), b = baseAt(cost, s.size, 1); return { w: s.size?.[0], h: s.size?.[1], d: t === null || b === null ? NaN : t - b }; })
      .filter((p) => Number.isFinite(p.d));
    const fit = fitOptionCost(pts);
    if (fit.unit !== "each") return fit;
    // Flat amount: per piece, or once per order?
    const s10 = samples.find((s) => qtyTotal(s.quotes, 10) !== null);
    if (s10) {
      const b10 = baseAt(cost, s10.size, 10);
      const d10 = b10 === null ? NaN : qtyTotal(s10.quotes, 10) - b10;
      if (Number.isFinite(d10) && close(d10, fit.price) && !close(d10, fit.price * 10)) return { unit: "order", price: fit.price };
    }
    return fit;
  }
  const s = samples[0];
  const b1 = baseAt(cost, null, 1), b10 = baseAt(cost, null, 10);
  const d1 = b1 === null || qtyTotal(s.quotes, 1) === null ? NaN : qtyTotal(s.quotes, 1) - b1;
  const d10 = b10 !== null && qtyTotal(s.quotes, 10) !== null ? qtyTotal(s.quotes, 10) - b10 : null;
  if (!Number.isFinite(d1)) return { unit: "unknown", why: "no base price" };
  if (close(d1, 0) && (d10 === null || close(d10, 0))) return { unit: "none" };
  if (d10 !== null && close(d10, d1) && !close(d1, 0)) return { unit: "order", price: cents(d1) };
  return { unit: "each", price: cents(d1) };
}

/** Default-configuration rows first (sample quotes and "from" prices read them), renumbered. */
/** Quantity tiers (price factor vs the qty-1 unit) from a quote ladder. */
function ladderTiers(ladder, base1) {
  const tiers = [];
  for (const q of [...ladder].sort((a, b) => a.qty[0] - b.qty[0])) {
    const factor = q.subtotal / q.qty[0] / base1;
    const last = tiers[tiers.length - 1];
    if (last && close(last.factor, factor, 0.0005)) continue;
    if (last) last.qty_to = q.qty[0] - 1;
    tiers.push({ qty_from: q.qty[0], qty_to: null, factor });
  }
  return tiers;
}

/** Pass-6 size ladders for exactly these line values (custom-size products). */
function ownLadders(cost, values) {
  const keys = Object.keys(values);
  const hit = cost.pass6?.lines?.find((l) => Object.keys(l.values).length === keys.length && keys.every((k) => String(l.values[k]) === String(values[k])));
  return (hit?.ladders ?? []).filter((l) => l.quotes?.length).map((l) => ({ w: l.size[0], h: l.size[1], quotes: l.quotes }));
}

/** Pass-5 quotes for exactly these line values (size × stock × sides), if sampled. */
function comboQuotes(cost, values) {
  const keys = Object.keys(values);
  const hit = cost.pass5?.combos?.find((c) => c.quotes?.length && Object.keys(c.values).length === keys.length && keys.every((k) => String(c.values[k]) === String(values[k])));
  return hit && qtyTotal(hit.quotes, 1) != null ? hit.quotes : null;
}

// B2Sign's own visibility rules (same evaluator the cost passes use).
const whOf = (s) => { const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)/.exec(String(s ?? "")); return m ? [Number(m[1]), Number(m[2])] : null; };
function condOk(c, v) {
  if (c.op === "group" || (c.key == null && Array.isArray(c.value))) return condsOk(c.value, v);
  if (!(c.key in v)) return true;
  const val = v[c.key], size = whOf(val);
  switch (c.op) {
    case "=": return String(val) === String(c.value);
    case "!=": return String(val) !== String(c.value);
    case "in": return (Array.isArray(c.value) ? c.value : [c.value]).map(String).includes(String(val));
    case "area>=": return size ? size[0] * size[1] >= Number(c.value) : true;
    case "area<": return size ? size[0] * size[1] < Number(c.value) : true;
    case "ss<": return size ? Math.min(...size) < Number(c.value) : true;
    case "ss>": return size ? Math.min(...size) > Number(c.value) : true;
    default: return true;
  }
}
export function condsOk(conds, v) {
  if (conds === true || conds == null) return true;
  if (conds === false) return false;
  if (!Array.isArray(conds)) return true;
  let r = null;
  for (const c of conds) {
    const x = condOk(c, v);
    const logic = c.logic || "and";
    if (r === null) r = logic === "and_not" ? !x : x;
    else if (logic === "or") r = r || x;
    else if (logic === "and_not") r = r && !x;
    else r = r && x;
  }
  return r ?? true;
}

/**
 * The add-ons B2Sign offers with these line values: an LED kit only with the frame,
 * not on "graphic only". A group left with one choice is dropped.
 */
export function visibleAddons(item, addons, addonSource, lineValues) {
  const v = {};
  for (const a of item.attrs) if (a.options?.length && a.component !== "size") v[a.key] = defaultOpt(a);
  Object.assign(v, lineValues);
  const kept = addons.filter((ad) => {
    const src = addonSource?.[ad.key];
    if (!src) return true;
    const attr = item.attrs.find((a) => a.key === src.attr);
    const opt = attr?.options.find((o) => o.key === src.option);
    return condsOk(attr?.rules?.visible, v) && condsOk(opt?.visible, v);
  });
  const per = new Map();
  for (const ad of kept) per.set(ad.group, (per.get(ad.group) ?? 0) + 1);
  return kept.filter((ad) => per.get(ad.group) > 1);
}

function defaultFirst(rows) {
  const out = [...rows.filter((r) => r._default), ...rows.filter((r) => !r._default)];
  out.forEach((r, i) => { r.sort_order = i; });
  return out;
}

/** Row without the builder's private fields (anything starting with "_"), ready to insert. */
export const dbRow = (row) => Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith("_")));

/**
 * Cost rows for one B2Sign product.
 * → { method, rows, notes } — rows are product_vendor_prices shapes (no ids), at COST.
 */
export function buildB2Rows(item, cost) {
  const notes = [];
  if (item.attrs.some((a) => ["channel_letter", "metal_sign"].includes(a.component))) return { method: "quote_only", rows: [], notes: ["quote only"] };
  if (!cost) return { method: null, rows: [], notes: ["no cost samples"] };
  const outOfStock = (cost.errors ?? []).some((e) => !e.attr && /out of stock/i.test(JSON.stringify(e.error)));
  if (outOfStock) notes.push("B2Sign shows it temporarily out of stock");

  const sa = item.attrs.find((a) => a.component === "size");
  const hot = item.attrs.find((a) => a.key === "hot_size");
  const sized = !!sa && Number(item.sqft_rate) > 0;
  const samples = optionSamples(cost, !!hot);
  const sidesAttr = item.attrs.find((a) => a.key === "sides" && a.options.filter(usableOpt).length);
  const stockAttr = item.attrs.find((a) => a.component === "button" && a.options.filter(usableOpt).length > 1) || item.attrs.find((a) => a.key === "material" && a.options.filter(usableOpt).length);
  const sizeSel = !sized ? item.attrs.find((a) => isSizeSelect(a) && a.options.filter(usableOpt).length) : null;
  const lineKeys = new Set([sidesAttr?.key, stockAttr?.key, sizeSel?.key, hot?.key].filter(Boolean));

  // Add-on groups. addonSource: our add-on key → the B2Sign option it stands for (verification).
  const addons = [];
  const addonSource = {};
  const seenGroups = new Map();
  // B2Sign's defaults: options were sampled against these, so a field (or choice) that
  // B2Sign hides under them was ignored in the quote and its sample says nothing.
  const defaults = {};
  for (const a of item.attrs) if (a.options?.length && a.component !== "size") defaults[a.key] = defaultOpt(a);
  for (const a of item.attrs) {
    if (SKIP_COMPONENTS.has(a.component) || lineKeys.has(a.key) || a.key.startsWith("_") || a.rules?.visible === false) continue;
    if (!condsOk(a.rules?.visible, defaults)) {
      if (a.options.filter(usableOpt).length > 1) notes.push(`left out ${groupLabel(a)} (only offered with other choices; not priced)`);
      continue;
    }
    const opts = a.options.filter(usableOpt).filter((o) => o.key === defaultOpt(a) || condsOk(o.visible, { ...defaults, [a.key]: o.key }));
    if (opts.length < 2) continue;
    const def = defaultOpt(a);
    const group = groupLabel(a);
    const list = [];
    let priced = false;
    for (const o of opts) {
      const key = `${a.key}-${o.key}`.replace(/[^a-z0-9-]+/gi, "_");
      addonSource[key] = { attr: a.key, option: o.key };
      if (o.key === def) { list.push({ key, group, label: cleanLabel(o.label), price: 0, unit: "each" }); continue; }
      const c = optionCost(cost, samples.get(`${a.key}|${o.key}`), sized);
      if (c.unit === "unknown") { notes.push(`left out ${group}: ${cleanLabel(o.label)} (${c.why ?? "price didn't fit a model"})`); continue; }
      const price = c.unit === "none" ? 0 : c.price;
      if (price) priced = true;
      list.push({ key, group, label: cleanLabel(o.label), price, unit: c.unit === "none" ? "each" : c.unit, ...(c.edges ? { edges: c.edges } : {}) });
    }
    if (list.length < 2) continue;
    // Two B2Sign fields for one choice (webbing under/over 100 sq ft): keep the priced one.
    const prev = seenGroups.get(group);
    if (prev) { if (!prev.priced && priced) { addons.splice(addons.indexOf(prev.list[0]), prev.list.length, ...list); seenGroups.set(group, { list, priced }); } continue; }
    seenGroups.set(group, { list, priced });
    addons.push(...list);
  }

  // Rebase: where B2Sign's default choice costs a flat amount per piece more than the
  // cheapest one (acrylic comes with standoffs), the cheapest becomes the free
  // base, the line price drops by that amount and the default becomes a priced add-on.
  let shiftEach = 0;
  for (const g of new Set(addons.map((a) => a.group))) {
    const opts = addons.filter((a) => a.group === g);
    const low = Math.min(...opts.filter((a) => a.unit === "each").map((a) => a.price));
    if (!(low < 0)) continue;
    if (opts.some((a) => a.price < 0 && a.unit !== "each")) { notes.push(`left ${g} as is (mixed per-piece and per-size discounts)`); continue; }
    // Only when the base stays well above zero at every sampled size and quantity.
    const shifted = cents(shiftEach - low);
    const baseUnits = [...(cost.sizes ?? []), ...(cost.pass3?.custom_sizes ?? [])].flatMap((l) => (l.quotes ?? []).map((q) => q.subtotal / q.qty[0]));
    if (!baseUnits.length || Math.min(...baseUnits) - shifted < 1) { notes.push(`left out cheaper ${g} choices (they don't fit the base price)`); continue; }
    if (opts.some((a) => a.unit !== "each" && a.price)) notes.push(`${g}: size-based choices also include the default's per-piece part`);
    for (const a of opts) if (a.unit === "each") a.price = cents(a.price - low);
    shiftEach = shifted;
  }
  // Never offer a choice that lowers the price below the line's own.
  for (let i = addons.length - 1; i >= 0; i--) if (addons[i].price < 0) addons.splice(i, 1);
  for (const g of new Set(addons.map((a) => a.group))) if (addons.filter((a) => a.group === g).length < 2) for (let i = addons.length - 1; i >= 0; i--) if (addons[i].group === g) addons.splice(i, 1);
  const unshift = (quotes) => (shiftEach && quotes ? quotes.map((q) => ({ ...q, subtotal: cents(q.subtotal - shiftEach * q.qty[0]) })) : quotes);
  if (shiftEach) notes.push(`base price excludes $${shiftEach} default hardware (now an add-on)`);

  // Line dimensions: stock × colorspec (× size for fixed products).
  const dim = (a, map) => (a ? a.options.filter(usableOpt).map((o) => ({ attr: a.key, key: o.key, label: map ? map(o) : cleanLabel(o.label), isDefault: o.key === defaultOpt(a) })) : [{ attr: null, key: null, label: null, isDefault: true }]);
  const stocks = dim(stockAttr);
  const colors = dim(sidesAttr, colorspecFor);
  const optDelta = (d) => {
    if (d.isDefault || !d.attr) return { unit: "none" };
    return optionCost(cost, samples.get(`${d.attr}|${d.key}`), sized);
  };

  const rows = [];
  let sort = 0;
  const refTotal = sized ? baseAt(cost, cost.ref_size, 1) ?? baseAt(cost, cost.sizes?.[0]?.size, 1) : baseAt(cost, null, 1);
  const turnaround = turnaroundsFrom(refTotal, cost.turnaround ?? [], { sized });

  if (cost.pass4?.by_width) return widthPickRows(item, cost, { turnaround, addons, addonSource, notes });

  if (sized) {
    const ladders = (hot ? cost.pass3?.custom_sizes ?? [] : cost.sizes ?? []).filter((l) => Array.isArray(l.size) && l.quotes?.length).map((l) => ({ w: l.size[0], h: l.size[1], quotes: unshift(l.quotes) }));
    const baseSamples = rateAndMinByQty(ladders);
    if (!baseSamples.length) return { method: "sq_in", rows: [], notes: [...notes, "no size ladder"] };
    if (baseSamples.varies) notes.push("B2Sign's per-sq-ft price falls as pieces fill a sheet; we use the highest rate seen (above B2Sign at large quantities)");
    const lim = sizeLimitsOf(sa);
    const ranges = sa.options.map((o) => o.range).filter(Boolean);
    const wr = ranges[0]?.map(Number), hr = ranges[1]?.map(Number);
    const bounds = {
      width_min: wr ? Math.min(...wr) : lim.min[0], width_max: wr ? Math.max(...wr) : lim.max?.[0] ?? null,
      height_min: hr ? Math.min(...hr) : lim.min[1], height_max: hr ? Math.max(...hr) : lim.max?.[1] ?? null,
    };
    // Dropdown sizes: an even width list becomes a step; a short height list (table runner:
    // 72, 80 or 90 in) becomes one line per height, so sizes B2Sign can't make aren't offered.
    const gaps = wr ? [...new Set(wr.slice(1).map((v, k) => v - wr[k]))] : [];
    const step = !wr ? 1 : gaps.length === 1 && gaps[0] > 0 ? gaps[0] : null;
    const heightSets = hr && new Set(hr).size <= 6 ? [...new Set(hr)].map((h) => ({ height_min: h, height_max: h })) : [{}];
    const minProbe = (attr, key) => {
      const p = cost.pass3?.min_by_option?.find((x) => x.attr === attr && x.option === key && x.quotes);
      return p ? { w: p.size[0], h: p.size[1], quotes: unshift(p.quotes) } : null;
    };
    for (const s of stocks) for (const c of colors) {
      const lineValues = { ...(s.attr ? { [s.attr]: s.key } : {}), ...(c.attr ? { [c.attr]: c.key } : {}) };
      // Sampled on its own at several sizes (pass 6)? Then its own rate and minimum per quantity.
      const own = ownLadders(cost, lineValues).map((l) => ({ ...l, quotes: unshift(l.quotes) }));
      const ownSamples = own.length >= 2 ? rateAndMinByQty(own) : [];
      const ds = ownSamples.length ? { unit: "none" } : optDelta(s), dc = ownSamples.length ? { unit: "none" } : optDelta(c);
      const bad = [ds, dc].find((d) => !["none", "sq_ft"].includes(d.unit));
      if (bad) { notes.push(`left out ${[s.label, c.label].filter(Boolean).join(" / ")} (${bad.unit} difference)`); continue; }
      const extra = (ds.price ?? 0) + (dc.price ?? 0);
      // Minimum per quantity for this line: its own probe when sampled, else the default line's.
      const probe = (!c.isDefault && minProbe(c.attr, c.key)) || (!s.isDefault && minProbe(s.attr, s.key));
      const lineSamples = ownSamples.length ? ownSamples : baseSamples.map((b) => {
        const rate = Math.round((b.rate + extra) * 10000) / 10000;
        let min = b.min;
        if (probe) {
          const u = qtyTotal(probe.quotes, b.qty);
          min = u !== null && u / b.qty > rate * area(probe.w, probe.h) + 0.02 ? cents(u / b.qty) : null;
        } else if (extra && b.min) {
          notes.push(`estimated minimum for ${[s.label, c.label].filter(Boolean).join(" / ")}`);
        }
        return { qty: b.qty, rate, min };
      });
      if (!ownSamples.length && !c.isDefault && !s.isDefault) notes.push(`estimated combination ${s.label} / ${c.label}`);
      for (const hs of heightSets) for (const t of qtyTiers(lineSamples, item.minimum != null && Number(item.minimum) > 0 ? Math.max(0, cents(Number(item.minimum) - shiftEach)) || null : null)) {
        rows.push({
          vendor: "b2sign", stock: s.label, colorspec: c.label, other_specs: null, pricing_method: "sq_in", fixed_size_label: null,
          ...bounds, ...hs, size_step: step, qty_from: t.qty_from, qty_to: t.qty_to,
          rate_sq_in: Math.round((t.rate / 144) * 1e8) / 1e8, min_each: t.min, price_each: null, run_qty: null, run_total: null, max_qty: null,
          turnaround, addons: visibleAddons(item, addons, addonSource, { ...(s.attr ? { [s.attr]: s.key } : {}), ...(c.attr ? { [c.attr]: c.key } : {}) }), sort_order: sort++, _default: s.isDefault && c.isDefault,
          _values: { ...(s.attr ? { [s.attr]: s.key } : {}), ...(c.attr ? { [c.attr]: c.key } : {}) },
        });
      }
    }
    if (hot) notes.push("preset sizes priced as custom sizes (B2Sign presets can be cheaper)");
    return { method: "sq_in", rows: defaultFirst(rows), notes: [...new Set(notes)], addonSource };
  }

  // Fixed: one price per piece per size/stock/colorspec, with quantity tiers from the base ladder.
  const ladder = unshift(cost.sizes?.[0]?.quotes ?? []);
  const base1 = qtyTotal(ladder, 1);
  if (base1 === null) return { method: "fixed", rows: [], notes: [...notes, "no base price"] };
  const tiers = ladderTiers(ladder, base1);
  const sizes = sizeSel
    ? sizeSel.options.filter(usableOpt).map((o) => {
        if (o.key === defaultOpt(sizeSel)) return { key: o.key, label: cleanLabel(o.label), price: base1 };
        const smp = samples.get(`${sizeSel.key}|${o.key}`);
        const p = smp ? qtyTotal(unshift(smp[0].quotes), 1) : null;
        if (p === null) notes.push(`left out size ${cleanLabel(o.label)} (not priced)`);
        return { key: o.key, label: cleanLabel(o.label), price: p };
      }).filter((s) => s.price !== null)
    : [{ key: null, label: null, price: base1 }];
  for (const z of sizes) for (const s of stocks) for (const c of colors) {
    const ds = optDelta(s), dc = optDelta(c);
    const bad = [ds, dc].find((d) => d.unit === "unknown");
    if (bad) { notes.push(`left out ${[z.label, s.label, c.label].filter(Boolean).join(" / ")} (not priced)`); continue; }
    const values = { ...(sizeSel && z.key ? { [sizeSel.key]: z.key } : {}), ...(s.attr ? { [s.attr]: s.key } : {}), ...(c.attr ? { [c.attr]: c.key } : {}) };
    // Sampled exactly (pass 5)? Then its own price and quantity ladder; else the additive estimate.
    const exact = unshift(comboQuotes(cost, values));
    const each1 = exact ? qtyTotal(exact, 1) : z.price + (ds.price ?? 0) + (dc.price ?? 0);
    if (!exact && (!s.isDefault || !c.isDefault) && sizeSel && z.price !== base1) notes.push("estimated size × option combinations");
    for (const t of exact ? ladderTiers(exact, each1) : tiers) {
      rows.push({
        vendor: "b2sign", stock: s.label, colorspec: c.label, other_specs: null, pricing_method: "fixed", fixed_size_label: z.label,
        width_min: null, width_max: null, height_min: null, height_max: null, size_step: null, qty_from: t.qty_from, qty_to: t.qty_to,
        rate_sq_in: null, min_each: null, price_each: cents(each1 * t.factor), run_qty: null, run_total: null, max_qty: null,
        turnaround, addons: visibleAddons(item, addons, addonSource, values), sort_order: sort++, _default: s.isDefault && c.isDefault && z.price === base1,
        _values: values,
      });
    }
  }
  return { method: "fixed", rows: defaultFirst(rows), notes: [...new Set(notes)], addonSource };
}

/**
 * Width picked from a list, height typed in (snap poster hanger): B2Sign charges
 * area × rate (by sides) + a flat hardware price per width, with a per-piece minimum.
 * The hardware is per piece, which sq_in lines can't carry, so this lists fixed sizes
 * (each width × common heights) priced from the fitted model.
 */
export const WIDTH_PICK_HEIGHTS = [18, 24, 30, 36, 48, 60, 72, 96];
export function widthPickRows(item, cost, { turnaround, addons: allAddons, addonSource, notes: allNotes }) {
  let notes = allNotes;
  let addons = allAddons;
  const p4 = cost.pass4;
  const q1 = (quotes) => qtyTotal(quotes ?? [], 1);
  const ok = (x) => x.quotes?.length && !x.error;
  const graphic = p4.hardware.filter((x) => x.hardware === "go" && ok(x));
  const rate1 = graphic.length ? cents(q1(graphic[0].quotes) / area(...graphic[0].size)) : null;
  if (!rate1) return { method: "fixed", rows: [], notes: [...notes, "no graphic-only price"] };
  const min = Number(item.minimum) || 0;
  const hw = {};
  for (const x of p4.by_width.filter(ok)) {
    const extra = q1(x.quotes) - rate1 * area(...x.size);
    if (q1(x.quotes) > min + 0.01 && (hw[x.width] == null || x.size[1] > hw[x.width].h)) hw[x.width] = { h: x.size[1], price: cents(extra) };
  }
  const two = p4.sides.filter(ok).map((x) => (q1(x.quotes) - (hw[x.size[0]]?.price ?? 0)) / area(...x.size));
  const rate2 = two.length ? cents(two.reduce((a, b) => a + b, 0) / two.length) : null;
  // The per-piece minimum (with the hanger) steps up with width: read it from
  // quotes above the fit. Graphic only has none.
  const minW = {};
  for (const x of p4.by_width.filter(ok)) {
    const raw = rate1 * area(...x.size) + (hw[x.width]?.price ?? 0), got = q1(x.quotes);
    if (got > raw + 0.02) minW[x.width] = Math.max(minW[x.width] ?? min, got);
  }
  const minOf = (w) => minW[w] ?? min;
  const priceOf = (w, h, hanger, sides) => Math.max(hanger ? minOf(w) : 0, cents((sides === 2 ? rate2 : rate1) * area(w, h) + (hanger ? hw[w].price : 0)));
  // The fit must reproduce every quote B2Sign gave (qty 1 and up: no discounts seen).
  for (const x of p4.by_width.filter(ok)) for (const q of x.quotes) {
    const want = q.subtotal / q.qty[0];
    if (Math.abs(priceOf(x.width, x.size[1], true, 1) - want) > 0.02) notes.push(`fit off at ${x.size.join("×")} qty ${q.qty[0]}: ${want}`);
  }
  for (const x of p4.sides.filter(ok)) if (Math.abs(priceOf(x.size[0], x.size[1], true, 2) - q1(x.quotes)) > 0.02) notes.push(`2-sided fit off at ${x.size.join("×")}`);

  // Hardware, width and sides are line dimensions here, not add-ons.
  const lineAttrs = new Set(["hardware", "poster_width", "size", "sides"]);
  addons = addons.filter((a) => !lineAttrs.has(addonSource[a.key]?.attr));
  const lineGroups = item.attrs.filter((a) => lineAttrs.has(a.key)).map(groupLabel);
  notes = notes.filter((n) => !lineGroups.some((g) => n.startsWith(`left out ${g}:`)));
  const sidesAttr = item.attrs.find((a) => a.key === "sides");
  const sideOpts = (sidesAttr?.options ?? []).filter(usableOpt).filter((o) => o.key !== "2" || rate2);
  const rows = [];
  let sort = 0;
  for (const hanger of [true, false]) for (const w of Object.keys(hw).map(Number).sort((a, b) => a - b)) for (const h of WIDTH_PICK_HEIGHTS) for (const o of sideOpts) {
    const sides = o.key === "2" ? 2 : 1;
    rows.push({
      vendor: "b2sign", stock: hanger ? "Graphic + snap hanger" : "Graphic only", colorspec: colorspecFor(o), other_specs: null,
      pricing_method: "fixed", fixed_size_label: `${w}" x ${h}"`,
      width_min: null, width_max: null, height_min: null, height_max: null, size_step: null, qty_from: 1, qty_to: null,
      rate_sq_in: null, min_each: null, price_each: priceOf(w, h, hanger, sides), run_qty: null, run_total: null, max_qty: null,
      turnaround, addons, sort_order: sort++, _default: hanger && sides === 1,
      _values: { hardware: hanger ? "ph" : "go", poster_width: String(w), size: String(h), sides: o.key },
    });
  }
  notes.push(`fixed sizes from fit: $${rate1}/sq ft (4/0)${rate2 ? `, $${rate2}/sq ft (4/4)` : ""}, hanger ${Object.entries(hw).map(([w, v]) => `${w}"=$${v.price}`).join(" ")}, min ${Object.keys(hw).map((w) => `${w}"=$${minOf(w)}`).join(" ")}`);
  return { method: "fixed", rows: defaultFirst(rows), notes: [...new Set(notes)], addonSource };
}

// ─── Quotes on cost rows (dry-run report + from price) ───────────────────────

import { applyRounding } from "../import-4over-lib.mjs";

/**
 * Unit price for one config on cost rows, marked up and rounded the way
 * lib/pricing/product-price.ts does (base only: no add-ons, no turnaround).
 * c: { width, height } for sq_in or { size } for fixed; { stock, colorspec, qty }.
 */
export function unitPrice(rows, c, markupPct = 0, rule = "none") {
  const f = 1 + markupPct / 100;
  const m = (want, have) => !want || !have || want === have;
  const qty = c.qty ?? 1;
  const cand = rows.filter((r) => m(c.stock, r.stock) && m(c.colorspec, r.colorspec) && qty >= (r.qty_from ?? 1) && (r.qty_to == null || qty <= r.qty_to));
  if (!cand.length) return null;
  if (cand[0].pricing_method === "sq_in") {
    const fits = (r, w, h) => (r.width_min == null || w >= r.width_min) && (r.width_max == null || w <= r.width_max) && (r.height_min == null || h >= r.height_min) && (r.height_max == null || h <= r.height_max);
    const r = cand.find((x) => fits(x, c.width, c.height) || fits(x, c.height, c.width));
    if (!r) return null;
    const unit = applyRounding(r.rate_sq_in * f * c.width * c.height, rule);
    return Math.max(unit, r.min_each ? applyRounding(r.min_each * f, rule) : 0);
  }
  const r = cand.find((x) => m(c.size, x.fixed_size_label));
  return r ? applyRounding(r.price_each * f, rule) : null;
}

/** A typical config for a product's rows: 24×36 (clamped) or the first size, qty 1. */
export function sampleConfig(rows) {
  const r = rows[0];
  if (!r) return null;
  if (r.pricing_method === "sq_in") {
    const clamp = (v, lo, hi) => Math.min(hi ?? v, Math.max(lo ?? v, v));
    const w = clamp(24, r.width_min, r.width_max), h = clamp(36, r.height_min, r.height_max);
    return { stock: r.stock, colorspec: r.colorspec, width: w, height: h, qty: 1, label: `${w}×${h} in` };
  }
  return { stock: r.stock, colorspec: r.colorspec, size: r.fixed_size_label, qty: 1, label: r.fixed_size_label || "each" };
}

/** "From" price: 12×18 (clamped) for custom sizes, else the cheapest qty-1 fixed line. */
export function fromPrice(rows, markupPct, rule) {
  let best = null;
  // The product as it comes (default stock, sides and size): a replacement graphic
  // shouldn't advertise a full display at the graphic's price.
  const pool = rows.some((r) => r._default) ? rows.filter((r) => r._default) : rows;
  for (const r of pool.filter((x) => (x.qty_from ?? 1) === 1)) {
    let u;
    if (r.pricing_method === "sq_in") {
      const clamp = (v, lo, hi) => Math.min(hi ?? v, Math.max(lo ?? v, v));
      u = unitPrice([r], { width: clamp(12, r.width_min, r.width_max), height: clamp(18, r.height_min, r.height_max), qty: 1 }, markupPct, rule);
    } else u = unitPrice([r], { size: r.fixed_size_label, qty: 1 }, markupPct, rule);
    if (u != null && (best === null || u < best)) best = u;
  }
  return best;
}
