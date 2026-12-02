-- ============================================================
-- currency_subunit_fields.sql
-- حقول «أجزاء العملة» + جمع الاسم — لتمكين التفقيط المحاسبي
-- الرسمي (مثال: «فقط أربعة وخمسون درهماً واثنان وخمسون فلساً لا غير»).
--   name_plural            : جمع الاسم الرئيسي للعملة (دراهم/ليرات).
--   subunit_name_ar        : اسم الجزء مفرداً (فلس/هللة/قرش).
--   subunit_name_ar_plural : اسم الجزء جمعاً (فلوس/هللات/قروش).
--   subunit_name_en        : اسم الجزء بالإنجليزية (Fils/Halala…).
--   subunit_symbol         : الرمز الاختصاري للجزء (إن وجد).
--   subunit_divisor        : عدد أجزاء العملة الواحدة (100 افتراضياً،
--                            1000 لدينار الكويت/العراق وريال عُمان والبحرين).
-- تُنفَّذ يدوياً من SQL Editor (بصلاحية postgres) كبقية هجرات العملات.
-- إعادة التشغيل آمنة (idempotent).
-- ============================================================

alter table public.currencies
  add column if not exists name_plural            text,
  add column if not exists subunit_name_ar        text,
  add column if not exists subunit_name_ar_plural text,
  add column if not exists subunit_name_en        text,
  add column if not exists subunit_symbol         text,
  add column if not exists subunit_divisor        int not null default 100;

-- ------------------------------------------------------------
-- مصدر الحقيقة الواحد لبيانات أجزاء العملات الشائعة
-- يُطبَّق على صفوف أي نشاط (COALESCE حتى لا تُمسَّ التخصيصات الحالية).
-- ------------------------------------------------------------
create or replace function public.apply_currency_parts(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_business_id is null then
    return;
  end if;

  update public.currencies c
     set name = v.name,
         symbol = v.symbol,
         name_plural            = coalesce(c.name_plural, v.name_plural),
         subunit_name_ar        = coalesce(c.subunit_name_ar, v.subunit_name_ar),
         subunit_name_ar_plural = coalesce(c.subunit_name_ar_plural, v.subunit_name_ar_plural),
         subunit_name_en        = coalesce(c.subunit_name_en, v.subunit_name_en),
         subunit_symbol         = coalesce(c.subunit_symbol, v.subunit_symbol),
         subunit_divisor        = coalesce(c.subunit_divisor, v.subunit_divisor)
    from (
      values
        ('AED', 'درهم إماراتي',   'دراهم إماراتية', 'د.إ', 'فلس',    'فلوس',  'Fils',    null::text, 100),
        ('SAR', 'ريال سعودي',     'ريالات سعودية',  'ر.س', 'هللة',   'هللات', 'Halala',  null::text, 100),
        ('BHD', 'دينار بحريني',   'دنانير بحرينية', 'د.ب', 'فلس',    'فلوس',  'Fils',    null::text, 1000),
        ('QAR', 'ريال قطري',      'ريالات قطرية',   'ر.ق', 'درهم',   'دراهم', 'Dirham',  null::text, 100),
        ('JOD', 'دينار أردني',    'دنانير أردنية',  'د.أ', 'فلس',    'فلوس',  'Fils',    null::text, 100),
        ('IQD', 'دينار عراقي',    'دنانير عراقية',  'د.ع', 'فلس',    'فلوس',  'Fils',    null::text, 1000),
        ('KWD', 'دينار كويتي',    'دنانير كويتية',  'د.ك', 'فلس',    'فلوس',  'Fils',    null::text, 1000),
        ('OMR', 'ريال عماني',     'ريالات عمانية',  'ر.ع', 'بيسة',   'بيسات', 'Baisa',   null::text, 1000),
        ('SYP', 'ليرة سورية',     'ليرات سورية',    'ل.س', 'قرش',    'قروش',  'Piastre', null::text, 100),
        ('LBP', 'ليرة لبنانية',   'ليرات لبنانية',  'ل.ل', 'قرش',    'قروش',  'Piastre', null::text, 100),
        ('USD', 'دولار أمريكي',   'دولارات أمريكية', '$',   'سنت',   'سنتات', 'Cent',    '¢',        100),
        ('EUR', 'يورو',           'يورو',           '€',   'سنت',   'سنتات', 'Cent',    '¢',        100),
        ('TRY', 'ليرة تركية',     'ليرات تركية',    '₺',   'قرش',    'قروش',  'Kuruş',   null::text, 100)
    ) as v(code, name, name_plural, symbol, subunit_name_ar, subunit_name_ar_plural, subunit_name_en, subunit_symbol, subunit_divisor)
   where c.business_id = p_business_id
     and upper(c.code) = upper(btrim(v.code));
end;
$$;

grant execute on function public.apply_currency_parts(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- تطبيق على كل النشاطات الموجودة الآن
-- ------------------------------------------------------------
select public.apply_currency_parts(id) from public.businesses;

-- ------------------------------------------------------------
-- تحديث بذر العملات الافتراضية ليغطي الحقول الجديدة أيضاً
-- (يُستدعى تلقائياً لكل نشاط جديد عبر trigger في currency_seed).
-- ------------------------------------------------------------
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

  -- ملء أجزاء العملة/الجمع للأسماء
  perform public.apply_currency_parts(p_business_id);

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