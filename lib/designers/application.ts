// Designer applications: what a designer may send from /designers/apply, and
// how it maps onto a designer_profiles row. Pure, so it can be unit tested.

export type DaySchedule = { enabled: boolean; start: string; end: string };
export type WeeklySchedule = Record<DayKey, DaySchedule>;
export type DayKey = (typeof DAY_KEYS)[number];
export type ApplicationStatus = "pending" | "approved" | "rejected";

export const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export const DEFAULT_SCHEDULE: WeeklySchedule = {
  mon: { enabled: true, start: "09:00", end: "17:00" },
  tue: { enabled: true, start: "09:00", end: "17:00" },
  wed: { enabled: true, start: "09:00", end: "17:00" },
  thu: { enabled: true, start: "09:00", end: "17:00" },
  fri: { enabled: true, start: "09:00", end: "16:00" },
  sat: { enabled: false, start: "09:00", end: "13:00" },
  sun: { enabled: false, start: "09:00", end: "13:00" },
};

/** Suggested specialties: the kinds of work customers book sessions for. */
export const SPECIALTY_OPTIONS = [
  "Logos & Branding",
  "Business Cards",
  "Banners",
  "Signs",
  "Yard Signs",
  "Vehicle Wraps",
  "Wall Graphics",
  "Apparel",
  "Flyers & Brochures",
  "Trade Show Displays",
  "Packaging",
  "Illustration",
  "Social Media",
  "Websites",
] as const;

export const LIMITS = {
  name: [2, 80],
  title: [2, 80],
  bio: [40, 1500],
  note: [0, 1500],
  specialties: [1, 12],
  specialty: 40,
  rate: [15, 500],
} as const;

export type ApplicationInput = {
  name: string;
  title: string;
  bio: string;
  specialties: string[];
  portfolio_url: string | null;
  hourly_rate: number;
  application_note: string | null;
  weekly_schedule: WeeklySchedule;
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const longText = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() : "");

export function normalizeUrl(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function normalizeSchedule(value: unknown): WeeklySchedule | null {
  if (!value || typeof value !== "object") return null;
  const src = value as Record<string, unknown>;
  const out = {} as WeeklySchedule;
  for (const key of DAY_KEYS) {
    const day = src[key] as Partial<DaySchedule> | undefined;
    if (!day || typeof day !== "object") { out[key] = { ...DEFAULT_SCHEDULE[key], enabled: false }; continue; }
    const start = String(day.start ?? "");
    const end = String(day.end ?? "");
    if (!TIME.test(start) || !TIME.test(end)) return null;
    if (day.enabled && end <= start) return null;
    out[key] = { enabled: Boolean(day.enabled), start, end };
  }
  return out;
}

/** Validates the form. Returns the cleaned values, or the first problem as a sentence. */
export function parseApplication(body: Record<string, unknown>): { value: ApplicationInput } | { error: string } {
  const name = text(body.name);
  const title = text(body.title) || "Graphic Designer";
  const bio = longText(body.bio);
  const note = longText(body.application_note);
  const rate = Number(body.hourly_rate);
  const specialties = [...new Set((Array.isArray(body.specialties) ? body.specialties : []).map(text).filter(Boolean))];
  const portfolioRaw = text(body.portfolio_url);
  const portfolio = normalizeUrl(portfolioRaw);
  const schedule = normalizeSchedule(body.weekly_schedule ?? DEFAULT_SCHEDULE);

  if (name.length < LIMITS.name[0] || name.length > LIMITS.name[1]) return { error: "Enter the name customers should see (2–80 characters)." };
  if (title.length < LIMITS.title[0] || title.length > LIMITS.title[1]) return { error: "Keep your title under 80 characters." };
  if (bio.length < LIMITS.bio[0]) return { error: `Tell customers a bit more about your work (at least ${LIMITS.bio[0]} characters).` };
  if (bio.length > LIMITS.bio[1]) return { error: `Keep your bio under ${LIMITS.bio[1]} characters.` };
  if (note.length > LIMITS.note[1]) return { error: `Keep your note under ${LIMITS.note[1]} characters.` };
  if (specialties.length < LIMITS.specialties[0]) return { error: "Pick at least one specialty." };
  if (specialties.length > LIMITS.specialties[1]) return { error: `Pick up to ${LIMITS.specialties[1]} specialties.` };
  if (specialties.some((s) => s.length > LIMITS.specialty)) return { error: `Keep each specialty under ${LIMITS.specialty} characters.` };
  if (portfolioRaw && !portfolio) return { error: "Enter a valid portfolio link (https://…)." };
  if (!Number.isFinite(rate) || rate < LIMITS.rate[0] || rate > LIMITS.rate[1]) return { error: `Set an hourly rate between $${LIMITS.rate[0]} and $${LIMITS.rate[1]}.` };
  if (!schedule) return { error: "Check your availability: each working day needs an end time after its start time." };
  if (!DAY_KEYS.some((k) => schedule[k].enabled)) return { error: "Choose at least one day you're available." };

  return {
    value: {
      name,
      title,
      bio,
      specialties,
      portfolio_url: portfolio,
      hourly_rate: Math.round(rate * 100) / 100,
      application_note: note || null,
      weekly_schedule: schedule,
    },
  };
}

/**
 * The columns a designer's own save may write. A pending (or rejected, now
 * re-applying) application can change everything; an approved designer can
 * edit their profile but not their rate, which the studio sets.
 */
export function applicationPatch(input: ApplicationInput, status: ApplicationStatus | null) {
  const base = {
    name: input.name,
    title: input.title,
    bio: input.bio,
    specialties: input.specialties,
    portfolio_url: input.portfolio_url,
    weekly_schedule: input.weekly_schedule,
    application_note: input.application_note,
  };
  if (status === "approved") return base;
  return { ...base, hourly_rate: input.hourly_rate, application_status: "pending" as const, is_active: false };
}
