-- ============================================================
-- Subscriptions.sql
-- نظام الاشتراكات والباقات (Plans & Subscriptions) + ربطه بنقاط البيع
-- - جدول subscription_plans (ثابت: free / standard / premium)
-- - جدول subscriptions (اشتراك كل نشاط تجاري)
-- - دوال RPC: get_my_subscription / check_pos_limit / upgrade_subscription
-- إعادة التشغيل آمنة (idempotent)
-- ============================================================

begin;

-- ------------------------------------------------------------
-- الإنوم: خطة الاشتراك
-- ------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'subscription_plan') then
    create type public.subscription_plan as enum ('free', 'standard', 'premium');
  end if;
end $$;

-- ------------------------------------------------------------
-- subscription_plans — خطط ثابتة (بدون business_id، عامة للقراءة)
-- ------------------------------------------------------------
create table if not exists public.subscription_plans (
  code            text primary key,
  name            text not null,
  description     text,
  price_monthly   numeric(10, 2) not null default 0,
  price_yearly    numeric(10, 2) not null default 0,
  max_pos         int not null,
  max_users       int not null,
  max_warehouses  int not null,
  sort_order      int not null default 0,
  features        jsonb not null default '[]'::jsonb
);

insert into public.subscription_plans (code, name, description, price_monthly, price_yearly, max_pos, max_users, max_warehouses, sort_order, features) values
  ('free',     'الباقة المجانية',           'البداية لنشاطك التجاري',      0,     0,    1,  1,  1,  1, '["1 نقطة بيع", "1 مستخدم", "مخزن واحد"]'),
  ('standard', 'الباقة الأساسية',           'لسير عمل متنامٍ',             199,  1990, 3,  5,  3,  2, '["3 نقاط بيع", "5 مستخدمين", "حتى 3 مخازن"]'),
  ('premium',  'الباقة المتقدمة / الشركات', 'صلاحيات غير محدودة',           599,  5990, 999999, 999999, 999999, 3, '["نقاط بيع غير محدودة", "مستخدمون غير محدودون", "مخازن غير محدودة"]')
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  price_monthly = excluded.price_monthly,
  price_yearly = excluded.price_yearly,
  max_pos = excluded.max_pos,
  max_users = excluded.max_users,
  max_warehouses = excluded.max_warehouses,
  sort_order = excluded.sort_order,
  features = excluded.features;

-- ------------------------------------------------------------
-- subscriptions — اشتراك كل نشاط تجاري
-- ------------------------------------------------------------
create table if not exists public.subscriptions (
  id                  uuid primary key default gen_random_uuid(),
  business_id         uuid not null references public.businesses (id) on delete cascade unique,
  plan                public.subscription_plan not null default 'free',
  status              text not null default 'active',      -- active | past_due | canceled | trial
  started_at          timestamptz not null default now(),
  trial_ends_at       timestamptz,
  current_period_start timestamptz not null default now(),
  current_period_end  timestamptz,
  auto_renew          boolean not null default true,
  updated_at          timestamptz not null default now()
);

-- قراءة الأعضاء
drop policy if exists "business_members_select_subscriptions" on public.subscriptions;
create policy "business_members_select_subscriptions"
  on public.subscriptions for select
  using (business_id = public.get_my_business_id());

