-- Admin -> Settings -> Organization: the business's own details, used by
-- the {{org_*}} email placeholders (lib/org/settings.ts), marketing email
-- footers (CAN-SPAM postal address), and the time zone that decides what
-- "today" means on the dashboard, analytics and reports.
--
-- One row (id = 1). The app reads and writes it with the service role only,
-- after checking the caller's role (app/api/admin/settings/organization):
--   read:  any admin console role (can_access_admin_console())
--   write: owners and admins (ACCOUNT_ADMIN_ROLES), through the API only.
-- Browsers may read it with their own token if they're admin console staff;
-- nobody can write it over REST. Every change is written to activity_logs
-- (Settings -> Audit log) by the app.
--
-- Until this is applied the app shows and uses the defaults (name Ctrl+P,
-- https://controlp.io, America/Phoenix, 8.6% sales tax) and saving is off.
-- Only adds things. Safe to re-run.

create table if not exists public.organization_settings (
  id smallint primary key default 1 check (id = 1),
  name text not null default 'Ctrl+P' check (char_length(name) between 1 and 120),
  legal_name text not null default '' check (char_length(legal_name) <= 160),
  contact_email text not null default '' check (char_length(contact_email) <= 320),
  support_email text not null default '' check (char_length(support_email) <= 320),
  phone text not null default '' check (char_length(phone) <= 40),
  mailing_address text not null default '' check (char_length(mailing_address) <= 500),
  pickup_address text not null default '' check (char_length(pickup_address) <= 500),
  website text not null default 'https://controlp.io' check (char_length(website) <= 500),
  -- IANA name, checked by the app with Intl (e.g. America/Phoenix).
  time_zone text not null default 'America/Phoenix' check (char_length(time_zone) between 1 and 64),
  logo_light_url text not null default '' check (char_length(logo_light_url) <= 1000),
  logo_dark_url text not null default '' check (char_length(logo_dark_url) <= 1000),
  business_hours text not null default '' check (char_length(business_hours) <= 500),
  -- {"facebook": "https://...", "instagram": "https://...", ...}
  social_links jsonb not null default '{}'::jsonb check (jsonb_typeof(social_links) = 'object'),
  -- Percent, e.g. 8.6 for Arizona (app/(site)/faq).
  sales_tax_rate numeric(6, 3) not null default 8.6 check (sales_tax_rate >= 0 and sales_tax_rate <= 25),
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists organization_settings_updated_by_idx on public.organization_settings (updated_by);

comment on table public.organization_settings is
  'Admin -> Settings -> Organization (one row, id = 1). Fills {{org_*}} email placeholders. Written only by the app with the service role.';

drop trigger if exists organization_settings_updated_at on public.organization_settings;
create trigger organization_settings_updated_at
  before update on public.organization_settings
  for each row execute function update_updated_at();

alter table public.organization_settings enable row level security;
revoke all on public.organization_settings from anon, authenticated;
grant select on public.organization_settings to authenticated;

drop policy if exists "organization_settings_staff_read" on public.organization_settings;
create policy "organization_settings_staff_read" on public.organization_settings
  for select to authenticated using ((select public.can_access_admin_console()));
-- No insert / update / delete policies: writes go through the API (service role).
