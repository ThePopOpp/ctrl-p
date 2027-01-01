// Per-address limits for the public (no sign-in) forms: booking, contact,
// designer bookings, digital-card leads, Wall Studio bookings, saved looks and
// AI tools, coupon checks. Those routes have to stay open to guests, but several of them
// send email or SMS to whatever address is typed in, or store uploads, so an
// anonymous caller must not be able to run them in a loop.
//
// Counts live in the database (public.rate_limits via hit_rate_limit(), migration
// 20261231000008) so they hold across instances and restarts. The key is the
// route name plus an HMAC of the address: raw IPs are never stored. When the RPC
// fails (migration not applied, database slow or down) the route falls back to
// the in-memory limiter for this process, so a form never breaks because of it.

import { createHmac } from "node:crypto";

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { createRateLimiter, type RateLimitResult } from "@/lib/designer/ai-rate-limit";

export type PublicLimit = {
  max: number;
  windowMs: number;
  /** Fallback when the database can't be reached. */
  memory: ReturnType<typeof createRateLimiter>;
};

/** The subset of a Supabase client this module needs (mocked in tests). */
export type RateLimitRpc = {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
};

function definePublicLimit(max: number, windowMs: number): PublicLimit {
  return { max, windowMs, memory: createRateLimiter({ max, windowMs }) };
}

/** Forms that write a row and may send a message: 10 per address per 10 minutes, per form. */
export const publicFormLimiter = definePublicLimit(10, 10 * 60 * 1000);

/** Coupon checks (guessing codes): 30 per address per 10 minutes. */
export const couponCheckLimiter = definePublicLimit(30, 10 * 60 * 1000);

/** Wall Studio saved looks (8 MB uploads to Storage): 20 per address per hour. */
export const publicUploadLimiter = definePublicLimit(20, 60 * 60 * 1000);

/** Site search Ask AI (one Gemini text call each): 15 per address per 10 minutes. */
export const publicAskLimiter = definePublicLimit(15, 10 * 60 * 1000);

/** Wall Studio AI "find my wall" / "suggest designs" (one Gemini text call with a photo each): 12 per address per 10 minutes, per tool. */
export const publicWallAiLimiter = definePublicLimit(12, 10 * 60 * 1000);

/** Wall Studio AI custom pattern (one Gemini IMAGE call each, the costly path): 3 per address per hour. */
export const publicWallPatternLimiter = definePublicLimit(3, 60 * 60 * 1000);

/** The caller's address as the proxy reports it (first x-forwarded-for hop). */
export function clientAddress(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

function hashSecret() {
  return process.env.RATE_LIMIT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "ctrl-p-rate-limit";
}

/** "<route>:<hmac of the address>": what is stored, never the address itself. */
export function rateLimitKey(route: string, address: string, secret = hashSecret()) {
  const digest = createHmac("sha256", secret).update(address).digest("hex").slice(0, 40);
  return `${route.replace(/[^a-z0-9_./-]/gi, "").slice(0, 60) || "route"}:${digest}`;
}

/** Seconds until the current fixed window (aligned to the epoch, like the SQL function) ends. */
export function windowRetryAfterSec(windowMs: number, now = Date.now()) {
  const windowSec = Math.max(1, Math.round(windowMs / 1000));
  const nowSec = now / 1000;
  const end = (Math.floor(nowSec / windowSec) + 1) * windowSec;
  return Math.max(1, Math.ceil(end - nowSec));
}

let cachedRpc: RateLimitRpc | null | undefined;

function defaultRpc(): RateLimitRpc | null {
  if (cachedRpc !== undefined) return cachedRpc;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  cachedRpc = url && serviceRoleKey
    ? createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
    : null;
  return cachedRpc;
}

const RPC_TIMEOUT_MS = 2000;

/** true/false from the database, or null when it couldn't answer (use the fallback). */
async function databaseHit(rpc: RateLimitRpc, key: string, limit: PublicLimit): Promise<boolean | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const call = Promise.resolve(
      rpc.rpc("hit_rate_limit", {
        p_key: key,
        p_window_seconds: Math.max(1, Math.round(limit.windowMs / 1000)),
        p_max: limit.max,
      }),
    );
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), RPC_TIMEOUT_MS);
    });
    const result = await Promise.race([call, timeout]);
    if (!result || result.error || typeof result.data !== "boolean") return null;
    return result.data;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Counts one hit for this caller on this route. */
export async function checkPublicLimit(
  request: Request,
  limit: PublicLimit,
  route: string,
  opts: { now?: number; rpc?: RateLimitRpc | null } = {},
): Promise<RateLimitResult> {
  const now = opts.now ?? Date.now();
  const key = rateLimitKey(route, clientAddress(request));
  const rpc = opts.rpc === undefined ? defaultRpc() : opts.rpc;

  const allowed = rpc ? await databaseHit(rpc, key, limit) : null;
  if (allowed === true) return { ok: true };
  if (allowed === false) return { ok: false, retryAfterSec: windowRetryAfterSec(limit.windowMs, now) };
  return limit.memory.check(key, now);
}

/** A 429 response when the caller is over the limit for this route, otherwise null. */
export async function rateLimitResponse(
  request: Request,
  limit: PublicLimit,
  route: string,
  opts: { now?: number; rpc?: RateLimitRpc | null } = {},
) {
  const result = await checkPublicLimit(request, limit, route, opts);
  if (result.ok) return null;
  return NextResponse.json(
    { error: `Too many requests. Please try again in ${result.retryAfterSec} seconds.` },
    { status: 429, headers: { "Retry-After": String(result.retryAfterSec) } },
  );
}
