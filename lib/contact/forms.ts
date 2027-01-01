// The contact page's four forms (/contact): what each asks, and how a
// submission is checked. Pure and browser-safe, so the page renders from the
// same spec the API validates against (app/api/contact/route.ts), and the
// admin shows stored details with the same labels.
//
// Every form shares name, email and phone. A field keyed "company" or
// "message" fills that contact_submissions column; every other field is kept
// in contact_submissions.details (jsonb), keyed by field key.

import { SPECIALTY_OPTIONS } from "@/lib/designers/application";

export const CONTACT_FORM_TYPES = ["new_client", "existing_client", "affiliate", "designer"] as const;
export type ContactFormType = (typeof CONTACT_FORM_TYPES)[number];
/** Stored form_type values: the four forms, plus "general" for rows from before them. */
export type StoredFormType = ContactFormType | "general";

export type FieldKind = "text" | "email" | "tel" | "url" | "date" | "select" | "chips" | "textarea" | "files";

export type ContactField = {
  key: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  options?: readonly string[];
  placeholder?: string;
  /** Takes the full row on desktop. */
  wide?: boolean;
  max?: number;
  /** Small print under the field. */
  hint?: string;
};

export type ContactFormSpec = {
  type: ContactFormType;
  /** Card title on the chooser. */
  label: string;
  blurb: string;
  eyebrow: string;
  title: string;
  intro: string;
  submit: string;
  /** What the thank-you panel says. */
  thanks: string;
  fields: ContactField[];
};

export const OFFICE_CHOICES = ["No preference", "Chandler", "Scottsdale"] as const;

const NAME_FIELDS: ContactField[] = [
  { key: "first_name", label: "First name", kind: "text", required: true, max: 80 },
  { key: "last_name", label: "Last name", kind: "text", required: true, max: 80 },
  { key: "email", label: "Email", kind: "email", required: true, max: 320 },
  { key: "phone", label: "Phone", kind: "tel", max: 40, hint: "We'll text you a quick confirmation. Msg & data rates may apply. Reply STOP to opt out." },
];

/** Private storage bucket for files sent with the forms (service role only). */
export const CONTACT_BUCKET = "contact-uploads";
export const MAX_FILES = 3;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const FILE_EXTENSIONS = ["pdf", "png", "jpg", "jpeg", "webp", "tif", "tiff", "svg", "ai", "eps", "psd", "doc", "docx"] as const;
export const FILE_HINT = "PDF, image, AI, EPS, PSD or Word · up to 3 files, 10 MB each";

