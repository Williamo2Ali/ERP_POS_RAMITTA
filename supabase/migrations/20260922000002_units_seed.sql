-- ============================================================
-- 20260922000002_units_seed.sql
-- بذر الوحدات الشائعة لقياس المواد لكل نشاط تجاري — بنمط العملات
-- (currency_seed.sql):
--   - يضيف 19 وحدة شائعة (قطعة، دزينة، كيلوجرام...) للمتجر الجديد
--   - idempotent: on conflict (business_id, lower(name)) do nothing
--   - trigger AFTER INSERT ON businesses يغطي register_business وأي إدراج مباشر
--   - backfill لكل المتاجر الحالية (لا حاجة لأي زر في صفحة الوحدات)
-- يعتمد على عمود description (20260922000001) — يُنفَّذ بعده.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- دالة البذر: تدرج الوحدات الشائعة لنشاط معين بأمان
-- ------------------------------------------------------------
create or replace function public.seed_default_units(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_business_id is null then
    return;
  end if;

  insert into public.units (business_id, name, abbreviation, description)
  select p_business_id, v.name, v.abbreviation, v.description
  from (
    values
      ('قطعة',        'pcs',    'وحدة مفردة للعدد'),
      ('دزينة',       'dozen',  '12 قطعة معاً'),
      ('كروز',        'cruz',   '10 قطع معاً'),
      ('زوج',         'pair',   'قطعتان تباعان معاً'),
      ('طقم',         'set',    'مجموعة قطع تباع معاً'),
      ('علبة',        'box',    'صندوق صغير'),
      ('كرتونة',      'ctn',    'صندوق كرتوني كبير'),
      ('عبوة',        'pack',   'تغليف جاهز'),
      ('كيس',         'bag',    'تعبئة بأكياس'),
      ('قنينة',       'bottle', 'تعبئة بقنانٍ'),
      ('علبة معدنية', 'can',    'تعبئة بعلب معدنية'),
      ('كيلوجرام',    'kg',     'وحدة وزن تساوي 1000 جرام'),
      ('جرام',        'g',      'وحدة وزن صغيرة'),
      ('طن',          'ton',    'وحدة وزن تساوي 1000 كيلوجرام'),
      ('متر',         'm',      'وحدة طول'),
      ('سنتيمتر',     'cm',     'وحدة طول صغيرة'),
      ('لتر',         'l',      'وحدة سعة للسوائل'),
      ('مليلتر',      'ml',     'وحدة سعة صغيرة'),
      ('لفافة',       'roll',   'ملفوف — أقمشة أو ورق أو ما شابه')
  ) as v(name, abbreviation, description)
  -- عند تكرار الاسم: نتجاهل (لا نمسّ التعديلات اليدوية)
  on conflict (business_id, lower(name)) do nothing;
end;
$$;

grant execute on function public.seed_default_units(uuid)
  to authenticated, service_role;

-- بذر الوحدات لكل النشاطات الموجودة حالياً
select public.seed_default_units(id) from public.businesses;

-- بذر تلقائي لكل نشاط جديد (يغطي register_business و أي إدراج مباشر)
create or replace function public.seed_default_units_trigger_fn()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.seed_default_units(new.id);
  return new;
end;
$$;

grant execute on function public.seed_default_units_trigger_fn()
  to authenticated, service_role;

drop trigger if exists trg_units_seed_on_business on public.businesses;
create trigger trg_units_seed_on_business
  after insert on public.businesses
  for each row
  execute function public.seed_default_units_trigger_fn();

commit;