-- Column privileges (2026-12-31 audit, follow-up to 20261231000005).
-- NOT applied automatically: review, then run.
--
-- Row level security decides which ROWS a browser can see; it can't hide
-- columns. Signed-in browsers (customers and staff) reach the REST API as
-- `authenticated` and visitors as `anon`, so any column of a row they can see
-- was readable straight from the API. This narrows SELECT to the columns the
-- browser actually needs, for both roles. The service role (every API route
-- after its own checks) is unaffected.
--
--  1. Vendor cost and markup: products.base_cost, markup_pct, vendor,
--     vendor_sku, vendor_product_url, import_sources and product_options /
--     product_variants.cost_delta were still readable by any signed-in
--     customer (000005 only covered anon). Staff now read them through
--     /api/admin/dashboard-data and the other /api/admin/products routes.
--  2. Staff-only order and account fields: orders.internal_notes,
--     assigned_staff_id and notes (orders_select_own let a customer read them
--     on their own orders), order_items.unit_cost (our cost on their order
--     lines) and users.notes (users_select_own). The admin dashboard's order
--     list now comes from /api/admin/dashboard-data; the customer dashboard
--     already reads orders through service-role routes.
--  3. Digital cards: the public_view_published_digital_cards policy let anyone
--     list every published card with its owner ids, billing fields and the
--     order it was sold on. The public /c/[slug] pages and the card owner's
--     dashboard read cards with the service role, so anon and authenticated
--     lose SELECT on user_id, customer_id, assigned_order_id,
--     assigned_product_id, subscription_provider, subscription_reference,
--     access_status, access_plan and access_expires_at.
--     The link / section / version policies checked card ownership with a
--     subquery on digital_cards.user_id / customer_id, which runs with the
--     caller's privileges, so they now call can_manage_digital_card()
--     (SECURITY DEFINER) instead.
--
-- Column grants are computed from the live columns, so every other column
-- keeps exactly the access it had. NOTE for later migrations: a column added
-- to one of these tables is NOT readable by anon / authenticated until it is
-- granted, e.g. GRANT SELECT (new_col) ON public.orders TO anon, authenticated;
-- (only needed if a browser reads it with its own token; API routes use the
-- service role and see every column).

BEGIN;

-- ─── Ownership check for the digital-card child tables ────────────────────
CREATE OR REPLACE FUNCTION public.can_manage_digital_card(p_card_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.digital_cards c
     WHERE c.id = p_card_id
       AND (c.user_id = auth.uid() OR c.customer_id = auth.uid() OR is_staff_or_admin())
  );
$function$;

REVOKE ALL ON FUNCTION public.can_manage_digital_card(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_manage_digital_card(uuid) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS customers_manage_own_digital_card_links ON public.digital_card_links;
CREATE POLICY customers_manage_own_digital_card_links ON public.digital_card_links
  FOR ALL
  USING (public.can_manage_digital_card(digital_card_id))
  WITH CHECK (public.can_manage_digital_card(digital_card_id));

DROP POLICY IF EXISTS customers_manage_own_digital_card_sections ON public.digital_card_sections;
CREATE POLICY customers_manage_own_digital_card_sections ON public.digital_card_sections
  FOR ALL
  USING (public.can_manage_digital_card(digital_card_id))
  WITH CHECK (public.can_manage_digital_card(digital_card_id));

DROP POLICY IF EXISTS customers_view_own_digital_card_versions ON public.digital_card_versions;
CREATE POLICY customers_view_own_digital_card_versions ON public.digital_card_versions
  FOR SELECT
  USING (public.can_manage_digital_card(digital_card_id));

DROP POLICY IF EXISTS customers_create_own_digital_card_versions ON public.digital_card_versions;
CREATE POLICY customers_create_own_digital_card_versions ON public.digital_card_versions
  FOR INSERT
  WITH CHECK (public.can_manage_digital_card(digital_card_id));

-- ─── Column-level SELECT for anon and authenticated ───────────────────────
DO $$
DECLARE
  spec record;
  grantee text;
  cols text;
  hidden_cols text;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      ('products',         ARRAY['base_cost', 'markup_pct', 'vendor', 'vendor_sku', 'vendor_product_url', 'import_sources']),
      ('product_options',  ARRAY['cost_delta']),
      ('product_variants', ARRAY['cost_delta']),
      ('orders',           ARRAY['internal_notes', 'assigned_staff_id', 'notes']),
      ('order_items',      ARRAY['unit_cost']),
      ('users',            ARRAY['notes']),
      ('digital_cards',    ARRAY['user_id', 'customer_id', 'assigned_order_id', 'assigned_product_id',
                                 'subscription_provider', 'subscription_reference',
                                 'access_status', 'access_plan', 'access_expires_at'])
    ) AS t(tbl, hidden)
  LOOP
    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
      INTO cols
      FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = spec.tbl AND NOT (column_name = ANY (spec.hidden));
    IF cols IS NULL THEN
      CONTINUE;
    END IF;

    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
      INTO hidden_cols
      FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = spec.tbl AND column_name = ANY (spec.hidden);

    FOREACH grantee IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      EXECUTE format('REVOKE SELECT ON public.%I FROM %I', spec.tbl, grantee);
      IF hidden_cols IS NOT NULL THEN
        -- Drop any column-level grant left on a hidden column as well.
        EXECUTE format('REVOKE SELECT (%s) ON public.%I FROM %I', hidden_cols, spec.tbl, grantee);
      END IF;
      EXECUTE format('GRANT SELECT (%s) ON public.%I TO %I', cols, spec.tbl, grantee);
    END LOOP;
  END LOOP;
END
$$;

COMMIT;
