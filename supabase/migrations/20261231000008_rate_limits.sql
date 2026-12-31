-- Shared rate limits for the public forms (2026-12-31 audit). NOT applied automatically: review, then run.
--
-- lib/security/public-rate-limit.ts used to count hits in memory, per server
-- process, so a restart or a second instance reset every limit. The counts now
-- live here, one row per (key, fixed window). The key is "<route>:<HMAC of the
-- caller's address>"; raw IP addresses are never stored.
--
-- Only the service role can touch the table (RLS on, no policies, grants
-- revoked) or call hit_rate_limit(). Until this migration is applied the routes
-- fall back to the in-memory limiter, so nothing breaks in between.

create table if not exists public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

create index if not exists rate_limits_window_start_idx on public.rate_limits (window_start);

alter table public.rate_limits enable row level security;
revoke all on table public.rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.rate_limits to service_role;

comment on table public.rate_limits is
  'Fixed-window hit counts for the public forms (lib/security/public-rate-limit.ts). Service role only; keys hold a hashed address, never the raw IP.';

-- Counts one hit and says whether it is allowed (true) or over the limit (false).
-- Atomic: concurrent hits on the same key serialize on the row's upsert.
create or replace function public.hit_rate_limit(p_key text, p_window_seconds integer, p_max integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_count integer;
begin
  if p_key is null or length(p_key) = 0 or length(p_key) > 200 then
    raise exception 'hit_rate_limit: invalid key';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'hit_rate_limit: window must be 1..86400 seconds';
  end if;
  if p_max is null or p_max < 1 then
    raise exception 'hit_rate_limit: max must be at least 1';
  end if;

  -- Windows are aligned to the epoch, so every instance agrees on the boundary.
  v_window := to_timestamp(floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds);

  insert into public.rate_limits as r (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start)
    -- Capped so a caller hammering a blocked route can't grow the number forever.
    do update set count = least(r.count + 1, p_max + 1)
  returning r.count into v_count;

  -- Housekeeping: now and then, drop windows older than a day (the longest window).
  if random() < 0.02 then
    delete from public.rate_limits where window_start < clock_timestamp() - interval '1 day';
  end if;

  return v_count <= p_max;
end;
$$;

revoke all on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;

comment on function public.hit_rate_limit(text, integer, integer) is
  'Counts one hit for p_key in the current p_window_seconds window; true while the count is <= p_max. Service role only.';

-- Full cleanup, for a cron job or by hand (the function above also trims now and then).
create or replace function public.cleanup_rate_limits()
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.rate_limits where window_start < clock_timestamp() - interval '1 day' returning 1
  )
  select count(*)::integer from gone;
$$;

revoke all on function public.cleanup_rate_limits() from public, anon, authenticated;
grant execute on function public.cleanup_rate_limits() to service_role;
