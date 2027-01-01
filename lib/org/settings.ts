import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import {
  applyOrgPlaceholders,
  DEFAULT_ORG_SETTINGS,
  hasOrgPlaceholders,
  ORG_SETTINGS_TABLE,
  orgPlaceholderValues,
  rowToOrgSettings,
  type OrgPlaceholderToken,
  type OrgSettings,
  type PlaceholderMode,
} from "@/lib/org/fields";

// Server side of Settings -> Organization: read the single settings row with
// the service role, cache it briefly, and fill {{org_*}} placeholders in
// outgoing emails and texts. Until migration 20270101000020 is applied every
// read falls back to DEFAULT_ORG_SETTINGS, so nothing that sends mail breaks.

export const ORG_SETTINGS_COLUMNS =
  "name, legal_name, contact_email, support_email, phone, mailing_address, pickup_address, website, time_zone, logo_light_url, logo_dark_url, business_hours, social_links, sales_tax_rate, updated_by, updated_at";

const CACHE_MS = 60_000;
let cache: { at: number; value: OrgSettings } | null = null;

export type OrgSettingsRead = {
  settings: OrgSettings;
  /** The table exists (the migration is applied). */
  tableReady: boolean;
  tableError: "missing" | "error" | null;
  /** A row has been saved. */
  saved: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
};

export const isMissingTableError = (message: string | undefined) =>
  Boolean(message && /does not exist|schema cache|relation .* not found|could not find the table/i.test(message));

/** Read the settings row with an admin (service-role) client. Never throws. */
export async function readOrgSettings(db: SupabaseClient): Promise<OrgSettingsRead> {
  try {
    const { data, error } = await db.from(ORG_SETTINGS_TABLE).select(ORG_SETTINGS_COLUMNS).eq("id", 1).maybeSingle();
    if (error) {
      return { settings: rowToOrgSettings(null), tableReady: false, tableError: isMissingTableError(error.message) ? "missing" : "error", saved: false, updatedAt: null, updatedBy: null };
    }
    const row = (data ?? null) as Record<string, unknown> | null;
    return {
      settings: rowToOrgSettings(row),
      tableReady: true,
      tableError: null,
      saved: Boolean(row),
      updatedAt: typeof row?.updated_at === "string" ? row.updated_at : null,
      updatedBy: typeof row?.updated_by === "string" ? row.updated_by : null,
    };
  } catch {
    return { settings: rowToOrgSettings(null), tableReady: false, tableError: "error", saved: false, updatedAt: null, updatedBy: null };
  }
}

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

/**
 * The organization's settings, cached for a minute. Falls back to the
 * defaults (name Ctrl+P, controlp.io, America/Phoenix) when the table or the
 * row doesn't exist yet or Supabase isn't configured.
 */
export async function loadOrgSettings(options: { fresh?: boolean; db?: SupabaseClient } = {}): Promise<OrgSettings> {
  if (!options.fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  let value: OrgSettings;
  try {
    const db = options.db ?? serviceClient();
    value = db ? (await readOrgSettings(db)).settings : rowToOrgSettings(null);
  } catch {
    value = rowToOrgSettings(null);
  }
  cache = { at: Date.now(), value };
  return value;
}

/** Drop the cache (after a save) so the next read sees the change. */
export function invalidateOrgSettingsCache() {
  cache = null;
}

/** Prime the cache with settings just saved. */
export function primeOrgSettingsCache(value: OrgSettings) {
  cache = { at: Date.now(), value };
}

/** {org_name, org_legal_name, org_email, org_phone, org_address, org_website, ...} for the current settings. */
export async function orgPlaceholders(settings?: OrgSettings): Promise<Record<OrgPlaceholderToken, string>> {
  return orgPlaceholderValues(settings ?? (await loadOrgSettings()));
}

/**
 * Fill {{org_*}} tokens in an email or text. Text without any org token is
 * returned as is, without loading settings. Other {{tokens}} are untouched.
 */
export async function fillOrgPlaceholders(text: string, options: { mode?: PlaceholderMode; settings?: OrgSettings } = {}): Promise<string> {
  if (!hasOrgPlaceholders(text)) return text;
  const values = await orgPlaceholders(options.settings);
  return applyOrgPlaceholders(text, values, options.mode ?? "text");
}

export { DEFAULT_ORG_SETTINGS };
export type { OrgSettings };
