-- ============================================================
-- 20260925000007_store_branches.sql
-- الفصل الكامل: جدول `branches` جديد مستقل لفروع المتجر (تجاري)
-- 1) إنشاء الجدول + RLS + فهرس التفرّد
-- 2) بدء فارغ: تصفير كل روابط الفروع القديمة (بيانات تجريبية)
-- 3) إسقاط قيود FK القديمة + عمود warehouses.branch_id + الجدول القديم
-- 4) إعادة توجيه FKs نحو الجدول الجديد
-- 5) إعادة كتابة الدوال الست + إسقاط فيو warehouses_all (صارت بلا استعمال)
-- إعادة التشغيل آمنة
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1) جدول فروع المتجر الجديد
-- ------------------------------------------------------------
create table if not exists public.branches (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name        text not null,
  code        text,
  address     text,
  phone       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

comment on table public.branches is
  'فروع المتجر الإدارية/التجارية (بيع وكاشير وموظفون) — مستقلة تماماً عن المستودعات';

alter table public.branches enable row level security;

drop policy if exists "business_members_select_branches" on public.branches;
create policy "business_members_select_branches"
  on public.branches for select
  using (business_id = public.get_my_business_id());

drop policy if exists "managers_insert_branches" on public.branches;
create policy "managers_insert_branches"
  on public.branches for insert
  with check (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_update_branches" on public.branches;
create policy "managers_update_branches"
  on public.branches for update
  using (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_delete_branches" on public.branches;
create policy "managers_delete_branches"
  on public.branches for delete
  using (business_id = public.get_my_business_id() and public.is_admin());

grant select, insert, update, delete on public.branches to authenticated, service_role;

-- ------------------------------------------------------------
-- 2) بدء فارغ: تصفير روابط الفروع القديمة + تفريغ جدول الربط
-- ------------------------------------------------------------
update public.profiles           set branch_id = null where branch_id is not null;
update public.pos_stations       set branch_id = null where branch_id is not null;
update public.pos_sessions       set branch_id = null where branch_id is not null;
update public.sale_invoices      set branch_id = null where branch_id is not null;
update public.purchase_invoices  set branch_id = null where branch_id is not null;
update public.journal_entries    set branch_id = null where branch_id is not null;

delete from public.warehouse_branches;

-- ------------------------------------------------------------
-- 3) إسقاط كل قيود FK التي تشير للجدول القديم (أياً كانت أسماؤها)
-- ------------------------------------------------------------
do $$
declare
  r record;
begin
  if to_regclass('public.warehousesbranches') is not null then
    for r in
      select conrelid::regclass::text as tbl, conname
        from pg_constraint
       where confrelid = 'public.warehousesbranches'::regclass
         and contype = 'f'
    loop
      execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    end loop;
  end if;
end;
$$;

-- عمود warehouses.branch_id القديم يموت مع الفصل الكامل
alter table public.warehouses drop column if exists branch_id;

-- ------------------------------------------------------------
-- 4) إسقاط الفيو المدمجة أولاً (تعتمد على الجدول القديم) ثم الجدول
--    (بلا استعمال في التطبيق)
-- ------------------------------------------------------------
drop view if exists public.warehouses_all;
drop table if exists public.warehousesbranches;

-- ------------------------------------------------------------
-- 5) إعادة توجيه FKs نحو جدول branches الجديد
-- ------------------------------------------------------------
alter table public.profiles
  add constraint profiles_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete set null;

alter table public.pos_stations
  add constraint pos_stations_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete set null;

alter table public.pos_sessions
  add constraint pos_sessions_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete set null;

alter table public.sale_invoices
  add constraint sale_invoices_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete set null;

alter table public.purchase_invoices
  add constraint purchase_invoices_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete set null;

alter table public.journal_entries
  add constraint journal_entries_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete set null;

alter table public.warehouse_branches
  add constraint warehouse_branches_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete cascade;

create unique index if not exists branches_business_code_uq
  on public.branches (business_id, code);

-- ------------------------------------------------------------
-- 6) إعادة كتابة الدوال نحو الجدول الجديد
-- ------------------------------------------------------------
create or replace function public.list_branches()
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

  return coalesce((
    select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'code', b.code))
    from public.branches b
    where b.business_id = v_biz and b.is_active
    order by b.name
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.list_branches() to authenticated, service_role;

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
    from public.branches b
   where b.id = any(v_ids)
     and (b.business_id <> v_biz or not b.is_active);

  if v_bad > 0 or (select count(*) from public.branches b where b.id = any(v_ids))
     <> coalesce(array_length(v_ids, 1), 0) then
    raise exception 'بعض الفروع غير صالحة أو موقوفة — لم يتم أي تغيير';
  end if;

  delete from public.warehouse_branches where warehouse_id = p_warehouse_id;

  insert into public.warehouse_branches (warehouse_id, branch_id)
  select p_warehouse_id, x from unnest(v_ids) x
  on conflict do nothing;
end;
$$;

grant execute on function public.set_warehouse_branches(uuid, uuid[]) to authenticated, service_role;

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
    from public.branches b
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
    from public.branches b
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

  update public.profiles           set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.pos_stations       set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.sale_invoices      set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.purchase_invoices  set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.journal_entries    set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.pos_sessions       set branch_id = null where branch_id = p_branch_id and business_id = v_biz;

  delete from public.branches where id = p_branch_id and business_id = v_biz;
