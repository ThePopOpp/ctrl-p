// ─── Published reviews for the public site ──────────────────────────────────
//
// Server-side loaders. They read with the publishable key, so row level
// security already limits them to published rows (status 'approved'); the
// query filters on it too. Nothing internal (status, customer/order links)
// leaves here: callers get PublicReview.
//
// Any failure (no env, the Google-fields migration not applied yet) returns no
// reviews, and the site then shows no rating at all.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { PUBLIC_REVIEW_COLUMNS, sortReviews, toPublicReview, type PublicReview, type ReviewRow } from "@/lib/reviews/review-input";

export type ReviewSet = {
  /** "product": reviews linked to this product. "business": the shop's reviews in general. */
  scope: "product" | "business";
  reviews: PublicReview[];
};

const MAX_REVIEWS = 200;

function reviewsDb(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function published(db: SupabaseClient, productId?: string): Promise<PublicReview[]> {
  let query = db
    .from("reviews")
    .select(PUBLIC_REVIEW_COLUMNS)
    .eq("status", "approved")
    .order("featured", { ascending: false })
    .order("review_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(MAX_REVIEWS);
  if (productId) query = query.eq("product_id", productId);
  const { data, error } = await query;
  if (error || !data) return [];
  return sortReviews(data as unknown as ReviewRow[]).map(toPublicReview);
}

/** The shop's published reviews, featured first. */
export async function loadBusinessReviews(): Promise<PublicReview[]> {
  try {
    const db = reviewsDb();
    return db ? await published(db) : [];
  } catch {
    return [];
  }
}

/**
 * Reviews for a product page: the ones linked to this product, or else the
 * shop's reviews in general (labelled as such on the page).
 */
export async function loadProductReviews(productSlug: string): Promise<ReviewSet> {
  try {
    const db = reviewsDb();
    if (!db) return { scope: "business", reviews: [] };
    const product = await db.from("products").select("id").eq("slug", productSlug).maybeSingle();
    const productId = (product.data as { id?: string } | null)?.id;
    if (productId) {
      const linked = await published(db, productId);
      if (linked.length) return { scope: "product", reviews: linked };
    }
    return { scope: "business", reviews: await published(db) };
  } catch {
    return { scope: "business", reviews: [] };
  }
}