export const CONTACT_FORMS: Record<ContactFormType, ContactFormSpec> = {
  new_client: {
    type: "new_client",
    label: "New clients",
    blurb: "New to Ctrl+P? Get a quote and talk through your project.",
    eyebrow: "New clients",
    title: "Tell us about your project",
    intro: "A few details help us quote it right. Only the starred fields are required.",
    submit: "Request a quote",
    thanks: "Thanks! Your project is with our team. We reply within one business day, usually much sooner.",
    fields: [
      ...NAME_FIELDS,
      { key: "company", label: "Business or organization", kind: "text", max: 120, wide: true },
      { key: "preferred_office", label: "Preferred shop", kind: "select", options: OFFICE_CHOICES },
      { key: "meeting", label: "How would you like to meet?", kind: "select", options: ["In person at the shop", "Phone call", "Video call", "Email is fine"] },
      {
        key: "project_types",
        label: "What do you need?",
        kind: "chips",
        wide: true,
        options: ["Signs", "Banners", "Vehicle wraps", "Wall graphics & murals", "Window graphics", "Trade show displays", "Apparel", "Business cards & print", "Installation", "Design help"],
      },
      { key: "quantity", label: "Quantity", kind: "text", max: 60, placeholder: "e.g. 250" },
      { key: "size", label: "Size or dimensions", kind: "text", max: 120, placeholder: "e.g. 3 × 8 ft" },
      { key: "needed_by", label: "Needed by", kind: "date" },
      { key: "budget", label: "Budget", kind: "select", options: ["Not sure yet", "Under $500", "$500 – $2,000", "$2,000 – $10,000", "$10,000+"] },
      { key: "artwork", label: "Artwork", kind: "select", wide: true, options: ["I have print-ready files", "I have a logo or rough idea", "I need design help"] },
      { key: "files", label: "Artwork or reference files", kind: "files", wide: true },
      { key: "message", label: "Project details", kind: "textarea", required: true, max: 4000, wide: true, placeholder: "What it's for, where it will go, your timeline or anything else we should know…" },
      { key: "referral", label: "How did you hear about us?", kind: "select", wide: true, options: ["Google search", "Social media", "Friend or referral", "Saw your work", "Other"] },
    ],
  },
  existing_client: {
    type: "existing_client",
    label: "Existing clients",
    blurb: "Order updates, reorders, proofs, invoices and installs.",
    eyebrow: "Client service",
    title: "How can our team help?",
    intro: "Your request goes straight to our service and production team.",
    submit: "Send service request",
    thanks: "Thanks! Your request is with our service team. We reply within one business day.",
    fields: [
      ...NAME_FIELDS,
      { key: "order_number", label: "Order or invoice number", kind: "text", max: 40, placeholder: "If you have one" },
      {
        key: "request_type",
        label: "Request type",
        kind: "select",
        required: true,
        options: ["Order status", "Reorder", "Artwork or proof change", "Invoice or billing", "Installation or pickup", "Problem with an order", "Something else"],
      },
      { key: "best_time", label: "Best time to reach you", kind: "select", options: ["Any time", "Morning", "Midday", "Afternoon"] },
      { key: "preferred_office", label: "Preferred shop", kind: "select", options: OFFICE_CHOICES },
      { key: "files", label: "Files", kind: "files", wide: true },
      { key: "message", label: "Request details", kind: "textarea", required: true, max: 4000, wide: true, placeholder: "Describe what you need. Please don't include card numbers." },
    ],
  },
  affiliate: {
    type: "affiliate",
    label: "Affiliates",
    blurb: "Agencies, resellers and referral partners who send work our way.",
    eyebrow: "Affiliate program",
    title: "Partner with Ctrl+P",
    intro: "Our affiliate program is opening soon. Tell us about your business and you'll hear from us first.",
    submit: "Join the affiliate list",
    thanks: "Thanks! You're on our affiliate list. We'll reach out as the program opens.",
    fields: [
      ...NAME_FIELDS,
      { key: "company", label: "Business or brand", kind: "text", max: 120 },
      { key: "website", label: "Website or social profile", kind: "url", max: 300, placeholder: "https://" },
      {
        key: "partner_type",
        label: "Partner type",
        kind: "select",
        required: true,
        options: ["Referral partner", "Agency or reseller", "Print broker", "Creator or influencer", "Nonprofit or association", "Other"],
      },
      { key: "referrals", label: "Referrals per month", kind: "select", options: ["Not sure yet", "1 – 5", "6 – 20", "20+"] },
      {
        key: "audience",
        label: "Who do you work with?",
        kind: "chips",
        wide: true,
        options: ["Small businesses", "Events & nonprofits", "Real estate", "Contractors & trades", "Schools & teams", "Restaurants & retail", "Other"],
      },
      { key: "message", label: "Tell us about your business", kind: "textarea", required: true, max: 4000, wide: true, placeholder: "Your audience, how you'd share Ctrl+P and anything else we should know…" },
    ],
  },
  designer: {
    type: "designer",
    label: "Designers",
    blurb: "Join our designer roster and get booked for paid design work.",
    eyebrow: "Designers",
    title: "Design with us",
    intro: "We pair local businesses with designers for paid sessions and projects. Tell us about your work.",
    submit: "Send designer inquiry",
    thanks: "Thanks! Our design team will review your work and get back to you.",
    fields: [
      ...NAME_FIELDS,
      { key: "portfolio_url", label: "Portfolio link", kind: "url", required: true, max: 300, placeholder: "https://", wide: true },
      { key: "specialties", label: "Specialties", kind: "chips", wide: true, options: SPECIALTY_OPTIONS.slice(0, 12) },
      { key: "experience", label: "Years of experience", kind: "select", options: ["Under 2", "2 – 5", "5 – 10", "10+"] },
      { key: "availability", label: "Availability", kind: "select", options: ["Project by project", "A few hours a week", "Part time", "Full time"] },
      { key: "software", label: "Tools you use", kind: "chips", wide: true, options: ["Illustrator", "Photoshop", "InDesign", "Figma", "CorelDRAW", "Canva", "Affinity", "Procreate"] },
      { key: "files", label: "Portfolio or résumé", kind: "files", wide: true },
      { key: "message", label: "Why Ctrl+P?", kind: "textarea", required: true, max: 4000, wide: true, placeholder: "A short note about your experience and the kind of work you love…" },
    ],
  },
};

export const FORM_TYPE_LABEL: Record<StoredFormType, string> = {
  new_client: "New client",
  existing_client: "Existing client",
  affiliate: "Affiliate",
  designer: "Designer",
  general: "General",
};

export const isContactFormType = (value: unknown): value is ContactFormType =>
  typeof value === "string" && (CONTACT_FORM_TYPES as readonly string[]).includes(value);

