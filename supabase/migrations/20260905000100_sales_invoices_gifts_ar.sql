-- ============================================================
-- 20260905000100_sales_invoices_gifts_ar.sql
-- المرحلة 1 لقسم المبيعات (المرجع: plans/Sales/Sales.md)
--   1) إضافة قيم إنوم: gift/void/sale_return (مخزون) + reversal/sale_return (قيود)
--   2) أعمدة فواتير المبيعات: notes, payment_method, price_level_id,
--      currency_id, exchange_rate, void_reason, voided_at, voided_by
--   3) sale_invoice_lines.gift_qty  +  contacts.price_level_id
--   4) الترقيم التسلسلي: document_sequences + next_document_number (INV-.../RTRN-...)
--   5) جدول إسناد الدفعات sale_invoice_batches
--   6) الحسابات: 128 (حسابات الزبائن) + 533 (هدايا العملاء) والإعدادات
--   7) إعادة كتابة process_sale (آجل/جزئي/هدايا/ذمم/سناب شوت عملة وسعر)
--   8) void_sale_invoice
-- إعادة التشغيل آمنة (idempotent)
-- ============================================================

-- ------------------------------------------------------------
-- 1) قيم الإنوم
-- ------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                 where t.typname = 'inventory_tx_type' and e.enumlabel = 'gift') then
    alter type public.inventory_tx_type add value 'gift';
  end if;
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                 where t.typname = 'inventory_tx_type' and e.enumlabel = 'void') then
    alter type public.inventory_tx_type add value 'void';
  end if;
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                 where t.typname = 'inventory_tx_type' and e.enumlabel = 'sale_return') then
    alter type public.inventory_tx_type add value 'sale_return';
  end if;
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                 where t.typname = 'journal_source_type' and e.enumlabel = 'reversal') then
    alter type public.journal_source_type add value 'reversal';
  end if;
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                 where t.typname = 'journal_source_type' and e.enumlabel = 'sale_return') then
    alter type public.journal_source_type add value 'sale_return';
  end if;
end $$;

-- ------------------------------------------------------------
-- 2) أعمدة sale_invoices الجديدة
-- ------------------------------------------------------------
alter table public.sale_invoices
  add column if not exists notes          text,
  add column if not exists payment_method public.payment_method,
  add column if not exists price_level_id uuid references public.price_levels (id) on delete set null,
  add column if not exists currency_id    uuid references public.currencies (id) on delete set null,
  add column if not exists exchange_rate  numeric(18, 6),
  add column if not exists void_reason    text,
  add column if not exists voided_at      timestamptz,
  add column if not exists voided_by      uuid references public.profiles (id) on delete set null;

-- ------------------------------------------------------------
-- 3) gift_qty على أسطر الفاتورة + price_level_id على الطرف
-- ------------------------------------------------------------
alter table public.sale_invoice_lines
  add column if not exists gift_qty numeric(15, 3) not null default 0;

alter table public.contacts
  add column if not exists price_level_id uuid references public.price_levels (id) on delete set null;

-- ------------------------------------------------------------
-- 4) الترقيم التسلسلي الذري لكل نوع سند ولكل نشاط
-- ------------------------------------------------------------
create table if not exists public.document_sequences (
  business_id uuid not null references public.businesses (id) on delete cascade,
  doc_type    text not null,
  last_number bigint not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (business_id, doc_type)
);

create or replace function public.next_document_number(p_doc_type text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_next bigint;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  insert into public.document_sequences (business_id, doc_type)
  values (v_business_id, p_doc_type)
  on conflict (business_id, doc_type) do nothing;

  -- UPDATE هنا ذريّ: يأخذ قفل صف ويضمن تتابع الأرقام عند التزامن
  update public.document_sequences
     set last_number = last_number + 1,
         updated_at = now()
   where business_id = v_business_id and doc_type = p_doc_type
   returning last_number into v_next;

  return v_next;
end;
$$;

grant execute on function public.next_document_number(text) to authenticated, service_role;

-- ------------------------------------------------------------
-- 5) جدول إسناد الدفعات (أساس الارتجاع والإلغاء)
-- quantity     : الكمية المباعة المسحوبة من الدفعة (بوحدات الأساس)
-- gift_quantity: الكمية المهداة المسحوبة من الدفعة
-- gty_returned : كميات أُعيدت عبر مرتجع/إلغاء (مانعة الارجاع المزدوج)
-- ------------------------------------------------------------
create table if not exists public.sale_invoice_batches (
  id                  uuid primary key default gen_random_uuid(),
  business_id         uuid not null references public.businesses (id) on delete cascade,
  sale_invoice_line_id uuid not null references public.sale_invoice_lines (id) on delete cascade,
  batch_id            uuid not null references public.inventory_batches (id),
  quantity            numeric(15, 3) not null default 0,
  unit_cost           numeric(15, 2) not null default 0,
  returned_qty        numeric(15, 3) not null default 0,
  gift_quantity       numeric(15, 3) not null default 0,
  returned_gift_qty   numeric(15, 3) not null default 0,
  created_at          timestamptz not null default now()
);

create index if not exists sale_invoice_batches_line_idx
  on public.sale_invoice_batches (sale_invoice_line_id);
