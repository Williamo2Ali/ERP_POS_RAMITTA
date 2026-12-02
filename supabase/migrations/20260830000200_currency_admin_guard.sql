-- ============================================================
-- currency_admin_guard.sql
-- فرض صلاحية المدير/المشرف (owner, admin, manager) فقط لتعديل
-- أسعار الصرف أو تغيير العملة الأساسية من الخادم (دفاع إضافي)
-- بالرغم من أن RLS على جدول currencies يقيّد الإدراج/التحديث بالفعل.
-- ============================================================

-- تحديث سعر الصرف (بسجل تاريخي) — للمدير فقط
create or replace function public.set_currency_rate(p_currency_id uuid, p_rate numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;
  if not public.is_admin() then
    raise exception 'غير مصرح: تعديل أسعار الصرف للمدير فقط';
  end if;
  if p_rate is null or p_rate <= 0 then
    raise exception 'سعر صرف غير صالح';
  end if;

  update public.currencies
     set exchange_rate = p_rate,
         updated_at = now()
   where id = p_currency_id and business_id = v_business_id;

  if not found then
    raise exception 'عملة غير صالحة';
  end if;

  insert into public.currency_rates (business_id, currency_id, rate, created_by)
  values (v_business_id, p_currency_id, p_rate, auth.uid());
end;
$$;

grant execute on function public.set_currency_rate(uuid, numeric)
  to authenticated, service_role;

-- تعيين العملة الأساسية (وحيدة لكل نشاط) — للمدير فقط
create or replace function public.set_base_currency(p_currency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;
  if not public.is_admin() then
    raise exception 'غير مصرح: تغيير العملة الأساسية للمدير فقط';
  end if;

  perform 1
  from public.currencies c
  where c.id = p_currency_id and c.business_id = v_business_id;

  if not found then
    raise exception 'عملة غير صالحة';
  end if;

  update public.currencies
     set is_base = false,
         updated_at = now()
   where business_id = v_business_id;

  update public.currencies
     set is_base = true,
         exchange_rate = 1,
         updated_at = now()
   where id = p_currency_id;

  -- مزامنة عملة النشاط (businesses.currency) مع العملة الأساسية الجديدة
  -- حتى يُعكس التغيير فوراً في كل صفحات التطبيق دون إعادة تشغيل/تحديث.
  update public.businesses b
     set currency = c.code,
         updated_at = now()
    from public.currencies c
   where b.id = v_business_id
     and c.id = p_currency_id;
end;
$$;

grant execute on function public.set_base_currency(uuid) to authenticated, service_role;
