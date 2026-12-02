-- ============================================================
-- 20260925000005_warehouse_branches_multi.sql
-- 1) جدول ربط متعدد: المستودع الواحد ينتمي لعدة فروع (حتى 3)
-- 2) حد الفروع لكل مستودع من الباقة
-- 3) set_warehouse_branches / get_warehouse_branches_limit
-- 4) إعادة بناء warehouses_all (عرض كل الفروع) + can_delete_branch / delete_branch
-- 5) تسجيل النشاط الجديد: المستودع الرئيسي 01 مربوطاً بفروع المتجر
-- يتطلّب: 20260925000004 (لعمود parent_warehouse_id)
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1) جدول الربط
--    business_id غير مخزّن (يُشتق من warehouses) حتى لا يتعارض
-- ------------------------------------------------------------
create table if not exists public.warehouse_branches (
  warehouse_id uuid not null references public.warehouses (id) on delete cascade,
  branch_id    uuid not null references public.warehousesbranches (id) on delete cascade,
  created_at   timestamptz not null default now(),
  constraint warehouse_branches_pkey primary key (warehouse_id, branch_id)
);

create index if not exists warehouse_branches_branch_idx
  on public.warehouse_branches (branch_id);

comment on table public.warehouse_branches is
  'ارتباط متعدد: المستودع الواحد قد ينتمي إلى عدة فروع';

-- ------------------------------------------------------------
-- 2) نسخ الارتباطات القائمة (العمود القديم يبقى متسقاً خلال الانتقال)
-- ------------------------------------------------------------
insert into public.warehouse_branches (warehouse_id, branch_id)
select w.id, w.branch_id
  from public.warehouses w
 where w.branch_id is not null
on conflict do nothing;

-- ------------------------------------------------------------
-- 3) حد الفروع لكل مستودع (افتراضي 3)
-- ------------------------------------------------------------
alter table public.subscription_plans
  add column if not exists max_branches_per_warehouse int not null default 3;

-- ------------------------------------------------------------
-- 4) قراءة الحد + عدد الحالي (للواجهة)
-- ------------------------------------------------------------
create or replace function public.get_warehouse_branches_limit(p_warehouse_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_max int;
  v_used int := 0;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  select coalesce(p.max_branches_per_warehouse, 3) into v_max
    from public.subscriptions s
    join public.subscription_plans p on p.code = s.plan::text
   where s.business_id = v_biz
   order by s.started_at desc
   limit 1;

  if p_warehouse_id is not null then
    select count(*) into v_used
      from public.warehouse_branches wb
      join public.warehouses w on w.id = wb.warehouse_id
     where wb.warehouse_id = p_warehouse_id and w.business_id = v_biz;
  end if;

  return jsonb_build_object(
    'max', coalesce(v_max, 3),
    'used', v_used,
    'allowed', coalesce(v_max, 3) >= v_used
  );
end;
$$;

grant execute on function public.get_warehouse_branches_limit(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- 5) استبدال مجموعة فروع المستودع (عملية واحدة)
-- ------------------------------------------------------------
create or replace function public.set_warehouse_branches(
  p_warehouse_id uuid,
  p_branch_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_ids uuid[];
  v_max int;
  v_bad int;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;
  if not public.is_admin() then
    raise exception 'صلاحية المدير مطلوبة لتعديل ارتباط الفروع';
  end if;

  if not exists (
    select 1 from public.warehouses w
     where w.id = p_warehouse_id and w.business_id = v_biz
  ) then
    raise exception 'المستودع غير موجود';
  end if;

  v_ids := coalesce(
    (select array_agg(distinct x)
       from unnest(coalesce(p_branch_ids, '{}'::uuid[])) x
      where x is not null),
    '{}'::uuid[]
  );

  select coalesce(p.max_branches_per_warehouse, 3) into v_max
    from public.subscriptions s
    join public.subscription_plans p on p.code = s.plan::text
   where s.business_id = v_biz
   order by s.started_at desc
   limit 1;
  v_max := coalesce(v_max, 3);

  if coalesce(array_length(v_ids, 1), 0) > v_max then
    raise exception 'لا يمكن ربط أكثر من % فروع بالمستودع الواحد (حد باقتك)', v_max;
  end if;

  select count(*) into v_bad
    from public.warehousesbranches b
   where b.id = any(v_ids)
     and (b.business_id <> v_biz or not b.is_active);

  -- يجب أن يوجد كل معرّف مُرسل فعلاً (يمنع تمرير uuid غير موجود بصمت)
  if v_bad > 0 or (select count(*) from public.warehousesbranches b where b.id = any(v_ids))
     <> coalesce(array_length(v_ids, 1), 0) then
    raise exception 'بعض الفروع غير صالحة أو موقوفة — لم يتم أي تغيير';
  end if;

  delete from public.warehouse_branches where warehouse_id = p_warehouse_id;

  insert into public.warehouse_branches (warehouse_id, branch_id)
  select p_warehouse_id, x from unnest(v_ids) x
  on conflict do nothing;

  -- إبقاء العمود القديم متسقاً لمرحلة الانتقال
  update public.warehouses
     set branch_id = v_ids[1]
   where id = p_warehouse_id and business_id = v_biz;
end;
$$;

grant execute on function public.set_warehouse_branches(uuid, uuid[]) to authenticated, service_role;

-- ------------------------------------------------------------
-- 6) RLS لجدول الربط
-- ------------------------------------------------------------
alter table public.warehouse_branches enable row level security;

drop policy if exists warehouse_branches_select on public.warehouse_branches;
create policy warehouse_branches_select on public.warehouse_branches
  for select to authenticated
  using (
    exists (
      select 1 from public.warehouses w
       where w.id = warehouse_branches.warehouse_id
         and w.business_id = public.get_my_business_id()
    )
  );

drop policy if exists warehouse_branches_write on public.warehouse_branches;
create policy warehouse_branches_write on public.warehouse_branches
  for all to authenticated
  using (
    public.is_admin() and exists (
      select 1 from public.warehouses w
       where w.id = warehouse_branches.warehouse_id
         and w.business_id = public.get_my_business_id()
    )
  )
  with check (
    public.is_admin() and exists (
      select 1 from public.warehouses w
       where w.id = warehouse_branches.warehouse_id
         and w.business_id = public.get_my_business_id()
    )
  );

grant select, insert, update, delete on public.warehouse_branches to authenticated, service_role;

-- ------------------------------------------------------------
-- 7) تصحيح FK الجلسات (/idempotent)
-- ------------------------------------------------------------
alter table public.pos_sessions
  drop constraint if exists pos_sessions_branch_id_fkey;
