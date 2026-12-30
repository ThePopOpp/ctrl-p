"use client";

import { useEffect, useMemo, useState } from "react";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { chunk, pruneGeoCache, type CachedGeo, type GeoPoint } from "@/components/admin/collection/geo";

// Looks up addresses for the map view through /api/admin/geocode, a batch at a
// time, and remembers the answers in this browser (localStorage) so a page
// only ever asks once per address. One queue serves every map on the page and
// keeps going if the map is closed (the answers are kept for next time).

const STORAGE_KEY = "cp.geocode.v1";
/** Addresses per request (the route allows up to 25; smaller batches show progress sooner). */
const BATCH = 10;

let cache: Record<string, CachedGeo> | null = null;
/** Keys that failed this session (network, rate limit, refused): not asked again until reload. */
const skipped = new Set<string>();
/** Waiting to be asked, key → address. */
const queue = new Map<string, string>();
let running = false;
let lastError: string | null = null;
const listeners = new Set<() => void>();

function load(): Record<string, CachedGeo> {
  if (cache) return cache;
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(STORAGE_KEY);
    cache = pruneGeoCache(raw ? (JSON.parse(raw) as Record<string, unknown>) : {}, Date.now());
  } catch {
    cache = {};
  }
  return cache;
}

function save() {
  try {
    cache = pruneGeoCache(load(), Date.now());
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    /* storage full or blocked: the in-memory cache still works */
  }
}

const notify = () => listeners.forEach((fn) => fn());

/** A cached answer: a point, null (not found), or undefined (not known yet). */
export function cachedPoint(key: string): GeoPoint | null | undefined {
  const hit = load()[key];
  if (!hit) return undefined;
  return hit[0] === null || hit[1] === null ? null : { lat: hit[0], lng: hit[1] };
}

async function request(addresses: string[]): Promise<{ results: ({ lat: number; lng: number } | null)[]; retry: number[] }> {
  const db = getSupabaseBrowserClient();
  const token = db ? (await db.auth.getSession()).data.session?.access_token : null;
  if (!token) throw new Error("Sign in again to locate addresses.");
  const response = await fetch("/api/admin/geocode", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ addresses }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || `Couldn't locate addresses (${response.status}).`);
  return { results: Array.isArray(body.results) ? body.results : [], retry: Array.isArray(body.retry) ? body.retry : [] };
}

async function work() {
  if (running) return;
  running = true;
  lastError = null;
  notify();
  try {
    while (queue.size) {
      const [batch] = chunk([...queue], BATCH);
      try {
        const { results, retry } = await request(batch.map(([, address]) => address));
        const now = Date.now();
        const store = load();
        batch.forEach(([key], i) => {
          if (retry.includes(i)) skipped.add(key);
          else {
            const hit = results[i];
            store[key] = hit && typeof hit.lat === "number" && typeof hit.lng === "number" ? [hit.lat, hit.lng, now] : [null, null, now];
          }
          queue.delete(key);
        });
        save();
      } catch (err) {
        // Don't keep hammering a route that refuses: park everything waiting.
        for (const key of queue.keys()) skipped.add(key);
        queue.clear();
        lastError = err instanceof Error ? err.message : "Couldn't locate addresses.";
      }
      notify();
    }
  } finally {
    running = false;
    notify();
  }
}

function enqueue(entries: { key: string; address: string }[]) {
  let added = false;
  for (const e of entries) {
    if (queue.has(e.key) || skipped.has(e.key) || cachedPoint(e.key) !== undefined) continue;
    queue.set(e.key, e.address);
    added = true;
  }
  if (added) void work();
}

/**
 * Geocodes `entries` (key = normalizeAddressKey(address)) that aren't cached
 * yet. Read answers with `lookup(key)`: a point, null (not found) or undefined
 * (still waiting / couldn't ask). `pending` counts this caller's addresses
 * still to locate; `error` is set if the route refused.
 */
export function useGeocode(entries: { key: string; address: string }[], enabled = true) {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const listener = () => setVersion((v) => v + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (enabled && entries.length) enqueue(entries);
  }, [entries, enabled]);

  const pending = useMemo(
    () => (enabled ? entries.filter((e) => queue.has(e.key)).length : 0),
    // `version` changes whenever the queue does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, enabled, version],
  );

  return { lookup: cachedPoint, pending, error: enabled ? lastError : null, version };
}
