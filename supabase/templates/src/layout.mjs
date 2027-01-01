// Shared Ctrl+P layout for the Supabase Auth email templates.
// Edit the copy in authentication.mjs / security.mjs, then run:
//   node supabase/templates/build.mjs
// The output HTML files are what you paste into Supabase → Authentication → Emails.
//
// Rules for copy (Supabase renders these with Go templates):
// - Supabase variables look like {{ .ConfirmationURL }}. Only use the ones Supabase lists for that template.
// - Don't write "{{" anywhere else.
// - Copy strings are HTML. Use &amp; for "&", and plain apostrophes are fine.

export const BRAND = {
  name: "Ctrl+P",
  tagline: "Signs, banners, wraps and print",
  phone: "(480) 999-9906",
  phoneHref: "+14809999906",
  email: "hello@controlp.io",
  site: "controlp.io",
  offices: ["Chandler: 2330 W Ray Rd. #3, Chandler, AZ 85224", "Scottsdale: 7314 E Osborn Dr, Suite C, Scottsdale, AZ 85251"],
  ink: "#18181b",
  body: "#3f3f46",
  muted: "#71717a",
  faint: "#a1a1aa",
  line: "#e4e4e7",
  page: "#f4f4f5",
  lime: "#a3e635",
  red: "#b91c1c",
};

export const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Courier New',monospace";

/** The Ctrl+P wordmark built from table cells, so it shows even when images are blocked. */
function logo() {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
  <td style="border:2px solid #ffffff;border-radius:6px;padding:4px 9px;font-family:'Courier New',monospace;font-size:15px;line-height:15px;font-weight:700;color:#ffffff;letter-spacing:1px;">ctrl</td>
  <td style="padding:0 6px;font-family:${FONT};font-size:16px;line-height:16px;font-weight:700;color:#ffffff;">+</td>
  <td bgcolor="${BRAND.lime}" style="background:${BRAND.lime};border:2px solid ${BRAND.lime};border-radius:6px;padding:4px 8px;font-family:${FONT};font-size:15px;line-height:15px;font-weight:800;color:${BRAND.ink};">P</td>
</tr></table>`;
}

const p = (html, style = "") =>
  `<p style="margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:24px;color:${BRAND.body};${style}">${html}</p>`;

function button({ label, url }) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr>
  <td bgcolor="${BRAND.ink}" style="background:${BRAND.ink};border-radius:10px;">
    <a href="${url}" target="_blank" style="display:inline-block;padding:13px 24px;font-family:${FONT};font-size:15px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">${label} &rarr;</a>
  </td>
</tr></table>`;
}

function codeBox({ value, label }) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr>
  <td bgcolor="#fafafa" style="background:#fafafa;border:1px solid ${BRAND.line};border-radius:10px;padding:14px 22px;">
    ${label ? `<div style="font-family:${FONT};font-size:11px;line-height:16px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:${BRAND.muted};margin:0 0 6px;">${label}</div>` : ""}
    <div style="font-family:${MONO};font-size:30px;line-height:36px;font-weight:700;letter-spacing:8px;color:${BRAND.ink};">${value}</div>
  </td>
</tr></table>`;
}

/** A small grey box of facts, e.g. [["Old email", "{{ .OldEmail }}"], ["New email", "{{ .Email }}"]]. */
function details(rows) {
  const tr = rows
    .map(
      ([k, v], i) =>
        `<tr><td style="padding:9px 16px;${i < rows.length - 1 ? `border-bottom:1px solid #f0f0f1;` : ""}font-family:${FONT};font-size:13px;line-height:20px;color:${BRAND.muted};vertical-align:top;width:38%;">${k}</td><td style="padding:9px 16px;${i < rows.length - 1 ? `border-bottom:1px solid #f0f0f1;` : ""}font-family:${FONT};font-size:14px;line-height:20px;color:${BRAND.ink};vertical-align:top;word-break:break-word;">${v}</td></tr>`,
    )
    .join("\n");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#fafafa" style="background:#fafafa;border:1px solid ${BRAND.line};border-radius:10px;margin:4px 0 20px;">
${tr}
</table>`;
}

