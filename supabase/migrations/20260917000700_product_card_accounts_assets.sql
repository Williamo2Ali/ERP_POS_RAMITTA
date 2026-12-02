-- 20260917000700_product_card_accounts_assets.sql
-- المرحلة 08: الحسابات الافتراضية للمادة وحقول الأصول الثابتة.

alter table public.products
  add column if not exists revenue_account_id uuid references public.accounts (id) on delete set null,
  add column if not exists cogs_account_id uuid references public.accounts (id) on delete set null,
  add column if not exists inventory_account_id uuid references public.accounts (id) on delete set null,
  add column if not exists purchase_account_id uuid references public.accounts (id) on delete set null,
  add column if not exists asset_account_id uuid references public.accounts (id) on delete set null,
  add column if not exists depreciation_account_id uuid references public.accounts (id) on delete set null,
  add column if not exists accumulated_depreciation_account_id uuid references public.accounts (id) on delete set null,
  add column if not exists depreciation_method text not null default 'straight_line',
  add column if not exists useful_life numeric(15, 2);