alter table public.pos_sessions
  add constraint pos_sessions_branch_id_fkey
  foreign key (branch_id) references public.warehousesbranches (id) on delete set null;

-- ------------------------------------------------------------
-- 8) إعادة بناء warehouses_all
--    create or replace لا تقبل تغيير أسماء الأعمدة ⇒ drop + create
--    security_invoker إلزامي حتى تُطبَّق سياسات RLS على الجداول الأساسية
-- ------------------------------------------------------------
drop view if exists public.warehouses_all;

create view public.warehouses_all
with (security_invoker = on)
as
select
  'warehouse'::text          as entity_type,
  w.id,
  w.business_id,
  w.name,
  w.code,
  w.address,
  null::text                  as phone,
  w.keeper_name,
  w.keeper_phone,
  w.keeper_notes,
  w.notes,
  w.is_main,
  w.parent_warehouse_id,
  (select p.name from public.warehouses p where p.id = w.parent_warehouse_id) as parent_name,
  w.is_active,
  w.created_at,
  coalesce((
    select array_agg(wb.branch_id order by b.name)
      from public.warehouse_branches wb
      join public.warehousesbranches b on b.id = wb.branch_id
     where wb.warehouse_id = w.id
  ), '{}'::uuid[])            as branch_ids,
  coalesce((
    select array_agg(b.code order by b.name)
      from public.warehouse_branches wb
      join public.warehousesbranches b on b.id = wb.branch_id
     where wb.warehouse_id = w.id and b.code is not null
  ), '{}'::text[])            as branch_codes,
  coalesce((
    select string_agg(b.name, '، ' order by b.name)
      from public.warehouse_branches wb
      join public.warehousesbranches b on b.id = wb.branch_id
     where wb.warehouse_id = w.id
  ), '')                      as branch_names,
  0::bigint                   as linked_warehouses,
  (select count(*) from public.warehouses c where c.parent_warehouse_id = w.id) as sub_warehouses,
  (select count(*) from public.profiles p
     where p.is_active
       and p.branch_id in (select wb.branch_id from public.warehouse_branches wb
                            where wb.warehouse_id = w.id)) as users_count,
  (select count(*) from public.pos_sessions s
     where s.status = 'open'
       and s.branch_id in (select wb.branch_id from public.warehouse_branches wb
                            where wb.warehouse_id = w.id)) as open_sessions
from public.warehouses w

union all

select
  'branch'::text,
  b.id,
  b.business_id,
  b.name,
  b.code,
  b.address,
  b.phone,
  null::text,
  null::text,
  null::text,
  null::text,
  false,
  null::uuid,
  null::text,
  b.is_active,
  b.created_at,
  array[b.id]                 as branch_ids,
  case when b.code is null then '{}'::text[] else array[b.code] end as branch_codes,
  b.name                      as branch_names,
  (select count(*) from public.warehouse_branches wb where wb.branch_id = b.id) as linked_warehouses,
  0::bigint                   as sub_warehouses,
  (select count(*) from public.profiles p where p.branch_id = b.id and p.is_active) as users_count,
  (select count(*) from public.pos_sessions s where s.branch_id = b.id and s.status = 'open') as open_sessions
from public.warehousesbranches b;

grant select on public.warehouses_all to authenticated, service_role;

