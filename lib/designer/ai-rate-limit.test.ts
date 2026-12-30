import { describe, expect, it } from "vitest";

import { createRateLimiter } from "./ai-rate-limit";

describe("createRateLimiter", () => {
  it("allows up to max requests per window, per key", () => {
    const rl = createRateLimiter({ max: 2, windowMs: 1000 });
    expect(rl.check("a", 0).ok).toBe(true);
    expect(rl.check("a", 100).ok).toBe(true);
    const blocked = rl.check("a", 200);
    expect(blocked).toEqual({ ok: false, retryAfterSec: 1 });
    expect(rl.check("b", 200).ok).toBe(true);
  });

  it("frees a slot when the oldest request leaves the window", () => {
    const rl = createRateLimiter({ max: 1, windowMs: 60_000 });
    expect(rl.check("a", 0).ok).toBe(true);
    expect(rl.check("a", 30_000)).toEqual({ ok: false, retryAfterSec: 30 });
    expect(rl.check("a", 60_001).ok).toBe(true);
  });
});
