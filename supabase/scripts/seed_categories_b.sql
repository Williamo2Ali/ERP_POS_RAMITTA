-- ============================================================
-- seed_categories_b.sql
-- إضافة 5 فئات مختلفة إلى متجر b@test.com
-- (فئات غير مذكورة في seed_categories_a)
--
-- business_id: c4b1fa36-e648-4ca0-a1cd-41bdfc1b9070
-- user_id:     4e24ce11-344f-4ca5-a73a-5309e457aaaa
--
-- التشغيل: من SQL Editor في Supabase
-- السكربت آمن لإعادة التشغيل (يتخطّى الموجود بنفس الاسم)
-- ============================================================

do $$
declare
  v_biz uuid := 'c4b1fa36-e648-4ca0-a1cd-41bdfc1b9070';
begin
  insert into public.categories (business_id, name)
  select v_biz, t.name
  from (values
    ('مشروبات الطاقة'),
    ('usb وأجهزة إلكترونية'),
    ('خضروات مجمدة'),
    ('هدايا ومستلزمات تغليف'),
    ('products for pets')
  ) as t(name)
  where not exists (
    select 1 from public.categories c
    where c.business_id = v_biz
      and lower(c.name) = lower(t.name)
  );

  raise notice 'تم إنشاء التصنيفات الناقصة للمتجر % بنجاح.', v_biz;
end $$;
