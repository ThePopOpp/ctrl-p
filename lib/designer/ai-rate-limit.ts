// In-memory request limiter for the designer's AI Design text calls (voice
// transcription and editable layouts). Those calls don't create ai_mockups rows,
// so the daily image allowance (mockupQuota) doesn't cover them. Per server
// process, which is enough for the single Coolify instance; staff skip it.

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSec: number };

export function createRateLimiter(opts: { max: number; windowMs: number }) {
  const hits = new Map<string, number[]>();
  return {
    check(key: string, now = Date.now()): RateLimitResult {
      const since = now - opts.windowMs;
      const recent = (hits.get(key) ?? []).filter((t) => t > since);
      if (recent.length >= opts.max) {
        hits.set(key, recent);
        return { ok: false, retryAfterSec: Math.max(1, Math.ceil((recent[0] + opts.windowMs - now) / 1000)) };
      }
      recent.push(now);
      hits.set(key, recent);
      // Keep the map small: drop keys with nothing in the window.
      if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => t > since)) hits.delete(k);
      return { ok: true };
    },
  };
}

/** Transcribe + layout calls: 40 per user per 10 minutes. */
export const aiTextLimiter = createRateLimiter({ max: 40, windowMs: 10 * 60 * 1000 });
