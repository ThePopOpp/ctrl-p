import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import {
  GEOCODE_MAX_ADDRESS_LENGTH,
  GEOCODE_MAX_PER_REQUEST,
  cleanAddress,
  createRateLimiter,
  normalizeAddressKey,
  parseNominatim,
  type GeoPoint,
} from "@/components/admin/collection/geo";

// POST /api/admin/geocode  { addresses: string[] }  (staff only, at most 25)
//   → { results: ({ address, lat, lng } | null)[], retry: number[] }
//
// Turns addresses into map points for CollectionView's map view, using
// OpenStreetMap Nominatim (https://operations.osmfoundation.org/policies/nominatim/):
// one request a second at most, a generic User-Agent, and every answer cached —
// in the geocode_cache table (migration 20261230000001_geocode_cache.sql) and in
// this server's memory, so the route still works before that migration is
// applied. `results[i]` is null when the address wasn't found; indexes in
// `retry` failed for a passing reason (network, rate limit) and weren't cached.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOMINATIM = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=";
const USER_AGENT = "ControlP-Admin/1.0";
const LOOKUP_TIMEOUT_MS = 8000;
const MEMORY_MAX = 5000;
const TABLE_RETRY_MS = 10 * 60 * 1000;
/** Stop asking Nominatim after this long or after this many failures in a row; the rest come back in `retry`. */
const REQUEST_BUDGET_MS = 40_000;
const MAX_FAILURES_IN_A_ROW = 2;

type Answer = GeoPoint | null;

// Shared by every request this server handles.
const memory = new Map<string, Answer>();
const pace = createRateLimiter(1100);
let tableMissingSince = 0;

function remember(key: string, answer: Answer) {
  if (memory.size >= MEMORY_MAX) {
    const oldest = memory.keys().next().value;
    if (oldest !== undefined) memory.delete(oldest);
  }
  memory.set(key, answer);
}

const tableUsable = () => !tableMissingSince || Date.now() - tableMissingSince > TABLE_RETRY_MS;

function noteTableError(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return;
  // 42P01: relation does not exist; PGRST205: not in PostgREST's schema cache.
  if (error.code === "42P01" || error.code === "PGRST205" || /geocode_cache/.test(error.message ?? "")) tableMissingSince = Date.now();
}

/** null = not found; undefined = couldn't ask (try again later). */
async function lookup(address: string): Promise<Answer | undefined> {
  return pace(async () => {
    try {
      const response = await fetch(`${NOMINATIM}${encodeURIComponent(address)}`, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json", "Accept-Language": "en" },
        signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
        cache: "no-store",
      });
      if (!response.ok) return undefined;
      return parseNominatim(await response.json());
    } catch {
      return undefined;
    }
  });
}

export async function POST(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Send JSON: { addresses: string[] }.");
  }
  const raw = (body as { addresses?: unknown })?.addresses;
  if (!Array.isArray(raw)) return jsonError("addresses must be an array of strings.");
  if (raw.length > GEOCODE_MAX_PER_REQUEST) return jsonError(`At most ${GEOCODE_MAX_PER_REQUEST} addresses per request.`);

  const inputs = raw.map((value) => {
    const address = typeof value === "string" ? cleanAddress(value).slice(0, GEOCODE_MAX_ADDRESS_LENGTH) : "";
    return { address, key: normalizeAddressKey(address) };
  });

  const answers = new Map<string, Answer>();
  const failed = new Set<string>();
  const wanted = [...new Set(inputs.map((i) => i.key).filter(Boolean))];

  // 1. This server's memory.
  for (const key of wanted) if (memory.has(key)) answers.set(key, memory.get(key)!);

  // 2. The geocode_cache table (skipped for a while if it isn't there yet).
  const db = auth.adminClient;
  let missing = wanted.filter((key) => !answers.has(key));
  if (missing.length && tableUsable()) {
    const { data, error } = await db.from("geocode_cache").select("address_key, lat, lng, found").in("address_key", missing);
    if (error) noteTableError(error);
    else {
      tableMissingSince = 0;
      for (const row of (data ?? []) as { address_key: string; lat: number | null; lng: number | null; found: boolean }[]) {
        const answer: Answer = row.found && row.lat !== null && row.lng !== null ? { lat: row.lat, lng: row.lng } : null;
        answers.set(row.address_key, answer);
        remember(row.address_key, answer);
      }
    }
  }

  // 3. Nominatim, one a second.
  missing = wanted.filter((key) => !answers.has(key));
  const fresh: { address_key: string; address: string; lat: number | null; lng: number | null; found: boolean }[] = [];
  const deadline = Date.now() + REQUEST_BUDGET_MS;
  let failuresInARow = 0;
  for (const key of missing) {
    if (Date.now() > deadline || failuresInARow >= MAX_FAILURES_IN_A_ROW) {
      failed.add(key);
      continue;
    }
    const address = inputs.find((i) => i.key === key)!.address;
    const answer = await lookup(address);
    if (answer === undefined) {
      failed.add(key);
      failuresInARow += 1;
      continue;
    }
    failuresInARow = 0;
    answers.set(key, answer);
    remember(key, answer);
    fresh.push({ address_key: key, address, lat: answer?.lat ?? null, lng: answer?.lng ?? null, found: Boolean(answer) });
  }

  if (fresh.length && tableUsable()) {
    const { error } = await db.from("geocode_cache").upsert(fresh, { onConflict: "address_key" });
    noteTableError(error);
  }

  const retry: number[] = [];
  const results = inputs.map((input, index) => {
    if (!input.key) return null;
    if (failed.has(input.key)) {
      retry.push(index);
      return null;
    }
    const answer = answers.get(input.key);
    return answer ? { address: input.address, lat: answer.lat, lng: answer.lng } : null;
  });

  return NextResponse.json({ results, retry });
}
