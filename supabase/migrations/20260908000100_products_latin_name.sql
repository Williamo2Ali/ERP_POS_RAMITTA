-- 09808000100_products_latin_name.sql
-- اسم المادة باللاتينية (اختياري) للبحث والمخزون التقني — يُعرض لا كسطر ثانٍ.

alter table public.products
  add column if not exists name_latin text;

create index if not exists products_name_latin_idx
  on public.products (business_id, name_latin)
  where name_latin is not null;