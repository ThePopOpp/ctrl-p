import { SHOP_TIME_ZONE } from "@/lib/admin/reports/ranges";

// Admin -> Settings -> Organization: the business's own details (name, legal
// name, contact, address, website, time zone, logos, hours, social links,
// sales tax rate). Pure and browser-safe: field specs, defaults, validation
// and {{org_*}} placeholder filling. The server loader and cache live in
// lib/org/settings.ts; the API is app/api/admin/settings/organization.

export const ORG_SETTINGS_TABLE = "organization_settings";
export const ORG_SETTINGS_MIGRATION = "20270101000020_organization_settings.sql";

/**
 * Arizona's rate as the FAQ states it (app/(site)/faq). No tax rate existed in
 * code before this; checkout and invoices still take tax as an entered amount.
 */
export const DEFAULT_SALES_TAX_RATE = 8.6;
export const MAX_SALES_TAX_RATE = 25;

export const SOCIAL_NETWORKS = [
  { id: "facebook", label: "Facebook", placeholder: "https://facebook.com/yourpage" },
  { id: "instagram", label: "Instagram", placeholder: "https://instagram.com/yourhandle" },
  { id: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/company/yourcompany" },
  { id: "x", label: "X (Twitter)", placeholder: "https://x.com/yourhandle" },
  { id: "youtube", label: "YouTube", placeholder: "https://youtube.com/@yourchannel" },
  { id: "tiktok", label: "TikTok", placeholder: "https://tiktok.com/@yourhandle" },
  { id: "google", label: "Google Business Profile", placeholder: "https://g.page/yourbusiness" },
] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number]["id"];

export type OrgSettings = {
  name: string;
  legal_name: string;
  contact_email: string;
  support_email: string;
  phone: string;
  mailing_address: string;
  pickup_address: string;
  website: string;
  time_zone: string;
  logo_light_url: string;
  logo_dark_url: string;
  business_hours: string;
  social_links: Partial<Record<SocialNetwork, string>>;
  sales_tax_rate: number;
};

export type OrgTextKey = Exclude<keyof OrgSettings, "social_links" | "sales_tax_rate" | "time_zone">;

/** Non-personal defaults only. Everything else starts empty for the owner to fill in. */
export const DEFAULT_ORG_SETTINGS: OrgSettings = Object.freeze({
  name: "Ctrl+P",
  legal_name: "",
  contact_email: "",
  support_email: "",
  phone: "",
  mailing_address: "",
  pickup_address: "",
  website: "https://controlp.io",
  time_zone: SHOP_TIME_ZONE,
  logo_light_url: "",
  logo_dark_url: "",
  business_hours: "",
  social_links: Object.freeze({}) as Partial<Record<SocialNetwork, string>>,
  sales_tax_rate: DEFAULT_SALES_TAX_RATE,
}) as OrgSettings;

export type OrgFieldKind = "text" | "email" | "phone" | "url" | "logo" | "multiline";

export type OrgTextField = {
  key: OrgTextKey;
  label: string;
  kind: OrgFieldKind;
  max: number;
  required?: boolean;
  placeholder?: string;
  /** The email placeholder this field fills, without braces. */
  token?: string;
  /** Extra helper text after the placeholder line. */
  help?: string;
  /** Spans both columns on desktop. */
  wide?: boolean;
  section: "organization" | "brand";
};

