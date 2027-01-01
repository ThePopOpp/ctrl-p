import type { SupabaseClient } from "@supabase/supabase-js";

import { GOOGLE_BUSINESS_SCOPE, hasGrantedScope } from "@/lib/integrations/oauth";
import { getIntegrationValues } from "@/lib/integrations/runtime";
import { getConnectionAccessToken, listConnections } from "@/lib/integrations/server";
import { makeAppStoreToken } from "@/lib/reviews/app-store-token";
import {
  appStoreReviewsToRows,
  dedupeRows,
  googleReviewsToRows,
  splitByReply,
  type ExternalReviewRow,
} from "@/lib/reviews/external";

// ─── Review sources: status, sync and replies ───────────────────────────────
//
// Server only. Used by /api/admin/reviews/sync and /api/admin/reviews/reply.
// Google reviews come through the business's Google connection (Settings ->
// Integrations -> Connect Google, with Business Profile access); App Store
// reviews through an App Store Connect API key saved there. A source that
// isn't set up is skipped, never an error. Rows are upserted on
// (source, external_id), added by 20270101000001_review_sources.sql.

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const UA = "ctrlp-reviews/1.0";
const GOOGLE_LOCATION = /^accounts\/\d{1,30}\/locations\/\d{1,30}$/;
const APPLE_KEYS = ["APP_STORE_CONNECT_ISSUER_ID", "APP_STORE_CONNECT_KEY_ID", "APP_STORE_CONNECT_PRIVATE_KEY", "APP_STORE_APP_ID"] as const;

export type SourceStatus = {
  /** Ready to sync. */
  ready: boolean;
  /** What to do next, in plain words (no secrets). */
  note: string;
};

export type ReviewSourcesStatus = {
  site: SourceStatus;
  google: SourceStatus & { connected: boolean; reviewsAccess: boolean; account: string | null };
  apple: SourceStatus & { missing: string[] };
  /** The review_sources migration (external_id) is applied. */
  syncReady: boolean;
};

export type SyncResult = { source: "google" | "apple"; fetched: number; added: number; updated: number; error?: string };

async function googleError(res: Response) {
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; status?: string } };
  const detail = json.error?.message || json.error?.status || `HTTP ${res.status}`;
  return `Google said: ${detail.slice(0, 200)}`;
}

async function appleError(res: Response) {
  const json = (await res.json().catch(() => ({}))) as { errors?: { title?: string; detail?: string }[] };
  const first = json.errors?.[0];
  const detail = first?.detail || first?.title || `HTTP ${res.status}`;
  return `App Store Connect said: ${detail.slice(0, 200)}`;
}

async function getJson(url: string, token: string, fetchImpl: FetchLike) {
  return fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "User-Agent": UA },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
}

// ─── Google ─────────────────────────────────────────────────────────────────

/** The only Business Profile location the account manages, or a reason it can't pick one. */
export async function findGoogleLocation(token: string, fetchImpl: FetchLike = fetch): Promise<{ location: string | null; error?: string }> {
  const accountsRes = await getJson("https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20", token, fetchImpl);
  if (!accountsRes.ok) return { location: null, error: await googleError(accountsRes) };
  const accounts = ((await accountsRes.json()) as { accounts?: { name?: string }[] }).accounts ?? [];
  const found: string[] = [];
  for (const account of accounts.slice(0, 10)) {
    if (!account.name || !/^accounts\/\d+$/.test(account.name)) continue;
    const res = await getJson(`https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations?readMask=name,title&pageSize=100`, token, fetchImpl);
    if (!res.ok) continue;
    const locations = ((await res.json()) as { locations?: { name?: string }[] }).locations ?? [];
    for (const l of locations) {
      const id = l.name?.match(/^locations\/(\d+)$/)?.[1];
      if (id) found.push(`${account.name}/locations/${id}`);
    }
  }
  if (found.length === 1) return { location: found[0] };
  if (!found.length) return { location: null, error: "The connected Google account doesn't manage a Business Profile location." };
  return { location: null, error: `The Google account manages ${found.length} locations. Set the one to use in Settings -> Integrations -> Google Business Profile reviews.` };
}

