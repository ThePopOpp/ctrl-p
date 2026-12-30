-- Storefront placements reference products.
--
-- Product Cards are folded into the one `products` catalog. A placement now
-- points at exactly one of: a legacy product card (card_id) or a product
-- (product_id). Nothing is dropped; existing card placements keep working.
-- Idempotent: safe to run more than once.

-- ─── card_placements.product_id ─────────────────────────────────────────────
alter table card_placements
  add column if not exists product_id uuid references products(id) on delete cascade;

alter table card_placements alter column card_id drop not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'card_placements_one_target' and conrelid = 'card_placements'::regclass
  ) then
    alter table card_placements
      add constraint card_placements_one_target check (num_nonnulls(card_id, product_id) = 1);
  end if;
end $$;

create index if not exists idx_card_placements_product on card_placements (product_id) where product_id is not null;

-- Same "once per slot (per context)" rule the card indexes enforce.
create unique index if not exists idx_card_placements_unique_product_ctx
  on card_placements (product_id, slot_id, context_id)
  where product_id is not null and context_id is not null;
create unique index if not exists idx_card_placements_unique_product_global
  on card_placements (product_id, slot_id)
  where product_id is not null and context_id is null;

-- ─── Public read: live slot + a live target ────────────────────────────────
-- A security-definer check, so the policy doesn't depend on what an anonymous
-- session may read from products/product_cards. It returns only a boolean.
create or replace function placement_target_is_live(p_card_id uuid, p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_product_id is not null then exists (
      select 1 from products p
      where p.id = p_product_id and p.active and p.deleted_at is null
    )
    when p_card_id is not null then exists (
      select 1 from product_cards c where c.id = p_card_id and c.status = 'published'
    )
    else false
  end;
$$;

revoke all on function placement_target_is_live(uuid, uuid) from public;
grant execute on function placement_target_is_live(uuid, uuid) to anon, authenticated, service_role;

drop policy if exists "placements public read" on card_placements;
create policy "placements public read" on card_placements
  for select to anon, authenticated using (
    is_active
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at > now())
    and exists (
      select 1 from placement_slots s
      where s.id = card_placements.slot_id and s.is_active and s.audience = 'public'
    )
    and placement_target_is_live(card_placements.card_id, card_placements.product_id)
  );

comment on column card_placements.product_id is
  'The product this placement shows (products catalog). Exactly one of card_id / product_id is set.';