export const ORG_TEXT_FIELDS: readonly OrgTextField[] = [
  { key: "name", label: "Company name", kind: "text", max: 120, required: true, placeholder: "Ctrl+P", token: "org_name", section: "organization" },
  { key: "legal_name", label: "Parent company (legal name)", kind: "text", max: 160, placeholder: "Example LLC", token: "org_legal_name", help: "The legal entity.", section: "organization" },
  { key: "contact_email", label: "Contact email", kind: "email", max: 320, placeholder: "hello@example.com", token: "org_email", section: "organization" },
  { key: "phone", label: "Phone", kind: "phone", max: 40, placeholder: "(555) 555-0100", token: "org_phone", section: "organization" },
  { key: "mailing_address", label: "Mailing address", kind: "multiline", max: 500, placeholder: "123 Example St\nCity, ST 00000", token: "org_address", help: "Marketing emails must show a postal address (CAN-SPAM).", wide: true, section: "organization" },
  { key: "website", label: "Website", kind: "url", max: 500, placeholder: "https://controlp.io", token: "org_website", section: "organization" },
  { key: "support_email", label: "Support email", kind: "email", max: 320, placeholder: "support@example.com", token: "org_support_email", help: "For customer help, if different from the contact email.", section: "brand" },
  { key: "business_hours", label: "Business hours", kind: "multiline", max: 500, placeholder: "Mon-Fri 9am-5pm\nSat by appointment", token: "org_hours", section: "brand" },
  { key: "pickup_address", label: "Local pickup address", kind: "multiline", max: 500, placeholder: "Leave empty if it's the mailing address", token: "org_pickup_address", help: "Falls back to the mailing address when empty.", wide: true, section: "brand" },
  { key: "logo_light_url", label: "Logo URL (light backgrounds)", kind: "logo", max: 1000, placeholder: "https://example.com/logo.png", token: "org_logo_url", help: "Full URL or a site path such as /logos/logo.svg.", section: "brand" },
  { key: "logo_dark_url", label: "Logo URL (dark backgrounds)", kind: "logo", max: 1000, placeholder: "https://example.com/logo-dark.png", token: "org_logo_dark_url", section: "brand" },
];

/** Every {{org_*}} token, in the order the Settings page lists them. */
export const ORG_PLACEHOLDER_TOKENS = [
  "org_name",
  "org_legal_name",
  "org_email",
  "org_support_email",
  "org_phone",
  "org_address",
  "org_pickup_address",
  "org_website",
  "org_hours",
  "org_logo_url",
  "org_logo_dark_url",
] as const;
export type OrgPlaceholderToken = (typeof ORG_PLACEHOLDER_TOKENS)[number];

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const EMAIL_RE = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[A-Za-z]{2,63}$/;
const PHONE_RE = /^[0-9+().\-\s/]*(?:\s*(?:x|ext\.?)\s*\d{1,6})?$/i;
// Control characters other than tab and newline.
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000B-\u001F\u007F]/;

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
}

export function isValidEmail(value: string) {
  return value.length <= 320 && EMAIL_RE.test(value);
}

/** Absolute http(s) URL with a dotted host (or localhost). */
export function isValidHttpUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    if (url.username || url.password) return false;
    return url.hostname === "localhost" || /\.[a-z]{2,}$/i.test(url.hostname);
  } catch {
    return false;
  }
}

function cleanText(value: unknown, multiline: boolean): string | null {
  if (value === null || value === undefined) return "";
  if (typeof value !== "string" && typeof value !== "number") return null;
  let text = String(value).replace(/\r\n?/g, "\n");
  text = multiline
    ? text.split("\n").map((line) => line.trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim()
    : text.replace(/\s+/g, " ").trim();
  return text;
}

export function parseTaxRate(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/%$/, "").trim();
  if (!/^\d{1,2}(\.\d{1,4})?$|^\.\d{1,4}$/.test(text)) return null;
  return Number(text);
}

export type OrgValidation =
  | { ok: true; value: OrgSettings; changed: (keyof OrgSettings)[] }
  | { ok: false; errors: Partial<Record<keyof OrgSettings | `social_links.${SocialNetwork}`, string>> };

/**
 * Check an edit. Keys missing from `input` keep their value in `base`
 * (the saved settings); unknown keys are ignored. `changed` lists the fields
 * that differ from `base`.
 */
