-- Admin tools ported from the Redial (Echo) admin: Reports (saved reports),
-- Plans (task boards), Knowledge (articles for staff and the admin agent),
-- Prospects (lead finder) and Documents (business files in a private bucket).
-- The Media library needs no table: it browses the storage buckets (and this
-- adds a public "media" bucket for it).
--
-- Every table is staff-only. The /api/admin/* routes check the caller's role
-- (lib/admin/server-auth.ts) and then use the service role; the RLS policies
-- below keep the same rule for anything that reads with a user token
-- (is_staff_or_admin() = can_access_admin_console()).
--
-- Until this runs, the pages show a "needs database update" notice instead of
-- failing (the routes answer { needsMigration: true }).

-- ─── Saved reports ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_saved_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  kind text NOT NULL,
  range text NOT NULL DEFAULT '90d',
  since date,
  until date,
  shared boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_saved_reports_created_by_idx ON public.admin_saved_reports (created_by);

-- ─── Plans (task boards) ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  description text,
  color text NOT NULL DEFAULT 'slate',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  template text,
  owner_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  customer_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  start_date date,
  due_date date,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_plan_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.admin_plans(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 300),
  notes text,
  status text NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'in_progress', 'waiting', 'blocked', 'complete')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  assignee_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  due_date date,
  position int NOT NULL DEFAULT 0,
  is_milestone boolean NOT NULL DEFAULT false,
  labels text[] NOT NULL DEFAULT '{}',
  completed_at timestamptz,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_plan_tasks_plan_idx ON public.admin_plan_tasks (plan_id, position);
CREATE INDEX IF NOT EXISTS admin_plan_tasks_assignee_idx ON public.admin_plan_tasks (assignee_id) WHERE assignee_id IS NOT NULL;

-- ─── Knowledge base ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_knowledge_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  slug text NOT NULL UNIQUE,
  category text NOT NULL DEFAULT 'General',
  body text NOT NULL DEFAULT '',
  tags text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  -- Published articles with agent_visible = true are the ones the admin agent may read.
  agent_visible boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_knowledge_articles_category_idx ON public.admin_knowledge_articles (category);

-- ─── Prospects (lead finder) ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name text NOT NULL CHECK (length(btrim(business_name)) BETWEEN 1 AND 200),
  contact_name text,
  email text,
  phone text,
  website text,
  address text,
  city text,
  state text,
  zip text,
  lat double precision,
  lng double precision,
  category text,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'google_places', 'import')),
  place_id text UNIQUE,
  rating numeric(2,1),
  review_count int,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'researching', 'contacted', 'qualified', 'converted', 'not_a_fit')),
  notes text,
  owner_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  opportunity_id uuid REFERENCES public.pipeline_opportunities(id) ON DELETE SET NULL,
  last_contacted_at timestamptz,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_prospects_status_idx ON public.admin_prospects (status);
CREATE INDEX IF NOT EXISTS admin_prospects_email_idx ON public.admin_prospects (lower(email)) WHERE email IS NOT NULL;

-- ─── Documents ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 255),
  folder text NOT NULL DEFAULT 'General',
  category text NOT NULL DEFAULT 'other'
    CHECK (category IN ('contract', 'proposal', 'invoice', 'tax', 'vendor', 'brand', 'policy', 'other')),
  description text,
  storage_path text NOT NULL UNIQUE,
  mime_type text,
  size_bytes bigint,
  customer_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  tags text[] NOT NULL DEFAULT '{}',
  uploaded_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_documents_folder_idx ON public.admin_documents (folder);
CREATE INDEX IF NOT EXISTS admin_documents_customer_idx ON public.admin_documents (customer_user_id) WHERE customer_user_id IS NOT NULL;

-- Private bucket for the files. Uploads use signed upload URLs issued by
-- /api/admin/documents after the staff check; downloads use short-lived signed
-- URLs. Nothing touches it with a user token, so no storage policies.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('admin-documents', 'admin-documents', false, 104857600, NULL)
ON CONFLICT (id) DO NOTHING;

-- Public bucket for the Media library (blog, email and social images, video,
-- PDFs for download). Files here are publicly readable by URL; uploads and
-- deletes go through /api/admin/media after the staff check.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('media', 'media', true, 52428800, NULL)
ON CONFLICT (id) DO NOTHING;

-- ─── updated_at triggers ───────────────────────────────────────────────────
DROP TRIGGER IF EXISTS admin_plans_updated_at ON public.admin_plans;
CREATE TRIGGER admin_plans_updated_at BEFORE UPDATE ON public.admin_plans
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TRIGGER IF EXISTS admin_plan_tasks_updated_at ON public.admin_plan_tasks;
CREATE TRIGGER admin_plan_tasks_updated_at BEFORE UPDATE ON public.admin_plan_tasks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TRIGGER IF EXISTS admin_knowledge_articles_updated_at ON public.admin_knowledge_articles;
CREATE TRIGGER admin_knowledge_articles_updated_at BEFORE UPDATE ON public.admin_knowledge_articles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TRIGGER IF EXISTS admin_prospects_updated_at ON public.admin_prospects;
CREATE TRIGGER admin_prospects_updated_at BEFORE UPDATE ON public.admin_prospects
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TRIGGER IF EXISTS admin_documents_updated_at ON public.admin_documents;
CREATE TRIGGER admin_documents_updated_at BEFORE UPDATE ON public.admin_documents
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ─── Row level security: staff only ────────────────────────────────────────
ALTER TABLE public.admin_saved_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_plan_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_knowledge_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_prospects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_documents ENABLE ROW LEVEL SECURITY;

-- Saved reports: your own, plus ones shared with staff.
DROP POLICY IF EXISTS "admin_saved_reports_select" ON public.admin_saved_reports;
CREATE POLICY "admin_saved_reports_select" ON public.admin_saved_reports
  FOR SELECT TO authenticated
  USING (is_staff_or_admin() AND (shared OR created_by = (SELECT auth.uid())));
DROP POLICY IF EXISTS "admin_saved_reports_insert" ON public.admin_saved_reports;
CREATE POLICY "admin_saved_reports_insert" ON public.admin_saved_reports
  FOR INSERT TO authenticated
  WITH CHECK (is_staff_or_admin() AND created_by = (SELECT auth.uid()));
DROP POLICY IF EXISTS "admin_saved_reports_delete" ON public.admin_saved_reports;
CREATE POLICY "admin_saved_reports_delete" ON public.admin_saved_reports
  FOR DELETE TO authenticated
  USING (is_staff_or_admin() AND created_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS "admin_plans_staff_all" ON public.admin_plans;
CREATE POLICY "admin_plans_staff_all" ON public.admin_plans
  FOR ALL TO authenticated USING (is_staff_or_admin()) WITH CHECK (is_staff_or_admin());

DROP POLICY IF EXISTS "admin_plan_tasks_staff_all" ON public.admin_plan_tasks;
CREATE POLICY "admin_plan_tasks_staff_all" ON public.admin_plan_tasks
  FOR ALL TO authenticated USING (is_staff_or_admin()) WITH CHECK (is_staff_or_admin());

DROP POLICY IF EXISTS "admin_knowledge_articles_staff_all" ON public.admin_knowledge_articles;
CREATE POLICY "admin_knowledge_articles_staff_all" ON public.admin_knowledge_articles
  FOR ALL TO authenticated USING (is_staff_or_admin()) WITH CHECK (is_staff_or_admin());

DROP POLICY IF EXISTS "admin_prospects_staff_all" ON public.admin_prospects;
CREATE POLICY "admin_prospects_staff_all" ON public.admin_prospects
  FOR ALL TO authenticated USING (is_staff_or_admin()) WITH CHECK (is_staff_or_admin());

DROP POLICY IF EXISTS "admin_documents_staff_all" ON public.admin_documents;
CREATE POLICY "admin_documents_staff_all" ON public.admin_documents
  FOR ALL TO authenticated USING (is_staff_or_admin()) WITH CHECK (is_staff_or_admin());

GRANT SELECT, INSERT, DELETE ON public.admin_saved_reports TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_plans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_plan_tasks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_knowledge_articles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_prospects TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_documents TO authenticated;
