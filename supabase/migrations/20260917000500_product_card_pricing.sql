-- 20260917000500_product_card_pricing.sql
-- المرحلة 05: سياسة التسعير والعملة وسعر التعادل والضريبة.

do $$ begin
  create type public.pricing_policy as enum ('real', 'max', 'average', 'last_purchase', 'default');
exception
  when duplicate_object then null;
end $$;

alter table public.products
  add column if not exists pricing_policy public.pricing_policy not null default 'real',
  add column if not exists currency text,
  add column if not exists exchange_rate numeric(15, 6) not null default 1,
  add column if not exists vat_rate numeric(6, 3) not null default 0;