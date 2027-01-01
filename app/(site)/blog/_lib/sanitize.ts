// Allowlist HTML sanitizer for blog post bodies written in /admin/blog.
//
// No sanitizer library is installed, so this is a small, strict one:
//   - only the tags in TAGS survive; everything else is unwrapped (its text kept)
//   - script/style/svg/math/form controls etc. are dropped with their content
//   - only the attributes listed per tag survive (no on* handlers, no class
//     except code's language-*); URLs must be http(s), mailto, tel or relative
//   - inline style is kept (the admin's Simple Builder writes inline styles)
//     but filtered to a list of layout/typography properties, with url(),
//     expression(), fixed/sticky positioning and z-index removed
//   - iframes only from YouTube, Vimeo and Loom, sandboxed
//   - tags are re-balanced, so a stray </div> can't close the page's markup
//   - h1 becomes h2 (the post title is the page's h1)
// Output is rebuilt from parsed tokens, never passed through as-is.

const TAGS = new Set([
  "a", "abbr", "b", "blockquote", "br", "caption", "cite", "code", "col", "colgroup", "dd", "del", "div", "dl", "dt",
  "em", "figcaption", "figure", "h2", "h3", "h4", "h5", "h6", "hr", "i", "iframe", "img", "ins", "kbd", "li", "mark",
  "ol", "p", "pre", "q", "s", "small", "span", "strong", "sub", "sup", "table", "tbody", "td", "tfoot", "th", "thead",
  "tr", "u", "ul",
]);

const VOID = new Set(["br", "hr", "img", "col"]);

// Removed together with everything inside them.
const DROP_WITH_CONTENT = new Set([
  "script", "style", "noscript", "template", "textarea", "select", "option", "object", "embed", "applet", "svg",
  "math", "head", "title", "frameset", "frame", "xmp", "plaintext", "noembed", "noframes",
]);

const RENAME: Record<string, string> = { h1: "h2", article: "div", section: "div", header: "div", footer: "div", main: "div", aside: "div" };

const GLOBAL_ATTRS = new Set(["title", "lang", "dir", "style"]);
const TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "target", "rel"]),
  img: new Set(["src", "alt", "width", "height"]),
  iframe: new Set(["src", "width", "height", "title", "allowfullscreen"]),
  td: new Set(["colspan", "rowspan"]),
  th: new Set(["colspan", "rowspan", "scope"]),
  col: new Set(["span"]),
  colgroup: new Set(["span"]),
  ol: new Set(["start", "reversed", "type"]),
  blockquote: new Set(["cite"]),
  q: new Set(["cite"]),
  code: new Set(["class"]),
};

const IFRAME_HOSTS = new Set([
  "www.youtube.com", "youtube.com", "www.youtube-nocookie.com", "youtube-nocookie.com", "player.vimeo.com",
  "www.loom.com", "loom.com",
]);

const STYLE_PROPS = new Set([
  "color", "background", "background-color", "text-align", "font-size", "font-weight", "font-style", "line-height",
  "letter-spacing", "text-decoration", "text-transform", "vertical-align", "white-space", "word-break",
  "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border", "border-top", "border-right", "border-bottom", "border-left", "border-color", "border-style",
  "border-width", "border-radius", "border-collapse",
  "width", "min-width", "max-width", "height", "min-height", "max-height", "aspect-ratio", "object-fit",
  "display", "gap", "row-gap", "column-gap", "grid-template-columns", "flex", "flex-direction", "flex-wrap",
  "justify-content", "align-items", "overflow", "overflow-x", "position", "top", "right", "bottom", "left",
  "list-style-type", "opacity",
]);

const BAD_STYLE_VALUE = /url\s*\(|expression|javascript|vbscript|@import|behavior|binding|\\|[<>]|\/\*/i;

function decodeEntities(value: string) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|colon|tab|newline);?/gi, (m, code: string) => {
    const c = code.toLowerCase();
    if (c.startsWith("#x")) return safeChar(parseInt(c.slice(2), 16));
    if (c.startsWith("#")) return safeChar(parseInt(c.slice(1), 10));
    return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", colon: ":", tab: "\t", newline: "\n" } as Record<string, string>)[c] ?? m;
  });
}

function safeChar(n: number) {
  return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
}

const escapeAttr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeText = (v: string) => v.replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** http(s), mailto, tel, or a relative URL. `images`: http(s), relative, or a data: image. */
function safeUrl(raw: string, kind: "link" | "image" | "frame"): string | null {
  // Browsers ignore control characters and whitespace inside the scheme.
  const url = decodeEntities(raw).replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  if (!url) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase();
  if (kind === "frame") {
    if (scheme !== "https") return null;
    try {
      return IFRAME_HOSTS.has(new URL(url).hostname.toLowerCase()) ? url : null;
    } catch {
      return null;
    }
  }
  if (!scheme) return url.startsWith("//") && kind === "link" ? `https:${url}` : url;
  if (scheme === "http" || scheme === "https") return url;
  if (kind === "link" && (scheme === "mailto" || scheme === "tel")) return url;
  if (kind === "image" && /^data:image\/(png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]+$/i.test(url)) return url;
  return null;
}

