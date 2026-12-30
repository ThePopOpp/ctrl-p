-- B2Sign (Plan 1): custom-size products have a per-piece minimum ($8 for a
-- 13oz banner however small). lib/pricing/product-price.ts applies it as
-- max(rate × area, min_each) on sq_in lines; quantity tiers can carry
-- different minimums (adhesive vinyl: $6.99 for 1, $2.11 at 100+).
alter table public.product_vendor_prices
  add column if not exists min_each numeric(10, 4);

comment on column public.product_vendor_prices.min_each is
  'sq_in lines: wholesale minimum per piece (null = none). Retail = min_each × (1 + markup), rounded.';
