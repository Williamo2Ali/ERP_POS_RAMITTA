-- ============================================================
-- 2026-09-04 — إصلاحات العملات (شغّل من SQL Editor)
-- ------------------------------------------------------------
-- 1) إعادة تعريف seed_default_currencies بحيث يُصحّح أسماء/رموز العملات
--    الموجودة (مثل SAR التي أصبح اسمها/رمزها = الكود) دون المساس بالأسعار.
-- 2) إعادة تعريف set_base_currency بحيث يُزامن businesses.currency مع
--    العملة الأساسية الجديدة فوراً (بدون إعادة تشغيل/تحديث يدوي).
-- 3) إصلاح صفوف العملات القائمة في كل النشاطات لضبط أسمائها/رموزها العربية.
-- ============================================================

-- (1) دالة البذر تُصلّح الاسم/الرمز عند وجود الكود مسبقاً
create or replace function public.seed_default_currencies(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_business_id is null then
    return;
  end if;

  insert into public.currencies (business_id, code, name, symbol, exchange_rate, is_base)
  select p_business_id, v.code, v.name, v.symbol, 1, false
  from (
    values
      ('AED', 'درهم إماراتي',      'د.إ'),
      ('SAR', 'ريال سعودي',        'ر.س'),
      ('BHD', 'دينار بحريني',      'د.ب'),
      ('QAR', 'ريال قطري',         'ر.ق'),
      ('JOD', 'دينار أردني',       'د.أ'),
      ('IQD', 'دينار عراقي',       'د.ع'),
      ('KWD', 'دينار كويتي',       'د.ك'),
      ('OMR', 'ريال عماني',        'ر.ع'),
      ('SYP', 'ليرة سورية',        'ل.س'),
      ('LBP', 'ليرة لبنانية',      'ل.ل'),
      ('USD', 'دولار أمريكي',      '$'),
      ('EUR', 'يورو',              '€'),
      ('TRY', 'ليرة تركية',        '₺')
  ) as v(code, name, symbol)
  on conflict (business_id, upper(code)) do update
    set name = excluded.name,
        symbol = excluded.symbol;

  -- إن لم تكن هناك عملة أساسية بعد، نعتمد عملة النشاط المسجلة في businesses.currency كأساسية
  update public.currencies c
     set is_base = true
   from public.businesses b
  where c.business_id = b.id
    and c.business_id = p_business_id
    and b.currency <> ''
    and upper(c.code) = upper(b.currency)
    and not exists (
      select 1 from public.currencies c2
      where c2.business_id = p_business_id and c2.is_base
    );
end;
$$;

grant execute on function public.seed_default_currencies(uuid)
  to authenticated, service_role;

-- (2) set_base_currency تُزامن businesses.currency مع الأساسية الجديدة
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

  update public.businesses b
     set currency = c.code,
         updated_at = now()
    from public.currencies c
   where b.id = v_business_id
     and c.id = p_currency_id;
end;
$$;

grant execute on function public.set_base_currency(uuid) to authenticated, service_role;

-- (3) إصلاح صفوف العملات القائمة في كل النشاطات (تصحيح أسماء/رموز SAR ونظيراتها)
select public.seed_default_currencies(id) from public.businesses;

-- تحقق: يجب أن يكون اسم SAR = ريال سعودي ورمزه ر.س في كل نشاط
select b.id as business_id, c.code, c.name, c.symbol, c.is_base
from public.currencies c
join public.businesses b on b.id = c.business_id
where upper(c.code) = 'SAR';
