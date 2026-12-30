// Customer reviews shown on the site (pasted from Google): list, create, update, delete. Published = status 'approved'.

import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { ADMIN_REVIEW_COLUMNS, validateReviewInput, type ReviewRow } from "@/lib/reviews/review-input";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const withPublished = (row: ReviewRow) => ({ ...row, published: row.status === "approved" });

// GET: every review (published or not) and the products a review can be linked to.
export async function GET(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (auth.error) return auth.error;

  const [reviews, products] = await Promise.all([
    auth.adminClient.from("reviews").select(ADMIN_REVIEW_COLUMNS).order("created_at", { ascending: false }),
    auth.adminClient.from("products").select("id, name, slug, active").is("deleted_at", null).order("name"),
  ]);
  if (reviews.error) return jsonError(reviews.error.message, 400);

  return NextResponse.json({
    reviews: ((reviews.data ?? []) as unknown as ReviewRow[]).map(withPublished),
    products: products.error ? [] : products.data ?? [],
  });
}

// POST: create. Body: customer_name, rating (1-5); optional review_text, review_date, owner_response, owner_response_date, published, featured, product_id, is_local_guide, reviewer_review_count, reviewer_photo_url, reviewer_url, review_url, source.
export async function POST(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (auth.error) return auth.error;

  const body = await request.json().catch(() => null);
  const checked = validateReviewInput(body, { partial: false });
  if (!checked.ok) return jsonError(checked.error);

  const result = await auth.adminClient.from("reviews").insert(checked.values).select(ADMIN_REVIEW_COLUMNS).single();
  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ review: withPublished(result.data as unknown as ReviewRow) }, { status: 201 });
}

// PATCH: update a review. Body: id plus only the fields to change (same fields as POST).
export async function PATCH(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (auth.error) return auth.error;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  if (!UUID.test(id)) return jsonError("Review ID is required.");

  const { id: _id, ...fields } = body ?? {};
  void _id;
  const checked = validateReviewInput(fields, { partial: true });
  if (!checked.ok) return jsonError(checked.error);
  if (!Object.keys(checked.values).length) return jsonError("Nothing to update.");

  const result = await auth.adminClient
    .from("reviews")
    .update({ ...checked.values, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(ADMIN_REVIEW_COLUMNS)
    .maybeSingle();
  if (result.error) return jsonError(result.error.message, 400);
  if (!result.data) return jsonError("Review not found.", 404);
  return NextResponse.json({ review: withPublished(result.data as unknown as ReviewRow) });
}

// DELETE ?id=: delete a review.
export async function DELETE(request: Request) {
  const auth = await verifyAdminRequest(request);
  if (auth.error) return auth.error;

  const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
  if (!UUID.test(id)) return jsonError("Review ID is required.");

  const result = await auth.adminClient.from("reviews").delete().eq("id", id);
  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ success: true });
}
