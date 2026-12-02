-- 20260917000400_product_card_options.sql
-- المرحلة 04: نوع المادة والخيارات الأساسية.

do $$ begin
  create type public.item_type as enum ('inventory', 'service', 'fixed_asset');
exception
  when duplicate_object then null;
end $$;

alter table public.products
  add column if not exists item_type public.item_type not null default 'inventory',
  add column if not exists has_production_date boolean not null default false,
  add column if not exists has_expiry_date boolean not null default false,
  add column if not exists is_hidden_in_search boolean not null default false;

alter table public.product_units
  add column if not exists is_flexible boolean not null default false;