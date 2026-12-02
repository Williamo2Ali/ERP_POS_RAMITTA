-- ============================================================
-- AssignUserPlan.sql
-- سكربت الأدمن: إنشاء مستخدم (كلمة مرور افتراضية 000000)
-- + تعيين خطة اشتراكه قبل أن ينشئ متجره (الاشتراك أولاً).
--
-- عدل USER_EMAIL و USER_NAME و TARGET_PLAN أدناه ثم نفّذ من SQL Editor.
--   TARGET_PLAN: p1 (فرع+نقطة) / p2 (2+2) / p3 (3+3) / p4 (5+5) / p5 (بلا حدود)
-- كلمة المرور ثابتة: 000000 (مشفرة bcrypt).
--
-- يُنفَّذ يدوياً فقط — ممنوع نقله إلى مجلد migrations.
-- آمن للإعادة (لا يمس المتجر أو الدور القائمين).
-- ============================================================

do $$
declare
  USER_EMAIL text := 'c@test.com';
  USER_NAME  text := 'مستخدم جديد';
  TARGET_PLAN text := 'p3';
  v_uid uuid;
  v_has_store boolean;
begin
  -- 1) الخطة موجودة فعلاً؟
  if not exists (select 1 from public.subscription_plans where code = TARGET_PLAN) then
    raise exception 'لا توجد خطة بالرمز: %', TARGET_PLAN;
  end if;

  -- 2) المستخدم (إنشاء فقط إن لم يوجد)
  select id into v_uid from auth.users where email = USER_EMAIL;
  if v_uid is null then
    insert into auth.users
      (instance_id, id, aud, role, email, encrypted_password,
       email_confirmed_at,
       raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values
      ('00000000-0000-0000-0000-000000000000',
       gen_random_uuid(), 'authenticated', 'authenticated',
       USER_EMAIL,
       extensions.crypt('000000', extensions.gen_salt('bf')),
       now(),
       '{"provider":"email","providers":["email"]}',
       jsonb_build_object('email', USER_EMAIL, 'email_verified', true, 'phone_verified', false),
       now(), now())
    returning id into v_uid;
  end if;

  -- 3) هوية نظيفة واحدة
  delete from auth.identities where user_id = v_uid and provider = 'email';
  insert into auth.identities
    (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values
    (gen_random_uuid(), v_uid, v_uid::text, 'email',
     jsonb_build_object('sub', v_uid::text, 'email', USER_EMAIL, 'email_verified', true),
     now(), now(), now());

  -- 4) الاسم فقط (دون المساس بالمتجر أو الدور)
  insert into public.profiles (id, full_name)
  values (v_uid, USER_NAME)
  on conflict (id) do update set full_name = excluded.full_name;

  -- 5) تعيين الخطة
  insert into public.user_plans (user_id, plan, note)
  values (v_uid, TARGET_PLAN::public.subscription_plan, 'تعيين يدوي من الأدمن')
  on conflict (user_id) do update set
    plan = excluded.plan,
    assigned_at = now(),
    note = excluded.note;

  -- 6) تنبيه إن كان للمستخدم متجر قائم (التعيين لا يطاله)
  select (business_id is not null) into v_has_store
    from public.profiles where id = v_uid;
  if coalesce(v_has_store, false) then
    raise notice 'تنبيه: المستخدم % لديه متجر قائم — التعيين محفوظ لكنه لا يغيّر اشتراك المتجر الحالي.', USER_EMAIL;
  end if;

  raise notice 'تم: المستخدم % بكلمة مرور 000000 على الخطة %.', USER_EMAIL, TARGET_PLAN;
end $$;
