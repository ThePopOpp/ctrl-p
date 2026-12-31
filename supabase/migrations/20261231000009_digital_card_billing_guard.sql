-- Digital cards: customers can't grant themselves access.
--
-- customers_manage_own_digital_cards lets a card owner write their own row
-- through the REST API, which included access_status, access_plan, the
-- subscription fields and the assigned order/product: a customer could mark
-- their card "active" without paying. The dashboard route no longer accepts
-- these (app/api/dashboard/customer/digital-cards); this closes the direct
-- API path too. Same pattern as users_guard_protected_columns: requests made
-- as anon/authenticated by non-staff keep the stored values on update and get
-- trial defaults on insert. The server (service role) and staff are unaffected.

CREATE OR REPLACE FUNCTION public.digital_cards_guard_billing_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR is_staff_or_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.access_status := 'trial';
    NEW.access_plan := NULL;
    NEW.access_expires_at := NULL;
    NEW.subscription_provider := NULL;
    NEW.subscription_reference := NULL;
    NEW.assigned_order_id := NULL;
    NEW.assigned_product_id := NULL;
  ELSE
    NEW.access_status := OLD.access_status;
    NEW.access_plan := OLD.access_plan;
    NEW.access_expires_at := OLD.access_expires_at;
    NEW.subscription_provider := OLD.subscription_provider;
    NEW.subscription_reference := OLD.subscription_reference;
    NEW.assigned_order_id := OLD.assigned_order_id;
    NEW.assigned_product_id := OLD.assigned_product_id;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS digital_cards_guard_billing ON public.digital_cards;
CREATE TRIGGER digital_cards_guard_billing
  BEFORE INSERT OR UPDATE ON public.digital_cards
  FOR EACH ROW EXECUTE FUNCTION public.digital_cards_guard_billing_columns();
