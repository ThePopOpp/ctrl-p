import { describe, expect, it } from "vitest";

import { ALL_FIELDS, CATEGORIES, categoriesWithOther, ENCRYPTION_ENV, OVERRIDABLE_KEYS, OWN_TAB_SERVICES, SERVICES, serviceConfigured } from "./registry";
import { hasProviderTest } from "./tests";

describe("integration registry", () => {
  it("has unique service ids and env-style keys", () => {
    const ids = SERVICES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const keys = ALL_FIELDS.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[A-Z][A-Z0-9_]{1,63}$/);
  });

  it("puts every service in a category (or its own tab) and only names real services", () => {
    const known = new Set(SERVICES.map((s) => s.id));
    for (const c of CATEGORIES) for (const id of c.ids) expect(known.has(id), `${c.id} -> ${id}`).toBe(true);
    expect(categoriesWithOther().some((c) => c.id === "other")).toBe(false);
    const placed = new Set(CATEGORIES.flatMap((c) => c.ids));
    for (const s of SERVICES) expect(placed.has(s.id) || OWN_TAB_SERVICES.has(s.id), s.id).toBe(true);
  });

  it("keeps bootstrap, browser-inlined and signature keys in Coolify only", () => {
    for (const key of [
      "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", ENCRYPTION_ENV, "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
      "SQUARE_PRODUCTION_WEBHOOK_SIGNATURE_KEY", "RESEND_WEBHOOK_SECRET", "TWILIO_AUTH_TOKEN", "CRON_SECRET",
    ]) {
      expect(OVERRIDABLE_KEYS.has(key), key).toBe(false);
    }
    for (const f of ALL_FIELDS) if (f.key.startsWith("NEXT_PUBLIC_")) expect(f.envOnly, f.key).toBe(true);
    for (const key of ["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "RESEND_API_KEY", "GOOGLE_CALENDAR_CLIENT_ID"]) {
      expect(OVERRIDABLE_KEYS.has(key), key).toBe(true);
    }
  });

  it("marks a service testable only when a test exists", () => {
    for (const s of SERVICES) if (s.testable) expect(hasProviderTest(s.id), s.id).toBe(true);
  });

  it("validates tracking IDs", () => {
    const tracking = SERVICES.find((s) => s.id === "tracking")!;
    const ga4 = tracking.fields.find((f) => f.key === "GA4_MEASUREMENT_ID")!;
    expect(ga4.pattern!.test("G-AB12CD34EF")).toBe(true);
    expect(ga4.pattern!.test("<script>")).toBe(false);
    for (const f of tracking.fields) {
      expect(f.secret, f.key).toBeFalsy();
      expect(f.pattern!.test(f.placeholder!), f.key).toBe(true);
    }
  });

  it("counts a service as set up when every required field has a source", () => {
    const openai = SERVICES.find((s) => s.id === "openai")!;
    expect(serviceConfigured(openai, {})).toBe(false);
    expect(serviceConfigured(openai, { OPENAI_API_KEY: { source: "coolify", hint: null, updatedAt: null } })).toBe(true);
  });
});
