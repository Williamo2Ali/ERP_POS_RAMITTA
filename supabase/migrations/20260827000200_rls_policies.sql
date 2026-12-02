-- ============================================================
-- 002_rls_policies.sql
-- تفعيل RLS على جميع الجداول مع سياسات تعتمد على auth.uid()
-- Shared Schema + business_id
-- ============================================================

-- ------------------------------------------------------------
-- دوال مساعدة لسياسات RLS
-- ------------------------------------------------------------
create or replace function public.get_my_business_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.business_id
  from public.profiles p
  where p.id = auth.uid()
  limit 1;
$$;

create or replace function public.get_my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role::text
  from public.profiles p
  where p.id = auth.uid()
  limit 1;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.get_my_role() in ('owner', 'admin', 'manager'), false);
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.get_my_role() = 'owner', false);
$$;

-- ------------------------------------------------------------
-- دالة إنشاء الشركة وبيئتها الأولية (تُستخدم عند التفعيل الأول)
-- ------------------------------------------------------------
create or replace function public.register_business(
  p_name text,
  p_currency text default 'SAR'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid;
  v_branch_id uuid;
  v_warehouse_id uuid;
begin
  if auth.uid() is null then
    raise exception 'غير مصرح';
  end if;

  insert into public.businesses (name, owner_id, currency)
  values (p_name, auth.uid(), coalesce(p_currency, 'SAR'))
  returning id into v_business_id;

  insert into public.branches (business_id, name, code)
  values (v_business_id, 'الفرع الرئيسي', 'Main')
  returning id into v_branch_id;

  insert into public.warehouses (business_id, name, code)
  values (v_business_id, 'المستودع الرئيسي', 'Main')
  returning id into v_warehouse_id;

  update public.profiles
  set business_id = v_business_id, role = 'owner', branch_id = v_branch_id
  where id = auth.uid();

  -- شجرة حسابات أولية مبسطة
  insert into public.accounts (business_id, code, name, type, is_cash, is_system) values
    (v_business_id, '1000', 'الصندوق', 'asset', true,  true),
    (v_business_id, '1100', 'المخزون', 'asset', false, true),
    (v_business_id, '2000', 'الموردون', 'liability', false, true),
    (v_business_id, '3000', 'رأس المال', 'equity', false, true),
    (v_business_id, '4000', 'المبيعات', 'income', false, true),
    (v_business_id, '4001', 'خصومات المبيعات', 'income', false, true),
    (v_business_id, '5000', 'تكلفة البضاعة المباعة', 'expense', false, true),
    (v_business_id, '5001', 'مصاريف التشغيل', 'expense', false, true);

  insert into public.price_levels (business_id, name, is_default, factor) values
    (v_business_id, 'سعر البيع', true, 1),
    (v_business_id, 'سعر المستهلك', false, 1),
    (v_business_id, 'سعر الجملة', false, 1),
    (v_business_id, 'سعر نصف الجملة', false, 1),
    (v_business_id, 'سعر الموزع', false, 1),
    (v_business_id, 'سعر المفرق', false, 1),
    (v_business_id, 'سعر التصدير', false, 1);

  -- حسابات القيد التلقائي الافتراضية
  insert into public.settings (business_id, key, value) values
    (v_business_id, 'cash_account_id', to_jsonb((select id from public.accounts where business_id = v_business_id and code = '1000'))),
    (v_business_id, 'inventory_account_id', to_jsonb((select id from public.accounts where business_id = v_business_id and code = '1100'))),
    (v_business_id, 'sales_income_account_id', to_jsonb((select id from public.accounts where business_id = v_business_id and code = '4000'))),
    (v_business_id, 'cogs_account_id', to_jsonb((select id from public.accounts where business_id = v_business_id and code = '5000')));

  return v_business_id;
end;
$$;

grant execute on function public.register_business(text, text) to authenticated;
grant execute on function public.register_business(text, text) to service_role;

-- ------------------------------------------------------------
-- تفعيل RLS
-- ------------------------------------------------------------
alter table public.businesses              enable row level security;
alter table public.branches                enable row level security;
alter table public.profiles                enable row level security;
alter table public.contacts                enable row level security;
alter table public.units                   enable row level security;
alter table public.categories              enable row level security;
alter table public.price_levels            enable row level security;
alter table public.products                enable row level security;
alter table public.product_prices          enable row level security;
alter table public.warehouses              enable row level security;
alter table public.inventory_batches       enable row level security;
alter table public.inventory               enable row level security;
alter table public.inventory_transactions  enable row level security;
alter table public.sale_invoices           enable row level security;
alter table public.sale_invoice_lines      enable row level security;
alter table public.pos_sessions            enable row level security;
alter table public.purchase_invoices       enable row level security;
alter table public.purchase_invoice_lines  enable row level security;
alter table public.accounts                enable row level security;
alter table public.journal_entries         enable row level security;
alter table public.journal_entry_lines     enable row level security;
alter table public.payments                enable row level security;
alter table public.stock_transfers         enable row level security;
alter table public.stock_transfer_lines    enable row level security;
alter table public.stocktakes              enable row level security;
alter table public.stocktake_lines         enable row level security;
alter table public.settings                enable row level security;

-- ------------------------------------------------------------
-- سياسة قراءة عامة لنشاط تجاري واحد
-- ------------------------------------------------------------
-- تُستخدم نفس السياسة لأغلب الجداول: الأعضاء فقط
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'branches', 'contacts', 'units', 'categories',
    'price_levels', 'products', 'product_prices', 'warehouses',
    'inventory_batches', 'inventory', 'inventory_transactions',
    'sale_invoices', 'sale_invoice_lines', 'pos_sessions',
    'purchase_invoices', 'purchase_invoice_lines', 'accounts',
    'journal_entries', 'journal_entry_lines', 'payments',
    'stock_transfers', 'stock_transfer_lines', 'stocktakes', 'stocktake_lines'
  ]
  loop
    execute format('drop policy if exists "business_members_select_%s" on public.%I;', tbl, tbl);
    execute format(
      'create policy "business_members_select_%s" on public.%I
         for select using (business_id = public.get_my_business_id());',
      tbl, tbl
    );
  end loop;
