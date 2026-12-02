-- ============================================================
-- 001_core_schema.sql
-- المخطط الأساسي لنظام ERP/POS المتعدد الأنشطة (Multi-Tenancy)
-- Shared Schema + business_id + RLS عبر auth.uid()
-- ============================================================

-- ------------------------------------------------------------
-- الإنومات (Enums)
-- ------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('owner', 'admin', 'manager', 'cashier', 'accountant', 'viewer');
  end if;
  if not exists (select 1 from pg_type where typname = 'contact_type') then
    create type public.contact_type as enum ('customer', 'supplier', 'both');
  end if;
  if not exists (select 1 from pg_type where typname = 'sale_status') then
    create type public.sale_status as enum ('draft', 'posted', 'void', 'refunded');
  end if;
  if not exists (select 1 from pg_type where typname = 'purchase_status') then
    create type public.purchase_status as enum ('draft', 'ordered', 'received', 'posted', 'void');
  end if;
  if not exists (select 1 from pg_type where typname = 'inventory_tx_type') then
    create type public.inventory_tx_type as enum ('purchase', 'sale', 'transfer_in', 'transfer_out', 'adjustment', 'stocktake', 'opening');
  end if;
  if not exists (select 1 from pg_type where typname = 'account_type') then
    create type public.account_type as enum ('asset', 'liability', 'equity', 'income', 'expense');
  end if;
  if not exists (select 1 from pg_type where typname = 'journal_source_type') then
    create type public.journal_source_type as enum ('sale', 'purchase', 'payment', 'transfer', 'manual');
  end if;
  if not exists (select 1 from pg_type where typname = 'payment_method') then
    create type public.payment_method as enum ('cash', 'card', 'bank_transfer', 'credit');
  end if;
  if not exists (select 1 from pg_type where typname = 'pos_session_status') then
    create type public.pos_session_status as enum ('open', 'closed', 'z_reported');
  end if;
end $$;

