-- ============================================================
-- 20260925000009_rename_plans.sql
-- 1) إعادة تسمية رموز الباقات: p4..p12 ← p1..p5
-- 2) قاعدة نقاط البيع = عدد الفروع (1/1، 2/2، 3/3، 5/5، بلا حدود)
-- 3) تحديث register_business_legacy نحو p1
-- إعادة التشغيل آمنة
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1) تسمية قيم enum (الصفوف تتبع تلقائياً — ترتيب يمنع تصادم الأسماء)
-- ------------------------------------------------------------
alter type public.subscription_plan rename value 'p4' to 'p1';
alter type public.subscription_plan rename value 'p6' to 'p2';
alter type public.subscription_plan rename value 'p8' to 'p3';
alter type public.subscription_plan rename value 'p10' to 'p4';
alter type public.subscription_plan rename value 'p12' to 'p5';

-- تأمين القيمة الافتراضية للعمود بعد التسمية
alter table public.subscriptions alter column plan drop default;
alter table public.subscriptions alter column plan set default 'p1';

-- ------------------------------------------------------------
-- 2) رموز جدول الخطط (عمود نصي — نفس الترتيب الآمن)
-- ------------------------------------------------------------
update public.subscription_plans set code = 'p1' where code = 'p4';
update public.subscription_plans set code = 'p2' where code = 'p6';
update public.subscription_plans set code = 'p3' where code = 'p8';
update public.subscription_plans set code = 'p4' where code = 'p10';
update public.subscription_plans set code = 'p5' where code = 'p12';

-- ------------------------------------------------------------
-- 3) نقاط البيع = عدد الفروع + تحديث النصوص المعروضة
--    p1: 1/1 (بلا تغيير) — p5: بلا حدود (بلا تغيير)
-- ------------------------------------------------------------
update public.subscription_plans
   set max_pos = 2,
       features = '["حتى 300 مادة", "نقطتا بيع", "مستخدمان", "مخزنان"]'
 where code = 'p2';

update public.subscription_plans
   set max_pos = 3,
       description = 'حتى 500 مادة مع 3 نقاط بيع',
       features = '["حتى 500 مادة", "3 نقاط بيع", "3 مستخدمين", "3 مخازن"]'
 where code = 'p3';

update public.subscription_plans
   set max_pos = 5,
       features = '["حتى 800 مادة", "5 نقاط بيع", "5 مستخدمين", "5 مخازن"]'
 where code = 'p4';

-- ------------------------------------------------------------
-- 4) تسجيل النشاط: الباقة الافتراضية p1 بدل p4
--    (نفس جسم register_business_legacy الحالي حرفياً عدا الرمزين)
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
  where code = 'p1';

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
  values (v_biz, 'p1', 'active', now())
  on conflict (business_id) do nothing;

  return v_biz;
end;
$$;

grant execute on function public.register_business_legacy(text, text, int, int, text) to service_role;

commit;
