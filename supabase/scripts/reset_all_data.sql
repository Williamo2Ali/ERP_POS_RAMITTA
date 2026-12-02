-- ============================================================
-- reset_all_data.sql
-- تصفير بيانات مرحلة التصميم والبدء من جديد
--
-- تحذير: يحذف كل البيانات التشغيلية نهائياً ولا يمكن التراجع.
-- يُنفَّذ يدوياً فقط من SQL Editor — ممنوع نقله إلى مجلد migrations.
--
-- ما يُحفَظ: خطط الاشتراك (subscription_plans) + حسابات الدخول (profiles)
-- ما يُصفَّر: المتاجر وكل ما يتبعها (فروع، مستودعات، مخزون، فواتير، ...)
-- ============================================================

begin;

-- 1) فك ارتباط المستخدمين عن المتاجر المحذوفة وإعادتهم للحالة الصفرية
--    (الصفوف تبقى حتى لا تنكسر علاقة auth.users وحتى يعمل تسجيل الدخول)
update public.profiles
   set business_id = null,
       branch_id = null,
       role = 'viewer',
       updated_at = now();

-- 2) إسقاط مؤقت لقيدي profiles (الجدول مُبقى عمداً والقيود تمنع TRUNCATE)
--    يُعاد إنشاؤهما بنفس التعريف في الخطوة 4 — كل شيء داخل معاملة واحدة
alter table public.profiles drop constraint if exists profiles_business_id_fkey;
alter table public.profiles drop constraint if exists profiles_branch_id_fkey;

-- 3) تصفير كل جداول البيانات دفعة واحدة
--    (أمر واحد = لا مشكلة مفاتيح أجنبية بينها)
truncate table
  public.businesses,
  public.branches,
  public.warehouses,
  public.contacts,
  public.units,
  public.categories,
  public.price_levels,
  public.products,
  public.product_prices,
  public.product_units,
  public.product_serial_numbers,
  public.inventory,
  public.inventory_batches,
  public.inventory_transactions,
  public.sale_invoices,
  public.sale_invoice_lines,
  public.sale_invoice_batches,
  public.sales_returns,
  public.sales_return_lines,
  public.purchase_invoices,
  public.purchase_invoice_lines,
  public.stock_transfers,
  public.stock_transfer_lines,
  public.stocktakes,
  public.stocktake_lines,
  public.pos_stations,
  public.pos_sessions,
  public.accounts,
  public.journal_entries,
  public.journal_entry_lines,
  public.payments,
  public.cost_centers,
  public.currencies,
  public.currency_rates,
  public.settings,
  public.subscriptions,
  public.devices,
  public.document_sequences,
  public.sync_changelog;

-- 4) إعادة قيدي profiles كما كانا تماماً
alter table public.profiles
  add constraint profiles_business_id_fkey
  foreign key (business_id) references public.businesses (id) on delete set null;
alter table public.profiles
  add constraint profiles_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete set null;

commit;

-- 3) تحقق سريع بعد التنفيذ (يجب أن تكون كلها صفراً)
-- select 'businesses' t, count(*) c from public.businesses
-- union all select 'branches', count(*) from public.branches
-- union all select 'warehouses', count(*) from public.warehouses
-- union all select 'products', count(*) from public.products
-- union all select 'sale_invoices', count(*) from public.sale_invoices
-- union all select 'profiles_total', count(*) from public.profiles
-- union all select 'profiles_linked', count(*) from public.profiles where business_id is not null;
