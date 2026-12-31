-- Role scopes: installers and production managers stop seeing everything, and
-- money tables become owner/admin-only for writes.
--
-- Before: is_staff_or_admin() = can_access_admin_console() = every admin
-- console role, including production_manager and installer. Nearly every staff
-- RLS policy uses it, so an installer could read all users, orders, payments
-- and messages over REST with their own token.
--
-- After (mirrors lib/rbac/roles.ts):
--   is_staff_or_admin()        OFFICE_STAFF_ROLES: super_admin, admin, employee,
--                              staff, customer_support. Every existing
--                              "staff_*" policy now means office staff.
--   is_production_staff()      PRODUCTION_ROLES: super_admin, admin, employee,
--                              staff, production_manager, installer.
--   is_admin()                 FINANCE_ROLES / ACCOUNT_ADMIN_ROLES (unchanged).
--   can_access_admin_console() unchanged: who may open /admin at all.
--
-- Production managers and installers keep what the admin console does with
-- their own token (lib/admin/admin-api.ts): read production jobs (installers:
-- only jobs assigned to them), the orders / items / shipments / artwork /
-- proofs behind those jobs, staff names for assignment, update a job's status
-- and the order's production_status, and write their own activity_logs rows.
-- Everything else production does goes through service-role API routes
-- (/api/admin/production, /api/admin/production-schedule/*, /api/admin/shipping)
-- that check PRODUCTION_ROLES themselves.
--
-- Live data when written: 1 super_admin, 1 designer, ~400 customers, no
-- employee/staff/production_manager/installer/customer_support accounts, so
-- no current user loses access.

begin;

-- ---------------------------------------------------------------------------
-- 1. Role predicates
-- ---------------------------------------------------------------------------

create or replace function public.is_staff_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select app_has_any_role(array['super_admin', 'admin', 'employee', 'staff', 'customer_support']);
$$;

create or replace function public.is_production_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select app_has_any_role(array['super_admin', 'admin', 'employee', 'staff', 'production_manager', 'installer']);
$$;

-- A production job the caller may work on: every job for production managers
-- (and office staff), only their own assignments for installers.
create or replace function public.can_work_production_job(p_assigned_staff_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select app_has_any_role(array['super_admin', 'admin', 'employee', 'staff', 'production_manager'])
      or (p_assigned_staff_id = auth.uid() and app_has_role('installer'));
$$;

-- An order the caller reaches through a production job they may work on.
create or replace function public.production_order_visible(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_order_id is not null
     and is_production_staff()
     and exists (
       select 1
       from production_jobs j
       where j.order_id = p_order_id
         and can_work_production_job(j.assigned_staff_id)
     );
$$;

revoke all on function public.is_production_staff() from public, anon;
revoke all on function public.can_work_production_job(uuid) from public, anon;
revoke all on function public.production_order_visible(uuid) from public, anon;
grant execute on function public.is_production_staff() to authenticated, service_role;
grant execute on function public.can_work_production_job(uuid) to authenticated, service_role;
grant execute on function public.production_order_visible(uuid) to authenticated, service_role;

-- Permission keys (lib/rbac/permissions.ts). Production managers lose
-- pipeline.view_all (the pipeline holds customer contacts and deal values) and
-- the customer / quote keys; they keep order, project, file and activity keys.
create or replace function public.app_user_has_permission(permission_key text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select app_has_any_role(array['super_admin', 'admin'])
    or (
      permission_key = any(array[
        'profile.view',
        'profile.edit',
        'messages.view',
        'messages.send',
        'notifications.view',
        'files.view'
      ])
      and app_has_any_role(array[
        'customer',
        'vendor',
        'designer',
        'referral',
        'reseller',
        'employee',
        'staff',
        'production_manager',
        'installer',
        'customer_support'
      ])
    )
    or (
      permission_key = any(array[
        'customers.view_assigned',
        'customers.edit',
        'orders.view_assigned',
        'orders.edit',
        'projects.view_assigned',
        'projects.edit',
        'quotes.view',
        'quotes.edit',
        'files.upload',
        'activity.view'
      ])
      and app_has_any_role(array[
        'employee',
        'staff',
        'customer_support'
      ])
    )
    or (
      permission_key = any(array[
        'orders.view_assigned',
        'orders.edit',
        'projects.view_assigned',
        'projects.edit',
        'projects.create',
        'files.upload',
        'activity.view'
      ])
      and app_has_role('production_manager')
    )
    or (
      permission_key = any(array[
        'orders.view_assigned',
        'projects.view_assigned',
        'projects.edit',
        'files.upload'
      ])
      and app_has_role('installer')
    )
    or (
      permission_key = any(array[
        'orders.view_assigned',
        'orders.create',
        'projects.view_assigned',
        'projects.create',
        'quotes.create',
        'invoices.view',
        'files.upload'
      ])
      and app_has_role('customer')
    )
    or (
      permission_key = any(array[
        'vendors.view_own',
        'vendors.edit_own',
        'orders.view_assigned',
        'projects.view_assigned',
        'quotes.view',
        'files.upload'
      ])
      and app_has_role('vendor')
    )
    or (
      permission_key = any(array[
        'designers.view_assigned',
        'customers.view_assigned',
        'orders.view_assigned',
        'projects.view_assigned',
        'projects.edit',
        'files.upload'
      ])
      and app_has_role('designer')
    )
    or (
      permission_key = any(array[
        'referrals.view_own',
        'customers.view_assigned'
      ])
      and app_has_role('referral')
    )
    or (
      permission_key = any(array[
        'resellers.view_own',
        'customers.view_assigned',
        'customers.create',
        'orders.view_assigned',
        'projects.view_assigned',
        'reports.view'
      ])
      and app_has_role('reseller')
    )
    or (
      permission_key = any(array['pipeline.view_all', 'pipeline.edit'])
      and app_has_any_role(array['employee', 'staff'])
    )
    or (
      permission_key = any(array['pipeline.view_assigned', 'pipeline.edit'])
      and app_has_role('customer_support')
    );
$$;

-- ---------------------------------------------------------------------------
-- 2. Money tables: office staff read, owners/admins write
-- ---------------------------------------------------------------------------
-- Refunds, charges, payment links, invoices, coupons and pricing rules go
-- through FINANCE_ROLES API routes (service role). No client code writes these
-- tables with a user token, so direct writes are admin-only.

drop policy if exists staff_manage_payments on public.payments;
drop policy if exists office_read_payments on public.payments;
drop policy if exists finance_manage_payments on public.payments;
create policy office_read_payments on public.payments
  for select to authenticated using (is_staff_or_admin());
create policy finance_manage_payments on public.payments
  for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists staff_manage_refunds on public.refunds;
drop policy if exists office_read_refunds on public.refunds;
drop policy if exists finance_manage_refunds on public.refunds;
create policy office_read_refunds on public.refunds
  for select to authenticated using (is_staff_or_admin());
create policy finance_manage_refunds on public.refunds
  for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists staff_manage_credits on public.store_credits;
drop policy if exists office_read_credits on public.store_credits;
drop policy if exists finance_manage_credits on public.store_credits;
create policy office_read_credits on public.store_credits
  for select to authenticated using (is_staff_or_admin());
create policy finance_manage_credits on public.store_credits
  for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists staff_manage_coupons on public.coupons;
drop policy if exists office_read_coupons on public.coupons;
drop policy if exists finance_manage_coupons on public.coupons;
create policy office_read_coupons on public.coupons
  for select to authenticated using (is_staff_or_admin());
create policy finance_manage_coupons on public.coupons
  for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists staff_manage_pricing on public.pricing_rules;
drop policy if exists office_read_pricing on public.pricing_rules;
drop policy if exists finance_manage_pricing on public.pricing_rules;
create policy office_read_pricing on public.pricing_rules
  for select to authenticated using (is_staff_or_admin());
create policy finance_manage_pricing on public.pricing_rules
  for all to authenticated using (is_admin()) with check (is_admin());

-- ---------------------------------------------------------------------------
-- 3. Production: narrowly scoped access for production managers / installers
-- ---------------------------------------------------------------------------

drop policy if exists production_select_jobs on public.production_jobs;
create policy production_select_jobs on public.production_jobs
  for select to authenticated
  using (is_production_staff() and can_work_production_job(assigned_staff_id));

drop policy if exists production_update_jobs on public.production_jobs;
create policy production_update_jobs on public.production_jobs
  for update to authenticated
  using (is_production_staff() and can_work_production_job(assigned_staff_id))
  with check (is_production_staff() and can_work_production_job(assigned_staff_id));

drop policy if exists production_select_orders on public.orders;
create policy production_select_orders on public.orders
  for select to authenticated
  using (production_order_visible(id));

-- Moving a job also moves orders.production_status (updateProductionJobStatus).
-- The trigger below keeps every other column out of reach for production-only
-- roles.
drop policy if exists production_update_orders on public.orders;
create policy production_update_orders on public.orders
  for update to authenticated
  using (production_order_visible(id))
  with check (production_order_visible(id));

create or replace function public.orders_guard_production_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if is_staff_or_admin() then
    return new;
  end if;
  if (to_jsonb(new) - array['production_status', 'updated_at'])
     is distinct from (to_jsonb(old) - array['production_status', 'updated_at']) then
    raise exception 'Production staff can only change an order''s production status' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_guard_production_update on public.orders;
create trigger orders_guard_production_update
  before update on public.orders
  for each row execute function public.orders_guard_production_update();

drop policy if exists production_select_order_items on public.order_items;
create policy production_select_order_items on public.order_items
  for select to authenticated
  using (production_order_visible(order_id));

drop policy if exists production_select_shipments on public.shipments;
create policy production_select_shipments on public.shipments
  for select to authenticated
  using (production_order_visible(order_id));

drop policy if exists production_select_artwork on public.artwork_files;
create policy production_select_artwork on public.artwork_files
  for select to authenticated
  using (production_order_visible(order_id));

drop policy if exists production_select_proofs on public.proofs;
create policy production_select_proofs on public.proofs
  for select to authenticated
  using (exists (
    select 1 from public.order_items oi
    where oi.id = proofs.order_item_id
      and production_order_visible(oi.order_id)
  ));

-- Staff names and emails (job assignment, "who did this"), never customers.
drop policy if exists production_select_staff_users on public.users;
create policy production_select_staff_users on public.users
  for select to authenticated
  using (
    is_production_staff()
    and deleted_at is null
    and role::text = any(array['super_admin', 'admin', 'employee', 'staff', 'production_manager', 'installer', 'customer_support', 'designer'])
  );

-- Their own audit rows (logActivity after a status change).
drop policy if exists production_insert_activity_logs on public.activity_logs;
create policy production_insert_activity_logs on public.activity_logs
  for insert to authenticated
  with check (is_production_staff() and actor_id = auth.uid());

commit;
