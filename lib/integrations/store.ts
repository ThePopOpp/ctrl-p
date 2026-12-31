// The lookup behind getIntegrationValue(): a value saved in Admin -> Settings
// -> Integrations (decrypted from integration_settings) wins over the Coolify
// environment variable with the same name. Rows are cached per server process
// for a minute, so a change is in use within ~60 s without a redeploy.
//
// If the table is missing, the database can't be reached, or a value can't be
// decrypted (the encryption key changed), the environment is used instead:
// saving keys here can never take a working Coolify value away.
//
// This file has no Supabase or crypto imports so it can be unit-tested; the
// app's instance is in lib/integrations/runtime.ts.

export type StoredRow = { key: string; ciphertext: string };

export type IntegrationStoreDeps = {
  loadRows: () => Promise<StoredRow[]>;
  decrypt: (ciphertext: string) => string;
  /** Keys a dashboard value may replace; anything else always comes from env. */
  overridable: (key: string) => boolean;
  env?: () => Record<string, string | undefined>;
  ttlMs?: number;
  now?: () => number;
  log?: (message: string) => void;
};

export type IntegrationStore = ReturnType<typeof createIntegrationStore>;

export function createIntegrationStore(deps: IntegrationStoreDeps) {
  const ttl = deps.ttlMs ?? 60_000;
  const now = deps.now ?? (() => Date.now());
  const env = deps.env ?? (() => process.env);
  const log = deps.log ?? ((message: string) => console.warn(message));
  let cache: { at: number; values: Map<string, string>; unreadable: Set<string> } | null = null;
  let loading: Promise<Map<string, string>> | null = null;
  let lastError = "";
  // Bumped by invalidate() so a load that started before a save can't cache old values.
  let generation = 0;

  async function load(): Promise<Map<string, string>> {
    const started = generation;
    const values = new Map<string, string>();
    const unreadable = new Set<string>();
    try {
      const rows = await deps.loadRows();
      for (const row of rows) {
        if (!deps.overridable(row.key)) continue;
        try {
          const value = deps.decrypt(row.ciphertext);
          if (value.trim()) values.set(row.key, value.trim());
        } catch {
          unreadable.add(row.key);
        }
      }
      if (unreadable.size) log(`[integrations] couldn't decrypt ${[...unreadable].join(", ")}; using Coolify values for those.`);
      lastError = "";
    } catch (error) {
      // Log each distinct problem once (a missing table would otherwise log every minute).
      const message = error instanceof Error ? error.message : String(error);
      if (message !== lastError) log(`[integrations] using environment only: ${message}`);
      lastError = message;
    }
    if (started === generation) cache = { at: now(), values, unreadable };
    return values;
  }

  function fresh() {
    return Boolean(cache && now() - cache.at < ttl);
  }

  async function all(): Promise<Map<string, string>> {
    if (cache && fresh()) return cache.values;
    if (!loading) loading = load().finally(() => { loading = null; });
    return loading;
  }

  function envValue(key: string): string | undefined {
    const value = env()[key];
    return value && value.trim() ? value.trim() : undefined;
  }

  /** The dashboard value if one is saved, else the environment variable. */
  async function get(key: string): Promise<string | undefined> {
    if (!deps.overridable(key)) return envValue(key);
    return (await all()).get(key) ?? envValue(key);
  }

  async function getMany<K extends string>(...keys: K[]): Promise<Record<K, string | undefined>> {
    const values = await all();
    const out = {} as Record<K, string | undefined>;
    for (const key of keys) out[key] = (deps.overridable(key) ? values.get(key) : undefined) ?? envValue(key);
    return out;
  }

  /**
   * Synchronous read for code that can't await (e.g. "is X configured?" checks):
   * the last loaded dashboard value, else the environment. A stale or empty
   * cache starts a background refresh, so the next call sees fresh values.
   */
  function peek(key: string): string | undefined {
    if (!fresh() && !loading) void all();
    if (!deps.overridable(key)) return envValue(key);
    return cache?.values.get(key) ?? envValue(key);
  }

  /** Where each key's value comes from right now (for the settings page). */
  async function sources(keys: string[]): Promise<Record<string, "dashboard" | "coolify" | null>> {
    const values = await all();
    const out: Record<string, "dashboard" | "coolify" | null> = {};
    for (const key of keys) out[key] = deps.overridable(key) && values.has(key) ? "dashboard" : envValue(key) ? "coolify" : null;
    return out;
  }

  function invalidate() {
    generation += 1;
    cache = null;
    loading = null;
  }

  return { get, getMany, peek, sources, invalidate, warm: all };
}