-- ------------------------------------------------------------
-- businesses
-- ------------------------------------------------------------
create table if not exists public.businesses (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  owner_id    uuid,                                   -- يملأ لاحقاً عبر trigger بعد أول مستخدم
  tax_number  text,
  currency    text not null default 'SAR',
  phone       text,
  email       text,
  address     text,
  logo_url    text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ------------------------------------------------------------
-- branches
-- ------------------------------------------------------------
create table if not exists public.branches (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name        text not null,
  code        text,
  address     text,
  phone       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create index if not exists branches_business_id_idx on public.branches (business_id);

-- ------------------------------------------------------------
-- profiles (مستخدمون — كل واحد ينتمي لنشاط تجاري واحد)
-- ------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  business_id uuid references public.businesses (id) on delete set null,
  branch_id   uuid references public.branches (id) on delete set null,
  full_name   text,
  role        public.user_role not null default 'viewer',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists profiles_business_id_idx on public.profiles (business_id);

-- trigger: إنشاء ملف مستخدم تلقائياً عند إنشاء حساب
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------
-- contacts (عملاء/موردون موحدون)
-- ------------------------------------------------------------
create table if not exists public.contacts (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses (id) on delete cascade,
  type          public.contact_type not null default 'customer',
  name          text not null,
  phone         text,
  email         text,
  address       text,
  tax_number    text,
  opening_balance numeric(15, 2) not null default 0,
  credit_limit  numeric(15, 2) not null default 0,
  notes         text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists contacts_business_id_idx on public.contacts (business_id);

-- ------------------------------------------------------------
-- units (وحدات القياس)
-- ------------------------------------------------------------
create table if not exists public.units (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name        text not null,          -- مثال: قطعة، كرتون
  abbreviation text not null,         -- مثال: قطعة، كرت
  precision   smallint not null default 0,   -- عدد الخانات العشرية
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create unique index if not exists units_business_name_uq on public.units (business_id, lower(name));
create index if not exists units_business_id_idx on public.units (business_id);

-- ------------------------------------------------------------
-- categories (التصنيفات)
-- ------------------------------------------------------------
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  parent_id   uuid references public.categories (id) on delete set null,
  name        text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create unique index if not exists categories_business_name_uq on public.categories (business_id, lower(name));
create index if not exists categories_business_id_idx on public.categories (business_id);

-- ------------------------------------------------------------
-- price_levels (مستويات الأسعار)
-- ------------------------------------------------------------
create table if not exists public.price_levels (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name        text not null,
  is_default  boolean not null default false,
  factor      numeric(6, 4) not null default 1,   -- مضاعف على السعر الأساسي
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create index if not exists price_levels_business_id_idx on public.price_levels (business_id);

-- ------------------------------------------------------------
-- products
-- ------------------------------------------------------------
create table if not exists public.products (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references public.businesses (id) on delete cascade,
  category_id      uuid references public.categories (id) on delete set null,
  unit_id          uuid references public.units (id) on delete set null,
  name             text not null,
  sku              text,
  barcode          text,
  description      text,
  image_url        text,
  cost_price       numeric(15, 2) not null default 0,
  track_inventory  boolean not null default true,
  reorder_level    numeric(15, 3) not null default 0,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (business_id, id)
);

create unique index if not exists products_business_sku_uq on public.products (business_id, sku) where sku is not null;
create index if not exists products_business_id_idx on public.products (business_id);
create index if not exists products_barcode_idx on public.products (barcode) where barcode is not null;

-- ------------------------------------------------------------
-- product_prices (أسعار المنتج حسب الوحدة ومستوى السعر)
-- ------------------------------------------------------------
create table if not exists public.product_prices (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses (id) on delete cascade,
  product_id     uuid not null references public.products (id) on delete cascade,
  unit_id        uuid not null references public.units (id) on delete cascade,
  price_level_id uuid references public.price_levels (id) on delete cascade,
  price          numeric(15, 2) not null default 0,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  unique (product_id, unit_id, price_level_id)
);

create index if not exists product_prices_business_id_idx on public.product_prices (business_id);

-- ------------------------------------------------------------
-- warehouses (المستودعات)
-- ------------------------------------------------------------
create table if not exists public.warehouses (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name        text not null,
  code        text,
  address     text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create unique index if not exists warehouses_business_name_uq on public.warehouses (business_id, lower(name));
create index if not exists warehouses_business_id_idx on public.warehouses (business_id);

-- ------------------------------------------------------------
-- inventory_batches (دفعات المخزون — مصدر FIFO/WAC)
-- ------------------------------------------------------------
create table if not exists public.inventory_batches (
  id                 uuid primary key default gen_random_uuid(),
  business_id        uuid not null references public.businesses (id) on delete cascade,
  product_id         uuid not null references public.products (id) on delete cascade,
  warehouse_id       uuid not null references public.warehouses (id) on delete cascade,
  quantity           numeric(15, 3) not null default 0,   -- الكمية الأصلية
  remaining_quantity numeric(15, 3) not null default 0,   -- الكمية المتبقية
  unit_cost          numeric(15, 2) not null default 0,
  received_at        timestamptz not null default now(),
  expiry_date        timestamptz,                          -- للصيدليات والمواد القابلة للتلف
  source_type        public.inventory_tx_type not null default 'purchase',
  source_id          uuid,                                 -- مرجع فاتورة الشراء أو التحويل...
  created_at         timestamptz not null default now()
);

create index if not exists inventory_batches_product_wh_idx
  on public.inventory_batches (business_id, product_id, warehouse_id);
create index if not exists inventory_batches_remaining_idx
  on public.inventory_batches (business_id, product_id, warehouse_id, remaining_quantity);

-- ------------------------------------------------------------
-- inventory (المخزون الحالي لكل منتج/مستودع)
-- ------------------------------------------------------------
create table if not exists public.inventory (
  business_id    uuid not null,
  product_id     uuid not null,
  warehouse_id   uuid not null,
  quantity_on_hand    numeric(15, 3) not null default 0,
  reserved_quantity   numeric(15, 3) not null default 0,
  reorder_level       numeric(15, 3) not null default 0,
  updated_at     timestamptz not null default now(),
  primary key (business_id, product_id, warehouse_id),
  foreign key (business_id, product_id) references public.products (business_id, id) on delete cascade,
  foreign key (warehouse_id) references public.warehouses (id) on delete cascade
);

-- ------------------------------------------------------------
-- inventory_transactions (سجل حركات المخزون)
-- ------------------------------------------------------------
create table if not exists public.inventory_transactions (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  warehouse_id uuid not null references public.warehouses (id) on delete cascade,
  product_id  uuid not null references public.products (id) on delete cascade,
  type        public.inventory_tx_type not null,
  quantity    numeric(15, 3) not null,
  unit_cost   numeric(15, 2) not null default 0,
  reference   text,                              -- نص وصفي أو رقم مرجعي
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now()
);

create index if not exists inventory_transactions_product_idx on public.inventory_transactions (business_id, product_id, created_at desc);

-- ------------------------------------------------------------
-- sale_invoices + sale_invoice_lines
-- ------------------------------------------------------------
create table if not exists public.sale_invoices (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references public.businesses (id) on delete cascade,
  invoice_number   text not null,
  contact_id       uuid references public.contacts (id) on delete set null,
  warehouse_id     uuid not null references public.warehouses (id),
  branch_id        uuid references public.branches (id) on delete set null,
  pos_session_id   uuid,
  date             timestamptz not null default now(),
  is_pos           boolean not null default false,
  status           public.sale_status not null default 'draft',
  subtotal         numeric(15, 2) not null default 0,
  discount_total   numeric(15, 2) not null default 0,
  tax_total        numeric(15, 2) not null default 0,
  total            numeric(15, 2) not null default 0,
  paid_amount      numeric(15, 2) not null default 0,
  idempotency_key  text,
  created_by       uuid references public.profiles (id),
  created_at       timestamptz not null default now(),
  unique (business_id, invoice_number),
  unique (business_id, idempotency_key)
);

create index if not exists sale_invoices_business_date_idx on public.sale_invoices (business_id, created_at desc);

create table if not exists public.sale_invoice_lines (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references public.businesses (id) on delete cascade,
  sale_invoice_id  uuid not null references public.sale_invoices (id) on delete cascade,
  product_id       uuid not null references public.products (id),
  unit_id          uuid references public.units (id),
  quantity         numeric(15, 3) not null,
  unit_price       numeric(15, 2) not null default 0,
  unit_cost        numeric(15, 2) not null default 0,
  discount_amount  numeric(15, 2) not null default 0,
  total_price      numeric(15, 2) not null default 0,
  profit           numeric(15, 2) not null default 0
);

create index if not exists sale_invoice_lines_invoice_idx on public.sale_invoice_lines (sale_invoice_id);

-- ------------------------------------------------------------
-- pos_sessions (جلسات نقطة البيع)
-- ------------------------------------------------------------
create table if not exists public.pos_sessions (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses (id) on delete cascade,
  branch_id     uuid references public.branches (id),
  cashier_id    uuid references public.profiles (id),
  opened_at     timestamptz not null default now(),
  closed_at     timestamptz,
  opening_cash  numeric(15, 2) not null default 0,
  closing_cash  numeric(15, 2),
  status        public.pos_session_status not null default 'open'
);

create index if not exists pos_sessions_business_idx on public.pos_sessions (business_id, status);

-- ------------------------------------------------------------
-- purchase_invoices + purchase_invoice_lines
-- ------------------------------------------------------------
create table if not exists public.purchase_invoices (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references public.businesses (id) on delete cascade,
  invoice_number  text not null,
  supplier_id     uuid references public.contacts (id) on delete set null,
  warehouse_id    uuid references public.warehouses (id),
  branch_id       uuid references public.branches (id) on delete set null,
  date            timestamptz not null default now(),
  status          public.purchase_status not null default 'draft',
  subtotal        numeric(15, 2) not null default 0,
  discount_total  numeric(15, 2) not null default 0,
  tax_total       numeric(15, 2) not null default 0,
  total           numeric(15, 2) not null default 0,
  paid_amount     numeric(15, 2) not null default 0,
  created_by      uuid references public.profiles (id),
  created_at      timestamptz not null default now(),
  unique (business_id, invoice_number)
);

create index if not exists purchase_invoices_business_date_idx on public.purchase_invoices (business_id, created_at desc);

create table if not exists public.purchase_invoice_lines (
  id                  uuid primary key default gen_random_uuid(),
  business_id         uuid not null references public.businesses (id) on delete cascade,
  purchase_invoice_id uuid not null references public.purchase_invoices (id) on delete cascade,
  product_id          uuid not null references public.products (id),
  unit_id             uuid references public.units (id),
  quantity            numeric(15, 3) not null,
  unit_cost           numeric(15, 2) not null default 0,
  discount_amount     numeric(15, 2) not null default 0,
  total_price         numeric(15, 2) not null default 0
);

create index if not exists purchase_invoice_lines_invoice_idx on public.purchase_invoice_lines (purchase_invoice_id);

-- ------------------------------------------------------------
-- accounts (شجرة الحسابات)
-- ------------------------------------------------------------
create table if not exists public.accounts (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses (id) on delete cascade,
  parent_id    uuid references public.accounts (id) on delete set null,
  code         text not null,
  name         text not null,
  type         public.account_type not null,
  is_cash      boolean not null default false,
  is_bank      boolean not null default false,
  is_system    boolean not null default false,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (business_id, code)
);

create index if not exists accounts_business_id_idx on public.accounts (business_id);

-- ------------------------------------------------------------
-- journal_entries + journal_entry_lines
-- ------------------------------------------------------------
create table if not exists public.journal_entries (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses (id) on delete cascade,
  entry_number  text not null,
  date          timestamptz not null default now(),
  description   text,
  total_debit   numeric(15, 2) not null default 0,
  total_credit  numeric(15, 2) not null default 0,
  is_posted     boolean not null default false,
  source_type   public.journal_source_type not null default 'manual',
  source_id     uuid,
  branch_id     uuid references public.branches (id) on delete set null,
  posted_at     timestamptz,
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  unique (business_id, entry_number)
);

create index if not exists journal_entries_business_date_idx on public.journal_entries (business_id, date desc);

create table if not exists public.journal_entry_lines (
  id                 uuid primary key default gen_random_uuid(),
  business_id        uuid not null references public.businesses (id) on delete cascade,
  journal_entry_id   uuid not null references public.journal_entries (id) on delete cascade,
  account_id         uuid not null references public.accounts (id),
  debit              numeric(15, 2) not null default 0,
  credit             numeric(15, 2) not null default 0,
  description        text,
  constraint journal_entry_lines_balanced check (debit = 0 or credit = 0)
);

create index if not exists journal_entry_lines_entry_idx on public.journal_entry_lines (journal_entry_id);

-- ------------------------------------------------------------
-- payments (سندات قبض/صرف)
-- ------------------------------------------------------------
create table if not exists public.payments (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  type        text not null check (type in ('in', 'out')),
  method      public.payment_method not null default 'cash',
  amount      numeric(15, 2) not null check (amount > 0),
  contact_id  uuid references public.contacts (id) on delete set null,
  invoice_id  uuid,
  reference   text,
  paid_at     timestamptz not null default now(),
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now()
);

create index if not exists payments_business_date_idx on public.payments (business_id, paid_at desc);

-- ------------------------------------------------------------
-- stock_transfers (تحويلات المخزون بين المستودعات)
-- ------------------------------------------------------------
create table if not exists public.stock_transfers (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references public.businesses (id) on delete cascade,
  from_warehouse_id uuid not null references public.warehouses (id),
  to_warehouse_id   uuid not null references public.warehouses (id),
  date              timestamptz not null default now(),
  status            text not null default 'pending' check (status in ('pending', 'completed', 'cancelled')),
  reference         text,
  created_by        uuid references public.profiles (id),
  created_at        timestamptz not null default now(),
  check (from_warehouse_id <> to_warehouse_id)
);

create table if not exists public.stock_transfer_lines (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references public.businesses (id) on delete cascade,
  stock_transfer_id uuid not null references public.stock_transfers (id) on delete cascade,
  product_id        uuid not null references public.products (id),
  quantity          numeric(15, 3) not null check (quantity > 0)
);

-- ------------------------------------------------------------
-- stocktakes (الجرد)
-- ------------------------------------------------------------
create table if not exists public.stocktakes (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses (id) on delete cascade,
  warehouse_id uuid not null references public.warehouses (id),
  date         timestamptz not null default now(),
  status       text not null default 'open' check (status in ('open', 'completed', 'cancelled')),
  created_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now()
);

create table if not exists public.stocktake_lines (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses (id) on delete cascade,
  stocktake_id   uuid not null references public.stocktakes (id) on delete cascade,
  product_id     uuid not null references public.products (id),
  expected_qty   numeric(15, 3) not null default 0,
  counted_qty    numeric(15, 3) not null default 0,
  difference_qty numeric(15, 3) not null default 0,
  notes          text
);

-- ------------------------------------------------------------
-- settings (إعدادات النشاط التجاري — حسابات القيد التلقائي...)
-- ------------------------------------------------------------
create table if not exists public.settings (
  business_id uuid not null references public.businesses (id) on delete cascade,
  key         text not null,
  value       jsonb,
  updated_at  timestamptz not null default now(),
  primary key (business_id, key)
);