end $$;

-- settings: قراءة الأعضاء
drop policy if exists "business_members_select_settings" on public.settings;
create policy "business_members_select_settings"
  on public.settings for select
  using (business_id = public.get_my_business_id());

-- businesses: قراءتها عبر عمود المفتاح id
drop policy if exists "members_select_businesses" on public.businesses;
create policy "members_select_businesses"
  on public.businesses for select
  using (id = public.get_my_business_id());

-- ------------------------------------------------------------
-- سياسات الكتابة: مديرو النشاط (owner/admin/manager)
-- ------------------------------------------------------------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'branches', 'contacts', 'units', 'categories', 'price_levels',
    'products', 'product_prices', 'warehouses', 'inventory_batches',
    'inventory', 'inventory_transactions', 'purchase_invoices',
    'purchase_invoice_lines', 'accounts', 'stock_transfers',
    'stock_transfer_lines', 'stocktakes', 'stocktake_lines'
  ]
  loop
    execute format('drop policy if exists "managers_insert_%s" on public.%I;', tbl, tbl);
    execute format(
      'create policy "managers_insert_%s" on public.%I
         for insert with check (business_id = public.get_my_business_id() and public.is_admin());',
      tbl, tbl
    );
    execute format('drop policy if exists "managers_update_%s" on public.%I;', tbl, tbl);
    execute format(
      'create policy "managers_update_%s" on public.%I
         for update using (business_id = public.get_my_business_id() and public.is_admin());',
      tbl, tbl
    );
    execute format('drop policy if exists "managers_delete_%s" on public.%I;', tbl, tbl);
    execute format(
      'create policy "managers_delete_%s" on public.%I
         for delete using (business_id = public.get_my_business_id() and public.is_admin());',
      tbl, tbl
    );
  end loop;
end $$;

-- سجلات القيود والمدفوعات: محاسب أو مدير
drop policy if exists "writes_journal_entries" on public.journal_entries;
create policy "writes_journal_entries" on public.journal_entries
  for all using (
    business_id = public.get_my_business_id()
    and coalesce(public.get_my_role() in ('owner','admin','manager','accountant'), false)
  ) with check (
    business_id = public.get_my_business_id()
    and coalesce(public.get_my_role() in ('owner','admin','manager','accountant'), false)
  );

drop policy if exists "writes_journal_entry_lines" on public.journal_entry_lines;
create policy "writes_journal_entry_lines" on public.journal_entry_lines
  for all using (
    business_id = public.get_my_business_id()
    and coalesce(public.get_my_role() in ('owner','admin','manager','accountant'), false)
  ) with check (
    business_id = public.get_my_business_id()
    and coalesce(public.get_my_role() in ('owner','admin','manager','accountant'), false)
  );

drop policy if exists "writes_payments" on public.payments;
create policy "writes_payments" on public.payments
  for all using (
    business_id = public.get_my_business_id()
    and coalesce(public.get_my_role() in ('owner','admin','manager','accountant'), false)
  ) with check (
    business_id = public.get_my_business_id()
    and coalesce(public.get_my_role() in ('owner','admin','manager','accountant'), false)
  );

