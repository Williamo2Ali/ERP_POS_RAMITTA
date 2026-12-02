-- ============================================================
-- SEED_TEST_USERS.SQL  (بديل يعمل في SQL Editor دون auth.admin_create_user)
-- إنشاء 3 مستخدمي اختبار: a@test.com / b@test.com / c@test.com
-- كلمة المرور للجميع: 000000  (مشفّرة bcrypt عبر crypt())
-- ------------------------------------------------------------
-- • AUTH.admin_create_user غير موجود في هذا الإصدار (إنشاء المستخدم
--   يتم عبر Admin HTTP API عادةً)، لذا ننشئ الصف مباشرة في auth.users
--   ثم صف auth.identities لتتمكن تسجيل الدخول بكلمة المرور.
-- • email_confirmed_at = now() ⇐ لا يلزم تأكيد البريد.
-- • محرّك on_auth_user_created يعمل على الإدخال فينشئ profile فارغاً
--   (بدون متجر) لكل مستخدم — جاهز لاختبار معالج إنشاء المتجر من الصفر.
-- • يتخطّى أي بريد موجود مسبقاً.
-- ⚠️ لا يمكن التراجع. شغّل من SQL Editor بصلاحية postgres/service.
-- ============================================================

do $$
declare
  v_email text;
  v_user_id uuid;
  v_aud text := 'authenticated';
  v_identity_data jsonb;
  v_provider_id text;
begin
  foreach v_email in array array['a@test.com', 'b@test.com', 'c@test.com']
  loop
    if exists (select 1 from auth.users where email = v_email) then
      raise notice 'مستخدم موجود مسبقاً — تم تخطيه: %', v_email;
      continue;
    end if;

    v_user_id := gen_random_uuid();

    -- 1) الصف الرئيسي في auth.users
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data,
      is_sso_user, is_anonymous,
      created_at, updated_at
    ) values (
      '00000000-0000-0000-0000-000000000000',
      v_user_id, v_aud, v_aud, v_email,
      crypt('000000', gen_salt('bf')),
      now(),
      jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
      '{}'::jsonb,
      false, false,
      now(), now()
    );
    -- (confirmed_at عمود مُولَّد تلقائياً من email_confirmed_at، لا يُدرج مباشرة)

    -- 2) صف الهوية في auth.identities (يتفاوت مخططه بين الإصدارات)
    v_identity_data := jsonb_build_object('sub', v_user_id::text, 'email', v_email);
    v_provider_id := v_user_id::text;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'auth' and table_name = 'identities'
        and column_name = 'id'
    ) then
      if exists (
        select 1 from information_schema.columns
        where table_schema = 'auth' and table_name = 'identities'
          and column_name = 'provider_id'
      ) then
        -- المخطط الحديث: id + provider_id
        insert into auth.identities
          (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
        values
          (gen_random_uuid(), v_provider_id, v_user_id, v_identity_data, 'email', now(), now(), now());
      else
        -- مخطط بلا id/provider_id
        insert into auth.identities
          (user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
        values
          (v_user_id, v_identity_data, 'email', now(), now(), now());
      end if;
    else
      -- مخطط قديم بلا عمود id (PK مركّب provider_id, user_id)
      if exists (
        select 1 from information_schema.columns
        where table_schema = 'auth' and table_name = 'identities'
          and column_name = 'provider_id'
      ) then
        insert into auth.identities
          (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
        values
          (v_provider_id, v_user_id, v_identity_data, 'email', now(), now(), now());
      else
        insert into auth.identities
          (user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
        values
          (v_user_id, v_identity_data, 'email', now(), now(), now());
      end if;
    end if;

    raise notice 'تم إنشاء المستخدم: %', v_email;
  end loop;
end $$;

-- تحقق: المستخدمون الثلاثة + صفوف profiles (متوقَّع: بدون متجر business_id = null)
select
  u.email,
  case when p.id is null then 'لا يوجد profile!' else 'بدون متجر ✔' end as status,
  p.business_id
from auth.users u
left join public.profiles p on p.id = u.id
where u.email in ('a@test.com', 'b@test.com', 'c@test.com')
order by u.email;
