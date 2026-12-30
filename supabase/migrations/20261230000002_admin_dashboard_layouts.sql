-- Customizable admin dashboard: one saved layout per user (sections, cards,
-- sizes). The app also keeps a copy in the browser, so the dashboard works
-- before this runs; /api/admin/dashboard-layout reports stored:false until then.

create table if not exists public.admin_dashboard_layouts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  layout jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.admin_dashboard_layouts enable row level security;

drop policy if exists "admin_dashboard_layouts_select_own" on public.admin_dashboard_layouts;
create policy "admin_dashboard_layouts_select_own" on public.admin_dashboard_layouts
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "admin_dashboard_layouts_insert_own" on public.admin_dashboard_layouts;
create policy "admin_dashboard_layouts_insert_own" on public.admin_dashboard_layouts
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "admin_dashboard_layouts_update_own" on public.admin_dashboard_layouts;
create policy "admin_dashboard_layouts_update_own" on public.admin_dashboard_layouts
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "admin_dashboard_layouts_delete_own" on public.admin_dashboard_layouts;
create policy "admin_dashboard_layouts_delete_own" on public.admin_dashboard_layouts
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.admin_dashboard_layouts to authenticated;
