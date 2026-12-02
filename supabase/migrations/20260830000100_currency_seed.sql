-- ============================================================
-- currency_seed.sql
-- بذر العملات الافتراضية (العربية + العالمية) لكل نشاط تجاري
--  - يضيف فقط العملات غير الموجودة (idempotent)
--  - يحافظ على العملة الأساسية الحالية ولا يغيّر أسعار الصرف
--  - يشغّل trigger لكل نشاط جديد يُنشأ لاحقاً (register_business)
-- ============================================================

-- دالة البذر: تدرج 13 عملة افتراضية لنشاط معين بأمان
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
  -- عند تكرار الكود: نكتفي بتحديث الاسم/الرمز بالصيغة العربية الصحيحة
  -- (إصلاح أي صفٍ أُنشئ سابقاً بالاسم = الكود مثل SAR) دون المساس بالأسعار
  -- أو حالة كونها أساسية.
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

-- نسخة آمنة للاستدعاء من الواجهة: تتعامل مع نشاط المستخدم الحالي فقط
create or replace function public.seed_my_currencies()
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
  perform public.seed_default_currencies(v_business_id);
end;
$$;

grant execute on function public.seed_my_currencies() to authenticated, service_role;

-- بذر العملات لكل النشاطات الموجودة حالياً
select public.seed_default_currencies(id) from public.businesses;

-- بذر تلقائي لكل نشاط جديد (يغطي register_business و أي إدراج مباشر)
create or replace function public.seed_default_currencies_trigger_fn()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.seed_default_currencies(new.id);
  return new;
end;
$$;

drop trigger if exists trg_currencies_seed_on_business on public.businesses;
create trigger trg_currencies_seed_on_business
  after insert on public.businesses
  for each row
  execute function public.seed_default_currencies_trigger_fn();
