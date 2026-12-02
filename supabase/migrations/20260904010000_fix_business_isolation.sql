-- ============================================================
-- fix_business_isolation.sql
-- إصلاح جذري لعزل بيانات كل متجر (Multi-Tenant Isolation)
--
-- المشكلة: بيانات المتاجر كانت تظهر لكل المستخدمين لأن RLS
-- غير مفعّل فعلياً أو السياسات غير موجودة على القاعدة الحية.
-- هذه الهجرة تُعيد فرض RLS + سياسات على كل الجداول التشغيلية
-- بشكل شامل وآمن (idempotent / قابلة لإعادة التشغيل).
--
-- استخدمها يدوياً من SQL Editor بـصلاحية postgres بعد الهجرات السابقة.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 0) ضمان وجود دوال العزل المساعدة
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

-- ------------------------------------------------------------
-- 1) تخزينٌ مؤقت لأسمة الجداول التشغيلية (ذات business_id)
-- ------------------------------------------------------------
do $$
declare
  tbl text;
  lst text[] := array[
    'branches', 'contacts', 'units', 'categories', 'price_levels',
    'products', 'product_prices', 'product_units', 'warehouses',
    'inventory_batches', 'inventory', 'inventory_transactions',
    'sale_invoices', 'sale_invoice_lines', 'pos_sessions',
    'purchase_invoices', 'purchase_invoice_lines', 'accounts',
    'journal_entries', 'journal_entry_lines', 'payments',
    'stock_transfers', 'stock_transfer_lines', 'stocktakes',
    'stocktake_lines', 'settings', 'subscriptions', 'devices',
    'sync_changelog', 'currencies', 'currency_rates', 'pos_stations'
  ];
begin
  foreach tbl in array lst
  loop
    -- تفعيل RLS (آمنة: لا يخطئ إذا كان مفعّلاً سابقاً)
    execute format('alter table public.%I enable row level security;', tbl);

    -- قراءة الأعضاء (نفس النشاط التجاري)
    execute format('drop policy if exists "business_members_select_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "business_members_select_%I" on public.%I
         for select using (business_id = public.get_my_business_id());',
      tbl, tbl
    );

    -- كتابة المدراء
    execute format('drop policy if exists "managers_insert_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "managers_insert_%I" on public.%I
         for insert with check (business_id = public.get_my_business_id() and public.is_admin());',
      tbl, tbl
    );
    execute format('drop policy if exists "managers_update_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "managers_update_%I" on public.%I
         for update using (business_id = public.get_my_business_id() and public.is_admin());',
      tbl, tbl
    );
    execute format('drop policy if exists "managers_delete_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "managers_delete_%I" on public.%I
         for delete using (business_id = public.get_my_business_id() and public.is_admin());',
      tbl, tbl
    );
  end loop;
end $$;

-- ------------------------------------------------------------
-- 2) الحالات الخاصة (teams + accountables + أذونات مستثناة)
-- ------------------------------------------------------------
-- sale_invoices / sale_invoice_lines: البيع يتمّ عبر RPC فقط؛
-- نعيد فتح الإدراج المباشر للمدراء فقط (فواتير يدوية).
do $$
begin
  -- sale_invoices
  alter table public.sale_invoices enable row level security;
  drop policy if exists "business_members_select_sale_invoices" on public.sale_invoices;
  create policy "business_members_select_sale_invoices" on public.sale_invoices
    for select using (business_id = public.get_my_business_id());
  drop policy if exists "managers_insert_sale_invoices" on public.sale_invoices;
  create policy "managers_insert_sale_invoices" on public.sale_invoices
    for insert with check (business_id = public.get_my_business_id() and public.is_admin());
  drop policy if exists "managers_update_sale_invoices" on public.sale_invoices;
  create policy "managers_update_sale_invoices" on public.sale_invoices
    for update using (business_id = public.get_my_business_id() and public.is_admin());
  drop policy if exists "managers_delete_sale_invoices" on public.sale_invoices;
  create policy "managers_delete_sale_invoices" on public.sale_invoices
    for delete using (business_id = public.get_my_business_id() and public.is_admin());

  -- sale_invoice_lines
  alter table public.sale_invoice_lines enable row level security;
  drop policy if exists "business_members_select_sale_invoice_lines" on public.sale_invoice_lines;
  create policy "business_members_select_sale_invoice_lines" on public.sale_invoice_lines
    for select using (business_id = public.get_my_business_id());
  drop policy if exists "managers_insert_sale_invoice_lines" on public.sale_invoice_lines;
  create policy "managers_insert_sale_invoice_lines" on public.sale_invoice_lines
    for insert with check (business_id = public.get_my_business_id() and public.is_admin());
  drop policy if exists "managers_update_sale_invoice_lines" on public.sale_invoice_lines;
  create policy "managers_update_sale_invoice_lines" on public.sale_invoice_lines
    for update using (business_id = public.get_my_business_id() and public.is_admin());
  drop policy if exists "managers_delete_sale_invoice_lines" on public.sale_invoice_lines;
  create policy "managers_delete_sale_invoice_lines" on public.sale_invoice_lines
    for delete using (business_id = public.get_my_business_id() and public.is_admin());
end $$;

-- pos_sessions: أي عضو يفتح/يغلق جلسة (كاشير أساساً)
do $$
begin
  alter table public.pos_sessions enable row level security;
  drop policy if exists "business_members_select_pos_sessions" on public.pos_sessions;
  create policy "business_members_select_pos_sessions" on public.pos_sessions
    for select using (business_id = public.get_my_business_id());
  drop policy if exists "members_insert_pos_sessions" on public.pos_sessions;
  create policy "members_insert_pos_sessions" on public.pos_sessions
    for insert with check (business_id = public.get_my_business_id() and public.get_my_role() is not null);
  drop policy if exists "members_update_pos_sessions" on public.pos_sessions;
  create policy "members_update_pos_sessions" on public.pos_sessions
    for update using (business_id = public.get_my_business_id() and public.get_my_role() is not null);