export function validateOrgSettings(input: unknown, base: OrgSettings = DEFAULT_ORG_SETTINGS): OrgValidation {
  const source = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const errors: Partial<Record<string, string>> = {};
  const next: OrgSettings = { ...base, social_links: { ...base.social_links } };

  for (const field of ORG_TEXT_FIELDS) {
    if (!(field.key in source)) continue;
    const text = cleanText(source[field.key], field.kind === "multiline");
    if (text === null) {
      errors[field.key] = `${field.label} must be text.`;
      continue;
    }
    if (CONTROL_RE.test(text)) {
      errors[field.key] = `${field.label} has characters that aren't allowed.`;
      continue;
    }
    if (text.length > field.max) {
      errors[field.key] = `${field.label} is too long (${field.max} characters at most).`;
      continue;
    }
    if (!text) {
      if (field.required) errors[field.key] = `${field.label} is required.`;
      else next[field.key] = "";
      continue;
    }
    if (field.kind === "email" && !isValidEmail(text)) errors[field.key] = `${field.label} doesn't look like an email address.`;
    else if (field.kind === "url" && !isValidHttpUrl(text)) errors[field.key] = `${field.label} must be a full URL starting with https://.`;
    else if (field.kind === "logo" && !(isValidHttpUrl(text) || /^\/(?!\/)[^\s]*$/.test(text))) errors[field.key] = `${field.label} must be a full URL (https://...) or a site path (/logos/...).`;
    else if (field.kind === "phone" && (!PHONE_RE.test(text) || text.replace(/\D/g, "").length < 7 || text.replace(/\D/g, "").length > 20)) errors[field.key] = `${field.label} doesn't look like a phone number.`;
    else next[field.key] = text;
  }

  if ("time_zone" in source) {
    const tz = typeof source.time_zone === "string" ? source.time_zone.trim() : "";
    if (!isValidTimeZone(tz)) errors.time_zone = "Choose a time zone from the list (for example America/Phoenix).";
    else next.time_zone = tz;
  }

  if ("sales_tax_rate" in source) {
    const rate = parseTaxRate(source.sales_tax_rate);
    if (rate === null || rate < 0 || rate > MAX_SALES_TAX_RATE) errors.sales_tax_rate = `Sales tax rate must be a percent between 0 and ${MAX_SALES_TAX_RATE} (for example 8.6).`;
    else next.sales_tax_rate = Math.round(rate * 1000) / 1000;
  }

  if ("social_links" in source) {
    const raw = source.social_links;
    if (raw !== null && raw !== undefined && (typeof raw !== "object" || Array.isArray(raw))) {
      errors.social_links = "Social links must be a list of URLs by network.";
    } else {
      const links: Partial<Record<SocialNetwork, string>> = {};
      const given = (raw ?? {}) as Record<string, unknown>;
      for (const network of SOCIAL_NETWORKS) {
        const value = given[network.id];
        if (value === undefined || value === null) continue;
        const text = typeof value === "string" ? value.trim() : null;
        if (text === null) errors[`social_links.${network.id}`] = `${network.label} must be a URL.`;
        else if (!text) continue;
        else if (text.length > 500) errors[`social_links.${network.id}`] = `${network.label} URL is too long.`;
        else if (!isValidHttpUrl(text)) errors[`social_links.${network.id}`] = `${network.label} must be a full URL starting with https://.`;
        else links[network.id] = text;
      }
      next.social_links = links;
    }
  }

  if (Object.keys(errors).length) return { ok: false, errors: errors as Extract<OrgValidation, { ok: false }>["errors"] };
  const changed = (Object.keys(next) as (keyof OrgSettings)[]).filter((key) => JSON.stringify(next[key]) !== JSON.stringify(base[key]));
  return { ok: true, value: next, changed };
}