/** A tinted "Wasn't you?" box for security notices. */
function alert(html) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#fef2f2" style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;margin:4px 0 20px;"><tr>
  <td style="padding:14px 16px;font-family:${FONT};font-size:14px;line-height:22px;color:#7f1d1d;">${html}</td>
</tr></table>`;
}

function fallbackLink(url) {
  return `${p("Button not working? Paste this link into your browser:", `margin:0 0 4px;font-size:13px;line-height:20px;color:${BRAND.muted};`)}
<p style="margin:0 0 20px;font-family:${MONO};font-size:12px;line-height:18px;word-break:break-all;"><a href="${url}" style="color:${BRAND.muted};text-decoration:underline;">${url}</a></p>`;
}

/**
 * Render one template.
 * t = {
 *   title, preheader, heading,
 *   greeting?: true            → "Hi {{ .Data.full_name }}," (falls back to "Hi there,")
 *   intro: string[]            → paragraphs (HTML) above the button / code
 *   details?: [label, value][] → fact box
 *   button?: { label, url }    → dark button; set fallback: true to print the raw link under it
 *   code?: { value, label }    → big one-time code box
 *   alert?: string             → red "wasn't you?" box (HTML)
 *   outro?: string[]           → paragraphs after the button / code
 *   footnote: string           → small grey line in the footer: why they got this email
 * }
 */
export function render(t) {
  const blocks = [];
  if (t.greeting) blocks.push(p(`{{ if .Data.full_name }}Hi {{ .Data.full_name }},{{ else }}Hi there,{{ end }}`));
  for (const x of t.intro ?? []) blocks.push(p(x));
  if (t.details?.length) blocks.push(details(t.details));
  if (t.code) blocks.push(codeBox(t.code));
  if (t.button) blocks.push(button(t.button));
  if (t.button && t.fallback) blocks.push(fallbackLink(t.button.url));
  if (t.alert) blocks.push(alert(t.alert));
  for (const x of t.outro ?? []) blocks.push(p(x));

  const pad = "&#8199;&#65279;&#847;".repeat(8);
  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${t.title}</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.page};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${t.preheader}${pad}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BRAND.page}" style="background:${BRAND.page};">
<tr><td align="center" style="padding:36px 14px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
    <tr><td bgcolor="${BRAND.ink}" style="background:${BRAND.ink};border-radius:14px 14px 0 0;padding:20px 32px;">
      ${logo()}
    </td></tr>
    <tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${BRAND.line};border-top:0;border-radius:0 0 14px 14px;padding:34px 32px 18px;">
      <h1 style="margin:0 0 16px;font-family:${FONT};font-size:24px;line-height:31px;font-weight:700;letter-spacing:-0.3px;color:${BRAND.ink};">${t.heading}</h1>
${blocks.join("\n")}
      <p style="margin:4px 0 16px;padding-top:16px;border-top:1px solid #f0f0f1;font-family:${FONT};font-size:13.5px;line-height:21px;color:${BRAND.muted};">Questions? Call <a href="tel:${BRAND.phoneHref}" style="color:${BRAND.ink};">${BRAND.phone}</a> or email <a href="mailto:${BRAND.email}" style="color:${BRAND.ink};">${BRAND.email}</a>.</p>
    </td></tr>
    <tr><td align="center" style="padding:22px 16px 0;font-family:${FONT};font-size:12px;line-height:19px;color:${BRAND.muted};">
      <p style="margin:0 0 8px;">${t.footnote}</p>
      <p style="margin:0 0 4px;"><strong style="color:${BRAND.ink};">${BRAND.name}</strong> &middot; ${BRAND.tagline}</p>
      <p style="margin:0 0 4px;color:${BRAND.faint};">${BRAND.offices.join("<br>")}</p>
      <p style="margin:0;"><a href="tel:${BRAND.phoneHref}" style="color:${BRAND.muted};">${BRAND.phone}</a> &middot; <a href="mailto:${BRAND.email}" style="color:${BRAND.muted};">${BRAND.email}</a> &middot; <a href="{{ .SiteURL }}" style="color:${BRAND.muted};">${BRAND.site}</a></p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>
`;
}
