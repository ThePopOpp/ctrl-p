// Per-address limits for the public (no sign-in) forms: booking, contact,
// designer bookings, digital-card leads, Wall Studio bookings and saved looks,
// coupon checks. Those routes have to stay open to guests, but several of them
// send email or SMS to whatever address is typed in, or store uploads, so an
// anonymous caller must not be able to run them in a loop.
//
// In memory, per server process (the same model as lib/designer/ai-rate-limit,
// which is enough for the single Coolify instance).

import { NextResponse } from "next/server";

import { createRateLimiter } from "@/lib/designer/ai-rate-limit";

type Limiter = ReturnType<typeof createRateLimiter>;

/** Forms that write a row and may send a message: 10 per address per 10 minutes. */
export const publicFormLimiter = createRateLimiter({ max: 10, windowMs: 10 * 60 * 1000 });

/** Coupon checks (guessing codes): 30 per address per 10 minutes. */
export const couponCheckLimiter = createRateLimiter({ max: 30, windowMs: 10 * 60 * 1000 });

/** Wall Studio saved looks (8 MB uploads to Storage): 20 per address per hour. */
export const publicUploadLimiter = createRateLimiter({ max: 20, windowMs: 60 * 60 * 1000 });

/** The caller's address as the proxy reports it (first x-forwarded-for hop). */
export function clientAddress(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

/** A 429 response when the caller is over the limit, otherwise null. */
export function rateLimitResponse(request: Request, limiter: Limiter, now = Date.now()) {
  const result = limiter.check(clientAddress(request), now);
  if (result.ok) return null;
  return NextResponse.json(
    { error: `Too many requests. Please try again in ${result.retryAfterSec} seconds.` },
    { status: 429, headers: { "Retry-After": String(result.retryAfterSec) } },
  );
}