end;
$$;

grant execute on function public.delete_branch(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- 7) تسجيل نشاط جديد نحو الجدول الجديد
--    (الأصلية + الغلاف — نفس السلوك السابق بأسماء جديدة)
-- ------------------------------------------------------------
create or replace function public.register_business_legacy(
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
  v_owner uuid := auth.uid();
  v_biz uuid;
  v_branch uuid;
  v_main_branch uuid;
  v_warehouse uuid;
  v_plan_max_branches int;
  v_plan_max_pos int;
  v_i int;
  v_chart text := coalesce(lower(p_chart), 'syria');
begin
  if v_chart not in ('syria', 'saudi', 'iraq', 'lebanon') then
    raise exception 'دليل محاسبي غير معروف: %', p_chart;
  end if;

  if v_owner is null then
    raise exception 'غير مصرح';
  end if;

  if exists (
    select 1 from public.profiles
    where id = v_owner and business_id is not null
    for update
  ) then
    raise exception 'لديك متجر بالفعل';
  end if;

  if p_branch_count is null or p_branch_count < 1 then
    raise exception 'عدد الفروع غير صالح';
  end if;
  if p_pos_count is null or p_pos_count < 1 then
    raise exception 'عدد نقاط البيع غير صالح';
  end if;

  select max_warehouses, max_pos
    into v_plan_max_branches, v_plan_max_pos
  from public.subscription_plans
  where code = 'p4';

  if v_plan_max_branches is null then v_plan_max_branches := 1; end if;
  if v_plan_max_pos is null then v_plan_max_pos := 1; end if;

  if p_branch_count > v_plan_max_branches then
    raise exception 'عدد الفروع يتجاوز حد باقتك الحالية (% / %)', p_branch_count, v_plan_max_branches;
  end if;
  if p_pos_count > v_plan_max_pos then
    raise exception 'عدد نقاط البيع يتجاوز حد باقتك الحالية (% / %)', p_pos_count, v_plan_max_pos;
  end if;

  insert into public.businesses (name, owner_id, currency)
  values (p_name, v_owner, coalesce(p_currency, 'SAR'))
  returning id into v_biz;

  for v_i in 1..p_branch_count loop
    insert into public.branches (business_id, name, code)
    values (
      v_biz,
      case when v_i = 1 then 'الفرع الرئيسي' else 'فرع ' || v_i end,
      case when v_i = 1 then 'Main' else 'B' || v_i end
    )
    returning id into v_branch;

    if v_i = 1 then
      v_main_branch := v_branch;
    end if;
  end loop;

  insert into public.warehouses (business_id, name, code)
  values (v_biz, 'المستودع الرئيسي', 'Main')
  returning id into v_warehouse;

  update public.profiles
  set business_id = v_biz,
      role = 'owner',
      branch_id = v_main_branch,
      updated_at = now()
  where id = v_owner;

  perform public.seed_default_currencies(v_biz);

  perform public.seed_full_chart(v_biz, v_chart);

  insert into public.price_levels (business_id, name, is_default, factor) values
    (v_biz, 'سعر البيع', true, 1),
    (v_biz, 'سعر المستهلك', false, 1),
    (v_biz, 'سعر الجملة', false, 1),
    (v_biz, 'سعر نصف الجملة', false, 1),
    (v_biz, 'سعر الموزع', false, 1),
    (v_biz, 'سعر المفرق', false, 1),
    (v_biz, 'سعر التصدير', false, 1);

  insert into public.settings (business_id, key, value) values
    (v_biz, 'cash_account_id',         to_jsonb((select id from public.accounts where business_id = v_biz and code = '122'))),
    (v_biz, 'inventory_account_id',    to_jsonb((select id from public.accounts where business_id = v_biz and code = case when v_chart = 'saudi' then '123' else '124' end))),
    (v_biz, 'sales_income_account_id', to_jsonb((select id from public.accounts where business_id = v_biz and code = '411'))),
    (v_biz, 'cogs_account_id',         to_jsonb((select id from public.accounts where business_id = v_biz and code = '511'))),
    (v_biz, 'ar_account_id',           to_jsonb((select id from public.accounts where business_id = v_biz and code = '128'))),
    (v_biz, 'gifts_expense_account_id', to_jsonb((select id from public.accounts where business_id = v_biz and code = '533')));

  for v_i in 1..p_pos_count loop
    insert into public.pos_stations (business_id, branch_id, name)
    values (
      v_biz,
      v_main_branch,
      case when v_i = 1 then 'نقطة البيع 1' else 'نقطة البيع ' || v_i end
    );
  end loop;

  insert into public.subscriptions (business_id, plan, status, started_at)
  values (v_biz, 'p4', 'active', now())
  on conflict (business_id) do nothing;

  return v_biz;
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

  update public.branches b
     set code = 'B' || lpad(
           (row_number() over (order by b.created_at, b.id))::text, 2, '0'
         )
   where b.business_id = v_biz;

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

  insert into public.warehouse_branches (warehouse_id, branch_id)
  select v_main_warehouse, b.id
    from public.branches b
   where b.business_id = v_biz
  on conflict do nothing;

  return v_biz;
end;
$$;

grant execute on function public.register_business_legacy(text, text, int, int, text) to service_role;
grant execute on function public.register_business(text, text, int, int, text) to authenticated;
grant execute on function public.register_business(text, text, int, int, text) to service_role;

commit;
