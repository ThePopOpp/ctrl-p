-- Admin -> Settings -> Integrations: service credentials and OAuth
-- connections edited in the dashboard instead of only in Coolify.
--
-- Values are encrypted by the app (AES-256-GCM with INTEGRATIONS_ENCRYPTION_KEY,
-- lib/integrations/crypto.ts) before they reach the database. The server reads
-- and writes both tables with the service role only, after checking the
-- caller is an active super_admin or admin (app/api/admin/integrations/*).
-- Browsers can at most read the non-secret columns, and only admins can.
-- Every change is written to activity_logs (Settings -> Audit log) by the app.
--
-- Mirrors Redial's platform_secrets table.

-- ---------------------------------------------------------------------------
-- integration_settings: one row per Coolify variable name.
-- ---------------------------------------------------------------------------
create table if not exists public.integration_settings (
  key text primary key check (key ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  ciphertext text not null check (char_length(ciphertext) <= 8192),
  -- "••••8pLu" for secrets, the value itself for non-secret IDs.
  hint text check (char_length(hint) <= 200),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists integration_settings_updated_by_idx on public.integration_settings (updated_by);

comment on table public.integration_settings is
  'Integration keys saved in Admin -> Settings -> Integrations (encrypted by the app). A value here replaces the Coolify env var with the same name.';

alter table public.integration_settings enable row level security;
revoke all on public.integration_settings from anon, authenticated;
-- The ciphertext column is never readable through the API.
grant select (key, hint, updated_by, updated_at) on public.integration_settings to authenticated;

drop policy if exists "integration_settings_admin_read" on public.integration_settings;
create policy "integration_settings_admin_read" on public.integration_settings
  for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- integration_connections: the business's connected Google / Microsoft
-- account (one per provider). Tokens are encrypted by the app.
-- ---------------------------------------------------------------------------
create table if not exists public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  provider text not null unique check (provider in ('google', 'microsoft')),
  account_email text check (char_length(account_email) <= 320),
  account_id text check (char_length(account_id) <= 200),
  scopes text[] not null default '{}',
  access_token text check (char_length(access_token) <= 16384),
  refresh_token text check (char_length(refresh_token) <= 16384),
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'error')),
  last_error text check (char_length(last_error) <= 500),
  connected_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists integration_connections_connected_by_idx on public.integration_connections (connected_by);

comment on table public.integration_connections is
  'OAuth connections made in Admin -> Settings -> Integrations (Connect Google / Microsoft). Tokens encrypted by the app.';

drop trigger if exists integration_connections_updated_at on public.integration_connections;
create trigger integration_connections_updated_at
  before update on public.integration_connections
  for each row execute function update_updated_at();

alter table public.integration_connections enable row level security;
revoke all on public.integration_connections from anon, authenticated;
-- Tokens are never readable through the API.
grant select (id, provider, account_email, account_id, scopes, expires_at, status, last_error, connected_by, created_at, updated_at)
  on public.integration_connections to authenticated;

drop policy if exists "integration_connections_admin_read" on public.integration_connections;
create policy "integration_connections_admin_read" on public.integration_connections
  for select to authenticated using ((select public.is_admin()));
