// Prospects: businesses worth pitching print work to, found by hand, from a
// CSV, or with Google Places (ported from Redial's Prospects). Qualified ones
// move into the sales Pipeline as opportunities.
// Table: admin_prospects (20261231000004_admin_tools.sql).

export const PROSPECT_STATUSES = [
  { id: "new", label: "New", tone: "bg-muted text-muted-foreground" },
  { id: "researching", label: "Researching", tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  { id: "contacted", label: "Contacted", tone: "bg-violet-500/15 text-violet-700 dark:text-violet-300" },
  { id: "qualified", label: "Qualified", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  { id: "converted", label: "In pipeline", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  { id: "not_a_fit", label: "Not a fit", tone: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
] as const;
export type ProspectStatus = (typeof PROSPECT_STATUSES)[number]["id"];
export const isProspectStatus = (value: unknown): value is ProspectStatus => PROSPECT_STATUSES.some((status) => status.id === value);
export const prospectStatusMeta = (value: string) => PROSPECT_STATUSES.find((status) => status.id === value) ?? PROSPECT_STATUSES[0];

export type Prospect = {
  id: string;
  business_name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  lat: number | null;
  lng: number | null;
  category: string | null;
  source: "manual" | "google_places" | "import";
  place_id: string | null;
  rating: number | null;
  review_count: number | null;
  status: ProspectStatus;
  notes: string | null;
  owner_id: string | null;
  opportunity_id: string | null;
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ProspectInput = Partial<Omit<Prospect, "id" | "created_at" | "updated_at">> & { business_name: string };

/** Business types that buy a lot of print: quick picks for the finder. */
export const FINDER_SUGGESTIONS = [
  "restaurants", "real estate agents", "dental offices", "gyms", "churches", "schools",
  "event venues", "car dealerships", "contractors", "breweries", "salons", "law firms",
];

const clean = (value: unknown, max = 300) => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return text ? text.slice(0, max) : null;
};

export function normalizeWebsite(value: unknown): string | null {
  const text = clean(value, 500);
  if (!text) return null;
  const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (!url.hostname.includes(".")) return null;
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export function normalizeEmail(value: unknown): string | null {
  const text = clean(value, 254)?.toLowerCase() ?? null;
  return text && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) ? text : null;
}

/** Cleans one prospect from a form, CSV row or Places result. Null when it has no business name. */
export function cleanProspect(raw: Record<string, unknown>): ProspectInput | null {
  const business_name = clean(raw.business_name ?? raw.name ?? raw.company, 200);
  if (!business_name) return null;
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  const rating = Number(raw.rating);
  const reviews = Number(raw.review_count);
  return {
    business_name,
    contact_name: clean(raw.contact_name ?? raw.contact, 160),
    email: normalizeEmail(raw.email),
    phone: clean(raw.phone, 40),
    website: normalizeWebsite(raw.website),
    address: clean(raw.address, 300),
    city: clean(raw.city, 120),
    state: clean(raw.state, 60),
    zip: clean(raw.zip ?? raw.postal_code, 20),
    lat: raw.lat !== null && raw.lat !== undefined && raw.lat !== "" && Number.isFinite(lat) ? lat : null,
    lng: raw.lng !== null && raw.lng !== undefined && raw.lng !== "" && Number.isFinite(lng) ? lng : null,
    category: clean(raw.category ?? raw.industry, 120),
    place_id: clean(raw.place_id, 300),
    rating: raw.rating !== null && raw.rating !== undefined && raw.rating !== "" && Number.isFinite(rating) ? Math.max(0, Math.min(5, Math.round(rating * 10) / 10)) : null,
    review_count: raw.review_count !== null && raw.review_count !== undefined && raw.review_count !== "" && Number.isFinite(reviews) ? Math.max(0, Math.round(reviews)) : null,
    notes: clean(raw.notes, 4000),
  };
}

/** A key that spots the same business twice (Places id, else email, else name + city). */
export function prospectKey(prospect: Pick<Prospect, "business_name" | "city" | "email" | "place_id"> | ProspectInput) {
  if (prospect.place_id) return `place:${prospect.place_id}`;
  if (prospect.email) return `email:${prospect.email.toLowerCase()}`;
  return `name:${prospect.business_name.toLowerCase().replace(/[^a-z0-9]+/g, "")}|${(prospect.city ?? "").toLowerCase().trim()}`;
}

// ─── Google Places (New) Text Search ──────────────────────────────────────

export const PLACES_FIELD_MASK = [
  "places.id", "places.displayName", "places.formattedAddress", "places.addressComponents", "places.location",
  "places.nationalPhoneNumber", "places.websiteUri", "places.rating", "places.userRatingCount", "places.primaryTypeDisplayName",
  "places.businessStatus",
].join(",");

type PlaceComponent = { longText?: string; shortText?: string; types?: string[] };
export type PlaceResult = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  addressComponents?: PlaceComponent[];
  location?: { latitude?: number; longitude?: number };
  nationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  primaryTypeDisplayName?: { text?: string };
  businessStatus?: string;
};

/** One Places result as a prospect (closed businesses are dropped). */
export function prospectFromPlace(place: PlaceResult): ProspectInput | null {
  if (place.businessStatus && place.businessStatus !== "OPERATIONAL") return null;
  const part = (type: string, short = false) => {
    const component = place.addressComponents?.find((item) => item.types?.includes(type));
    return (short ? component?.shortText : component?.longText) ?? null;
  };
  const street = [part("street_number"), part("route")].filter(Boolean).join(" ") || null;
  const cleaned = cleanProspect({
    business_name: place.displayName?.text,
    phone: place.nationalPhoneNumber,
    website: place.websiteUri,
    address: street ?? place.formattedAddress,
    city: part("locality") ?? part("sublocality") ?? part("postal_town"),
    state: part("administrative_area_level_1", true),
    zip: part("postal_code"),
    lat: place.location?.latitude,
    lng: place.location?.longitude,
    category: place.primaryTypeDisplayName?.text,
    place_id: place.id,
    rating: place.rating,
    review_count: place.userRatingCount,
  });
  return cleaned ? { ...cleaned, source: "google_places" } : null;
}

// ─── CSV import ───────────────────────────────────────────────────────────

/** Parses CSV text (quoted fields, "" escapes, CRLF) into rows of cells. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ""));
}

const HEADER_ALIASES: Record<string, string> = {
  business: "business_name", business_name: "business_name", company: "business_name", company_name: "business_name", name: "business_name", organization: "business_name",
  contact: "contact_name", contact_name: "contact_name", first_and_last_name: "contact_name", full_name: "contact_name", person: "contact_name",
  email: "email", email_address: "email", e_mail: "email",
  phone: "phone", phone_number: "phone", telephone: "phone", mobile: "phone",
  website: "website", url: "website", web: "website", site: "website",
  address: "address", street: "address", street_address: "address", address_1: "address",
  city: "city", town: "city",
  state: "state", province: "state", region: "state",
  zip: "zip", zip_code: "zip", postal_code: "zip", postcode: "zip",
  category: "category", industry: "category", type: "category",
  notes: "notes", note: "notes", comments: "notes",
};

export function mapHeader(header: string): string | null {
  const key = header.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return HEADER_ALIASES[key] ?? null;
}

/** CSV text to prospects: header row mapped by name; rows without a business name are skipped. */
export function prospectsFromCsv(text: string): { prospects: ProspectInput[]; skipped: number; columns: string[] } {
  const [header, ...rows] = parseCsv(text);
  if (!header) return { prospects: [], skipped: 0, columns: [] };
  const keys = header.map(mapHeader);
  const prospects: ProspectInput[] = [];
  let skipped = 0;
  const seen = new Set<string>();
  for (const cells of rows) {
    const raw: Record<string, unknown> = {};
    keys.forEach((key, index) => {
      if (key && cells[index] !== undefined && raw[key] === undefined) raw[key] = cells[index];
    });
    const prospect = cleanProspect(raw);
    if (!prospect) {
      skipped += 1;
      continue;
    }
    const key = prospectKey(prospect);
    if (seen.has(key)) {
      skipped += 1;
      continue;
    }
    seen.add(key);
    prospects.push({ ...prospect, source: "import" });
  }
  return { prospects, skipped, columns: keys.filter((key): key is string => !!key) };
}

/** The pipeline opportunity a prospect becomes. */
export function opportunityFromProspect(prospect: Prospect) {
  const location = [prospect.city, prospect.state].filter(Boolean).join(", ");
  const lines = [
    prospect.notes,
    prospect.website ? `Website: ${prospect.website}` : null,
    prospect.address || location ? `Address: ${[prospect.address, location, prospect.zip].filter(Boolean).join(", ")}` : null,
    prospect.category ? `Category: ${prospect.category}` : null,
  ].filter(Boolean);
  return {
    name: `${prospect.business_name}${prospect.category ? ` (${prospect.category})` : ""}`.slice(0, 200),
    company: prospect.business_name,
    contact_name: prospect.contact_name,
    contact_email: prospect.email,
    contact_phone: prospect.phone,
    source: prospect.source === "google_places" ? "Prospect (Google Places)" : prospect.source === "import" ? "Prospect (import)" : "Prospect",
    description: lines.join("\n") || null,
  };
}