end $$;

-- journal_entries / journal_entry_lines / payments: محاسب أو مدير
do $$
declare
  tbl text;
  lst text[] := array['journal_entries', 'journal_entry_lines', 'payments'];
begin
  foreach tbl in array lst
  loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('drop policy if exists "business_members_select_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "business_members_select_%I" on public.%I
         for select using (business_id = public.get_my_business_id());',
      tbl, tbl
    );
    execute format('drop policy if exists "writes_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "writes_%I" on public.%I
         for all using (
           business_id = public.get_my_business_id()
           and coalesce(public.get_my_role() in (''owner'',''admin'',''manager'',''accountant''), false)
         ) with check (
           business_id = public.get_my_business_id()
           and coalesce(public.get_my_role() in (''owner'',''admin'',''manager'',''accountant''), false)
         );',
      tbl, tbl
    );
  end loop;
end $$;

-- ------------------------------------------------------------
-- 3) profiles (خاصة بالعضو + أعضاء نشاطه)
-- ------------------------------------------------------------
alter table public.profiles enable row level security;
drop policy if exists "profiles_select_self" on public.profiles;
create policy "profiles_select_self" on public.profiles
  for select using (id = auth.uid() or business_id = public.get_my_business_id());
drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self" on public.profiles
  for insert with check (id = auth.uid());
drop policy if exists "profiles_insert_manager" on public.profiles;
create policy "profiles_insert_manager" on public.profiles
  for insert with check (business_id = public.get_my_business_id() and public.is_admin());
drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update using (id = auth.uid());
drop policy if exists "profiles_update_manager" on public.profiles;
create policy "profiles_update_manager" on public.profiles
  for update using (business_id = public.get_my_business_id() and public.is_admin());
drop policy if exists "profiles_delete_owner" on public.profiles;
create policy "profiles_delete_owner" on public.profiles
  for delete using (business_id = public.get_my_business_id() and public.is_owner());

-- ------------------------------------------------------------
-- 4) businesses (القراءة عبر id، التعديل للمالك)
-- ------------------------------------------------------------
alter table public.businesses enable row level security;
drop policy if exists "members_select_businesses" on public.businesses;
create policy "members_select_businesses" on public.businesses
  for select using (id = public.get_my_business_id());
drop policy if exists "businesses_update_own" on public.businesses;
create policy "businesses_update_own" on public.businesses
  for update using (id = public.get_my_business_id() and public.is_owner());
drop policy if exists "businesses_delete_own" on public.businesses;
create policy "businesses_delete_own" on public.businesses
  for delete using (id = public.get_my_business_id() and public.is_owner());

-- ------------------------------------------------------------
-- 5) settings (قراءة أعضاء، كتابة مدراء)
-- ------------------------------------------------------------
alter table public.settings enable row level security;
drop policy if exists "business_members_select_settings" on public.settings;
create policy "business_members_select_settings" on public.settings
  for select using (business_id = public.get_my_business_id());
drop policy if exists "settings_insert" on public.settings;
create policy "settings_insert" on public.settings
  for insert with check (business_id = public.get_my_business_id() and public.is_admin());
drop policy if exists "settings_update" on public.settings;
create policy "settings_update" on public.settings
  for update using (business_id = public.get_my_business_id() and public.is_admin());

-- ------------------------------------------------------------
-- 6) subscription_plans — جدول عام (بلا business_id):
--    تفعيل RLS + قراءة لكل المصادقين والعامة، وكتابة للمشرف فقط
-- ------------------------------------------------------------
alter table public.subscription_plans enable row level security;
drop policy if exists "any_authenticated_select_subscription_plans" on public.subscription_plans;
create policy "any_authenticated_select_subscription_plans" on public.subscription_plans
  for select to authenticated using (true);
drop policy if exists "anon_select_subscription_plans" on public.subscription_plans;
create policy "anon_select_subscription_plans" on public.subscription_plans
  for select to anon using (true);

-- ------------------------------------------------------------
-- 7) دالة تحقق: تعيد عدد السياسات الفعّالة لكل جدول
--    (استخدمها للتأكد من اكتمال العزل بعد التشغيل)
-- ------------------------------------------------------------
create or replace function public.audit_rls_policies()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_object_agg(t.tablename, t.cnt order by t.tablename),
    '{}'::jsonb
  )
  from (
    select p.tablename, count(*)::int as cnt
    from pg_policies p
    where p.schemaname = 'public'
      and p.tablename in (
        'branches','contacts','units','categories','price_levels','products',
        'product_prices','product_units','warehouses','inventory_batches',
        'inventory','inventory_transactions','sale_invoices','sale_invoice_lines',
        'pos_sessions','purchase_invoices','purchase_invoice_lines','accounts',
        'journal_entries','journal_entry_lines','payments','stock_transfers',
        'stock_transfer_lines','stocktakes','stocktake_lines','settings',
        'subscriptions','devices','sync_changelog','currencies','currency_rates',
        'pos_stations','profiles','businesses','subscription_plans'
      )
    group by p.tablename
  ) t;
$$;

grant execute on function public.audit_rls_policies() to authenticated, service_role;

-- ------------------------------------------------------------
-- 8) ضمان إعادة صف قاعدة العملة لكل النشاطات عند الحاجة
-- ------------------------------------------------------------
insert into public.subscriptions (business_id)
select b.id from public.businesses b
where not exists (select 1 from public.subscriptions s where s.business_id = b.id)
on conflict (business_id) do nothing;

commit;
