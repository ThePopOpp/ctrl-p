// Builds the Supabase Auth email templates for Ctrl+P.
//   node supabase/templates/build.mjs                 write the HTML files + README.md
//   node supabase/templates/build.mjs --preview DIR   also write sample-filled copies to DIR (for looking at)
//   node supabase/templates/build.mjs --check         fail if the committed files are out of date
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { AUTHENTICATION } from "./src/authentication.mjs";
import { render } from "./src/layout.mjs";
import { SECURITY } from "./src/security.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Variables Supabase offers in each template (supabase.com/docs/guides/auth/auth-email-templates).
const AUTH_VARS = ["ConfirmationURL", "Token", "TokenHash", "SiteURL", "RedirectTo", "Data", "Email"];
const NOTICE_VARS = ["SiteURL", "Data", "Email"];
export const GROUPS = [
  {
    id: "authentication",
    title: "Authentication",
    templates: AUTHENTICATION,
    allowed: {
      confirmation: [...AUTH_VARS],
      invite: [...AUTH_VARS],
      magic_link: [...AUTH_VARS],
      email_change: [...AUTH_VARS, "NewEmail"],
      recovery: [...AUTH_VARS],
      reauthentication: ["Token", "SiteURL", "Data", "Email"],
    },
    required: { confirmation: ["ConfirmationURL"], invite: ["ConfirmationURL"], magic_link: ["ConfirmationURL"], email_change: ["ConfirmationURL"], recovery: ["ConfirmationURL"], reauthentication: ["Token"] },
  },
  {
    id: "security",
    title: "Security",
    templates: SECURITY,
    allowed: {
      password_changed: NOTICE_VARS,
      email_changed: [...NOTICE_VARS, "OldEmail"],
      phone_changed: [...NOTICE_VARS, "Phone", "OldPhone"],
      identity_linked: [...NOTICE_VARS, "Provider"],
      identity_unlinked: [...NOTICE_VARS, "Provider"],
      mfa_factor_enrolled: [...NOTICE_VARS, "FactorType"],
      mfa_factor_unenrolled: [...NOTICE_VARS, "FactorType"],
    },
    required: {},
  },
];

// Supabase's own names and order, as shown in the dashboard.
const ORDER = {
  authentication: ["Confirm sign up", "Invite user", "Magic link or OTP", "Change email address", "Reset password", "Reauthentication"],
  security: ["Password changed", "Email address changed", "Phone number changed", "Sign-in method linked", "Sign-in method removed", "MFA method added", "MFA method removed"],
};

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// Top-level variable names used inside any {{ ... }} action, e.g. {{ if eq .Provider "google" }} → Provider.
const varsIn = (s) => [...new Set([...s.matchAll(/\{\{([^}]*)\}\}/g)].flatMap((m) => [...m[1].matchAll(/(?:^|[\s(])\.([A-Z][A-Za-z]*)/g)].map((v) => v[1])))];

const SAMPLE = {
  ConfirmationURL: "https://kwyzxqlbwraiqftfjgjj.supabase.co/auth/v1/verify?token=pkce_3f2a9c&type=signup&redirect_to=https://controlp.io/login",
  Token: "482913",
  TokenHash: "pkce_3f2a9c",
  SiteURL: "https://controlp.io",
  RedirectTo: "https://controlp.io/login",
  Email: "jordan@example.com",
  NewEmail: "jordan.new@example.com",
  OldEmail: "jordan.old@example.com",
  Phone: "+14805550142",
  OldPhone: "+14805550199",
  Provider: "google",
  FactorType: "totp",
};
const SAMPLE_DATA = { full_name: "Jordan Rivera" };
// A tiny subset of Go templates, enough for previews: {{ .X }}, {{ .Data.x }}, if / else if / else / end with `.X` or `eq .X "v"`.
function fillSample(html) {
  const value = (ref) => (ref.startsWith("Data.") ? SAMPLE_DATA[ref.slice(5)] : SAMPLE[ref]) ?? "";
  const test = (cond) => {
    const eq = cond.match(/^eq \.([\w.]+) "([^"]*)"$/);
    return eq ? value(eq[1]) === eq[2] : Boolean(value(cond.replace(/^\./, "")));
  };
  const tokens = html.split(/(\{\{[^}]*\}\})/);
  let i = 0;
  function block() {
    let out = "";
    while (i < tokens.length) {
      const tk = tokens[i];
      const act = tk.startsWith("{{") ? tk.slice(2, -2).trim() : null;
      if (act === null) { out += tk; i++; continue; }
      if (act === "end" || act === "else" || act.startsWith("else if ")) return out;
      i++;
      if (act.startsWith("if ")) {
        let done = false;
        let cond = act.slice(3);
        for (;;) {
          const body = block();
          if (!done && (cond === null || test(cond))) { out += body; done = true; }
          const stop = tokens[i].slice(2, -2).trim();
          i++;
          if (stop === "end") break;
          cond = stop === "else" ? null : stop.slice(8);
        }
        continue;
      }
      out += String(value(act.replace(/^\./, "")) || tk);
    }
    return out;
  }
  return block();
}