function sanitizeStyle(raw: string): string {
  const out: string[] = [];
  for (const decl of decodeEntities(raw).split(";")) {
    const i = decl.indexOf(":");
    if (i < 1) continue;
    const prop = decl.slice(0, i).trim().toLowerCase();
    const value = decl.slice(i + 1).trim();
    if (!STYLE_PROPS.has(prop) || !value || BAD_STYLE_VALUE.test(value)) continue;
    if (prop === "position" && !/^(static|relative|absolute)$/i.test(value)) continue;
    out.push(`${prop}:${value}`);
  }
  return out.join(";");
}

const ATTR_RE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function buildAttrs(tag: string, rawAttrs: string): string | null {
  const allowed = TAG_ATTRS[tag];
  const attrs: Record<string, string> = {};
  let m: RegExpExecArray | null;
  ATTR_RE.lastIndex = 0;
  while ((m = ATTR_RE.exec(rawAttrs))) {
    const name = m[1].toLowerCase();
    const value = m[2] ?? m[3] ?? m[4] ?? "";
    if (!GLOBAL_ATTRS.has(name) && !allowed?.has(name)) continue;
    if (name in attrs) continue;

    if (name === "style") {
      const style = sanitizeStyle(value);
      if (style) attrs.style = style;
    } else if (name === "href" || name === "cite") {
      const url = safeUrl(value, "link");
      if (url) attrs[name] = url;
    } else if (name === "src") {
      const url = safeUrl(value, tag === "iframe" ? "frame" : "image");
      if (!url) return null; // only img and iframe take src; without a safe one the element goes
      attrs.src = url;
    } else if (name === "class") {
      const langs = decodeEntities(value).split(/\s+/).filter((c) => /^language-[a-z0-9+#-]+$/i.test(c));
      if (langs.length) attrs.class = langs.join(" ");
    } else if (name === "target") {
      if (decodeEntities(value).trim() === "_blank") attrs.target = "_blank";
    } else if (name === "rel") {
      // Rebuilt below.
    } else if (["width", "height", "colspan", "rowspan", "span", "start"].includes(name)) {
      const n = decodeEntities(value).trim();
      if (/^\d{1,4}%?$/.test(n)) attrs[name] = n;
    } else if (name === "allowfullscreen" || name === "reversed") {
      attrs[name] = "";
    } else {
      attrs[name] = decodeEntities(value).slice(0, 500);
    }
  }

  if ((tag === "img" || tag === "iframe") && !attrs.src) return null;
  if (tag === "a" && attrs.href && /^https?:/i.test(attrs.href)) attrs.rel = "noopener noreferrer";
  if (tag === "a" && attrs.target) attrs.rel = "noopener noreferrer";
  if (tag === "img") {
    attrs.loading = "lazy";
    attrs.decoding = "async";
    if (!("alt" in attrs)) attrs.alt = "";
  }
  if (tag === "iframe") {
    attrs.loading = "lazy";
    attrs.sandbox = "allow-scripts allow-same-origin allow-presentation allow-popups";
    attrs.referrerpolicy = "strict-origin-when-cross-origin";
    attrs.allow = "accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen";
  }

  return Object.entries(attrs)
    .map(([k, v]) => (v === "" && (k === "allowfullscreen" || k === "reversed") ? ` ${k}` : ` ${k}="${escapeAttr(v)}"`))
    .join("");
}

const TOKEN_RE =
  /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<[!?][^>]*>?|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;

export function sanitizeHtml(input: string): string {
  const html = String(input ?? "");
  const out: string[] = [];
  const stack: string[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;

  while ((m = TOKEN_RE.exec(html))) {
    if (m.index > last) out.push(escapeText(html.slice(last, m.index)));
    last = TOKEN_RE.lastIndex;
    if (m[2] === undefined) continue; // comment, doctype, CDATA, processing instruction

    const closing = m[1] === "/";
    const rawName = m[2].toLowerCase();
    const selfClosing = /\/\s*$/.test(m[3]);

    if (DROP_WITH_CONTENT.has(rawName) || rawName === "iframe") {
      if (!closing && rawName === "iframe") {
        const attrs = buildAttrs("iframe", m[3]);
        if (attrs !== null) out.push(`<iframe${attrs}></iframe>`);
      }
      if (!closing && !selfClosing) {
        // Skip to the matching close tag (or the end of the document).
        const end = new RegExp(`</${rawName}\\s*>`, "i").exec(html.slice(last));
        last = end ? last + end.index + end[0].length : html.length;
        TOKEN_RE.lastIndex = last;
      }
      continue;
    }

    const tag = RENAME[rawName] ?? rawName;
    if (!TAGS.has(tag)) continue; // unwrap: drop the tag, keep its text

    if (closing) {
      if (VOID.has(tag)) continue;
      const at = stack.lastIndexOf(tag);
      if (at === -1) continue; // stray close tag
      while (stack.length > at) out.push(`</${stack.pop()}>`);
      continue;
    }

    const attrs = buildAttrs(tag, m[3]);
    if (attrs === null) continue;
    if (VOID.has(tag)) {
      out.push(`<${tag}${attrs}>`);
    } else {
      out.push(`<${tag}${attrs}>`);
      if (selfClosing) out.push(`</${tag}>`);
      else stack.push(tag);
    }
  }

  if (last < html.length) out.push(escapeText(html.slice(last)));
  while (stack.length) out.push(`</${stack.pop()}>`);
  return out.join("");
}

/** Plain text of an HTML string (for excerpts and reading time). */
export function htmlToText(html: string): string {
  return decodeEntities(
    String(html ?? "")
      .replace(/<(script|style|noscript|template|svg|math)[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<[^>]*>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}