-- ------------------------------------------------------------
-- المبيعات: البيع الآلي يكون عبر RPC فقط (process_sale).
-- الإدراج المباشر مسموح لمديري النشاط فقط (فواتير يدوية).
-- ------------------------------------------------------------
drop policy if exists "managers_insert_sale_invoices" on public.sale_invoices;
create policy "managers_insert_sale_invoices" on public.sale_invoices
  for insert with check (
    business_id = public.get_my_business_id() and public.is_admin()
  );
drop policy if exists "managers_update_sale_invoices" on public.sale_invoices;
create policy "managers_update_sale_invoices" on public.sale_invoices
  for update using (
    business_id = public.get_my_business_id() and public.is_admin()
  );
drop policy if exists "managers_delete_sale_invoices" on public.sale_invoices;
create policy "managers_delete_sale_invoices" on public.sale_invoices
  for delete using (
    business_id = public.get_my_business_id() and public.is_admin()
  );

drop policy if exists "managers_insert_sale_invoice_lines" on public.sale_invoice_lines;
create policy "managers_insert_sale_invoice_lines" on public.sale_invoice_lines
  for insert with check (
    business_id = public.get_my_business_id() and public.is_admin()
  );
drop policy if exists "managers_update_sale_invoice_lines" on public.sale_invoice_lines;
create policy "managers_update_sale_invoice_lines" on public.sale_invoice_lines
  for update using (
    business_id = public.get_my_business_id() and public.is_admin()
  );
drop policy if exists "managers_delete_sale_invoice_lines" on public.sale_invoice_lines;
create policy "managers_delete_sale_invoice_lines" on public.sale_invoice_lines
  for delete using (
    business_id = public.get_my_business_id() and public.is_admin()
  );

-- ------------------------------------------------------------
-- pos_sessions: أي عضو يفتح/يغلق جلسة (كاشير أساساً)
-- ------------------------------------------------------------
drop policy if exists "members_insert_pos_sessions" on public.pos_sessions;
create policy "members_insert_pos_sessions" on public.pos_sessions
  for insert with check (
    business_id = public.get_my_business_id() and public.get_my_role() is not null
  );
drop policy if exists "members_update_pos_sessions" on public.pos_sessions;
create policy "members_update_pos_sessions" on public.pos_sessions
  for update using (
    business_id = public.get_my_business_id() and public.get_my_role() is not null
  );

-- ------------------------------------------------------------
-- profiles
-- ------------------------------------------------------------
drop policy if exists "profiles_select_self" on public.profiles;
create policy "profiles_select_self" on public.profiles
  for select using (id = auth.uid() or business_id = public.get_my_business_id());

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self" on public.profiles
  for insert with check (id = auth.uid());

-- المدراء يضيفون موظفين ويمنحونهم الأدوار
drop policy if exists "profiles_insert_manager" on public.profiles;
create policy "profiles_insert_manager" on public.profiles
  for insert with check (
    business_id = public.get_my_business_id() and public.is_admin()
  );

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update using (id = auth.uid());

drop policy if exists "profiles_update_manager" on public.profiles;
create policy "profiles_update_manager" on public.profiles
  for update using (
    business_id = public.get_my_business_id() and public.is_admin()
  );

drop policy if exists "profiles_delete_owner" on public.profiles;
create policy "profiles_delete_owner" on public.profiles
  for delete using (
    business_id = public.get_my_business_id() and public.is_owner()
  );

-- ------------------------------------------------------------
-- businesses: التعديل لمالك النشاط فقط
-- ------------------------------------------------------------
drop policy if exists "businesses_update_own" on public.businesses;
create policy "businesses_update_own" on public.businesses
  for update using (id = public.get_my_business_id() and public.is_owner());

drop policy if exists "businesses_delete_own" on public.businesses;
create policy "businesses_delete_own" on public.businesses
  for delete using (id = public.get_my_business_id() and public.is_owner());

-- ------------------------------------------------------------
-- settings: الكتابة للمديرين، حماية مفاتيح القيد التلقائي من التعديل العشوائي
-- ------------------------------------------------------------
drop policy if exists "settings_insert" on public.settings;
create policy "settings_insert" on public.settings
  for insert with check (
    business_id = public.get_my_business_id() and public.is_admin()
  );
drop policy if exists "settings_update" on public.settings;
create policy "settings_update" on public.settings
  for update using (
    business_id = public.get_my_business_id() and public.is_admin()
  );