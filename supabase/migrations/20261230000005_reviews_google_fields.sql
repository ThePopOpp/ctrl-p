-- ============================================================
-- Reviews: Google review fields and site controls.
--
-- Staff paste the shop's real Google reviews in /admin/reviews. This adds the
-- fields a Google review carries (reviewer photo and profile link, review link,
-- review date, owner response, Local Guide flag, reviewer's review count,
-- source) to the existing `reviews` table (20260516000001_admin_foundation).
--
-- Published = status 'approved' (the existing public-read rule); the admin page
-- shows it as a Published toggle. `featured` and `product_id` already exist.
--
-- Only adds things and replaces the three reviews policies. Safe to re-run.
-- ============================================================

-- ─── Columns ────────────────────────────────────────────────────────────────

-- Rows that existed before this migration came from the site, not Google.
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS source text;
UPDATE reviews SET source = 'site' WHERE source IS NULL;
ALTER TABLE reviews ALTER COLUMN source SET DEFAULT 'google';
ALTER TABLE reviews ALTER COLUMN source SET NOT NULL;

ALTER TABLE reviews ADD COLUMN IF NOT EXISTS reviewer_photo_url      text;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS reviewer_url            text;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS review_url              text;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS review_date             date;
-- true when the date was worked out from Google's "2 months ago".
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS review_date_approximate boolean NOT NULL DEFAULT false;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS owner_response          text;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS owner_response_date     date;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS is_local_guide          boolean NOT NULL DEFAULT false;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS reviewer_review_count   integer;

-- A Google review can be stars only, with no text.
ALTER TABLE reviews ALTER COLUMN review_text SET DEFAULT '';

COMMENT ON COLUMN reviews.customer_name IS 'Reviewer name as shown on the review.';
COMMENT ON COLUMN reviews.source IS 'Where the review came from: google (pasted by staff), site, etc.';
COMMENT ON COLUMN reviews.status IS 'approved = published on the site.';
COMMENT ON COLUMN reviews.product_id IS 'Optional: show this review on that product''s page.';

-- ─── Checks ─────────────────────────────────────────────────────────────────

ALTER TABLE reviews DROP CONSTRAINT IF EXISTS reviews_source_format;
ALTER TABLE reviews ADD CONSTRAINT reviews_source_format CHECK (source ~ '^[a-z0-9_-]{1,32}$');

ALTER TABLE reviews DROP CONSTRAINT IF EXISTS reviews_reviewer_review_count_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_reviewer_review_count_check
  CHECK (reviewer_review_count IS NULL OR reviewer_review_count >= 0);

ALTER TABLE reviews DROP CONSTRAINT IF EXISTS reviews_urls_http;
ALTER TABLE reviews ADD CONSTRAINT reviews_urls_http CHECK (
  (reviewer_photo_url IS NULL OR reviewer_photo_url ~* '^https?://')
  AND (reviewer_url IS NULL OR reviewer_url ~* '^https?://')
  AND (review_url IS NULL OR review_url ~* '^https?://')
);

-- ─── Indexes ────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews (product_id);
CREATE INDEX IF NOT EXISTS idx_reviews_published
  ON reviews (featured DESC, review_date DESC NULLS LAST)
  WHERE status = 'approved';

-- ─── Row level security ─────────────────────────────────────────────────────
-- Anyone can read published reviews; staff manage everything. A signed-in
-- customer may still submit their own review, but only as an unfeatured,
-- pending site review: it never publishes itself.

ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reviews_public_read_approved" ON reviews;
CREATE POLICY "reviews_public_read_approved"
  ON reviews FOR SELECT USING (status = 'approved');

DROP POLICY IF EXISTS "reviews_insert_own" ON reviews;
CREATE POLICY "reviews_insert_own"
  ON reviews FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'pending' AND featured = false AND source = 'site');

DROP POLICY IF EXISTS "staff_manage_reviews" ON reviews;
CREATE POLICY "staff_manage_reviews"
  ON reviews FOR ALL USING (is_staff_or_admin()) WITH CHECK (is_staff_or_admin());
