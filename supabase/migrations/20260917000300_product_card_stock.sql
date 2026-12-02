-- 20260917000300_product_card_stock.sql
-- المرحلة 03: حدود التخزين والهدايا الخاصة بالمادة.

alter table public.products
  add column if not exists min_stock numeric(15,3) not null default 0,
  add column if not exists max_stock numeric(15,3) not null default 0,
  add column if not exists reorder_quantity numeric(15,3) not null default 0,
  add column if not exists gift_quantity numeric(15,3) not null default 0,
  add column if not exists gift_per_quantity numeric(15,3) not null default 0;