import { describe, expect, it, vi } from "vitest";

import { createIntegrationStore, type StoredRow } from "./store";

// "Encryption" for these tests: the stored text is the value with a prefix.
const decrypt = (c: string) => {
  if (!c.startsWith("enc:")) throw new Error("bad");
  return c.slice(4);
};

function setup(opts: { rows?: StoredRow[]; env?: Record<string, string>; fail?: string; overridable?: string[] } = {}) {
  let clock = 1_000_000;
  const loadRows = vi.fn(async () => {
    if (opts.fail) throw new Error(opts.fail);
    return opts.rows ?? [];
  });
  const log = vi.fn();
  const allowed = new Set(opts.overridable ?? ["OPENAI_API_KEY", "RESEND_API_KEY", "EMAIL_FROM"]);
  const store = createIntegrationStore({
    loadRows,
    decrypt,
    overridable: (k) => allowed.has(k),
    env: () => opts.env ?? {},
    now: () => clock,
    log,
  });
  return { store, loadRows, log, tick: (ms: number) => { clock += ms; } };
}

describe("integration value lookup", () => {
  it("prefers the dashboard value over the environment", async () => {
    const { store } = setup({ rows: [{ key: "OPENAI_API_KEY", ciphertext: "enc:from-db" }], env: { OPENAI_API_KEY: "from-env", RESEND_API_KEY: "env-resend" } });
    expect(await store.get("OPENAI_API_KEY")).toBe("from-db");
    expect(await store.get("RESEND_API_KEY")).toBe("env-resend");
    expect(await store.get("MISSING")).toBeUndefined();
    expect(await store.getMany("OPENAI_API_KEY", "RESEND_API_KEY")).toEqual({ OPENAI_API_KEY: "from-db", RESEND_API_KEY: "env-resend" });
  });

  it("ignores saved rows for keys that can't be overridden", async () => {
    const { store } = setup({ rows: [{ key: "SUPABASE_SERVICE_ROLE_KEY", ciphertext: "enc:db" }], env: { SUPABASE_SERVICE_ROLE_KEY: "env" } });
    expect(await store.get("SUPABASE_SERVICE_ROLE_KEY")).toBe("env");
  });

  it("falls back to the environment when a value can't be decrypted", async () => {
    const { store, log } = setup({ rows: [{ key: "OPENAI_API_KEY", ciphertext: "garbage" }], env: { OPENAI_API_KEY: "env" } });
    expect(await store.get("OPENAI_API_KEY")).toBe("env");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("OPENAI_API_KEY"));
    expect(log.mock.calls.join(" ")).not.toContain("garbage");
  });

  it("falls back to the environment when the table is missing, logging once", async () => {
    const { store, log, tick } = setup({ fail: 'relation "integration_settings" does not exist', env: { OPENAI_API_KEY: "env" } });
    expect(await store.get("OPENAI_API_KEY")).toBe("env");
    tick(61_000);
    expect(await store.get("OPENAI_API_KEY")).toBe("env");
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("caches for 60 seconds and reloads after invalidate", async () => {
    const rows: StoredRow[] = [{ key: "OPENAI_API_KEY", ciphertext: "enc:one" }];
    const { store, loadRows, tick } = setup({ rows });
    expect(await store.get("OPENAI_API_KEY")).toBe("one");
    rows[0] = { key: "OPENAI_API_KEY", ciphertext: "enc:two" };
    tick(30_000);
    expect(await store.get("OPENAI_API_KEY")).toBe("one");
    expect(loadRows).toHaveBeenCalledTimes(1);
    tick(31_000);
    expect(await store.get("OPENAI_API_KEY")).toBe("two");
    rows[0] = { key: "OPENAI_API_KEY", ciphertext: "enc:three" };
    store.invalidate();
    expect(await store.get("OPENAI_API_KEY")).toBe("three");
    expect(loadRows).toHaveBeenCalledTimes(3);
  });

  it("shares one load between concurrent reads", async () => {
    const { store, loadRows } = setup({ rows: [] });
    await Promise.all([store.get("OPENAI_API_KEY"), store.get("RESEND_API_KEY"), store.warm()]);
    expect(loadRows).toHaveBeenCalledTimes(1);
  });

  it("sync peek uses the environment until loaded, then the dashboard value", async () => {
    const { store, loadRows } = setup({ rows: [{ key: "EMAIL_FROM", ciphertext: "enc:db@example.com" }], env: { EMAIL_FROM: "env@example.com" } });
    expect(store.peek("EMAIL_FROM")).toBe("env@example.com");
    expect(loadRows).toHaveBeenCalledTimes(1);
    await store.warm();
    expect(store.peek("EMAIL_FROM")).toBe("db@example.com");
  });

  it("reports where each value comes from", async () => {
    const { store } = setup({ rows: [{ key: "OPENAI_API_KEY", ciphertext: "enc:x" }], env: { RESEND_API_KEY: "y" } });
    expect(await store.sources(["OPENAI_API_KEY", "RESEND_API_KEY", "EMAIL_FROM"])).toEqual({
      OPENAI_API_KEY: "dashboard",
      RESEND_API_KEY: "coolify",
      EMAIL_FROM: null,
    });
  });
});