-- قراءة/كتابة مديري النشاط
drop policy if exists "managers_insert_subscriptions" on public.subscriptions;
create policy "managers_insert_subscriptions"
  on public.subscriptions for insert
  with check (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_update_subscriptions" on public.subscriptions;
create policy "managers_update_subscriptions"
  on public.subscriptions for update
  using (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_delete_subscriptions" on public.subscriptions;
create policy "managers_delete_subscriptions"
  on public.subscriptions for delete
  using (business_id = public.get_my_business_id() and public.is_admin());

-- قراءة خطط الاشتراك: جميع الأعضاء المصادق عليهم
drop policy if exists "any_authenticated_select_subscription_plans" on public.subscription_plans;
create policy "any_authenticated_select_subscription_plans"
  on public.subscription_plans for select
  to authenticated
  using (true);

-- قراءة خطط الاشتراك للعامة (لعرض صفحة الباقات قبل الدخول)
drop policy if exists "anon_select_subscription_plans" on public.subscription_plans;
create policy "anon_select_subscription_plans"
  on public.subscription_plans for select
  to anon
  using (true);

-- ------------------------------------------------------------
-- دالة ضمان وجود اشتراك (إنشاء مجاني افتراضي عند الحاجة)
-- ------------------------------------------------------------
create or replace function public.ensure_subscription(p_business_id uuid)
returns public.subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.subscriptions%rowtype;
begin
  if p_business_id is null then
    return null;
  end if;

  insert into public.subscriptions (business_id)
  values (p_business_id)
  on conflict (business_id) do nothing;

  select * into v_sub
  from public.subscriptions
  where business_id = p_business_id
  limit 1;

  return v_sub;
end;
$$;

grant execute on function public.ensure_subscription(uuid) to authenticated;
grant execute on function public.ensure_subscription(uuid) to service_role;

-- ------------------------------------------------------------
-- RPC: get_my_subscription — بيانات الاشتراك + استهلاك الموارد + الحدود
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
    'users_count', v_users,
    'warehouses_count', v_warehouses,
    'pos_total', v_pos_total,
    'pos_open', v_pos_open
  );

  return v_res;
end;
$$;

grant execute on function public.get_my_subscription() to authenticated;
grant execute on function public.get_my_subscription() to service_role;

-- ------------------------------------------------------------
-- RPC: check_pos_limit — التحقق من إمكانية إضافة نقطة بيع جديدة
-- ------------------------------------------------------------
create or replace function public.check_pos_limit()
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

  v_cur := (v_sub->>'pos_total')::int;
  v_max := (v_sub->>'max_pos')::int;
  v_allowed := v_cur < v_max;

  return jsonb_build_object(
    'allowed', v_allowed,
    'current', v_cur,
    'max', v_max,
    'usage_pct', case when v_max > 0 then round((v_cur::numeric / v_max) * 100, 1) else 100 end,
    'nearLimit', v_max > 1 and v_cur >= (v_max - 1),
    'message', case
      when v_allowed then null
      else 'لقد وصلت للحد الأقصى لنقاط البيع المسموحة في باقتك الحالية. يرجى ترقية الباقة لإضافة المزيد.'
    end
  );
end;
$$;

grant execute on function public.check_pos_limit() to authenticated;
grant execute on function public.check_pos_limit() to service_role;

-- ------------------------------------------------------------
-- RPC: upgrade_subscription — ترقية/تغيير الباقة
-- ------------------------------------------------------------
create or replace function public.upgrade_subscription(p_plan text, p_period text default 'monthly')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_sub public.subscriptions%rowtype;
  v_plan public.subscription_plans%rowtype;
  v_period_length interval;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  if not exists (select 1 from public.subscription_plans where code = p_plan) then
    raise exception 'خطة غير صالحة';
  end if;

  if p_period = 'yearly' then
    v_period_length := interval '1 year';
  else
    v_period_length := interval '1 month';
  end if;

  v_sub := public.ensure_subscription(v_biz);

  select * into v_plan from public.subscription_plans where code = p_plan;

  update public.subscriptions
  set plan = p_plan::public.subscription_plan,
      status = 'active',
      current_period_start = now(),
      current_period_end = now() + v_period_length,
      auto_renew = true,
      updated_at = now()
  where business_id = v_biz;

  return public.get_my_subscription();
end;
$$;

grant execute on function public.upgrade_subscription(text, text) to authenticated;
grant execute on function public.upgrade_subscription(text, text) to service_role;

-- ضمان اشتراك لكل النشاطات الحالية
do $$
declare
  r record;
begin
  for r in select id from public.businesses loop
    perform public.ensure_subscription(r.id);
  end loop;
end $$;

commit;