create index if not exists sale_invoice_batches_batch_idx
  on public.sale_invoice_batches (batch_id);

-- ------------------------------------------------------------
-- 6) الحسابات: 128 (حسابات الزبائن) + 533 (هدايا العملاء)
--    a) إضافة للحسابات القائمة (جميع النشاطات)
--    b) ضمن seed_full_chart للنشاطات الجديدة + إعداداتها
--    c) تحديث accounts_tree_guard ليشمل المفتاحين
-- ------------------------------------------------------------
do $accounts$
declare
  v_b record;
begin
  for v_b in select id from public.businesses
  loop
    insert into public.accounts
      (business_id, parent_id, code, name, type, is_group, is_system, is_protected)
    select v_b.id,
           (select a.id from public.accounts a where a.business_id = v_b.id and a.code = '12' and a.is_group),
           '128', 'حسابات الزبائن', 'asset', false, true, true
    where exists (select 1 from public.accounts a where a.business_id = v_b.id and a.code = '12')
      and not exists (select 1 from public.accounts a where a.business_id = v_b.id and a.code = '128');

    insert into public.accounts
      (business_id, parent_id, code, name, type, is_group, is_system, is_protected)
    select v_b.id,
           (select a.id from public.accounts a where a.business_id = v_b.id and a.code = '53' and a.is_group),
           '533', 'هدايا العملاء', 'expense', false, true, true
    where exists (select 1 from public.accounts a where a.business_id = v_b.id and a.code = '53')
      and not exists (select 1 from public.accounts a where a.business_id = v_b.id and a.code = '533');

    insert into public.settings (business_id, key, value)
    values (v_b.id, 'ar_account_id',
            to_jsonb((select a.id from public.accounts a where a.business_id = v_b.id and a.code = '128')))
    on conflict (business_id, key) do nothing;

    insert into public.settings (business_id, key, value)
    values (v_b.id, 'gifts_expense_account_id',
            to_jsonb((select a.id from public.accounts a where a.business_id = v_b.id and a.code = '533')))
    on conflict (business_id, key) do nothing;
  end loop;
end $accounts$;

-- تحديث seed_full_chart: الحسابان + إعداداهما تلقائياً للنشاطات الجديدة
create or replace function public.seed_full_chart(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- الجذور
  insert into public.accounts (business_id, code, name, type, is_group, is_system) values
    (p_business_id, '1', 'الموجودات',                    'asset',     true,  false),
    (p_business_id, '2', 'المطالبات والخصوم',             'liability', true,  false),
    (p_business_id, '3', 'حقوق الملكية',                  'equity',    true,  false),
    (p_business_id, '4', 'الإيرادات',                     'income',    true,  false),
    (p_business_id, '5', 'المصروفات',                     'expense',   true,  false)
  on conflict (business_id, code) do nothing;

  -- المستوى الثاني
  insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_system, is_protected) values
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='1'), '11', 'الموجودات الثابتة',           'asset',   true,  false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='1'), '12', 'الموجودات المتداولة',         'asset',   true,  false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='2'), '21', 'الخصوم طويلة الأجل',          'liability', true, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='2'), '22', 'الخصوم المتداولة',            'liability', true, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='3'), '31', 'رأس المال',                   'equity',  false, true,  true),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='3'), '32', 'الاحتياطيات',                 'equity',  false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='3'), '33', 'نتائج السنة الحالية',         'equity',  false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='3'), '34', 'الأرباح المرحلة',             'equity',  false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='3'), '35', 'مسحوبات الملاك والشركاء',     'equity',  false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='4'), '41', 'إيرادات المبيعات',            'income',  false, true,  true),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='4'), '42', 'إيرادات الخدمات',             'income',  false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='4'), '43', 'إيرادات أخرى',                'income',  false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='4'), '44', 'الخصومات المسموحة',           'income',  false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='5'), '51', 'تكلفة البضاعة المباعة',       'expense', false, true,  true),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='5'), '52', 'المصروفات العمومية والإدارية', 'expense', true,  false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='5'), '53', 'مصروفات البيع والتوزيع',      'expense', true,  false, false)
  on conflict (business_id, code) do nothing;

  -- المستوى الثالث
  insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_system, is_protected) values
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='11'), '111',  'الأراضي',                      'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='11'), '112',  'المباني',                      'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='11'), '113',  'الآلات والمعدات',              'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='11'), '114',  'الأجهزة الإلكترونية',          'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='11'), '115',  'الأثاث',                        'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='11'), '116',  'السيارات ووسائل النقل',        'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='11'), '117',  'مشاريع تحت التنفيذ',           'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='11'), '118',  'مجمع إهلاك الموجودات الثابتة', 'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='12'), '121',  'الزبائن',                       'asset', true,  true,  true),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='12'), '122',  'النقدية والبنوك',              'asset', true,  false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='12'), '123',  'المخزون',                       'asset', false, true,  true),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='12'), '124',  'أوراق القبض',                  'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='12'), '125',  'السلف والدفعات المقدمة',       'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='12'), '126',  'الودائع والضمانات',            'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='12'), '127',  'المصروفات المدفوعة مقدماً',    'asset', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='21'), '211',  'القروض طويلة الأجل',           'liability', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='21'), '212',  'قروض الشركاء وذوي العلاقة',    'liability', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='22'), '221',  'الموردون',                      'liability', true,  true,  true),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='22'), '222',  'أوراق الدفع',                  'liability', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='22'), '223',  'سلف مستلمة من العملاء',        'liability', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='22'), '224',  'ضرائب مستحقة',                 'liability', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='22'), '225',  'مستحقات الموظفين',             'liability', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='22'), '226',  'مخصصات وعمومية',               'liability', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '521',  'الرواتب والأجور',              'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '522',  'الإيجارات',                    'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '523',  'الكهرباء والمياه',             'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '524',  'الاتصالات والإنترنت',          'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '525',  'الوقود والمواصلات',            'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '526',  'التسويق والإعلان',             'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '527',  'الصيانة والإصلاح',             'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '528',  'التأمينات',                    'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '529',  'المصاريف البنكية',             'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '5210', 'إهلاك الموجودات الثابتة',     'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '5211', 'القرطاسية والمطبوعات',        'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='52'), '5212', 'مصاريف متنوعة',               'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='53'), '531',  'عمولات البيع',                 'expense', false, false, false),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='53'), '532',  'الشحن والنقل',                 'expense', false, false, false)
  on conflict (business_id, code) do nothing;

  -- المستوى الرابع (نقدية وبنوك) — بيان منفصل بعد 1222
  insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_cash, is_bank, is_system, is_protected) values
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='122'), '1221',  'الصندوق',        'asset', false, true,  false, true,  true),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='122'), '1222',  'البنوك',         'asset', true,  false, false, false, false)
  on conflict (business_id, code) do nothing;

  insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_bank)
  values (p_business_id, (select id from public.accounts where business_id=p_business_id and code='1222'), '12221', 'البنك الرئيسي', 'asset', false, true)
  on conflict (business_id, code) do nothing;

  -- حسابا المبيعات الجديدة: 128 (حسابات الزبائن) + 533 (هدايا العملاء)
  insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_system, is_protected) values
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='12'), '128', 'حسابات الزبائن', 'asset',   false, true, true),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='53'), '533', 'هدايا العملاء',  'expense', false, true, true)
  on conflict (business_id, code) do nothing;

  -- الإعدادات التلقائية (المبيعات)
  insert into public.settings (business_id, key, value) values
    (p_business_id, 'ar_account_id',
     to_jsonb((select id from public.accounts where business_id = p_business_id and code = '128'))),
    (p_business_id, 'gifts_expense_account_id',
     to_jsonb((select id from public.accounts where business_id = p_business_id and code = '533')))
  on conflict (business_id, key) do nothing;
