-- Security hardening (2026-12-31 audit). NOT applied automatically: review, then run.
--
-- Every public table already has RLS on. This closes the policies and grants
-- that still let the publishable (anon) key, or any signed-in customer going
-- straight to the REST API, read or write more than the app needs. The app's
-- own routes use the service role after their own checks, so nothing below
-- changes what the site or the admin console can do.
--
--  1. users.email can no longer be changed by the account itself. The customer
--     dashboard used to trust users.email to find guest orders, bookings and
--     proofs placed under that address; a customer could set it to someone
--     else's email through the API and see their orders. (The routes now use
--     the confirmed auth email instead; this closes the hole at the source too.)
--  2. Coupons: the public "read active coupons" policy let anyone list every
--     live code. /api/checkout/validate-coupon (service role) is the only reader.
--  3. Orders / order_items: customers could INSERT their own orders straight
--     through the API with any status, payment_status and total. Checkout goes
--     through /api/checkout/order (service role); no client inserts these.
--  4. designer_bookings, digital_card_events, digital_card_leads: "WITH CHECK
--     (true)" public inserts let anyone write rows (any status/price, any card)
--     without the API's checks. The public forms post to API routes that use
--     the service role, so these policies are unused.
--  5. designer_profiles: the public read exposed user_id, application notes and
--     review fields. /api/designers (service role) returns the public fields.
--  6. Vendor cost and markup: anon could read products.base_cost, markup_pct,
--     vendor, vendor_sku, vendor_product_url, import_sources and the cost_delta
--     of product_options / product_variants. The storefront reads products with
--     the service role and strips cost; anon keeps SELECT on every other column.
--     (Signed-in users keep table-level SELECT because staff pages read cost
--     with their own token: lib/admin/admin-api.ts. Moving those reads behind
--     an API route would let this revoke cover `authenticated` too.)

BEGIN;

-- ─── 1. users.email is protected like role/status ─────────────────────────
CREATE OR REPLACE FUNCTION public.users_guard_protected_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     AND NOT app_has_any_role(ARRAY['super_admin', 'admin']) THEN
    RAISE EXCEPTION 'Not allowed to change role' USING ERRCODE = '42501';
  END IF;

  IF (NEW.status IS DISTINCT FROM OLD.status
      OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
      OR NEW.tax_exempt IS DISTINCT FROM OLD.tax_exempt
      OR NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id
      OR NEW.notes IS DISTINCT FROM OLD.notes
      OR NEW.email IS DISTINCT FROM OLD.email
      OR NEW.id IS DISTINCT FROM OLD.id
      OR NEW.created_at IS DISTINCT FROM OLD.created_at)
     AND NOT is_staff_or_admin() THEN
    RAISE EXCEPTION 'Not allowed to change account fields' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

-- ─── 2. Coupons are not publicly listable ─────────────────────────────────
DROP POLICY IF EXISTS coupons_public_read_active ON public.coupons;

-- ─── 3. No direct customer inserts of orders / order items ────────────────
DROP POLICY IF EXISTS orders_insert_own ON public.orders;
DROP POLICY IF EXISTS order_items_insert_own ON public.order_items;

-- ─── 4. No open inserts that bypass the API checks ────────────────────────
DROP POLICY IF EXISTS db_public_insert ON public.designer_bookings;
DROP POLICY IF EXISTS public_insert_digital_card_events ON public.digital_card_events;
DROP POLICY IF EXISTS public_insert_digital_card_leads ON public.digital_card_leads;

-- ─── 5. Designer profiles are read through /api/designers only ────────────
DROP POLICY IF EXISTS dp_public_read ON public.designer_profiles;

-- ─── 6. Anon can't read vendor cost / markup columns ──────────────────────
-- Column grants are computed from the live columns so nothing else changes.
DO $$
DECLARE
  spec record;
  cols text;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      ('products', ARRAY['base_cost', 'markup_pct', 'vendor', 'vendor_sku', 'vendor_product_url', 'import_sources']),
      ('product_options', ARRAY['cost_delta']),
      ('product_variants', ARRAY['cost_delta'])
    ) AS t(tbl, hidden)
  LOOP
    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
      INTO cols
      FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = spec.tbl AND NOT (column_name = ANY (spec.hidden));
    IF cols IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('REVOKE SELECT ON public.%I FROM anon', spec.tbl);
    EXECUTE format('GRANT SELECT (%s) ON public.%I TO anon', cols, spec.tbl);
  END LOOP;
END
$$;

COMMIT;
