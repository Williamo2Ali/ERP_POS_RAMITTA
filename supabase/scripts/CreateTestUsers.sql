-- ============================================================
-- CreateTestUsers.sql
-- ينشئ ثلاثة مستخدمين تجريبيين بكلمات مرور مشفّرة (bcrypt):
--   a@test.com / 000000
--   b@test.com / 000000
--   c@test.com / 000000
--
-- يُنفَّذ يدوياً من SQL Editor — ممنوع نقله إلى مجلد migrations.
-- آمن للإعادة: SELECT-or-INSERT للمستخدم، وحذف-ثم-إدراج للهوية
-- (يمنع تكرار صفوف auth.identities عند إعادة التشغيل).
-- البروفايل يُنشأ تلقائياً عبر trigger (on_auth_user_created)،
-- والسكربت يضبط الاسم فقط دون المساس بالمتجر أو الدور.
-- ============================================================

do $$
declare
  v_emails text[] := array['a@test.com', 'b@test.com', 'c@test.com'];
  v_names  text[] := array['مستخدم أ', 'مستخدم ب', 'مستخدم ج'];
  v_email text;
  v_name  text;
  v_uid   uuid;
  i int;
begin
  for i in 1..array_length(v_emails, 1) loop
    v_email := v_emails[i];
    v_name  := v_names[i];

    -- 1) المستخدم (إنشاء فقط إن لم يوجد)
    select id into v_uid from auth.users where email = v_email;
    if v_uid is null then
      insert into auth.users
        (instance_id, id, aud, role, email, encrypted_password,
         email_confirmed_at,
         raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values
        ('00000000-0000-0000-0000-000000000000',
         gen_random_uuid(), 'authenticated', 'authenticated',
         v_email,
         extensions.crypt('000000', extensions.gen_salt('bf')),
         now(),
         '{"provider":"email","providers":["email"]}',
         jsonb_build_object('email', v_email, 'email_verified', true, 'phone_verified', false),
         now(), now())
      returning id into v_uid;
    end if;

    -- 2) هوية البريد: حذف القديمة أولاً ثم إدراج واحدة ثابتة المعرّف
    delete from auth.identities where user_id = v_uid and provider = 'email';
    insert into auth.identities
      (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values
      (gen_random_uuid(), v_uid, v_uid::text, 'email',
       jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
       now(), now(), now());

    -- 3) الاسم فقط (الصف موجود أصلاً عبر الـtrigger)
    insert into public.profiles (id, full_name)
    values (v_uid, v_name)
    on conflict (id) do update set full_name = excluded.full_name;
  end loop;

  raise notice 'تم إنشاء المستخدمين التجريبيين: a/b/c@test.com بكلمة مرور 000000.';
end $$;
