-- Products overhaul: vendor cost matrix (4over), markup-driven retail pricing,
-- scheduled sales, soft delete, designer/mockup fields, and AI mockups.
-- Additive only: no existing column changes meaning.

-- ─── products: pricing, sale window, content, designer ───────────────────────
alter table products
  add column if not exists markup_pct numeric(7,2) not null default 75,
  add column if not exists rounding_rule text not null default 'charm_99'
    check (rounding_rule in ('none','nearest_dollar','nearest_five','charm_99','charm_95','round_up_dollar')),
  add column if not exists pricing_method text not null default 'flat'
    check (pricing_method in ('flat','sq_in','fixed','run_size')),
  add column if not exists vendor_sku text,
  add column if not exists vendor_product_url text,
  add column if not exists sale_pct numeric(5,2) check (sale_pct is null or (sale_pct > 0 and sale_pct < 100)),
  add column if not exists sale_starts_at timestamptz,
  add column if not exists sale_ends_at timestamptz,
  add column if not exists features jsonb not null default '[]'::jsonb,
  add column if not exists mockup_base_image_url text,
  add column if not exists designer_key text,
  add column if not exists deleted_at timestamptz;

create index if not exists idx_products_status on products(status) where deleted_at is null;
create index if not exists idx_products_vendor_sku on products(vendor_sku);

-- ─── product_vendor_prices: one row per vendor price line ───────────────────
-- Wholesale cost. Never readable by the public: the shop gets a retail matrix
-- computed server-side (lib/pricing/product-price.ts).
create table if not exists product_vendor_prices (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  vendor text not null default '4over',
  vendor_sku text,
  vendor_variant_id text,
  vendor_product_name text,
  stock text,
  colorspec text,
  other_specs text,
  pricing_method text not null check (pricing_method in ('sq_in','fixed','run_size')),
  fixed_size_label text,
  width_min numeric(8,2),
  width_max numeric(8,2),
  height_min numeric(8,2),
  height_max numeric(8,2),
  size_step numeric(6,2),
  qty_from integer,
  qty_to integer,
  rate_sq_in numeric(12,6),
  price_each numeric(12,4),
  run_qty integer,
  run_total numeric(12,2),
  max_qty integer,
  oversize_above numeric(8,2),
  turnaround jsonb not null default '[]'::jsonb,
  addons jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  imported_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists idx_pvp_product on product_vendor_prices(product_id);

alter table product_vendor_prices enable row level security;
drop policy if exists "pvp staff read" on product_vendor_prices;
create policy "pvp staff read" on product_vendor_prices for select using (is_staff_or_admin());

-- ─── product_price_history ──────────────────────────────────────────────────
create table if not exists product_price_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  source text not null check (source in ('import','manual','ai_import','bulk')),
  old_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null default '{}'::jsonb,
  note text,
  changed_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_pph_product on product_price_history(product_id, created_at desc);

alter table product_price_history enable row level security;
drop policy if exists "pph staff read" on product_price_history;
create policy "pph staff read" on product_price_history for select using (is_staff_or_admin());

-- ─── ai_mockups: Gemini renders of a customer's design on a product ─────────
create table if not exists ai_mockups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  product_id uuid references products(id) on delete set null,
  design_draft_id uuid references design_drafts(id) on delete set null,
  kind text not null default 'customer_mockup' check (kind in ('customer_mockup','product_photo')),
  scene text,
  prompt text,
  model text,
  status text not null default 'pending' check (status in ('pending','succeeded','failed')),
  image_url text,
  storage_path text,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists idx_ai_mockups_user_day on ai_mockups(user_id, created_at desc);
create index if not exists idx_ai_mockups_draft on ai_mockups(design_draft_id);

alter table ai_mockups enable row level security;
drop policy if exists "ai_mockups own read" on ai_mockups;
create policy "ai_mockups own read" on ai_mockups for select using (user_id = auth.uid() or is_staff_or_admin());
