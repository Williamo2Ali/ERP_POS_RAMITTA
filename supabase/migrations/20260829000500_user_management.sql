-- ============================================================
-- 005_user_management.sql
-- المرحلة ج — إدارة المستخدمين (الكاشير) من قِبل المدير:
--   1) admin_create_profile_user   — إنشاء حساب مستخدم جديد (auth + profile)
--   2) admin_update_profile_user   — تعديل اسم/دور/فرع مستخدم
--   3) admin_reset_user_password   — إعادة تعيين كلمة مرور مستخدم (مدير)
--   4) change_my_password          — تغيير كلمة مرور المستخدم لنفسه فقط
-- الأمان: security definer + تحقق is_admin لجميع عمليات الإدارة
-- إعادة التشغيل آمنة
-- ============================================================

-- ------------------------------------------------------------
-- 1) إنشاء مستخدم (مدير فقط)
--    ينشئ حساب auth + ملف profile تلقائياً ويربطه بحساب المدير وفرعه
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

-- ------------------------------------------------------------
-- 2) تعديل مستخدم (مدير فقط) — يمنع المساس بمستخدمي شركات أخرى
-- ------------------------------------------------------------
create or replace function public.admin_update_profile_user(
  p_user_id uuid,
  p_full_name text default null,
  p_role public.user_role default null,
  p_branch_id uuid default null
)
returns void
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
  if not public.is_admin() then
    raise exception 'يتطلب صلاحية المدير';
  end if;

  update public.profiles
  set full_name = coalesce(p_full_name, full_name),
      role      = coalesce(p_role, role),
      branch_id = coalesce(p_branch_id, branch_id),
      updated_at = now()
  where id = p_user_id and business_id = v_biz;

  if not found then
    raise exception 'المستخدم غير موجود أو غير تابع لحسابك';
  end if;
end;
$$;

grant execute on function public.admin_update_profile_user(uuid, text, public.user_role, uuid)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 3) إعادة تعيين كلمة مرور (مدير فقط)
-- ------------------------------------------------------------
create or replace function public.admin_reset_user_password(
  p_user_id uuid,
  p_new_password text
)
returns void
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
  if not public.is_admin() then
    raise exception 'يتطلب صلاحية المدير';
  end if;
  if p_new_password is null or length(p_new_password) < 6 then
    raise exception 'كلمة المرور يجب ألا تقل عن 6 أحرف';
  end if;

  if not exists (select 1 from public.profiles where id = p_user_id and business_id = v_biz) then
    raise exception 'المستخدم غير موجود أو غير تابع لحسابك';
  end if;

  perform auth.admin_update_user(p_user_id, jsonb_build_object('password', p_new_password));
end;
$$;

grant execute on function public.admin_reset_user_password(uuid, text) to authenticated, service_role;

-- ------------------------------------------------------------
-- 4) تغيير كلمة مرور المستخدم لنفسه فقط
--    يتطلب معرفة كلمة المرور الحالية
-- ------------------------------------------------------------
create or replace function public.change_my_password(
  p_current_password text,
  p_new_password text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_new_password is null or length(p_new_password) < 6 then
    raise exception 'كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف';
  end if;

  if not exists (
    select 1 from auth.users
    where id = auth.uid()
      and encrypted_password = extensions.crypt(p_current_password, encrypted_password)
  ) then
    raise exception 'كلمة المرور الحالية غير صحيحة';
  end if;

  perform auth.admin_update_user(auth.uid(), jsonb_build_object('password', p_new_password));
end;
$$;

grant execute on function public.change_my_password(text, text) to authenticated, service_role;