/** A database row (or anything partial) as complete settings, falling back to the defaults. */
export function rowToOrgSettings(row: Record<string, unknown> | null | undefined): OrgSettings {
  if (!row) return { ...DEFAULT_ORG_SETTINGS, social_links: {} };
  const str = (key: keyof OrgSettings) => (typeof row[key] === "string" ? (row[key] as string) : "");
  const links: Partial<Record<SocialNetwork, string>> = {};
  const rawLinks = row.social_links && typeof row.social_links === "object" && !Array.isArray(row.social_links) ? (row.social_links as Record<string, unknown>) : {};
  for (const network of SOCIAL_NETWORKS) {
    const value = rawLinks[network.id];
    if (typeof value === "string" && value.trim()) links[network.id] = value.trim();
  }
  const rate = Number(row.sales_tax_rate);
  return {
    name: str("name").trim() || DEFAULT_ORG_SETTINGS.name,
    legal_name: str("legal_name"),
    contact_email: str("contact_email"),
    support_email: str("support_email"),
    phone: str("phone"),
    mailing_address: str("mailing_address"),
    pickup_address: str("pickup_address"),
    website: str("website"),
    time_zone: isValidTimeZone(row.time_zone) ? (row.time_zone as string) : DEFAULT_ORG_SETTINGS.time_zone,
    logo_light_url: str("logo_light_url"),
    logo_dark_url: str("logo_dark_url"),
    business_hours: str("business_hours"),
    social_links: links,
    sales_tax_rate: row.sales_tax_rate !== null && row.sales_tax_rate !== undefined && Number.isFinite(rate) ? rate : DEFAULT_SALES_TAX_RATE,
  };
}

// ---------------------------------------------------------------------------
// Placeholders
// ---------------------------------------------------------------------------

function absoluteUrl(value: string, website: string) {
  if (!value || !value.startsWith("/")) return value;
  try {
    return new URL(value, website || DEFAULT_ORG_SETTINGS.website).toString();
  } catch {
    return value;
  }
}

/** The value of every {{org_*}} token for these settings. Multi-line values keep their newlines. */
export function orgPlaceholderValues(settings: OrgSettings): Record<OrgPlaceholderToken, string> {
  const website = settings.website.trim();
  return {
    org_name: settings.name.trim() || DEFAULT_ORG_SETTINGS.name,
    org_legal_name: settings.legal_name.trim(),
    org_email: settings.contact_email.trim(),
    org_support_email: (settings.support_email || settings.contact_email).trim(),
    org_phone: settings.phone.trim(),
    org_address: settings.mailing_address.trim(),
    org_pickup_address: (settings.pickup_address || settings.mailing_address).trim(),
    org_website: website,
    org_hours: settings.business_hours.trim(),
    org_logo_url: absoluteUrl(settings.logo_light_url.trim(), website),
    org_logo_dark_url: absoluteUrl((settings.logo_dark_url || settings.logo_light_url).trim(), website),
  };
}

export type PlaceholderMode = "text" | "inline" | "html";

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const TOKEN_RE = /\{\{\s*(org_[a-z_]+)\s*\}\}/g;

/** True when the text has at least one {{org_*}} token (so callers can skip loading settings). */
export function hasOrgPlaceholders(text: string | null | undefined) {
  return typeof text === "string" && text.includes("{{") && /\{\{\s*org_[a-z_]+\s*\}\}/.test(text);
}

/**
 * Replace {{org_*}} tokens. Unknown org_ tokens and every other {{token}}
 * are left as they are. Modes: "text" keeps line breaks, "inline" joins lines
 * with ", " (subjects, SMS), "html" escapes values and uses <br>.
 */
export function applyOrgPlaceholders(text: string, values: Record<string, string>, mode: PlaceholderMode = "text"): string {
  if (!hasOrgPlaceholders(text)) return text;
  return text.replace(TOKEN_RE, (match, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(values, key)) return match;
    const value = values[key] ?? "";
    if (mode === "inline") return value.split("\n").map((line) => line.trim()).filter(Boolean).join(", ");
    if (mode === "html") return escapeHtml(value).replace(/\n/g, "<br>");
    return value;
  });
}
