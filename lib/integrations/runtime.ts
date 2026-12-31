import { createClient } from "@supabase/supabase-js";

import { decryptValue, encryptionStatus } from "@/lib/integrations/crypto";
import { OVERRIDABLE_KEYS, SERVICES } from "@/lib/integrations/registry";
import { createIntegrationStore, type StoredRow } from "@/lib/integrations/store";

// Server only (service-role key, node:crypto). Not marked with
// `import "server-only"` because plain modules such as lib/email/mailer.ts
// (and their vitest suites) import it; nothing client-side does.
//
//   await getIntegrationValue("ANTHROPIC_API_KEY")   // dashboard value, else Coolify
//   integrationValueSync("GEMINI_API_KEY")           // same, from the last load (for sync checks)

export const INTEGRATION_SETTINGS_TABLE = "integration_settings";

async function loadRows(): Promise<StoredRow[]> {
  // Unit tests never touch the database.
  if (process.env.VITEST) return [];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return [];
  // Without the key nothing saved here can be read; Coolify values are used.
  if (encryptionStatus() !== "ok") return [];
  const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await db.from(INTEGRATION_SETTINGS_TABLE).select("key, ciphertext");
  if (error) throw new Error(error.message);
  return (data ?? []) as StoredRow[];
}

const store = createIntegrationStore({
  loadRows,
  decrypt: (ciphertext) => decryptValue(ciphertext),
  overridable: (key) => OVERRIDABLE_KEYS.has(key),
});

/** A key's value: the one saved in Admin -> Settings -> Integrations, else process.env. Cached 60 s. */
export function getIntegrationValue(name: string): Promise<string | undefined> {
  return store.get(name);
}

export function getIntegrationValues<K extends string>(...names: K[]): Promise<Record<K, string | undefined>> {
  return store.getMany(...names);
}

/** Synchronous variant for "is it configured?" checks; may lag a fresh save by one request. */
export function integrationValueSync(name: string): string | undefined {
  return store.peek(name);
}

/** Load (or refresh) the cache now, so following sync reads see dashboard values. */
export async function warmIntegrations(): Promise<void> {
  await store.warm();
}

export function integrationSources(names: string[]) {
  return store.sources(names);
}

/** Call after saving or clearing a value so this process uses it straight away. */
export function invalidateIntegrationCache() {
  store.invalidate();
}

/** Tracking tag IDs for the public site (Settings -> Tracking tags); empty strings when unset. */
export async function getTrackingTags(): Promise<Record<string, string>> {
  const tracking = SERVICES.find((s) => s.id === "tracking");
  if (!tracking) return {};
  const values = await store.getMany(...tracking.fields.map((f) => f.key));
  const out: Record<string, string> = {};
  for (const field of tracking.fields) {
    const value = values[field.key] ?? "";
    out[field.key] = field.pattern && !field.pattern.test(value) ? "" : value;
  }
  return out;
}