end;
$$;

-- تحديث accounts_tree_guard: إضافة مفتاحي المبيعات لقائمة منع الحذف
create or replace function public.accounts_tree_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent_type public.account_type;
  v_parent_code text;
  v_base_currency uuid;
begin
  if new.parent_id is not null then
    select a.type::public.account_type, a.code
      into v_parent_type, v_parent_code
      from public.accounts a
     where a.id = new.parent_id and a.business_id = new.business_id;

    if v_parent_type is null then
      raise exception 'الحساب الأب غير صالح لهذا النشاط التجاري';
    end if;

    if new.type is distinct from v_parent_type then
      raise exception 'نوع الحساب الفرعي يجب أن يطابق نوع الأب (وراثة النوع إلزامية)';
    end if;

    if new.code is null or length(new.code) <= length(v_parent_code)
       or left(new.code, length(v_parent_code)) <> v_parent_code then
      raise exception 'رمز الحساب الفرعي يجب أن يبدأ برمز الأب «%» ويكون أطول منه', v_parent_code;
    end if;
  else
    if    new.type = 'asset'     and new.code <> '1' then raise exception 'جذر الأصول رمزه 1';
    elsif new.type = 'liability' and new.code <> '2' then raise exception 'جذر الخصوم رمزه 2';
    elsif new.type = 'equity'    and new.code <> '3' then raise exception 'جذر حقوق الملكية رمزه 3';
    elsif new.type = 'income'    and new.code <> '4' then raise exception 'جذر الإيرادات رمزه 4';
    elsif new.type = 'expense'   and new.code <> '5' then raise exception 'جذر المصروفات رمزه 5';
    end if;
  end if;

  if new.is_group then
    new.is_cash := false;
    new.is_bank := false;
  end if;

  if new.currency_id is null and exists (select 1 from pg_tables where schemaname='public' and tablename='currencies') then
    select c.id into v_base_currency
      from public.currencies c
     where c.business_id = new.business_id and c.is_base
     limit 1;
    new.currency_id := v_base_currency;
  end if;

  if TG_OP = 'DELETE' then
    if old.is_system or old.is_protected then
      raise exception 'لا يمكن حذف حساب نظامي أو محمي';
    end if;
    if exists (select 1 from public.accounts c where c.parent_id = old.id) then
      raise exception 'لا يمكن حذف حساب له حسابات فرعية';
    end if;
    if exists (select 1 from public.journal_entry_lines l where l.account_id = old.id) then
      raise exception 'لا يمكن حذف حساب عليه حركات محاسبية';
    end if;
    if exists (
      select 1 from public.settings s
      where s.business_id = old.business_id
        and s.key in ('cash_account_id','inventory_account_id','sales_income_account_id',
                      'cogs_account_id','suppliers_account_id',
                      'ar_account_id','gifts_expense_account_id')
        and (s.value #>> '{}') = old.id::text
    ) then
      raise exception 'لا يمكن حذف حساب مرتبط بنظام القيد التلقائي';
    end if;
    if exists (
      select 1 from public.contacts t
      where t.business_id = old.business_id
        and (t.account_id = old.id or t.supplier_account_id = old.id)
    ) then
      raise exception 'لا يمكن حذف حساب مرتبط بطرف (زبون/مورد)';
    end if;
    return old;
  end if;

  if TG_OP = 'UPDATE' and (old.is_system or old.is_protected) then
    if new.code is distinct from old.code then
      raise exception 'لا يمكن تغيير رمز حساب نظامي أو محمي';
    end if;
    if new.type is distinct from old.type then
      raise exception 'لا يمكن تغيير نوع حساب نظامي أو محمي';
    end if;
    if new.is_active = false and old.is_active then
      raise exception 'لا يمكن تعطيل حساب نظامي أو محمي';
    end if;
    if new.is_group is distinct from old.is_group and new.is_group = false and old.is_group then
      raise exception 'لا يمكن تحويل حساب تجميعي إلى حساب حركة';
    end if;
    if new.is_system is distinct from old.is_system and not new.is_system then
      raise exception 'لا يمكن إلغاء علم الحساب النظامي';
    end if;
    if new.is_protected is distinct from old.is_protected and not new.is_protected then
      raise exception 'لا يمكن إلغاء حماية هذا الحساب';
    end if;
  end if;

  if TG_OP = 'UPDATE' and new.is_active = false and old.is_active then
    if exists (select 1 from public.accounts c where c.parent_id = old.id) then
      raise exception 'عطّل الحسابات الفرعية أولاً قبل تعطيل هذا الحساب';
    end if;
    if exists (select 1 from public.journal_entry_lines l where l.account_id = old.id) then
      raise exception 'لا يمكن تعطيل حساب عليه حركات محاسبية سابقة';
    end if;
  end if;

  if TG_OP = 'UPDATE' and new.is_group is distinct from old.is_group then
    if exists (select 1 from public.journal_entry_lines l where l.account_id = old.id) then
      raise exception 'لا يمكن تغيير طبيعة حساب عليه حركات محاسبية';
    end if;
    if new.is_group = false and exists (select 1 from public.accounts c where c.parent_id = old.id) then
      raise exception 'لا يمكن تحويل الحساب إلى حساب حركة وهو أب لحسابات فرعية';
    end if;
  end if;

  if TG_OP = 'UPDATE' and new.parent_id is distinct from old.parent_id and new.parent_id is not null and new.code is not null then
    select code into v_parent_code
      from public.accounts a
     where a.id = new.parent_id and a.business_id = new.business_id;
    if v_parent_code is not null
       and (length(new.code) <= length(v_parent_code)
            or left(new.code, length(v_parent_code)) <> v_parent_code) then
      raise exception 'لا يمكن نقل الحساب إلى أب لا يطابق بادئة رمزه';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists accounts_tree_guard on public.accounts;
create trigger accounts_tree_guard
  before insert or update or delete on public.accounts
  for each row execute function public.accounts_tree_guard();

-- ------------------------------------------------------------
-- 7) إعادة كتابة process_sale
--    يدعم: نقدي/آجل/جزئي + هدايا + ذمم + سناب شوت عملة/سعر + ترقيم تسلسلي
--    يُسقط التوقيعان القديمان لمنع غموض PostgREST
-- ------------------------------------------------------------
drop function if exists public.process_sale(
  text, uuid, jsonb, uuid, uuid, uuid, public.payment_method, numeric, timestamptz
);
drop function if exists public.process_sale(
  text, uuid, jsonb, uuid, uuid, uuid, public.payment_method, numeric
);