export function buildAll() {
  const files = new Map();
  const errors = [];
  const index = [];
  for (const g of GROUPS) {
    const names = g.templates.map((t) => t.name);
    for (const want of ORDER[g.id]) if (!names.includes(want)) errors.push(`${g.title}: missing "${want}"`);
    for (const n of names) if (!ORDER[g.id].includes(n)) errors.push(`${g.title}: "${n}" isn't a Supabase template name`);
    for (const t of g.templates) {
      const n = ORDER[g.id].indexOf(t.name) + 1;
      const file = `${g.id}/${String(n).padStart(2, "0")}-${slug(t.name)}.html`;
      const html = render(t);
      const allowed = g.allowed[t.key];
      if (!allowed) errors.push(`${t.name}: unknown key "${t.key}"`);
      const used = [...new Set([...varsIn(html), ...varsIn(t.subject)])];
      for (const v of used) if (allowed && !allowed.includes(v)) errors.push(`${t.name}: {{ .${v} }} isn't available in this template`);
      for (const v of g.required[t.key] ?? []) if (!used.includes(v)) errors.push(`${t.name}: must use {{ .${v} }}`);
      const opens = (html.match(/\{\{/g) ?? []).length;
      const closes = (html.match(/\}\}/g) ?? []).length;
      if (opens !== closes) errors.push(`${t.name}: unbalanced {{ }}`);
      if (/\{\{(?!-?\s*(?:\.|if |else|end|not |eq ))/.test(html)) errors.push(`${t.name}: stray "{{"`);
      files.set(file, html);
      index.push({ group: g, n, t, file, used, bytes: Buffer.byteLength(html) });
    }
  }
  files.set("README.md", readme(index));
  return { files, errors, index };
}

function readme(index) {
  const rows = (gid) =>
    index
      .filter((x) => x.group.id === gid)
      .sort((a, b) => a.n - b.n)
      .map((x) => `| ${x.n} | **${x.t.name}** | [${path.basename(x.file)}](${x.file}) | ${x.t.subject.replace(/\|/g, "\\|")} | ${x.used.map((v) => `\`.${v}\``).join(" ")} |`)
      .join("\n");
  return `# Ctrl+P Supabase Auth emails

Branded versions of every email Supabase Auth sends. The file names and order match
**Supabase → Authentication → Emails → Templates**, so each one is a straight copy and paste.

## How to use

1. Open the template in Supabase (e.g. *Confirm sign up*).
2. Paste the **Subject** from the table below into *Subject*.
3. Open the matching \`.html\` file, copy all of it, and paste it into *Body → Source*.
4. Check *Preview*, then **Save changes**.
5. For the Security templates, also switch the notification **on** in the list.

> Supabase only sends these from your own SMTP (*SMTP Settings* tab). The built-in sender is rate-limited
> and, on newer Free-plan projects, doesn't allow custom templates.

## Authentication

| # | Supabase name | File | Subject | Variables |
|---|---|---|---|---|
${rows("authentication")}

## Security

Turn each one on in the Security list; Supabase only sends a notice when it's on.

| # | Supabase name | File | Subject | Variables |
|---|---|---|---|---|
${rows("security")}

## Editing

Don't edit the \`.html\` files by hand. Change the copy in \`src/authentication.mjs\` or \`src/security.mjs\`
(the shared header, footer and styles are in \`src/layout.mjs\`), then rebuild:

\`\`\`bash
node supabase/templates/build.mjs                  # rewrite the .html files and this README
node supabase/templates/build.mjs --preview <dir>  # also write copies filled with sample data
\`\`\`

The build fails if a template uses a variable Supabase doesn't offer for it.
The links use \`{{ .ConfirmationURL }}\`, which sends people back to the redirect the app asked for
(\`/login\`, \`/register\`, \`/reset-password\`), where the app finishes signing them in.
`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { files, errors, index } = buildAll();
  if (errors.length) {
    console.error(errors.map((e) => `✗ ${e}`).join("\n"));
    process.exit(1);
  }
  const check = process.argv.includes("--check");
  let stale = 0;
  for (const [rel, content] of files) {
    const abs = path.join(ROOT, rel);
    if (check) {
      if (!fs.existsSync(abs) || fs.readFileSync(abs, "utf8").replace(/\r\n/g, "\n") !== content) { console.error(`stale: ${rel}`); stale++; }
      continue;
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  if (check) process.exit(stale ? 1 : 0);
  const pi = process.argv.indexOf("--preview");
  if (pi > 0) {
    const dir = path.resolve(process.argv[pi + 1]);
    fs.mkdirSync(dir, { recursive: true });
    for (const x of index) fs.writeFileSync(path.join(dir, `${x.group.id}-${path.basename(x.file)}`), fillSample(files.get(x.file)));
  }
  for (const x of index) console.log(`${x.file.padEnd(50)} ${String(x.bytes).padStart(6)} B  ${x.t.subject}`);
}
