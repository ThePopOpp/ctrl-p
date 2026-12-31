import { DESIGN_FONTS, FONT_GROUPS, ICONS, SHAPES } from "@/lib/designer/design-assets";

// Server-side previews of the designer's library designs (templates, styles):
// a port of dnPreviewSvg in public/designer.html, so /templates shows exactly
// what the designer's Templates and Styles panels show. Keep the two in step.

export type PreviewElement = Record<string, unknown> & { type?: string };
export type PreviewDesign = { id?: string; name: string; ar: number; bg?: string; elements: PreviewElement[] };

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
const n = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const f1 = (v: number) => v.toFixed(1);

const familyName = (family: unknown) => String(family || "").split(",")[0].replace(/["']/g, "").trim();

export function nearestFontWeight(family: string, want: number): number {
  const ws = DESIGN_FONTS[family] ?? [400, 700];
  return ws.reduce((best, w) => (Math.abs(w - want) < Math.abs(best - want) ? w : best), ws[0]);
}

export function fontFallback(family: string): string {
  const g = FONT_GROUPS[family] ?? "";
  if (/script|handwritten/i.test(g)) return "cursive";
  if (/serif|slab|western/i.test(g) && !/sans/i.test(g)) return "serif";
  if (/mono/i.test(g)) return "monospace";
  return /georgia|times/i.test(family) ? "serif" : /courier/i.test(family) ? "monospace" : "sans-serif";
}

/** The weight a text element renders at (as the designer picks it). */
export function textWeight(el: PreviewElement): number {
  const fam = familyName(el.font || "Inter");
  if (typeof el.weight === "number") return el.weight;
  if (el.bold) return 700;
  return DESIGN_FONTS[fam] ? nearestFontWeight(fam, 500) : 500;
}

/** An inline SVG of a design, drawn with the designer's preview rules. idPrefix keeps textPath ids unique on the page. */
export function designPreviewSvg(design: PreviewDesign, idPrefix = "pv"): string {
  const ar = n(design.ar, 1) > 0 ? n(design.ar, 1) : 1;
  const W = 300;
  const H = Math.round(W / ar);
  const parts: string[] = [];
  let seq = 0;
  for (const el of design.elements || []) {
    const cx = n(el.xr, 0.5) * W;
    const cy = n(el.yr, 0.5) * H;
    const rot = el.rot ? ` transform="rotate(${n(el.rot, 0)} ${f1(cx)} ${f1(cy)})"` : "";
    const op = el.opacity != null && n(el.opacity, 1) < 1 ? ` opacity="${n(el.opacity, 1)}"` : "";
    if (el.type === "text") {
      const fs = Math.max(4, W * n(el.sizer, 0.05));
      const fam = familyName(el.font || "Inter");
      const weight = textWeight(el);
      const ls = el.tracking != null ? n(el.tracking, 0) * fs : n(el.letterSpacing, 0) * (W / 300);
      const anchor = el.align === "left" ? "start" : el.align === "right" ? "end" : "middle";
      const text = el.uppercase ? String(el.text || "").toUpperCase() : String(el.text || "");
      const stroke = el.outline ? ` stroke="${esc(el.outlineColor || "#fff")}" stroke-width="${(n(el.outline, 0) * fs).toFixed(2)}" paint-order="stroke fill" stroke-linejoin="round"` : "";
      const so = n(el.shadowOffset, 2) * 0.6;
      const shadow = el.shadow ? `filter:drop-shadow(${so}px ${so}px ${n(el.shadowBlur, 3) * 0.6}px ${esc(el.shadowColor || "rgba(0,0,0,.35)")});` : "";
      const attrs = `font-size="${fs.toFixed(2)}" fill="${esc(el.color || "#18181b")}" text-anchor="${anchor}" style="font-family:'${esc(fam)}',${fontFallback(fam)};font-weight:${weight};${el.italic ? "font-style:italic;" : ""}letter-spacing:${ls.toFixed(2)}px;${shadow}"${stroke}`;
      if (el.arch === "over" || el.arch === "under") {
        const id = `${idPrefix}-${++seq}`;
        const half = Math.min(W * 0.48, Math.max(fs * 2, text.length * fs * 0.32));
        const bend = n(el.bend, 1) * fs * (el.arch === "over" ? -1 : 1);
        parts.push(`<g${rot}${op}><path id="${esc(id)}" d="M${f1(cx - half)},${f1(cy)} Q${f1(cx)},${f1(cy + bend)} ${f1(cx + half)},${f1(cy)}" fill="none"/><text ${attrs} dominant-baseline="middle"><textPath href="#${esc(id)}" startOffset="50%" text-anchor="middle">${esc(text.replace(/\n/g, " "))}</textPath></text></g>`);
      } else {
        const lines = text.split("\n");
        const lh = n(el.lineHeight, 1.2) * fs;
        const y0 = cy - ((lines.length - 1) * lh) / 2;
        if (el.bg) {
          const longest = lines.reduce((m, ln) => Math.max(m, ln.length), 1);
          const tw = longest * (fs * (weight >= 700 ? 0.68 : 0.58) + ls);
          const pad = n(el.bgPad, 0.3) * fs;
          const left = anchor === "start" ? cx - pad : anchor === "end" ? cx - tw - pad : cx - tw / 2 - pad;
          parts.push(`<rect x="${f1(left)}" y="${f1(cy - (lines.length * lh) / 2 - pad)}" width="${f1(tw + pad * 2)}" height="${f1(lines.length * lh + pad * 2)}" fill="${esc(el.bgColor || "#ffffff")}"${rot}${op}/>`);
        }
        parts.push(`<g${rot}${op}><text x="${f1(cx)}" y="${f1(y0)}" dominant-baseline="middle" ${attrs}>${lines.map((ln, i) => `<tspan x="${f1(cx)}" ${i ? `dy="${f1(lh)}"` : ""}>${esc(ln || " ")}</tspan>`).join("")}</text></g>`);
      }
      continue;
    }
    const fill = esc(el.color || (el.type === "rule" ? "#e4e4e7" : "#18181b"));
    const stroke = el.stroke && el.stroke !== "none" ? ` stroke="${esc(el.stroke)}" stroke-width="${Math.max(0.5, W * n(el.sw, 0.006)).toFixed(2)}"` : "";
    if (el.type === "rule") {
      const w = W * n(el.wr, 0.4);
      const h = Math.max(0.6, n(el.thick, 1) * 0.8);
      parts.push(`<rect x="${f1(cx - w / 2)}" y="${f1(cy - h / 2)}" width="${f1(w)}" height="${f1(h)}" fill="${fill}"${rot}${op}/>`);
    } else if (el.type === "rect") {
      const w = W * n(el.wr, 0.6);
      const h = H * n(el.hr, 0.15);
      parts.push(`<rect x="${f1(cx - w / 2)}" y="${f1(cy - h / 2)}" width="${f1(w)}" height="${f1(h)}" ${el.rx ? `rx="${f1(W * n(el.rx, 0))}"` : ""} fill="${fill}"${stroke}${rot}${op}/>`);
    } else if (el.type === "ellipse") {
      const w = W * n(el.wr, 0.3);
      const h = el.hr != null ? H * n(el.hr, 0.3) : w;
      parts.push(`<ellipse cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(w / 2)}" ry="${f1(h / 2)}" fill="${fill}"${stroke}${rot}${op}/>`);
    } else if (el.type === "path") {
      const shape = typeof el.shape === "string" ? SHAPES[el.shape] : undefined;
      const d = typeof el.d === "string" ? el.d : shape?.d;
      if (!d) continue;
      const w = W * n(el.wr, 0.3);
      const h = el.hr != null ? H * n(el.hr, 0.3) : w;
      const rule = el.evenodd || shape?.evenodd ? ' fill-rule="evenodd"' : "";
      parts.push(`<g${rot}${op}><path d="${esc(d)}" transform="translate(${f1(cx - w / 2)},${f1(cy - h / 2)}) scale(${(w / 100).toFixed(4)},${(h / 100).toFixed(4)})" fill="${fill}"${rule}${stroke} vector-effect="non-scaling-stroke"/></g>`);
    } else if (el.type === "icon") {
      const icon = typeof el.key === "string" ? ICONS[el.key] : undefined;
      if (!icon) continue;
      const s = W * n(el.wr, 0.15);
      parts.push(`<g${rot}${op}><path d="${esc(icon)}" transform="translate(${f1(cx - s / 2)},${f1(cy - s / 2)}) scale(${(s / 24).toFixed(4)})" ${el.solid ? `fill="${fill}" stroke="none"` : `fill="none" stroke="${fill}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"`}/></g>`);
    }
  }
  const bg = design.bg ? `<rect width="${W}" height="${H}" fill="${esc(design.bg)}"/>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="display:block;width:100%;height:auto" role="img" aria-label="${esc(design.name)}">${bg}${parts.join("")}</svg>`;
}

/**
 * Google Fonts stylesheet URLs for the given designs: each family with the
 * weights the designs use (only weights it ships, or Google rejects the whole
 * sheet), subset to the characters they use. Split so no URL gets too long.
 */
export function previewFontUrls(designs: PreviewDesign[], perUrl = 30): string[] {
  const weights = new Map<string, Set<number>>();
  const chars = new Set<string>();
  for (const d of designs) {
    for (const el of d.elements) {
      if (el.type !== "text") continue;
      const fam = familyName(el.font || "Inter");
      if (!DESIGN_FONTS[fam]) continue;
      const w = nearestFontWeight(fam, textWeight(el));
      if (!weights.has(fam)) weights.set(fam, new Set());
      weights.get(fam)!.add(w);
      const text = String(el.text || "");
      for (const ch of text + text.toUpperCase()) if (ch !== "\n") chars.add(ch);
    }
  }
  const text = encodeURIComponent([...chars].sort().join(""));
  const params = [...weights].sort(([a], [b]) => a.localeCompare(b)).map(([fam, ws]) => {
    const list = [...ws].sort((a, b) => a - b);
    const name = encodeURIComponent(fam).replace(/%20/g, "+");
    return list.length === 1 && list[0] === 400 ? `family=${name}` : `family=${name}:wght@${list.join(";")}`;
  });
  const urls: string[] = [];
  for (let i = 0; i < params.length; i += perUrl) urls.push(`https://fonts.googleapis.com/css2?${params.slice(i, i + perUrl).join("&")}&text=${text}&display=swap`);
  return urls;
}
