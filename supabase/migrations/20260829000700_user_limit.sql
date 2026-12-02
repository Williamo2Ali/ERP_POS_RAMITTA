-- ============================================================
-- 007_user_limit.sql
-- المرحلة ج — قيد عدد المستخدمين حسب خطة الاشتراك:
--   1) check_user_limit()  — يعيد حالة استخدام عدد المستخدمين
--   2) admin_create_profile_user — يتحقق من الحد قبل الإنشاء
-- إعادة التشغيل آمنة (create or replace)
-- ============================================================

-- ------------------------------------------------------------
-- 1) check_user_limit — التحقق من إمكانية إضافة مستخدم جديد
-- ------------------------------------------------------------
create or replace function public.check_user_limit()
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
  if v_sub is null or (v_sub->>'max_users')::int <= 0 then
    return jsonb_build_object('allowed', true, 'current', 0, 'max', null, 'usage_pct', 0, 'nearLimit', false, 'message', null);
  end if;

  v_cur := (v_sub->>'users_count')::int;
  v_max := (v_sub->>'max_users')::int;
  v_allowed := v_cur < v_max;

  return jsonb_build_object(
    'allowed', v_allowed,
    'current', v_cur,
    'max', v_max,
    'usage_pct', case when v_max > 0 then round((v_cur::numeric / v_max) * 100, 1) else 100 end,
    'nearLimit', v_max > 1 and v_cur >= (v_max - 1),
    'message', case
      when v_allowed then null
      else 'لقد وصلت للحد الأقصى لعدد المستخدمين المسموح في باقتك الحالية. يرجى ترقية الباقة لإضافة المزيد.'
    end
  );
end;
$$;

grant execute on function public.check_user_limit() to authenticated, service_role;

-- ------------------------------------------------------------
-- 2) admin_create_profile_user — بفرض حد عدد المستخدمين
-- ------------------------------------------------------------
create or replace function public.admin_create_profile_user(
  p_email text,
  p_password text,
  p_full_name text default null,
  p_role public.user_role default 'cashier',
  p_branch_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_limit jsonb;
  v_new_id uuid;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;
  if not public.is_admin() then
    raise exception 'يتطلب صلاحية المدير';
  end if;
  if p_password is null or length(p_password) < 6 then
    raise exception 'كلمة المرور يجب ألا تقل عن 6 أحرف';
  end if;
  if exists (select 1 from auth.users where lower(email) = lower(trim(p_email))) then
    raise exception 'يوجد حساب بهذا البريد مسبقاً';
  end if;

  -- فرض حد عدد المستخدمين في خطة الاشتراك
  v_limit := public.check_user_limit();
  if not coalesce((v_limit->>'allowed')::boolean, true) then
    raise exception '%', coalesce(v_limit->>'message', 'لقد بلغت الحد الأقصى لعدد المستخدمين');
  end if;

  perform auth.admin_create_user(
    email => trim(p_email),
    password => p_password,
    email_confirm => true,
    user_metadata => jsonb_build_object('full_name', p_full_name)
  );

  select id into v_new_id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if v_new_id is null then
    raise exception 'تعذّر إنشاء الحساب';
  end if;

  update public.profiles
  set business_id = v_biz,
      full_name   = coalesce(p_full_name, full_name),
      role        = coalesce(p_role, 'cashier'),
      branch_id   = p_branch_id,
      is_active   = true,
      updated_at  = now()
  where id = v_new_id;

  return v_new_id;
end;
$$;

grant execute on function public.admin_create_profile_user(text, text, text, public.user_role, uuid)
  to authenticated, service_role;
