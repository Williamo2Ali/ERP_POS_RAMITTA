-- ------------------------------------------------------------
-- 00015: حد مسودات المناقلة المحلية حسب الخطة (max_drafts)
-- p1/p2/p3/p4/p5 = 3 / 5 / 10 / 15 / بلا حد
-- المرجع: plans/Bills/مسودة مناقلة.md
-- ------------------------------------------------------------

alter table public.subscription_plans
  add column if not exists max_drafts int not null default 3;

update public.subscription_plans set max_drafts = 3 where code = 'p1';
update public.subscription_plans set max_drafts = 5 where code = 'p2';
update public.subscription_plans set max_drafts = 10 where code = 'p3';
update public.subscription_plans set max_drafts = 15 where code = 'p4';
update public.subscription_plans set max_drafts = 999999 where code = 'p5';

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
    'max_drafts', v_plan.max_drafts,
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
