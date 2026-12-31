import { afterEach, describe, expect, it, vi } from "vitest";

import { createRateLimiter } from "@/lib/designer/ai-rate-limit";
import { checkPublicLimit, rateLimitKey, rateLimitResponse, windowRetryAfterSec, type PublicLimit, type RateLimitRpc } from "@/lib/security/public-rate-limit";

const req = (ip = "203.0.113.9") => new Request("https://controlp.io/api/x", { method: "POST", headers: { "x-forwarded-for": ip } });
const limit = (max = 2, windowMs = 600_000): PublicLimit => ({ max, windowMs, memory: createRateLimiter({ max, windowMs }) });

/** A stand-in for hit_rate_limit(): counts per key like the SQL function. */
function fakeRpc() {
  const counts = new Map<string, number>();
  const calls: Record<string, unknown>[] = [];
  const rpc: RateLimitRpc = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, ...args });
      const key = String(args.p_key);
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return { data: next <= Number(args.p_max), error: null };
    }),
  };
  return { rpc, calls };
}

afterEach(() => vi.useRealTimers());

describe("rate limit keys", () => {
  it("hash the address and never contain it", () => {
    const key = rateLimitKey("contact", "203.0.113.9", "secret");
    expect(key).toMatch(/^contact:[0-9a-f]{40}$/);
    expect(key).not.toContain("203.0.113.9");
    expect(rateLimitKey("contact", "203.0.113.9", "secret")).toBe(key);
    expect(rateLimitKey("contact", "203.0.113.10", "secret")).not.toBe(key);
    expect(rateLimitKey("booking", "203.0.113.9", "secret")).not.toBe(key);
    expect(rateLimitKey("contact", "203.0.113.9", "other-secret")).not.toBe(key);
  });

  it("retry-after runs to the end of the epoch-aligned window", () => {
    expect(windowRetryAfterSec(600_000, 0)).toBe(600);
    expect(windowRetryAfterSec(600_000, 599_000)).toBe(1);
    expect(windowRetryAfterSec(600_000, 600_500)).toBe(600);
  });
});

describe("database-backed public rate limit", () => {
  it("calls hit_rate_limit with the hashed key, window and max", async () => {
    const { rpc, calls } = fakeRpc();
    await checkPublicLimit(req(), limit(10, 600_000), "contact", { rpc });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ fn: "hit_rate_limit", p_window_seconds: 600, p_max: 10 });
    expect(String(calls[0].p_key)).toMatch(/^contact:[0-9a-f]{40}$/);
    expect(JSON.stringify(calls)).not.toContain("203.0.113.9");
  });

  it("blocks once the database says the caller is over the limit", async () => {
    const { rpc } = fakeRpc();
    const l = limit(2);
    expect(await rateLimitResponse(req(), l, "contact", { rpc, now: 0 })).toBeNull();
    expect(await rateLimitResponse(req(), l, "contact", { rpc, now: 0 })).toBeNull();
    const blocked = await rateLimitResponse(req(), l, "contact", { rpc, now: 0 });
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("Retry-After")).toBe("600");
    // Separate counts per route and per address.
    expect(await rateLimitResponse(req(), l, "booking", { rpc, now: 0 })).toBeNull();
    expect(await rateLimitResponse(req("198.51.100.1"), l, "contact", { rpc, now: 0 })).toBeNull();
  });

  it("the database decides, not this process's memory", async () => {
    const l = limit(1);
    const allowAll: RateLimitRpc = { rpc: async () => ({ data: true, error: null }) };
    for (let i = 0; i < 5; i++) expect((await checkPublicLimit(req(), l, "contact", { rpc: allowAll })).ok).toBe(true);
  });

  it("falls back to the in-memory limiter when the RPC errors (e.g. migration not applied)", async () => {
    const failing: RateLimitRpc = { rpc: async () => ({ data: null, error: { message: "function public.hit_rate_limit does not exist" } }) };
    const l = limit(2, 60_000);
    expect((await checkPublicLimit(req(), l, "contact", { rpc: failing, now: 0 })).ok).toBe(true);
    expect((await checkPublicLimit(req(), l, "contact", { rpc: failing, now: 1 })).ok).toBe(true);
    expect(await checkPublicLimit(req(), l, "contact", { rpc: failing, now: 2 })).toEqual({ ok: false, retryAfterSec: 60 });
  });

  it("falls back when the RPC throws or returns something unexpected", async () => {
    const throwing: RateLimitRpc = { rpc: () => Promise.reject(new Error("network down")) };
    const odd: RateLimitRpc = { rpc: async () => ({ data: "yes", error: null }) };
    const l = limit(1, 60_000);
    expect((await checkPublicLimit(req(), l, "contact", { rpc: throwing, now: 0 })).ok).toBe(true);
    expect((await checkPublicLimit(req(), l, "contact", { rpc: odd, now: 1 })).ok).toBe(false);
  });

  it("falls back when the database is too slow to answer", async () => {
    vi.useFakeTimers();
    const hanging: RateLimitRpc = { rpc: () => new Promise(() => {}) };
    const pending = checkPublicLimit(req(), limit(1), "contact", { rpc: hanging, now: 0 });
    await vi.advanceTimersByTimeAsync(2500);
    expect((await pending).ok).toBe(true);
  });

  it("uses memory only when no database client is configured", async () => {
    const l = limit(1, 60_000);
    expect((await checkPublicLimit(req(), l, "contact", { rpc: null, now: 0 })).ok).toBe(true);
    expect((await checkPublicLimit(req(), l, "contact", { rpc: null, now: 1 })).ok).toBe(false);
  });
});
