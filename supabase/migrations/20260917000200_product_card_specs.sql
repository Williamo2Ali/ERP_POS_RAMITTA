-- 20260917000200_product_card_specs.sql
-- المرحلة 02: المواصفات الثمانية الإضافية لبطاقة المادة.

alter table public.products
  add column if not exists spec_size text,
  add column if not exists spec_source text,
  add column if not exists spec_location text,
  add column if not exists spec_manufacturer text,
  add column if not exists spec_color text,
  add column if not exists spec_origin text,
  add column if not exists spec_quality text,
  add column if not exists spec_model text;