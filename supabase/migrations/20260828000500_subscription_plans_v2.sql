-- ============================================================
-- 005_subscription_plans_v2.sql
-- استبدال الباقات الثلاث (free/standard/premium) بخطط الوثيقة الخمس
-- حسب عدد المواد (p4..p12) مع إبقاء حدود نقاط البيع/المستخدمين/المخازن
-- + عمود max_items + دالة check_item_limit + تحديث get_my_subscription
-- ============================================================

-- ------------------------------------------------------------
-- 1) إعادة بناء enum subscription_plan إلى كودات p4..p12
-- (تحويل العمود إلى text مؤقتاً لفك الاعتماد ثم إعادة إنشاء النوع)
-- ------------------------------------------------------------
alter table public.subscriptions alter column plan drop default;

alter table public.subscriptions alter column plan type text using plan::text;

drop type if exists public.subscription_plan;

create type public.subscription_plan as enum ('p4', 'p6', 'p8', 'p10', 'p12');

update public.subscriptions
set plan = case plan
  when 'free' then 'p4'
  when 'standard' then 'p6'
  when 'premium' then 'p12'
  else plan
end;

alter table public.subscriptions
  alter column plan type public.subscription_plan using plan::public.subscription_plan,
  alter column plan set default 'p4';

-- ------------------------------------------------------------
-- 2) subscription_plans: عمود max_items + الخطط الخمس
-- ------------------------------------------------------------
alter table public.subscription_plans add column if not exists max_items int not null default 999999;

delete from public.subscription_plans where code in ('free', 'standard', 'premium');

insert into public.subscription_plans (code, name, description, price_monthly, price_yearly, max_pos, max_users, max_warehouses, max_items, sort_order, features) values
  ('p4',  'الخطة الأساسية',   'حتى 150 مادة لنشاطك الناشئ',       3,   30,  1,  1,  1,  150,    1, '["حتى 150 مادة", "نقطة بيع واحدة", "مستخدم واحد", "مخزن واحد"]'),
  ('p6',  'الخطة المتنامية',  'حتى 300 مادة مع مستخدمين إضافيين', 5,   50,  1,  2,  2,  300,    2, '["حتى 300 مادة", "نقطة بيع واحدة", "مستخدمان", "مخزنان"]'),
  ('p8',  'الخطة الاحترافية', 'حتى 500 مادة مع نقطتي بيع',         7,   70,  2,  3,  3,  500,    3, '["حتى 500 مادة", "نقطتا بيع", "3 مستخدمين", "3 مخازن"]'),
  ('p10', 'خطة الأعمال',      'حتى 800 مادة وصلاحيات أوسع',       9,   90,  3,  5,  5,  800,    4, '["حتى 800 مادة", "3 نقاط بيع", "5 مستخدمين", "5 مخازن"]'),
  ('p12', 'الخطة الشاملة',    'مواد غير محدودة وكل الصلاحيات',    11,  110, 999999, 999999, 999999, 999999, 5, '["مواد غير محدودة", "نقاط بيع غير محدودة", "مستخدمون غير محدودون", "مخازن غير محدودة"]')
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  price_monthly = excluded.price_monthly,
  price_yearly = excluded.price_yearly,
  max_pos = excluded.max_pos,
  max_users = excluded.max_users,
  max_warehouses = excluded.max_warehouses,
  max_items = excluded.max_items,
  sort_order = excluded.sort_order,
  features = excluded.features;

-- ------------------------------------------------------------
-- 3) get_my_subscription — إضافة items_count و max_items
-- ------------------------------------------------------------
create or replace function public.get_my_subscription()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_sub public.subscriptions%rowtype;
  v_plan public.subscription_plans%rowtype;
  v_users int;
  v_warehouses int;
  v_pos_total int;
  v_pos_open int;
  v_items int;
  v_res jsonb;
begin
  if v_biz is null then
    return null;
  end if;

  v_sub := public.ensure_subscription(v_biz);

  select * into v_plan
  from public.subscription_plans
  where code = v_sub.plan::text
  limit 1;

  select count(*) into v_users from public.profiles where business_id = v_biz and is_active;
  select count(*) into v_warehouses from public.warehouses where business_id = v_biz and is_active;
  select count(*) into v_pos_total from public.pos_sessions where business_id = v_biz;
  select count(*) into v_pos_open from public.pos_sessions where business_id = v_biz and status = 'open';
  select count(*) into v_items from public.products where business_id = v_biz and is_active;

  v_res := jsonb_build_object(
    'business_id', v_biz,
    'plan', v_sub.plan::text,
    'plan_name', v_plan.name,
    'description', v_plan.description,
    'price_monthly', v_plan.price_monthly,
    'price_yearly', v_plan.price_yearly,
    'features', v_plan.features,
    'status', v_sub.status,
    'started_at', v_sub.started_at,
    'current_period_start', v_sub.current_period_start,
    'current_period_end', v_sub.current_period_end,
    'auto_renew', v_sub.auto_renew,
    'max_pos', v_plan.max_pos,
    'max_users', v_plan.max_users,
    'max_warehouses', v_plan.max_warehouses,
    'max_items', v_plan.max_items,
    'users_count', v_users,
    'warehouses_count', v_warehouses,
    'pos_total', v_pos_total,
    'pos_open', v_pos_open,
    'items_count', v_items
  );

  return v_res;
end;
$$;

grant execute on function public.get_my_subscription() to authenticated;
grant execute on function public.get_my_subscription() to service_role;

-- ------------------------------------------------------------
-- 4) RPC: check_item_limit — التحقق من إمكانية إضافة مادة جديدة
-- ------------------------------------------------------------
create or replace function public.check_item_limit()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub jsonb := public.get_my_subscription();
  v_cur int;
  v_max int;
  v_allowed boolean;
begin
  if v_sub is null then
    return jsonb_build_object('allowed', true, 'error', null, 'message', null);
  end if;

  v_cur := (v_sub->>'items_count')::int;
  v_max := (v_sub->>'max_items')::int;
  v_allowed := v_cur < v_max;

  return jsonb_build_object(
    'allowed', v_allowed,
    'current', v_cur,
    'max', v_max,
    'usage_pct', case when v_max > 0 then round((v_cur::numeric / v_max) * 100, 1) else 100 end,
    'nearLimit', v_max > 1 and v_cur >= (v_max - 5),
    'message', case
      when v_allowed then null
      else 'لقد وصلت للحد الأقصى لعدد المواد المسموح في باقتك الحالية. يرجى ترقية الباقة لإضافة المزيد.'
    end
  );
end;
$$;

grant execute on function public.check_item_limit() to authenticated;
grant execute on function public.check_item_limit() to service_role;