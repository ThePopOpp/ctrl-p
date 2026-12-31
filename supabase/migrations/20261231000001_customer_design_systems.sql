-- Customer design systems: brand kits customers import into the online designer
-- by pasting or uploading their existing design system (Figma variables,
-- Tokens Studio / W3C design tokens, shadcn / CSS variables, Tailwind config,
-- or an AI chat answer). Parsed in the browser by
-- lib/design/design-system-import.ts and validated again by
-- app/api/designer/design-systems before it's stored.
--
-- One row per saved design system, owned by the customer. At most one default
-- per customer (the designer offers it first).

CREATE TABLE IF NOT EXISTS customer_design_systems (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  -- dtcg | tokens-studio | figma | style-dictionary | json | shadcn | css | tailwind | markdown | text
  source text NOT NULL DEFAULT 'text' CHECK (length(source) <= 40),
  -- [{ "name": "primary", "value": "#1e40af", "role": "primary" }, ...] (max 24)
  colors jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(colors) = 'array' AND jsonb_array_length(colors) <= 24),
  -- { "heading": "Playfair Display", "body": "Inter", "mono": "JetBrains Mono" }
  fonts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(fonts) = 'object'),
  -- Corner radius in px.
  radius numeric CHECK (radius IS NULL OR (radius >= 0 AND radius < 500)),
  -- https URL or a small data:image URL.
  logo_url text CHECK (logo_url IS NULL OR length(logo_url) <= 400000),
  warnings jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(warnings) = 'array'),
  -- The pasted text (trimmed), so it can be re-imported when the parser improves.
  source_text text CHECK (source_text IS NULL OR length(source_text) <= 200000),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_design_systems_user
  ON customer_design_systems (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_design_systems_one_default
  ON customer_design_systems (user_id) WHERE is_default;

DROP TRIGGER IF EXISTS customer_design_systems_updated_at ON customer_design_systems;
CREATE TRIGGER customer_design_systems_updated_at
  BEFORE UPDATE ON customer_design_systems FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE customer_design_systems ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "customer_design_systems: owner reads" ON customer_design_systems;
CREATE POLICY "customer_design_systems: owner reads"
  ON customer_design_systems FOR SELECT
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "customer_design_systems: owner inserts" ON customer_design_systems;
CREATE POLICY "customer_design_systems: owner inserts"
  ON customer_design_systems FOR INSERT
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "customer_design_systems: owner updates" ON customer_design_systems;
CREATE POLICY "customer_design_systems: owner updates"
  ON customer_design_systems FOR UPDATE
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "customer_design_systems: owner deletes" ON customer_design_systems;
CREATE POLICY "customer_design_systems: owner deletes"
  ON customer_design_systems FOR DELETE
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "customer_design_systems: staff read" ON customer_design_systems;
CREATE POLICY "customer_design_systems: staff read"
  ON customer_design_systems FOR SELECT
  USING (is_staff_or_admin());
