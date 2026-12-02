-- ============================================================
-- seed_categories_store2.sql
-- إضافة 5 تصنيفات (مختلفة عن المتجر الأول) إلى المتجر الثاني
--
-- المتجر: c4b1fa36-e648-4ca0-a1cd-41bdfc1b9070
-- المالك: 4e24ce11-344f-4ca5-a73a-5309e457aaaa (a@test.com)
--
-- آمن لإعادة التشغيل (يتخطّى الموجود بنفس الاسم).
-- ============================================================

insert into public.categories (business_id, name)
select 'c4b1fa36-e648-4ca0-a1cd-41bdfc1b9070'::uuid, t.name
from (values
  ('مشروبات 에너지'),
  ('уважаемые और أسماك'),
  ('أعشاب طبية وnatural'),
  ('توابل مغربية'),
  ('ミルク وомégα')
) as t(name)
where not exists (
  select 1 from public.categories c
  where c.business_id = 'c4b1fa36-e648-4ca0-a1cd-41bdfc1b9070'::uuid
    and lower(c.name) = lower(t.name)
);
