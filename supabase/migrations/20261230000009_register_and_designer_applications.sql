-- ============================================================
-- Public registration + designer applications
-- ============================================================

-- ── 1. Users can't change their own role / account status ───────────────────
-- users_update_own lets a signed-in user update their own row, and the
-- authenticated role has UPDATE on every column, so without this a customer
-- could make themselves an admin through the REST API. Server routes use the
-- service role and are not affected.
CREATE OR REPLACE FUNCTION public.users_guard_protected_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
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
      OR NEW.id IS DISTINCT FROM OLD.id
      OR NEW.created_at IS DISTINCT FROM OLD.created_at)
     AND NOT is_staff_or_admin() THEN
    RAISE EXCEPTION 'Not allowed to change account fields' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS users_guard_protected_columns ON public.users;
CREATE TRIGGER users_guard_protected_columns
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.users_guard_protected_columns();

-- ── 2. Sign-up keeps phone and company from the register form ───────────────
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, full_name, phone, company)
  VALUES (
    NEW.id,
    NEW.email,
    NULLIF(btrim(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data->>'phone'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data->>'company'), '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- ── 3. Designer applications live on designer_profiles ──────────────────────
-- A designer applies from /designers/apply: the row is created inactive with
-- application_status 'pending'. Approving it (admin) makes it active and gives
-- the account the designer role. Existing rows are admin-created: 'approved'.
ALTER TABLE designer_profiles
  ADD COLUMN IF NOT EXISTS application_status text NOT NULL DEFAULT 'approved'
    CHECK (application_status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS portfolio_url text,
  ADD COLUMN IF NOT EXISTS application_note text,
  ADD COLUMN IF NOT EXISTS applied_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS designer_profiles_user_id_key
  ON designer_profiles(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_designer_profiles_application
  ON designer_profiles(application_status);
