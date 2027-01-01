// Review sources for Communications -> Reviews (office staff and admins).
// GET: which sources are set up (no secrets). POST: pull reviews from every
// set-up source (Google Business Profile, App Store) into `reviews`, upserting
// on (source, external_id). Sources that aren't set up are skipped.

import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { reviewSourcesStatus, syncReviewSources } from "@/lib/reviews/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (auth.error) return auth.error;
  return NextResponse.json({ sources: await reviewSourcesStatus(auth.adminClient) });
}

export async function POST(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (auth.error) return auth.error;

  const status = await reviewSourcesStatus(auth.adminClient);
  if (!status.google.ready && !status.apple.ready) {
    return NextResponse.json({ sources: status, results: [], message: "No review sources are connected yet." });
  }
  if (!status.syncReady) {
    return jsonError("Syncing needs a database update first (the review_sources migration). Ask an admin to apply it.", 409);
  }

  const results = await syncReviewSources(auth.adminClient);
  try {
    await auth.adminClient.from("activity_logs").insert({
      actor_id: auth.actorId,
      action: "reviews_synced",
      entity_type: "review",
      entity_id: null,
      details: { results: results.map(({ source, fetched, added, updated, error }) => ({ source, fetched, added, updated, failed: Boolean(error) })) },
    });
  } catch {
    /* audit is best effort */
  }
  return NextResponse.json({ sources: status, results });
}
