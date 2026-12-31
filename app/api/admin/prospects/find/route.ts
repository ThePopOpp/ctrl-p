import { NextResponse } from "next/server";

import { PLACES_FIELD_MASK, prospectFromPlace, prospectKey, type PlaceResult, type Prospect, type ProspectInput } from "@/lib/admin/prospects/prospects";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { isMissingTable, readJson, str } from "@/lib/admin/tools/server";

// Admin -> Prospects -> Find businesses: Google Places (New) Text Search.
// POST { query: "dentists", location: "Mesa, AZ" } -> { results: [...] }
// Nothing is saved here; the page adds the ones staff pick through
// POST /api/admin/prospects. Each search is a paid Google API call (Text
// Search Pro/Enterprise fields), so it only runs when a staff member asks and
// needs GOOGLE_PLACES_API_KEY (or GOOGLE_MAPS_API_KEY) on the server.

export const dynamic = "force-dynamic";

const ENDPOINT = "https://places.googleapis.com/v1/places:searchText";

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;

  const key = process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return jsonError("Business search isn't set up yet: add GOOGLE_PLACES_API_KEY (a Google Maps Platform key with the Places API (New) enabled) to the server environment.", 501);

  const body = await readJson(request);
  const query = str(body?.query, 120);
  const location = str(body?.location, 120);
  if (!query) return jsonError("What kind of business are you looking for?");
  const textQuery = location ? `${query} in ${location}` : query;

  let places: PlaceResult[] = [];
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": PLACES_FIELD_MASK },
      body: JSON.stringify({ textQuery, pageSize: 20, languageCode: "en", regionCode: "US" }),
      signal: AbortSignal.timeout(15_000),
    });
    const payload = (await response.json().catch(() => ({}))) as { places?: PlaceResult[]; error?: { message?: string } };
    if (!response.ok) return jsonError(`Google Places: ${payload.error?.message || `request failed (${response.status})`}`, 502);
    places = payload.places ?? [];
  } catch (error) {
    return jsonError(error instanceof Error && error.name === "TimeoutError" ? "Google Places took too long. Try again." : "Couldn't reach Google Places.", 502);
  }

  const results = places.map(prospectFromPlace).filter((item): item is ProspectInput => !!item);

  // Mark the ones already saved.
  const { data: existing, error } = await verified.adminClient.from("admin_prospects").select("business_name, city, email, place_id").limit(10_000);
  const saved = new Set(error ? [] : ((existing ?? []) as Pick<Prospect, "business_name" | "city" | "email" | "place_id">[]).map(prospectKey));
  return NextResponse.json({
    query: textQuery,
    results: results.map((result) => ({ ...result, saved: saved.has(prospectKey(result)) })),
    ...(isMissingTable(error) ? { needsMigrationToSave: true } : {}),
  });
}
