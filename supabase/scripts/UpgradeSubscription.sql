-- ============================================================
-- UpgradeSubscription.sql
-- يرفع اشتراك متجر مستخدم معيّن لخطة أعلى (فروع ونقاط بيع أكثر).
--
-- الحدود لكل خطة (فروع / نقاط بيع / مستخدمون):
--   p1  : 1 / 1 / 1
--   p2  : 2 / 2 / 2
--   p3  : 3 / 3 / 3
--   p4  : 5 / 5 / 5
--   p5  : بلا حدود
--
-- غيّر USER_EMAIL و TARGET_PLAN أدناه ثم نفّذ من SQL Editor.
-- يُنفَّذ يدوياً فقط — ممنوع نقله إلى مجلد migrations.
-- آمن للإعادة.
-- ============================================================

do $$
declare
  USER_EMAIL  text := 'b@test.com';
  TARGET_PLAN text := 'p3';
  v_uid uuid;
  v_biz uuid;
  v_max_branches int;
  v_max_pos int;
begin
  -- 1) المستخدم ومتجره
  select id into v_uid from auth.users where email = USER_EMAIL;
  if v_uid is null then
    raise exception 'لا يوجد مستخدم بهذا البريد: %', USER_EMAIL;
  end if;

  select business_id into v_biz from public.profiles where id = v_uid;
  if v_biz is null then
    raise exception 'المستخدم % بلا متجر بعد — أنشئ المتجر أولاً من التطبيق', USER_EMAIL;
  end if;

  -- 2) الخطة المطلوبة موجودة فعلاً؟
  select max_warehouses, max_pos into v_max_branches, v_max_pos
    from public.subscription_plans
   where code = TARGET_PLAN;
  if v_max_branches is null then
    raise exception 'لا توجد خطة بالرمز: %', TARGET_PLAN;
  end if;

  -- 3) رفع الاشتراك (إنشاء أو تحديث)
  insert into public.subscriptions (business_id, plan, status, started_at)
  values (v_biz, TARGET_PLAN::public.subscription_plan, 'active', now())
  on conflict (business_id) do update set
    plan       = excluded.plan,
    status     = 'active',
    started_at = now();

  raise notice 'تم رفع اشتراك متجر المستخدم % إلى %: حتى % فروع و % نقاط بيع.',
    USER_EMAIL, TARGET_PLAN, v_max_branches, v_max_pos;
end $$;
