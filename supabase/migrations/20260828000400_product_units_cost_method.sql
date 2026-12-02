-- ============================================================
-- 004_product_units_cost_method.sql
-- وحدات قياس هرمية لكل منتج + باركود لكل وحدة + طريقة تكلفة
-- (FIFO / Weighted Average) — إعادة التشغيل آمنة
-- ============================================================

-- ------------------------------------------------------------
-- enum: cost_method
-- ------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'cost_method') then
    create type public.cost_method as enum ('fifo', 'average');
  end if;
end $$;

-- ------------------------------------------------------------
-- products: عمود cost_method (افتراضي FIFO)
-- ------------------------------------------------------------
alter table public.products add column if not exists cost_method public.cost_method not null default 'fifo';

-- ------------------------------------------------------------
-- product_units: وحدات قياس هرمية لكل منتج
-- factor = عدد وحدات الأساس في هذه الوحدة (مثال: كرتونة = 12*باكيت)
-- ------------------------------------------------------------
create table if not exists public.product_units (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  product_id  uuid not null references public.products (id) on delete cascade,
  unit_id     uuid not null references public.units (id) on delete cascade,
  is_base     boolean not null default false,
  factor      numeric(15, 6) not null default 1,
  barcode     text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (product_id, unit_id)
);

create index if not exists product_units_business_idx on public.product_units (business_id);
create index if not exists product_units_barcode_idx on public.product_units (barcode) where barcode is not null;

-- وحدة أساس واحدة فقط لكل منتج
create unique index if not exists product_units_one_base_uq
  on public.product_units (product_id) where is_base;

-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------
alter table public.product_units enable row level security;

drop policy if exists "business_members_select_product_units" on public.product_units;
create policy "business_members_select_product_units"
  on public.product_units for select
  using (business_id = public.get_my_business_id());

drop policy if exists "managers_insert_product_units" on public.product_units;
create policy "managers_insert_product_units"
  on public.product_units for insert
  with check (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_update_product_units" on public.product_units;
create policy "managers_update_product_units"
  on public.product_units for update
  using (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_delete_product_units" on public.product_units;
create policy "managers_delete_product_units"
  on public.product_units for delete
  using (business_id = public.get_my_business_id() and public.is_admin());

-- ------------------------------------------------------------
-- تهيئة: صف أساس (factor=1) لكل منتج قائم له وحدة
-- ------------------------------------------------------------
insert into public.product_units (business_id, product_id, unit_id, is_base, factor)
select p.business_id, p.id, p.unit_id, true, 1
from public.products p
where p.unit_id is not null
  and not exists (select 1 from public.product_units pu where pu.product_id = p.id);