create or replace function public.process_sale(
  p_idempotency_key text,
  p_warehouse_id uuid,
  p_lines jsonb,
  p_contact_id uuid default null,
  p_branch_id uuid default null,
  p_pos_session_id uuid default null,
  p_payment_method public.payment_method default 'cash',
  p_amount_received numeric default null,
  p_date timestamptz default null,
  p_price_level_id uuid default null,
  p_currency_id uuid default null,
  p_exchange_rate numeric default null,
  p_notes text default null,
  p_is_pos boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_invoice_id uuid;
  v_invoice_number text;
  v_invoice_date timestamptz := coalesce(p_date, now());
  v_cash_account uuid;
  v_sales_account uuid;
  v_cogs_account uuid;
  v_inventory_account uuid;
  v_ar_account uuid;
  v_gifts_account uuid;
  v_line jsonb;
  v_factor numeric;
  v_sold_base numeric;
  v_gift_base numeric;
  v_line_sold_base numeric;
  v_line_gift_base numeric;
  v_batch record;
  v_batch_rem numeric;
  v_take numeric;
  v_sold_cost numeric := 0;          -- إجمالي تكلفة المباع لكل الفاتورة
  v_gift_cost numeric := 0;          -- إجمالي تكلفة الهدايا
  v_line_sold_cost numeric;
  v_line_gift_cost numeric;
  v_line_id uuid;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_total numeric;
  v_paid numeric;
  v_ar_amount numeric := 0;
  v_je_id uuid;
  v_entry_number text;
  v_cost_method text;
  v_avg numeric := 0;
  v_currency uuid;
  v_rate numeric;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  if p_idempotency_key is null or p_idempotency_key = '' then
    raise exception 'idempotency_key مطلوب';
  end if;

  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'لا توجد أصناف في الفاتورة';
  end if;

  -- 1) الحماية من الإرسال المكرر
  select id into v_invoice_id
  from public.sale_invoices
  where business_id = v_business_id and idempotency_key = p_idempotency_key;

  if v_invoice_id is not null then
    return v_invoice_id;
  end if;

  -- 2) سناب شوت العملة (عرض فقط — القيود بالعملة الأساسية)
  select c.id, c.exchange_rate into v_currency, v_rate
  from public.currencies c
  where c.business_id = v_business_id and c.is_base
  limit 1;

  if p_currency_id is not null then
    select c.exchange_rate into v_rate
    from public.currencies c
    where c.id = p_currency_id and c.business_id = v_business_id;
    if not found then
      raise exception 'عملة غير صالحة';
    end if;
    v_currency := p_currency_id;
    v_rate := coalesce(p_exchange_rate, v_rate);
  end if;

  -- 3) الرقم التسلسلي الذري ثم إنشاء الرأس (draft مبدئياً)
  v_invoice_number := 'INV-' || lpad(public.next_document_number('invoice')::text, 6, '0');

  insert into public.sale_invoices
    (business_id, invoice_number, contact_id, warehouse_id, branch_id,
     pos_session_id, date, is_pos, status, idempotency_key, created_by,
     notes, payment_method, price_level_id, currency_id, exchange_rate)
  values
    (v_business_id, v_invoice_number, p_contact_id, p_warehouse_id, p_branch_id,
     p_pos_session_id, v_invoice_date, p_is_pos, 'draft', p_idempotency_key, auth.uid(),
     p_notes, p_payment_method, p_price_level_id, v_currency, v_rate)
  returning id into v_invoice_id;

  -- 4) لكل سطر: وحدات، صرف FIFO (بيع ثم هدية)، إسناد، قيد التكلفة
  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_sold_base := coalesce((v_line->>'quantity')::numeric, 0);
    v_gift_base := coalesce((v_line->>'gift_qty')::numeric, 0);

    if v_sold_base <= 0 and v_gift_base <= 0 then
      raise exception 'كمية غير صالحة في الفاتورة';
    end if;

    v_factor := public.product_unit_factor(
      (v_line->>'product_id')::uuid,
      nullif(v_line->>'unit_id', '')::uuid
    );
    if v_factor is null or v_factor <= 0 then
      v_factor := 1;
    end if;
    v_line_sold_base := v_sold_base * v_factor;
    v_line_gift_base := v_gift_base * v_factor;

    select p.cost_method::text into v_cost_method
    from public.products p
    where p.id = (v_line->>'product_id')::uuid;

    if v_cost_method = 'average' then
      v_avg := public.product_avg_cost(v_business_id, (v_line->>'product_id')::uuid, p_warehouse_id);
    end if;

    -- سطر الفاتورة أولاً لنربط الإسناد به
    insert into public.sale_invoice_lines
      (business_id, sale_invoice_id, product_id, unit_id, quantity, gift_qty,
       unit_price, unit_cost, discount_amount, total_price, profit)
    values
      (v_business_id, v_invoice_id, (v_line->>'product_id')::uuid,
       nullif(v_line->>'unit_id', '')::uuid, v_sold_base, v_gift_base,
       (v_line->>'unit_price')::numeric, 0,
       coalesce((v_line->>'discount_amount')::numeric, 0),
       v_sold_base * (v_line->>'unit_price')::numeric
         - coalesce((v_line->>'discount_amount')::numeric, 0), 0)
    returning id into v_line_id;

    v_line_sold_cost := 0;
    v_line_gift_cost := 0;

    for v_batch in
      select b.id, b.remaining_quantity, b.unit_cost
      from public.inventory_batches b
      where b.business_id = v_business_id
        and b.product_id = (v_line->>'product_id')::uuid
        and b.warehouse_id = p_warehouse_id
        and b.remaining_quantity > 0
      order by b.created_at asc, b.id asc
      for update of b
    loop
      exit when v_line_sold_base <= 0 and v_line_gift_base <= 0;

      -- الجزء المباع (إيراد + COGS)
      if v_line_sold_base > 0 then
        v_take := least(v_batch.remaining_quantity, v_line_sold_base);

        update public.inventory_batches
           set remaining_quantity = remaining_quantity - v_take
         where id = v_batch.id;

        v_line_sold_cost := v_line_sold_cost
          + v_take * (case when v_cost_method = 'average' then v_avg else v_batch.unit_cost end);

        insert into public.sale_invoice_batches
          (business_id, sale_invoice_line_id, batch_id, quantity,
           unit_cost, gift_quantity)
        values
          (v_business_id, v_line_id, v_batch.id, v_take,
           case when v_cost_method = 'average' then v_avg else v_batch.unit_cost end, 0);

        v_line_sold_base := v_line_sold_base - v_take;
      end if;

      -- الجزء المهدى (بلا إيراد — مصروف هدايا 533)
      if v_line_gift_base > 0 then
        select remaining_quantity into v_batch_rem
        from public.inventory_batches where id = v_batch.id;

        v_take := least(v_batch_rem, v_line_gift_base);

        update public.inventory_batches
           set remaining_quantity = remaining_quantity - v_take
         where id = v_batch.id;

        v_line_gift_cost := v_line_gift_cost
          + v_take * (case when v_cost_method = 'average' then v_avg else v_batch.unit_cost end);

        insert into public.sale_invoice_batches
          (business_id, sale_invoice_line_id, batch_id, quantity,
           unit_cost, gift_quantity)
        values
          (v_business_id, v_line_id, v_batch.id, 0,
           case when v_cost_method = 'average' then v_avg else v_batch.unit_cost end, v_take);

        v_line_gift_base := v_line_gift_base - v_take;
      end if;
    end loop;

    if v_line_sold_base > 0 or v_line_gift_base > 0 then
      raise exception 'مخزون غير كافٍ للمنتج %', v_line->>'product_id';
    end if;

    -- تحديث تكلفة السطر وربحه
    update public.sale_invoice_lines
       set unit_cost = (v_line_sold_cost + v_line_gift_cost) / nullif(v_sold_base + v_gift_base, 0),
           profit = (v_sold_base * (v_line->>'unit_price')::numeric)
                  - coalesce((v_line->>'discount_amount')::numeric, 0)
                  - (v_line_sold_cost + v_line_gift_cost)
     where id = v_line_id;

    -- الأرصدة الحالية (بوحدات الأساس) + الحركات
    insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
    values (v_business_id, (v_line->>'product_id')::uuid, p_warehouse_id, 0)
    on conflict (business_id, product_id, warehouse_id) do nothing;

    update public.inventory
       set quantity_on_hand = quantity_on_hand - (v_sold_base * v_factor + v_gift_base * v_factor),
           updated_at = now()
     where business_id = v_business_id
       and product_id = (v_line->>'product_id')::uuid
       and warehouse_id = p_warehouse_id;

    if v_sold_base > 0 and v_line_sold_cost > 0 then
      insert into public.inventory_transactions
        (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
      values
        (v_business_id, p_warehouse_id, (v_line->>'product_id')::uuid,
         'sale', -(v_sold_base * v_factor), v_line_sold_cost, 'بيع تلقائي', auth.uid());
    end if;

    if v_gift_base > 0 and v_line_gift_cost > 0 then
      insert into public.inventory_transactions
        (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
      values
        (v_business_id, p_warehouse_id, (v_line->>'product_id')::uuid,
         'gift', -(v_gift_base * v_factor), v_line_gift_cost, 'هدايا على فاتورة بيع', auth.uid());
    end if;

    v_subtotal := v_subtotal + v_sold_base * (v_line->>'unit_price')::numeric;
    v_discount := v_discount + coalesce((v_line->>'discount_amount')::numeric, 0);
    v_sold_cost := v_sold_cost + v_line_sold_cost;
    v_gift_cost := v_gift_cost + v_line_gift_cost;
  end loop;

  v_total := v_subtotal - v_discount;

  -- 5) طريقة الدفع: المقبوض الفعلي ثم الرصيد على حساب الزبائن
  v_paid := case when p_payment_method = 'credit' then 0
                 else coalesce(p_amount_received, v_total) end;
  v_paid := greatest(v_paid, 0);
  v_paid := least(v_paid, v_total);
  v_ar_amount := v_total - v_paid;

  if v_ar_amount > 0 and p_contact_id is null then
    raise exception 'الفاتورة الآجلة أو الجزئية تتطلب اختيار الزبون';
  end if;

  -- 6) حسابات القيد التلقائي
  v_cash_account := (public.get_business_setting(v_business_id, 'cash_account_id') #>> '{}')::uuid;
  v_sales_account := (public.get_business_setting(v_business_id, 'sales_income_account_id') #>> '{}')::uuid;
  v_cogs_account := (public.get_business_setting(v_business_id, 'cogs_account_id') #>> '{}')::uuid;
  v_inventory_account := (public.get_business_setting(v_business_id, 'inventory_account_id') #>> '{}')::uuid;

  select (s.value #>> '{}')::uuid into v_ar_account
  from public.settings s
  where s.business_id = v_business_id and s.key = 'ar_account_id';

  if v_ar_account is null then
    select id into v_ar_account from public.accounts
    where business_id = v_business_id and code = '128';
  end if;

  select (s.value #>> '{}')::uuid into v_gifts_account
  from public.settings s
  where s.business_id = v_business_id and s.key = 'gifts_expense_account_id';

  if v_gifts_account is null then
    select id into v_gifts_account from public.accounts
    where business_id = v_business_id and code = '533';
  end if;

  -- 7) القيد المحاسبي في كل الحالات (نقدي/كارت/تحويل/آجل/جزئي)
  if v_sales_account is not null then
    v_entry_number := 'JE-' || to_char(v_invoice_date, 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);

    insert into public.journal_entries
      (business_id, entry_number, date, description, total_debit, total_credit,
       is_posted, source_type, source_id, branch_id, posted_at, created_by)
    values
      (v_business_id, v_entry_number, v_invoice_date, 'قيد بيع تلقائي',
       v_total + v_sold_cost + v_gift_cost, v_total + v_sold_cost + v_gift_cost,
       true, 'sale', v_invoice_id, p_branch_id, v_invoice_date, auth.uid())
    returning id into v_je_id;

    if v_paid > 0 and v_cash_account is not null then
      insert into public.journal_entry_lines
        (business_id, journal_entry_id, account_id, debit, credit, description)
      values
        (v_business_id, v_je_id, v_cash_account, v_paid, 0, 'نقد/مدفوعات البيع');
    end if;

    if v_ar_amount > 0 and v_ar_account is not null then
      insert into public.journal_entry_lines
        (business_id, journal_entry_id, account_id, debit, credit, description)
      values
        (v_business_id, v_je_id, v_ar_account, v_ar_amount, 0, 'حسابات الزبائن (رصيد آجل/جزئي)');
    end if;

    insert into public.journal_entry_lines
      (business_id, journal_entry_id, account_id, debit, credit, description)
    values
      (v_business_id, v_je_id, v_sales_account, 0, v_total, 'إيراد المبيعات');

    if v_cogs_account is not null and v_inventory_account is not null then
      if v_sold_cost > 0 then
        insert into public.journal_entry_lines
          (business_id, journal_entry_id, account_id, debit, credit, description)
        values
          (v_business_id, v_je_id, v_cogs_account, v_sold_cost, 0, 'تكلفة البضاعة المباعة');
      end if;
      if v_gift_cost > 0 and v_gifts_account is not null then
        insert into public.journal_entry_lines
          (business_id, journal_entry_id, account_id, debit, credit, description)
        values
          (v_business_id, v_je_id, v_gifts_account, v_gift_cost, 0, 'هدايا العملاء (مصروف)');
      end if;
      insert into public.journal_entry_lines
        (business_id, journal_entry_id, account_id, debit, credit, description)
      values
        (v_business_id, v_je_id, v_inventory_account, 0, v_sold_cost + v_gift_cost, 'خروج المخزون (بيع + هدايا)');
    end if;
  end if;

  -- 8) سجل القبض (يدفع الرصيد المدفوع فعلاً فقط — مرتبط بالبطاقة)
  if v_paid > 0 then
    insert into public.payments
      (business_id, type, method, amount, contact_id, invoice_id, reference, created_by)
    values
      (v_business_id, 'in', p_payment_method, v_paid, p_contact_id,
       v_invoice_id, 'بيع صراف', auth.uid());
  end if;

  -- 9) الترحيل النهائي
  update public.sale_invoices
  set status = 'posted',
      subtotal = v_subtotal,
      discount_total = v_discount,
      tax_total = 0,
      total = v_total,
      paid_amount = v_paid,
      price_level_id = p_price_level_id
  where id = v_invoice_id;

  return v_invoice_id;
end;
$$;

grant execute on function public.process_sale(text, uuid, jsonb, uuid, uuid, uuid, public.payment_method, numeric, timestamptz, uuid, uuid, numeric, text, boolean)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 8) void_sale_invoice — إلغاء فاتورة مُرحّلة كاملة
--    إرجاع الدفعات + قيد معاكس + استرداد المدفوع + الحالة void
-- ------------------------------------------------------------
create or replace function public.void_sale_invoice(p_invoice_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_inv public.sale_invoices%rowtype;
  v_je_id uuid;
  v_rev_id uuid;
  v_entry_number text;
  v_line record;
  v_prod record;
  v_qty numeric;
  v_cost numeric;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  select * into v_inv
  from public.sale_invoices
  where id = p_invoice_id and business_id = v_business_id;

  if not found then
    raise exception 'الفاتورة غير صالحة أو ليست لهذا النشاط التجاري';
  end if;

  if v_inv.status <> 'posted' then
    raise exception 'لا يمكن إلغاء فاتورة غير مُرحّلة (الحالة %)', v_inv.status;
  end if;

  -- 1) إرجاع الدفعات المستهلكة (المتبقي غير المُرجَع عبر سندات مرتجعات سابقة)
  for v_line in
    select a.batch_id,
           (a.quantity + a.gift_quantity - a.returned_qty - a.returned_gift_qty) as qty,
           l.product_id
    from public.sale_invoice_batches a
    join public.sale_invoice_lines l on l.id = a.sale_invoice_line_id
    where l.sale_invoice_id = p_invoice_id
  loop
    if v_line.qty > 0 then
      update public.inventory_batches
         set remaining_quantity = remaining_quantity + v_line.qty
       where id = v_line.batch_id;
    end if;
  end loop;

  -- تحديث رصيد المخزون + حركة إلغاء (بالوحدات الأساس من الإسناد)
  for v_prod in
    select l.product_id,
           coalesce(sum(a.quantity + a.gift_quantity - a.returned_qty - a.returned_gift_qty), 0) as qty,
           coalesce(sum(a.unit_cost * (a.quantity + a.gift_quantity)), 0) as cost
    from public.sale_invoice_lines l
    left join public.sale_invoice_batches a on a.sale_invoice_line_id = l.id
    where l.sale_invoice_id = p_invoice_id
    group by l.product_id
  loop
    if v_prod.qty > 0 then
      update public.inventory
         set quantity_on_hand = quantity_on_hand + v_prod.qty, updated_at = now()
       where business_id = v_business_id
         and product_id = v_prod.product_id
         and warehouse_id = v_inv.warehouse_id;

      insert into public.inventory_transactions
        (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
      values
        (v_business_id, v_inv.warehouse_id, v_prod.product_id,
         'void', v_prod.qty, v_prod.cost, 'إلغاء فاتورة: ' || coalesce(p_reason, ''), auth.uid());
    end if;
  end loop;

  -- 2) القيد المعاكس (عكس بنود قيد البيع الأصلي)
  select id into v_je_id
  from public.journal_entries
  where business_id = v_business_id and source_id = p_invoice_id and source_type = 'sale' and is_posted
  limit 1;

  if v_je_id is not null then
    v_entry_number := 'JE-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);

    insert into public.journal_entries
      (business_id, entry_number, date, description, total_debit, total_credit,
       is_posted, source_type, source_id, branch_id, posted_at, created_by)
    select
      v_business_id, v_entry_number, now(), 'إلغاء فاتورة: ' || coalesce(p_reason, ''),
      total_credit, total_debit, true, 'reversal', p_invoice_id,
      branch_id, now(), auth.uid()
    from public.journal_entries where id = v_je_id
    returning id into v_rev_id;

    insert into public.journal_entry_lines
      (business_id, journal_entry_id, account_id, debit, credit, description)
    select business_id, v_rev_id, account_id, credit, debit, 'عكس: ' || coalesce(description, '')
    from public.journal_entry_lines
    where journal_entry_id = v_je_id;
  end if;

  -- 3) استرداد المبلغ المدفوع فعلاً (كل المدفوع يعاد للزبون)
  if coalesce(v_inv.paid_amount, 0) > 0 then
    insert into public.payments
      (business_id, type, method, amount, contact_id, invoice_id, reference, created_by)
    values
      (v_business_id, 'out', coalesce(v_inv.payment_method, 'cash'), v_inv.paid_amount,
       v_inv.contact_id, p_invoice_id, 'استرداد إلغاء فاتورة', auth.uid());
  end if;

  -- 4) تعليم الفاتورة ملغاة
  update public.sale_invoices
     set status = 'void',
         void_reason = p_reason,
         voided_at = now(),
         voided_by = auth.uid()
   where id = p_invoice_id;
