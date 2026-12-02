-- 20260917001000_product_units_default.sql
-- المرحلة 11: الوحدة الافتراضية للمادة (وحدة افتراضية واحدة كحد أقصى لكل مادة).

alter table public.product_units
  add column if not exists is_default boolean not null default false;

update public.product_units pu
  set is_default = true
  where pu.is_base
    and not exists (
      select 1
      from public.product_units x
      where x.product_id = pu.product_id
        and x.is_default
    );

create unique index if not exists product_units_one_default_uq
  on public.product_units (product_id) where is_default;
