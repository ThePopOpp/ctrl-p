-- Design library: client brand kits, AI design styles, and the brand + style
-- shown on each product's catalog photo ("showcase").
--
--   brand_kits:        real client brands (logo, palette, fonts, contact) used for
--                      sample artwork on product photos and as designer examples.
--   design_styles:     named AI styles ("Luxury Estate", "Gym Forge"…) with a prompt
--                      recipe, offered in the designer's Styles tool and /templates.
--   product_showcase:  which brand + style + headline a product's photo shows.
-- Seeded by scripts/seed-design-library.mjs from data/brand-kits.json and
-- data/design-styles.json; edited in Admin > Brand kits / Design styles.

CREATE TABLE IF NOT EXISTS brand_kits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  tagline text,
  industry text,
  description text,
  palette jsonb NOT NULL DEFAULT '{}'::jsonb,
  fonts jsonb NOT NULL DEFAULT '{}'::jsonb,
  phone text,
  website text,
  address text,
  logo_url text,
  logo_dark_url text,
  -- 'lime' for brands sharing a near-identical lime accent: never shown side by side.
  accent_family text,
  styles text[] NOT NULL DEFAULT '{}',
  kinds text[] NOT NULL DEFAULT '{}',
  samples jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS design_styles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  look text,
  uses text,
  -- Product kinds from productKind() in lib/ai/design-prompts.ts (sign, banner, card…).
  kinds text[] NOT NULL DEFAULT '{}',
  palette text,
  type_direction text,
  prompt_recipe text NOT NULL,
  fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- true: works without a business (wall art, scenery); no brand on showcase photos.
  artwork_only boolean NOT NULL DEFAULT false,
  preview_url text,
  sort integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_showcase (
  product_id uuid PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  brand_kit_id uuid REFERENCES brand_kits(id) ON DELETE SET NULL,
  style_id uuid REFERENCES design_styles(id) ON DELETE SET NULL,
  headline text,
  subline text,
  -- 'planner' rows may be re-planned; 'staff' rows were edited in admin and are kept.
  source text NOT NULL DEFAULT 'planner' CHECK (source IN ('planner', 'staff')),
  image_url text,
  generated_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_product_showcase_brand ON product_showcase(brand_kit_id);

ALTER TABLE brand_kits ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_styles ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_showcase ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "brand_kits public read" ON brand_kits;
CREATE POLICY "brand_kits public read" ON brand_kits FOR SELECT USING (active OR is_staff_or_admin());
DROP POLICY IF EXISTS "brand_kits staff write" ON brand_kits;
CREATE POLICY "brand_kits staff write" ON brand_kits FOR ALL USING (is_staff_or_admin()) WITH CHECK (is_staff_or_admin());

DROP POLICY IF EXISTS "design_styles public read" ON design_styles;
CREATE POLICY "design_styles public read" ON design_styles FOR SELECT USING (active OR is_staff_or_admin());
DROP POLICY IF EXISTS "design_styles staff write" ON design_styles;
CREATE POLICY "design_styles staff write" ON design_styles FOR ALL USING (is_staff_or_admin()) WITH CHECK (is_staff_or_admin());

DROP POLICY IF EXISTS "product_showcase staff" ON product_showcase;
CREATE POLICY "product_showcase staff" ON product_showcase FOR ALL USING (is_staff_or_admin()) WITH CHECK (is_staff_or_admin());

-- Public images: brand logos and style preview tiles.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('templates', 'templates', true, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
ON CONFLICT (id) DO NOTHING;