export async function fetchGoogleReviews(token: string, location: string, fetchImpl: FetchLike = fetch, maxPages = 20): Promise<ExternalReviewRow[]> {
  if (!GOOGLE_LOCATION.test(location)) throw new Error("The Business Profile location should look like accounts/123/locations/456.");
  const rows: ExternalReviewRow[] = [];
  let pageToken = "";
  for (let page = 0; page < maxPages; page += 1) {
    const url = new URL(`https://mybusiness.googleapis.com/v4/${location}/reviews`);
    url.searchParams.set("pageSize", "50");
    url.searchParams.set("orderBy", "updateTime desc");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const res = await getJson(url.toString(), token, fetchImpl);
    if (!res.ok) throw new Error(await googleError(res));
    const json = (await res.json()) as { nextPageToken?: string };
    rows.push(...googleReviewsToRows(json));
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return rows;
}

export async function replyOnGoogle(token: string, reviewName: string, comment: string, fetchImpl: FetchLike = fetch) {
  if (!/^accounts\/\d+\/locations\/\d+\/reviews\/[\w-]+$/.test(reviewName)) throw new Error("This Google review has no usable id. Sync reviews, then try again.");
  const res = await fetchImpl(`https://mybusiness.googleapis.com/v4/${reviewName}/reply`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json", "User-Agent": UA },
    body: JSON.stringify({ comment }),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(await googleError(res));
}

// ─── App Store ──────────────────────────────────────────────────────────────

export async function fetchAppStoreReviews(token: string, appId: string, fetchImpl: FetchLike = fetch, maxPages = 10): Promise<ExternalReviewRow[]> {
  if (!/^\d{5,20}$/.test(appId)) throw new Error("The App Store app ID should be the app's numeric Apple ID.");
  const rows: ExternalReviewRow[] = [];
  let next: string | null = `https://api.appstoreconnect.apple.com/v1/apps/${appId}/customerReviews?sort=-createdDate&limit=200&include=response`;
  for (let page = 0; page < maxPages && next; page += 1) {
    const res = await getJson(next, token, fetchImpl);
    if (!res.ok) throw new Error(await appleError(res));
    const json = (await res.json()) as { links?: { next?: string } };
    rows.push(...appStoreReviewsToRows(json, appId));
    const link = json.links?.next;
    next = link && link.startsWith("https://api.appstoreconnect.apple.com/") ? link : null;
  }
  return rows;
}

export async function replyOnAppStore(token: string, reviewId: string, responseBody: string, fetchImpl: FetchLike = fetch) {
  if (!/^[\w-]{1,100}$/.test(reviewId)) throw new Error("This App Store review has no usable id. Sync reviews, then try again.");
  const res = await fetchImpl("https://api.appstoreconnect.apple.com/v1/customerReviewResponses", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json", "User-Agent": UA },
    body: JSON.stringify({
      data: {
        type: "customerReviewResponses",
        attributes: { responseBody },
        relationships: { review: { data: { type: "customerReviews", id: reviewId } } },
      },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(await appleError(res));
}

async function appleCredentials() {
  const v = await getIntegrationValues(...APPLE_KEYS);
  const missing = APPLE_KEYS.filter((k) => !v[k]?.trim());
  return {
    missing,
    token: () =>
      makeAppStoreToken({ issuerId: v.APP_STORE_CONNECT_ISSUER_ID!.trim(), keyId: v.APP_STORE_CONNECT_KEY_ID!.trim(), privateKey: v.APP_STORE_CONNECT_PRIVATE_KEY! }),
    appId: (v.APP_STORE_APP_ID ?? "").trim(),
  };
}

// ─── Status ─────────────────────────────────────────────────────────────────

export async function syncColumnReady(db: SupabaseClient): Promise<boolean> {
  const { error } = await db.from("reviews").select("external_id").limit(1);
  return !error;
}

export async function reviewSourcesStatus(db: SupabaseClient): Promise<ReviewSourcesStatus> {
  const [connections, apple, syncReady] = await Promise.all([listConnections(db), appleCredentials(), syncColumnReady(db)]);
  const google = connections.find((c) => c.provider === "google");
  const connected = Boolean(google && google.status === "active");
  const reviewsAccess = connected && hasGrantedScope(google?.scopes, GOOGLE_BUSINESS_SCOPE);
  return {
    site: { ready: true, note: "Customers' own reviews from the website." },
    google: {
      ready: reviewsAccess,
      connected,
      reviewsAccess,
      account: google?.account_email ?? null,
      note: !google
        ? "Not connected. An admin can connect Google in Settings -> Integrations."
        : google.status !== "active"
          ? google.last_error || "The Google connection needs to be connected again."
          : !reviewsAccess
            ? "Google is connected without Business Profile access. Connect Google again with reviews access."
            : "Connected.",
    },
    apple: {
      ready: apple.missing.length === 0,
      missing: apple.missing,
      note: apple.missing.length ? "Not set up. An admin can add the App Store Connect API key in Settings -> Integrations." : "Set up.",
    },
    syncReady,
  };
}

// ─── Sync ───────────────────────────────────────────────────────────────────

async function saveRows(db: SupabaseClient, source: "google" | "apple", rows: ExternalReviewRow[]) {
  const unique = dedupeRows(rows);
  const known = new Set<string>();
  const ids = unique.map((r) => r.external_id);
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from("reviews").select("external_id").eq("source", source).in("external_id", ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as { external_id: string }[]) known.add(row.external_id);
  }
  const { withReply, withoutReply } = splitByReply(unique);
  for (const batch of [withReply, withoutReply]) {
    for (let i = 0; i < batch.length; i += 200) {
      const { error } = await db.from("reviews").upsert(batch.slice(i, i + 200), { onConflict: "source,external_id" });
      if (error) throw new Error(error.message);
    }
  }
  const added = unique.filter((r) => !known.has(r.external_id)).length;
  return { fetched: unique.length, added, updated: unique.length - added };
}

/** Pulls every set-up source. Sources that aren't set up are left out of the results. */
export async function syncReviewSources(db: SupabaseClient, fetchImpl: FetchLike = fetch): Promise<SyncResult[]> {
  const status = await reviewSourcesStatus(db);
  const results: SyncResult[] = [];

  if (status.google.ready) {
    try {
      const token = await getConnectionAccessToken(db, "google");
      if (!token) throw new Error("Couldn't get a Google access token. Connect Google again.");
      const saved = ((await getIntegrationValues("GOOGLE_BUSINESS_LOCATION")).GOOGLE_BUSINESS_LOCATION ?? "").trim();
      let location = saved;
      if (!location) {
        const found = await findGoogleLocation(token, fetchImpl);
        if (!found.location) throw new Error(found.error ?? "Couldn't find the Business Profile location.");
        location = found.location;
      }
      results.push({ source: "google", ...(await saveRows(db, "google", await fetchGoogleReviews(token, location, fetchImpl))) });
    } catch (error) {
      results.push({ source: "google", fetched: 0, added: 0, updated: 0, error: error instanceof Error ? error.message : "Google sync failed." });
    }
  }

  if (status.apple.ready) {
    try {
      const apple = await appleCredentials();
      results.push({ source: "apple", ...(await saveRows(db, "apple", await fetchAppStoreReviews(apple.token(), apple.appId, fetchImpl))) });
    } catch (error) {
      results.push({ source: "apple", fetched: 0, added: 0, updated: 0, error: error instanceof Error ? error.message : "App Store sync failed." });
    }
  }

  return results;
}

/** Posts a reply to the review's source. Returns false when the source can't take replies from here (website, not set up). */
export async function postReplyToSource(
  db: SupabaseClient,
  review: { source: string | null; external_id: string | null },
  text: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ posted: boolean; reason?: string }> {
  if (!review.external_id) return { posted: false, reason: review.source === "google" || review.source === "apple" ? "This review was added by hand, so the reply is saved here only." : undefined };
  if (review.source === "google") {
    const status = await reviewSourcesStatus(db);
    if (!status.google.ready) return { posted: false, reason: status.google.note };
    const token = await getConnectionAccessToken(db, "google");
    if (!token) return { posted: false, reason: "Couldn't get a Google access token. Connect Google again." };
    await replyOnGoogle(token, review.external_id, text, fetchImpl);
    return { posted: true };
  }
  if (review.source === "apple") {
    const apple = await appleCredentials();
    if (apple.missing.length) return { posted: false, reason: "App Store Connect isn't set up, so the reply is saved here only." };
    await replyOnAppStore(apple.token(), review.external_id, text, fetchImpl);
    return { posted: true };
  }
  return { posted: false };
}
