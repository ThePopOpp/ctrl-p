// Reply to a review from Communications -> Reviews (office staff and admins).
// POST { id, response }: posts the reply to Google or the App Store when the
// review was synced from there and the source is set up, and saves it as the
// review's owner response either way. An empty response clears the local copy
// only; a reply already on Google or the App Store stays there.

import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { ADMIN_REVIEW_COLUMNS, REVIEW_LIMITS, type ReviewRow } from "@/lib/reviews/review-input";
import { postReplyToSource } from "@/lib/reviews/sync";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (auth.error) return auth.error;

  const body = (await request.json().catch(() => null)) as { id?: unknown; response?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  if (!UUID.test(id)) return jsonError("Review ID is required.");
  if (body?.response !== undefined && body?.response !== null && typeof body.response !== "string") return jsonError("The reply must be text.");
  const text = typeof body?.response === "string" ? body.response.replace(/\r\n?/g, "\n").trim() : "";
  if (text.length > REVIEW_LIMITS.response) return jsonError(`The reply is too long (${REVIEW_LIMITS.response.toLocaleString()} characters max).`);

  const db = auth.adminClient;
  // external_id arrives with the review_sources migration; without it every review is local.
  let found = await db.from("reviews").select("id, source, external_id").eq("id", id).maybeSingle();
  if (found.error) found = (await db.from("reviews").select("id, source").eq("id", id).maybeSingle()) as typeof found;
  if (found.error) return jsonError(found.error.message, 400);
  if (!found.data) return jsonError("Review not found.", 404);
  const review = found.data as { id: string; source: string | null; external_id?: string | null };

  let postedTo: string | null = null;
  let note: string | undefined;
  if (text) {
    try {
      const result = await postReplyToSource(db, { source: review.source, external_id: review.external_id ?? null }, text);
      if (result.posted) postedTo = review.source;
      note = result.reason;
    } catch (error) {
      return jsonError(error instanceof Error ? error.message : "Couldn't post the reply.", 502);
    }
  }

  const saved = await db
    .from("reviews")
    .update({ owner_response: text || null, owner_response_date: text ? new Date().toISOString().slice(0, 10) : null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(ADMIN_REVIEW_COLUMNS)
    .maybeSingle();
  if (saved.error) return jsonError(saved.error.message, 400);
  const row = saved.data as unknown as ReviewRow | null;
  return NextResponse.json({ review: row ? { ...row, published: row.status === "approved" } : null, postedTo, note });
}
