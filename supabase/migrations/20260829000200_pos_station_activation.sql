-- ============================================================
-- 002_pos_station_activation.sql
-- المرحلة ب — رمز تفعيل يربط جهازاً بنقطة بيع (وفرعها):
--   1) عمودا activation_code (+ انتهاء صلاحية) على pos_stations
--   2) RPC generate_pos_activation_code — يولّد/يجدّد رمز النقطة
--   3) RPC activate_pos_device — يتصادق بالرمز ويعرّف الجهاز بنقطة/فرع
-- إعادة التشغيل آمنة
-- ============================================================

-- ------------------------------------------------------------
-- 1) أعمدة التفعيل
-- ------------------------------------------------------------
alter table public.pos_stations
  add column if not exists activation_code text,
  add column if not exists activation_code_expires_at timestamptz;

create index if not exists pos_stations_activation_code_idx
  on public.pos_stations (activation_code) where activation_code is not null;

-- ------------------------------------------------------------
-- 2) توليد رمز تفعيل لنقطة بيع (مدير فقط)
--    يبطل الرموز القديمة ويولّد رمزاً من 6 أرقام صالحاً لـ 30 دقيقة
-- ------------------------------------------------------------
create or replace function public.generate_pos_activation_code(p_station_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_code text;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;
  if not public.is_admin() then
    raise exception 'يتطلب صلاحيات مدير';
  end if;

  if not exists (
    select 1 from public.pos_stations
    where id = p_station_id and business_id = v_biz
  ) then
    raise exception 'نقطة البيع غير موجودة';
  end if;

  v_code := lpad(floor(random() * 1000000)::int::text, 6, '0');

  update public.pos_stations
  set activation_code = v_code,
      activation_code_expires_at = now() + interval '30 minutes',
      updated_at = now()
  where id = p_station_id and business_id = v_biz;

  return v_code;
end;
$$;

grant execute on function public.generate_pos_activation_code(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- 3) تفعيل جهاز برمز نقطة بيع
--    يعيد معلومات النقطة (id + branch_id + name) عند نجاح التحقق
-- ------------------------------------------------------------
create or replace function public.activate_pos_device(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_station public.pos_stations%rowtype;
begin
  if public.get_my_business_id() is null then
    raise exception 'غير مصرح';
  end if;

  select * into v_station
  from public.pos_stations
  where activation_code = trim(p_code)
    and activation_code_expires_at > now()
  limit 1;

  if not found then
    raise exception 'رمز التفعيل غير صالح أو منتهي الصلاحية';
  end if;

  -- الرمز مستهلك (استخدام لمرة واحدة)
  update public.pos_stations
  set activation_code = null,
      activation_code_expires_at = null
  where id = v_station.id;

  return jsonb_build_object(
    'id', v_station.id,
    'branch_id', v_station.branch_id,
    'name', v_station.name
  );
end;
$$;

grant execute on function public.activate_pos_device(text) to authenticated, service_role;
