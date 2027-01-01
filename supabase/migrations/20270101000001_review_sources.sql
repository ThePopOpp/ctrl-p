-- ============================================================
-- Reviews: synced sources (Google Business Profile, Apple App Store).
--
-- Communications -> Reviews can pull reviews from Google and the App Store
-- (/api/admin/reviews/sync). Each synced row keeps the source's own id so the
-- next sync updates it instead of adding a copy, and so replies can be posted
-- back to the right review:
--   google: the review's resource name, accounts/{a}/locations/{l}/reviews/{r}
--   apple:  the App Store Connect customerReviews id
-- Reviews typed in by staff or left on the website have no external_id.
--
-- source values in use: site (website), google, apple (plus older hand-typed
-- words such as facebook or yelp; the existing format check still applies).
--
-- Only adds things. Safe to re-run. Nothing else changes: moderation (status,
-- featured, product_id) stays with staff, and new synced rows arrive as
-- 'pending' (the existing column default).
-- ============================================================

ALTER TABLE reviews ADD COLUMN IF NOT EXISTS external_id text;

ALTER TABLE reviews DROP CONSTRAINT IF EXISTS reviews_external_id_length;
ALTER TABLE reviews ADD CONSTRAINT reviews_external_id_length
  CHECK (external_id IS NULL OR char_length(external_id) BETWEEN 1 AND 500);

-- One row per review per source. NULLs never clash, so hand-added rows are unaffected.
-- A plain unique constraint (not a partial index) so upsert's ON CONFLICT (source, external_id) can use it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reviews_source_external_id_key') THEN
    ALTER TABLE reviews ADD CONSTRAINT reviews_source_external_id_key UNIQUE (source, external_id);
  END IF;
END $$;

COMMENT ON COLUMN reviews.external_id IS 'The review''s id at its source (Google review name, App Store review id); NULL for website and hand-added reviews.';
COMMENT ON COLUMN reviews.source IS 'Where the review came from: site (website), google, apple, or a word staff typed (facebook, yelp…).';
