-- 20260917000100_product_card_code.sql
-- المرحلة 01: رمز المادة `code` — إلزامي وفريد (قرار 2026-09-17).
-- ملاحظة: البيانات الحالية تجريبية فقط، لذلك يتم سدها برمز فريد قصير
-- (MAT- N) بدل coalesce(sku,'') الذي ينتج '' مكرراً يخالف الفهرس الفريد.

alter table public.products
  add column if not exists code text;

update public.products p
set code = 'MAT-' || t.rn
from (
  select id,
         row_number() over (partition by business_id order by created_at, id) as rn
  from public.products
  where code is null
) t
where p.id = t.id;

alter table public.products
  alter column code set not null;

create unique index if not exists products_business_code_uq
  on public.products (business_id, code)
  where code is not null;