/** Label for a stored details key, from whichever form defines it. */
export function detailLabel(key: string): string {
  for (const spec of Object.values(CONTACT_FORMS)) {
    const field = spec.fields.find((f) => f.key === key);
    if (field) return field.label;
  }
  return key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

// ─── Validation ─────────────────────────────────────────────────────────────

export type ContactValues = Record<string, string | string[] | undefined>;

export type CleanSubmission = {
  form_type: ContactFormType;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  company: string | null;
  subject: string;
  message: string;
  details: Record<string, string | string[]>;
};

export type ValidationResult = { ok: true; value: CleanSubmission } | { ok: false; errors: Record<string, string> };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TEXT_MAX = 200;

function textOf(v: string | string[] | undefined): string {
  return typeof v === "string" ? v.trim() : "";
}

/** Checks one form's values against its spec. Unknown keys are ignored. */
export function validateContact(type: unknown, values: ContactValues): ValidationResult {
  if (!isContactFormType(type)) return { ok: false, errors: { form_type: "Choose one of the four options." } };
  const spec = CONTACT_FORMS[type];
  const errors: Record<string, string> = {};
  const clean: Record<string, string | string[]> = {};

  for (const f of spec.fields) {
    if (f.kind === "files") continue;
    const raw = values[f.key];
    if (f.kind === "chips") {
      const picked = (Array.isArray(raw) ? raw : typeof raw === "string" && raw ? [raw] : []).map((s) => String(s).trim());
      const allowed = picked.filter((p) => f.options?.includes(p));
      if (allowed.length !== picked.length) errors[f.key] = "Pick from the listed options.";
      else if (f.required && !allowed.length) errors[f.key] = `Pick at least one.`;
      else if (allowed.length) clean[f.key] = [...new Set(allowed)];
      continue;
    }
    const v = textOf(raw);
    if (!v) {
      if (f.required) errors[f.key] = `${f.label} is required.`;
      continue;
    }
    const max = f.max ?? TEXT_MAX;
    if (v.length > max) {
      errors[f.key] = `${f.label} must be ${max} characters or fewer.`;
      continue;
    }
    if (f.kind === "email" && !EMAIL.test(v)) errors[f.key] = "Enter an email address we can reply to.";
    else if (f.kind === "url" && !/^https?:\/\/[^\s]+\.[^\s]+/i.test(v)) errors[f.key] = "Enter a full link starting with https://";
    else if (f.kind === "date" && (!DATE.test(v) || Number.isNaN(Date.parse(`${v}T12:00:00Z`)))) errors[f.key] = "Enter a valid date.";
    else if (f.kind === "select" && !f.options?.includes(v)) errors[f.key] = "Pick from the listed options.";
    else if (f.kind === "tel" && !/^[0-9+().\-\s]{7,40}$/.test(v)) errors[f.key] = "Enter a phone number.";
    else clean[f.key] = f.kind === "email" ? v.toLowerCase() : v;
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const str = (k: string) => (typeof clean[k] === "string" ? (clean[k] as string) : "");
  const details: Record<string, string | string[]> = {};
  for (const [k, v] of Object.entries(clean)) {
    if (!["first_name", "last_name", "email", "phone", "company", "message"].includes(k)) details[k] = v;
  }
  const who = str("company") || `${str("first_name")} ${str("last_name")}`.trim();
  const topic = str("request_type") || str("partner_type") || (Array.isArray(clean.project_types) ? (clean.project_types as string[]).slice(0, 2).join(", ") : "");
  return {
    ok: true,
    value: {
      form_type: type,
      first_name: str("first_name"),
      last_name: str("last_name"),
      email: str("email"),
      phone: str("phone") || null,
      company: str("company") || null,
      subject: [FORM_TYPE_LABEL[type], topic, who].filter(Boolean).join(" · ").slice(0, 200),
      message: str("message"),
      details,
    },
  };
}

/** Whether a form takes file uploads. */
export const acceptsFiles = (type: ContactFormType) => CONTACT_FORMS[type].fields.some((f) => f.kind === "files");

/** Checks one upload by name and size. Returns an error message, or null when it's fine. */
export function checkUpload(name: string, size: number): string | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (!(FILE_EXTENSIONS as readonly string[]).includes(ext)) return `${name}: that file type isn't accepted.`;
  if (size <= 0) return `${name} is empty.`;
  if (size > MAX_FILE_BYTES) return `${name} is over 10 MB.`;
  return null;
}

/** A storage-safe file name: letters, digits, dot, dash and underscore. */
export function safeFileName(name: string): string {
  const cleaned = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.\-]+/g, "-").replace(/-+/g, "-").replace(/^[-.]+/, "");
  return (cleaned || "file").slice(-100);
}

// ─── Shops ──────────────────────────────────────────────────────────────────

export type Office = {
  id: "chandler" | "scottsdale";
  name: string;
  area: string;
  street: string;
  cityLine: string;
  /** The street the drawn map labels. */
  road: string;
};

export const OFFICES: Office[] = [
  { id: "chandler", name: "Chandler shop", area: "Chandler", street: "2330 W Ray Rd. #3", cityLine: "Chandler, AZ 85224", road: "W RAY RD" },
  { id: "scottsdale", name: "Scottsdale shop", area: "Scottsdale", street: "7314 E Osborn Dr, Suite C", cityLine: "Scottsdale, AZ 85251", road: "E OSBORN DR" },
];

export const officeAddress = (o: Office) => `${o.street}, ${o.cityLine}`;

export function officeLinks(o: Office) {
  const q = encodeURIComponent(officeAddress(o).replace("#", "Suite "));
  return {
    embed: `https://maps.google.com/maps?q=${q}&z=16&output=embed`,
    directions: `https://www.google.com/maps/dir/?api=1&destination=${q}`,
    google: `https://www.google.com/maps/search/?api=1&query=${q}`,
    apple: `https://maps.apple.com/?address=${q}`,
  };
}
