-- Geocode cache for the admin map view (CollectionView "map").
-- /api/admin/geocode looks addresses up on OpenStreetMap Nominatim (at most one
-- request a second) and keeps every answer here, keyed by a normalised address
-- (lower case, no punctuation or accents, single spaces). found = false records
-- an address Nominatim couldn't place, so it isn't asked again.
-- The route also works without this table (it falls back to an in-memory cache).

create table if not exists public.geocode_cache (
  address_key text primary key check (char_length(address_key) between 1 and 300),
  address text check (char_length(address) <= 300),
  lat double precision check (lat is null or lat between -90 and 90),
  lng double precision check (lng is null or lng between -180 and 180),
  found boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table public.geocode_cache is 'Address -> lat/lng answers from OpenStreetMap Nominatim for the admin map view (see app/api/admin/geocode).';

alter table public.geocode_cache enable row level security;

-- Staff only. (The route itself uses the service role after checking the caller is staff.)
drop policy if exists "geocode_cache staff read" on public.geocode_cache;
create policy "geocode_cache staff read" on public.geocode_cache
  for select using (is_staff_or_admin());

drop policy if exists "geocode_cache staff insert" on public.geocode_cache;
create policy "geocode_cache staff insert" on public.geocode_cache
  for insert with check (is_staff_or_admin());

drop policy if exists "geocode_cache staff update" on public.geocode_cache;
create policy "geocode_cache staff update" on public.geocode_cache
  for update using (is_staff_or_admin()) with check (is_staff_or_admin());

drop policy if exists "geocode_cache staff delete" on public.geocode_cache;
create policy "geocode_cache staff delete" on public.geocode_cache
  for delete using (is_staff_or_admin());

revoke all on public.geocode_cache from anon;
