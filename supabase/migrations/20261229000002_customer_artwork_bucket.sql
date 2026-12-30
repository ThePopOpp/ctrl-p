-- Private bucket for customer print files uploaded on the product page
-- (app/api/shop/artwork). The public "artwork" bucket holds product images and
-- only allows web image types, so PDF / AI / EPS / TIF print files were refused
-- there — and customer artwork must not be publicly readable.
--
-- Uploads use signed upload URLs issued by the API after it checks the
-- customer's session; staff read files with the service role (signed URLs).
-- No storage policies are needed: nothing reads or writes this bucket with a
-- user token. allowed_mime_types is NULL because AI/EPS arrive under many MIME
-- types; the API checks the file extension instead.
--
-- Note: the project's global upload limit (Storage settings) caps file_size_limit.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('customer-artwork', 'customer-artwork', false, 262144000, NULL)
ON CONFLICT (id) DO NOTHING;