-- ------------------------------------------------------------
-- 9) الحذف: العدّ من جدول الربط
-- ------------------------------------------------------------
create or replace function public.can_delete_branch(p_branch_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_name text;
  v_warehouses int;
  v_users int;
  v_stations int;
  v_open int;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  select b.name into v_name
    from public.warehousesbranches b
   where b.id = p_branch_id and b.business_id = v_biz;

  if v_name is null then
    raise exception 'الفرع غير موجود';
  end if;

  select count(*) into v_warehouses
    from public.warehouse_branches wb
    join public.warehouses w on w.id = wb.warehouse_id
   where wb.branch_id = p_branch_id and w.business_id = v_biz;

  select count(*) into v_users
    from public.profiles where branch_id = p_branch_id and business_id = v_biz and is_active;

  select count(*) into v_stations
    from public.pos_stations where branch_id = p_branch_id and business_id = v_biz;

  select count(*) into v_open
    from public.pos_sessions
   where branch_id = p_branch_id and business_id = v_biz and status = 'open';

  return jsonb_build_object(
    'name', v_name,
    'warehouses', v_warehouses,
    'users', v_users,
    'pos_stations', v_stations,
    'open_sessions', v_open,
    'can_delete', v_open = 0
  );
end;
$$;

grant execute on function public.can_delete_branch(uuid) to authenticated, service_role;

create or replace function public.delete_branch(p_branch_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_name text;
  v_open int;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;
  if not public.is_admin() then
    raise exception 'صلاحية المدير مطلوبة للحذف';
  end if;

  select b.name into v_name
    from public.warehousesbranches b
   where b.id = p_branch_id and b.business_id = v_biz;

  if v_name is null then
    raise exception 'الفرع غير موجود';
  end if;

  select count(*) into v_open
    from public.pos_sessions
   where branch_id = p_branch_id and business_id = v_biz and status = 'open';

  if v_open > 0 then
    raise exception 'لا يمكن حذف الفرع «%» لأن فيه % جلسة نقطة بيع مفتوحة. أغلق الجلسات أولاً.', v_name, v_open;
  end if;

  delete from public.warehouse_branches where branch_id = p_branch_id;

  update public.warehouses       set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.profiles         set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.pos_stations     set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.sale_invoices    set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.purchase_invoices set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.journal_entries  set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.pos_sessions     set branch_id = null where branch_id = p_branch_id and business_id = v_biz;

  delete from public.warehousesbranches where id = p_branch_id and business_id = v_biz;
end;
$$;

grant execute on function public.delete_branch(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- 10) تسجيل نشاط جديد
--     غلاف حول الدالة الحالية بدل نسخ 145 سطراً:
--     يصحّح أكواد الفروع، ويجعل المستودع الرئيسي 01، ويربطه بكل الفروع
-- ------------------------------------------------------------
do $$
begin
  -- التسمية تتم مرة واحدة فقط: عند إعادة تشغيل الترحيل تكون النسخة الأصلية
  -- منسوبة أصلاً إلى register_business_legacy فلا داعي لإعادة التسمية
  if exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'register_business'
  ) and not exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'register_business_legacy'
  ) then
    execute 'alter function public.register_business(text, text, int, int, text) rename to register_business_legacy';
  end if;
end;
$$;

do $$
begin
  if exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'register_business_legacy'
  ) then
    execute 'revoke execute on function public.register_business_legacy(text, text, int, int, text) from public, anon, authenticated';
  end if;
end;
$$;

create or replace function public.register_business(
  p_name text,
  p_currency text default 'SAR',
  p_branch_count int default 1,
  p_pos_count int default 1,
  p_chart text default 'syria'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid;
  v_main_warehouse uuid;
begin
  v_biz := public.register_business_legacy(p_name, p_currency, p_branch_count, p_pos_count, p_chart);

  -- أكواد الفروع: B01, B02, B03
  update public.warehousesbranches b
     set code = 'B' || lpad(
           (row_number() over (order by b.created_at, b.id))::text, 2, '0'
         )
   where b.business_id = v_biz;

  -- المستودع الرئيسي: الكود 01 وبدون أب
  update public.warehouses w
     set code = '01',
         is_main = true,
         parent_warehouse_id = null
   where w.business_id = v_biz and w.code = 'Main'
  returning w.id into v_main_warehouse;

  if v_main_warehouse is null then
    select id into v_main_warehouse
      from public.warehouses
     where business_id = v_biz
     order by created_at, id
     limit 1;
    update public.warehouses
       set code = '01', is_main = true, parent_warehouse_id = null
     where id = v_main_warehouse;
  end if;

  -- ربط المستودع الرئيسي بكل فروع المتجر
  insert into public.warehouse_branches (warehouse_id, branch_id)
  select v_main_warehouse, b.id
    from public.warehousesbranches b
   where b.business_id = v_biz
  on conflict do nothing;

  update public.warehouses w
     set branch_id = (
       select min(wb.branch_id::text)::uuid
         from public.warehouse_branches wb
        where wb.warehouse_id = v_main_warehouse
     )
   where w.id = v_main_warehouse;

  return v_biz;
end;
$$;

grant execute on function public.register_business(text, text, int, int, text) to authenticated;
grant execute on function public.register_business(text, text, int, int, text) to service_role;

commit;