end;
$$;

grant execute on function public.void_sale_invoice(uuid, text) to authenticated, service_role;

-- ------------------------------------------------------------
-- 9) RLS للجداول الجديدة
-- ------------------------------------------------------------
alter table public.document_sequences enable row level security;
alter table public.sale_invoice_batches enable row level security;

drop policy if exists "business_members_select_document_sequences" on public.document_sequences;
create policy "business_members_select_document_sequences"
  on public.document_sequences for select
  using (business_id = public.get_my_business_id());

drop policy if exists "managers_insert_document_sequences" on public.document_sequences;
create policy "managers_insert_document_sequences"
  on public.document_sequences for insert
  with check (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_update_document_sequences" on public.document_sequences;
create policy "managers_update_document_sequences"
  on public.document_sequences for update
  using (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "business_members_select_sale_invoice_batches" on public.sale_invoice_batches;
create policy "business_members_select_sale_invoice_batches"
  on public.sale_invoice_batches for select
  using (business_id = public.get_my_business_id());

drop policy if exists "managers_insert_sale_invoice_batches" on public.sale_invoice_batches;
create policy "managers_insert_sale_invoice_batches"
  on public.sale_invoice_batches for insert
  with check (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_update_sale_invoice_batches" on public.sale_invoice_batches;
create policy "managers_update_sale_invoice_batches"
  on public.sale_invoice_batches for update
  using (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_delete_sale_invoice_batches" on public.sale_invoice_batches;
create policy "managers_delete_sale_invoice_batches"
  on public.sale_invoice_batches for delete
  using (business_id = public.get_my_business_id() and public.is_admin());

-- ------------------------------------------------------------
-- 10) تهيئة العدّاد من الفواتير القائمة (سلسلة متصلة بلا كسر)
-- ------------------------------------------------------------
do $$
declare
  v_b record;
begin
  for v_b in
    select s.business_id,
           (select count(*) from public.sale_invoices i
             where i.business_id = s.business_id) as inv_count
    from (select distinct business_id from public.sale_invoices union select id from public.businesses) s
  loop
    insert into public.document_sequences (business_id, doc_type, last_number)
    values (v_b.business_id, 'invoice', v_b.inv_count)
    on conflict (business_id, doc_type) do update
      set last_number = greatest(document_sequences.last_number, excluded.last_number);
  end loop;
end $$;