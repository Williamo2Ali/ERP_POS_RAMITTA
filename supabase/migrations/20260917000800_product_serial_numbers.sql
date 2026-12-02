-- 20260917000800_product_serial_numbers.sql
-- المرحلة 09: الأرقام التسلسلية (الأساس).
-- 1) أعلام التسلسل في products
-- 2) جدول product_serial_numbers + فهارس + فريد (business_id, serial_no)
-- 3) RLS (قراءة للأعضاء، كتابة للمدير)
-- 4) مزامنة: triggers + pull_catalog_snapshot
-- إعادة التشغيل آمنة.

-- ------------------------------------------------------------
-- 1) أعلام التسلسل
-- ------------------------------------------------------------
alter table public.products
  add column if not exists has_serial_number boolean not null default false,
  add column if not exists require_serial_in boolean not null default false,
  add column if not exists require_serial_out boolean not null default false;

-- ------------------------------------------------------------
-- 2) product_serial_numbers
-- ------------------------------------------------------------
create table if not exists public.product_serial_numbers (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references public.businesses (id) on delete cascade,
  product_id      uuid not null references public.products (id) on delete cascade,
  serial_no       text not null,
  status          text not null default 'in_stock'
                  check (status in ('in_stock', 'sold')),
  sold_invoice_id uuid,                    -- يُربط لاحقاً في المرحلة 10
  created_at      timestamptz not null default now()
);

create index if not exists product_serial_numbers_product_idx
  on public.product_serial_numbers (product_id, serial_no);

-- منع تكرار نفس الرقم داخل النشاط (حتى بعد البيع يبقى الرقم محجوزاً)
create unique index if not exists product_serial_numbers_business_serial_uidx
  on public.product_serial_numbers (business_id, serial_no);

-- ------------------------------------------------------------
-- 3) RLS
-- ------------------------------------------------------------
alter table public.product_serial_numbers enable row level security;

drop policy if exists "business_members_select_product_serial_numbers" on public.product_serial_numbers;
create policy "business_members_select_product_serial_numbers"
  on public.product_serial_numbers for select
  using (business_id = public.get_my_business_id());

drop policy if exists "managers_insert_product_serial_numbers" on public.product_serial_numbers;
create policy "managers_insert_product_serial_numbers"
  on public.product_serial_numbers for insert
  with check (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_update_product_serial_numbers" on public.product_serial_numbers;
create policy "managers_update_product_serial_numbers"
  on public.product_serial_numbers for update
  using (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_delete_product_serial_numbers" on public.product_serial_numbers;
create policy "managers_delete_product_serial_numbers"
  on public.product_serial_numbers for delete
  using (business_id = public.get_my_business_id() and public.is_admin());

-- ------------------------------------------------------------
-- 4) المزامنة — triggers + snapshot
-- ------------------------------------------------------------
drop trigger if exists sync_product_serial_numbers_ai on public.product_serial_numbers;
drop trigger if exists sync_product_serial_numbers_au on public.product_serial_numbers;
drop trigger if exists sync_product_serial_numbers_ad on public.product_serial_numbers;

create trigger sync_product_serial_numbers_ai after insert on public.product_serial_numbers
  for each row execute function public.log_sync_change();
create trigger sync_product_serial_numbers_au after update on public.product_serial_numbers
  for each row execute function public.log_sync_change();
create trigger sync_product_serial_numbers_ad after delete on public.product_serial_numbers
  for each row execute function public.log_sync_change();

create or replace function public.pull_catalog_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  return jsonb_build_object(
    'products',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.products t where t.business_id = v_biz), '[]'::jsonb),
    'product_units',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.product_units t where t.business_id = v_biz), '[]'::jsonb),
    'product_prices',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.product_prices t where t.business_id = v_biz), '[]'::jsonb),
    'product_serial_numbers',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.product_serial_numbers t where t.business_id = v_biz), '[]'::jsonb),
    'units',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.units t where t.business_id = v_biz), '[]'::jsonb),
    'categories',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.categories t where t.business_id = v_biz), '[]'::jsonb),
    'warehouses',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.warehouses t where t.business_id = v_biz), '[]'::jsonb),
    'contacts',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.contacts t where t.business_id = v_biz), '[]'::jsonb),
    'inventory',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.inventory t where t.business_id = v_biz), '[]'::jsonb),
    'pos_stations',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.pos_stations t where t.business_id = v_biz), '[]'::jsonb),
    'cursor',
      coalesce((select max(c.id) from public.sync_changelog c where c.business_id = v_biz), 0)
  );
end;
$$;

grant execute on function public.pull_catalog_snapshot() to authenticated, service_role;