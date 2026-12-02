-- ============================================================
-- 010_tree.sql
-- شجرة الحسابات القياسية (نظام الأمين)
-- ============================================================
-- ملاحظة: شغّل هجرة 009 أولاً (العملات) لأن حسابات الشجرة تحصل
-- على work currency_id تلقائياً من العملة الأساسية إن وُجدت.
--
-- ما تقدمه هذه الهجرة:
--   • أعمدة is_group / is_protected / currency_id على accounts
--   • trigger حارس: وراثة النوع، بادئة الكود، فريدية، حماية
--     الحسابات (نظامية/محمية/مرتبطة بإعدادات/ذات أبناء/ذات حركات)
--   • دالة next_account_code(p_parent_id, p_entity) لتوليد الأكواد
--   • دالة get_account_balance(p_account_id) لرصيد الحساب
--   • دالة ensure_contact_account(p_contact_id) لربط الأطراف
--   • إعادة هيكلة الحسابات الثمانية النظامية لشجرة القياسية
--     مع الحفاظ على المعرّفات وأربطة الإعدادات
--   • seed الشجرة الكاملة (~90 حساب) عبر seed_full_chart + register_business
--   • حارس يمنع الترحيل إلى حسابات تجميعية (is_group)
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1) أعمدة accounts الجديدة
-- ------------------------------------------------------------
alter table public.accounts
  add column if not exists is_group     boolean not null default false,
  add column if not exists is_protected boolean not null default false,
  add column if not exists currency_id  uuid;

-- ربط work nullable آمن: يُضاف فقط إن وُجد جدول العملات (009)
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'currencies')
     and not exists (select 1 from pg_constraint where conname = 'accounts_currency_id_fkey') then
    alter table public.accounts
      add constraint accounts_currency_id_fkey foreign key (currency_id)
      references public.currencies (id) on delete set null;
  end if;
end $$;

create index if not exists accounts_parent_id_idx on public.accounts (parent_id);

-- ------------------------------------------------------------
-- 2) أعمدة contacts لربط الأطراف بحسابات المحاسبة
-- ------------------------------------------------------------
alter table public.contacts
  add column if not exists account_id          uuid references public.accounts (id) on delete set null,
  add column if not exists supplier_account_id uuid references public.accounts (id) on delete set null;

-- ------------------------------------------------------------
-- 3) دالة الحارس على شجرة الحسابات
-- ------------------------------------------------------------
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
  -- وراثة النوع + بادئة الكود عند وجود أب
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
    -- الحسابات الجذرية مرتبطة برقم 1..5 حسب النوع
    if    new.type = 'asset'     and new.code <> '1' then raise exception 'جذر الأصول رمزه 1';
    elsif new.type = 'liability' and new.code <> '2' then raise exception 'جذر الخصوم رمزه 2';
    elsif new.type = 'equity'    and new.code <> '3' then raise exception 'جذر حقوق الملكية رمزه 3';
    elsif new.type = 'income'    and new.code <> '4' then raise exception 'جذر الإيرادات رمزه 4';
    elsif new.type = 'expense'   and new.code <> '5' then raise exception 'جذر المصروفات رمزه 5';
    end if;
  end if;

  -- الحسابات التجميعية لا تكون نقداً ولا بنكاً
  if new.is_group then
    new.is_cash := false;
    new.is_bank := false;
  end if;

  -- عملة افتراضية = عملة النشاط الأساسية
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
                      'cogs_account_id','suppliers_account_id')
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

  -- حماية الحسابات النظامية/المحمية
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

  -- قواعد التعطيل
  if TG_OP = 'UPDATE' and new.is_active = false and old.is_active then
    if exists (select 1 from public.accounts c where c.parent_id = old.id) then
      raise exception 'عطّل الحسابات الفرعية أولاً قبل تعطيل هذا الحساب';
    end if;
    if exists (select 1 from public.journal_entry_lines l where l.account_id = old.id) then
      raise exception 'لا يمكن تعطيل حساب عليه حركات محاسبية سابقة';
    end if;
  end if;

  -- تحويل تجميعي/حركة
  if TG_OP = 'UPDATE' and new.is_group is distinct from old.is_group then
    if exists (select 1 from public.journal_entry_lines l where l.account_id = old.id) then
      raise exception 'لا يمكن تغيير طبيعة حساب عليه حركات محاسبية';
    end if;
    if new.is_group = false and exists (select 1 from public.accounts c where c.parent_id = old.id) then
      raise exception 'لا يمكن تحويل الحساب إلى حساب حركة وهو أب لحسابات فرعية';
    end if;
  end if;

  -- تغيير الأب يجب أن يحافظ على تطابق البادئة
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
-- دخولنا الآن مرحلة إعادة الهيكلة؛ نعطّل الحارس مؤقتاً حتى لا
-- يتعارض مع إعادة تسمية الحسابات النظامية (سيُعاد تفعيله نهاية الملف)
-- ------------------------------------------------------------
alter table public.accounts disable trigger accounts_tree_guard;

-- ------------------------------------------------------------
-- 4) توليد الكود التالي للحساب الفرعي
--    - عادي: يلصق الرقم التسلسلي التالي بعد كود الأب (1221 + 3 = 1223)
--    - كيان (زبون/مورد): بادئة الصفر المبطنة (121001, 121002)
-- ------------------------------------------------------------
create or replace function public.next_account_code(p_parent_id uuid, p_entity boolean default false)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_business uuid := public.get_my_business_id();
  v_business_id uuid;
  v_parent_code text;
  v_max_suf     int  := 0;
  v_digits      int  := 1;
begin
  if p_parent_id is null then
    raise exception 'يجب تحديد حساب أب';
  end if;

  -- النشاط يُقرأ من الحساب الأب لا من الجلسة (ليعمل التوليد في الترحيل أيضاً)
  select a.business_id, a.code into v_business_id, v_parent_code
    from public.accounts a
   where a.id = p_parent_id;

  if not found then
    raise exception 'الحساب الأب غير صالح';
  end if;

  if v_session_business is not null and v_session_business <> v_business_id then
    raise exception 'غير مصرح بتوليد رمز لحساب من نشاط آخر';
  end if;

  if p_entity then
    v_digits := 3;
  end if;

  select
    coalesce(max((substr(a.code, length(v_parent_code) + 1))::int), 0),
    coalesce(max(length(a.code) - length(v_parent_code)), 0)
    into v_max_suf, v_digits
  from public.accounts a
  where a.business_id = v_business_id
    and a.parent_id  = p_parent_id
    and a.code like v_parent_code || '%'
    and length(a.code) > length(v_parent_code)
    and (substr(a.code, length(v_parent_code) + 1)) ~ '^[0-9]+$';

  return v_parent_code || lpad((v_max_suf + 1)::text, greatest(v_digits, 1), '0');
end;
$$;

-- ------------------------------------------------------------
-- 5) رصيد حساب محاسبي (مجموع مدين - دائن للقيود المرحّلة)
-- ------------------------------------------------------------
create or replace function public.get_account_balance(p_account_id uuid)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_balance numeric := 0;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  select coalesce(sum(l.debit - l.credit), 0) into v_balance
    from public.journal_entry_lines l
    join public.journal_entries e on e.id = l.journal_entry_id
   where l.account_id = p_account_id
     and e.business_id = v_business_id
     and e.is_posted;

  return round(v_balance, 2);
end;
$$;

-- ------------------------------------------------------------
-- 6) ربط الأطراف بحسابات محاسبية تلقائياً
--    الزبون ← تحت 121 الزبائن (121001...)
--    المورد ← تحت 221 الموردون (221001...)
-- ------------------------------------------------------------
create or replace function public.ensure_contact_account(p_contact_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_business uuid := public.get_my_business_id();
  v_business_id uuid;
  v_contact public.contacts%rowtype;
  v_group uuid;
  v_acc   uuid;
  v_code  text;
begin
  select * into v_contact
    from public.contacts
   where id = p_contact_id;

  if not found then
    raise exception 'الطرف غير صالح لهذا النشاط التجاري';
  end if;

  v_business_id := v_contact.business_id;

  -- عندما تُستدعى من التطبيق (جلسة قائمة) نمنع ربط طرف يعود لنشاط آخر؛
  -- عندما تُستدعى من ترحيل/خلفية (بلا جلسة) يُسمح بتمريرها كأمر نظام
  if v_session_business is not null and v_session_business <> v_business_id then
    raise exception 'غير مصرح بربط طرف من نشاط آخر';
  end if;

  if v_contact.type in ('customer', 'both') then
    select a.id into v_group
      from public.accounts a
     where a.business_id = v_business_id and a.code = '121' and a.is_group
     limit 1;

    if v_group is null then
      raise exception 'مجموعة الزبائن (121) غير موجودة في شجرة الحسابات';
    end if;

    if v_contact.account_id is null then
      v_code := public.next_account_code(v_group, true);
      insert into public.accounts
        (business_id, parent_id, code, name, type, is_group, is_protected, is_active, is_system)
      values
        (v_business_id, v_group, v_code, v_contact.name || ' (زبون)', 'asset', false, false, v_contact.is_active, false)
      returning id into v_acc;

      update public.contacts
         set account_id = v_acc
       where id = p_contact_id;
    else
      update public.accounts
         set name      = v_contact.name || ' (زبون)',
             is_active = true
       where id = v_contact.account_id;
    end if;
  end if;

  if v_contact.type in ('supplier', 'both') then
    select a.id into v_group
      from public.accounts a
     where a.business_id = v_business_id and a.code = '221' and a.is_group
     limit 1;

    if v_group is null then
      raise exception 'مجموعة الموردين (221) غير موجودة في شجرة الحسابات';
    end if;

    if v_contact.supplier_account_id is null then
      v_code := public.next_account_code(v_group, true);
      insert into public.accounts
        (business_id, parent_id, code, name, type, is_group, is_protected, is_active, is_system)
      values
        (v_business_id, v_group, v_code, v_contact.name || ' (مورد)', 'liability', false, false, v_contact.is_active, false)
      returning id into v_acc;

      update public.contacts
         set supplier_account_id = v_acc
       where id = p_contact_id;
    else
      update public.accounts
         set name      = v_contact.name || ' (مورد)',
             is_active = true
       where id = v_contact.supplier_account_id;
    end if;
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 7) بذر عملة أساسية تلقائياً عند إنشاء أي نشاط جديد
--    (يُغطي الشركات التي تُنشأ بعد تشغيل هجرة 009)
-- ------------------------------------------------------------
do $bootstrap$
begin
  if exists (select 1 from pg_tables where schemaname='public' and tablename='currencies') then
    create or replace function public.business_currency_bootstrap()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $$
    begin
      insert into public.currencies (business_id, code, name, symbol, exchange_rate, is_base)
      values (new.id, coalesce(new.currency, 'SAR'), coalesce(new.currency, 'SAR'), coalesce(new.currency, 'SAR'), 1, true)
      on conflict do nothing;
      return new;
    end;
    $$;

    drop trigger if exists business_currency_bootstrap on public.businesses;
    create trigger business_currency_bootstrap
      after insert on public.businesses
      for each row execute function public.business_currency_bootstrap();
  end if;
end $bootstrap$;

-- ------------------------------------------------------------
-- 8) بذر الشجرة القياسية الكاملة لنشاط جديد (معرّفة مجدداً أدناه)
-- ------------------------------------------------------------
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

  -- المستوى الرابع (نقدية وبنوك) — 12221 في بيان منفصل بعد 1222 (الفرعية لا ترى
  -- صفوف نفس البيان في Postgres)
  insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_cash, is_bank, is_system, is_protected) values
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='122'), '1221',  'الصندوق',        'asset', false, true,  false, true,  true),
    (p_business_id, (select id from public.accounts where business_id=p_business_id and code='122'), '1222',  'البنوك',         'asset', true,  false, false, false, false)
  on conflict (business_id, code) do nothing;

  insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_bank)
  values (p_business_id, (select id from public.accounts where business_id=p_business_id and code='1222'), '12221', 'البنك الرئيسي', 'asset', false, true)
  on conflict (business_id, code) do nothing;
end;
$$;

-- ------------------------------------------------------------
-- 9) إعادة تعريف register_business ببذر الشجرة الكاملة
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

  -- عملة أساسية (احتياطي إن لم يُفعل trigger bootstrap أو كان 009 غير مشغّل)
  if exists (select 1 from pg_tables where schemaname='public' and tablename='currencies') then
    insert into public.currencies (business_id, code, name, symbol, exchange_rate, is_base)
    values (v_business_id, coalesce(p_currency, 'SAR'), coalesce(p_currency, 'SAR'), coalesce(p_currency, 'SAR'), 1, true)
    on conflict do nothing;
  end if;

  -- شجرة الحسابات القياسية الكاملة
  perform public.seed_full_chart(v_business_id);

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
    (v_business_id, 'cash_account_id',       to_jsonb((select id from public.accounts where business_id = v_business_id and code = '1221'))),
    (v_business_id, 'inventory_account_id',  to_jsonb((select id from public.accounts where business_id = v_business_id and code = '123'))),
    (v_business_id, 'sales_income_account_id', to_jsonb((select id from public.accounts where business_id = v_business_id and code = '41'))),
    (v_business_id, 'cogs_account_id',       to_jsonb((select id from public.accounts where business_id = v_business_id and code = '51')));

  return v_business_id;
end;
$$;

grant execute on function public.register_business(text, text) to authenticated;
grant execute on function public.register_business(text, text) to service_role;

-- ------------------------------------------------------------
-- 10) إعادة هيكلة الحسابات الثمانية النظامية للنشاطات القائمة
-- ------------------------------------------------------------
do $$
declare
  v_b record;
  v_group_221 uuid;
  v_group_52  uuid;
  v_legacy_2000 uuid;
  v_legacy_5001 uuid;
  v_has_2000_lines boolean;
  v_has_5001_lines boolean;
begin
  for v_b in
    select b.id
    from public.businesses b
    where exists (select 1 from public.accounts a where a.business_id = b.id and a.code = '1000')
  loop
    -- الجذور
    insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_system) values
      (v_b.id, null, '1', 'الموجودات',                    'asset',     true,  false),
      (v_b.id, null, '2', 'المطالبات والخصوم',             'liability', true,  false),
      (v_b.id, null, '3', 'حقوق الملكية',                  'equity',    true,  false),
      (v_b.id, null, '4', 'الإيرادات',                     'income',    true,  false),
      (v_b.id, null, '5', 'المصروفات',                     'expense',   true,  false)
    on conflict (business_id, code) do nothing;

    -- المستوى الثاني (بدون الرموز الموروثة من النظامية)
    insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_system) values
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='1'), '11', 'الموجودات الثابتة',           'asset',   true,  false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='1'), '12', 'الموجودات المتداولة',         'asset',   true,  false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='2'), '21', 'الخصوم طويلة الأجل',          'liability', true, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='2'), '22', 'الخصوم المتداولة',            'liability', true, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='3'), '32', 'الاحتياطيات',                 'equity',  false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='3'), '33', 'نتائج السنة الحالية',         'equity',  false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='3'), '34', 'الأرباح المرحلة',             'equity',  false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='3'), '35', 'مسحوبات الملاك والشركاء',     'equity',  false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='4'), '42', 'إيرادات الخدمات',             'income',  false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='4'), '43', 'إيرادات أخرى',                'income',  false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='5'), '53', 'مصروفات البيع والتوزيع',      'expense', true,  false)
    on conflict (business_id, code) do nothing;

    -- المستوى الثالث (بدون الرموز الموروثة)
    insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_system) values
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='11'), '111',  'الأراضي',                      'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='11'), '112',  'المباني',                      'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='11'), '113',  'الآلات والمعدات',              'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='11'), '114',  'الأجهزة الإلكترونية',          'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='11'), '115',  'الأثاث',                        'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='11'), '116',  'السيارات ووسائل النقل',        'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='11'), '117',  'مشاريع تحت التنفيذ',           'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='11'), '118',  'مجمع إهلاك الموجودات الثابتة', 'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='12'), '121',  'الزبائن',                       'asset', true,  true),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='12'), '122',  'النقدية والبنوك',              'asset', true,  false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='12'), '124',  'أوراق القبض',                  'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='12'), '125',  'السلف والدفعات المقدمة',       'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='12'), '126',  'الودائع والضمانات',            'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='12'), '127',  'المصروفات المدفوعة مقدماً',    'asset', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='21'), '211',  'القروض طويلة الأجل',           'liability', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='21'), '212',  'قروض الشركاء وذوي العلاقة',    'liability', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='22'), '222',  'أوراق الدفع',                  'liability', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='22'), '223',  'سلف مستلمة من العملاء',        'liability', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='22'), '224',  'ضرائب مستحقة',                 'liability', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='22'), '225',  'مستحقات الموظفين',             'liability', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='22'), '226',  'مخصصات وعمومية',               'liability', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='53'), '531',  'عمولات البيع',                 'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='53'), '532',  'الشحن والنقل',                 'expense', false, false)
    on conflict (business_id, code) do nothing;

    -- مجموعات الكيانات محمية من التعديل/التعطيل
    update public.accounts
       set is_protected = true
     where business_id = v_b.id and code in ('121', '221');

    -- المستوى الرابع (بدون الصندوق الموروث) — 12221 في بيان منفصل بعد 1222
    insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_bank) values
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='122'), '1222',  'البنوك',         'asset', true,  false)
    on conflict (business_id, code) do nothing;

    insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_bank) values
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='1222'), '12221', 'البنك الرئيسي', 'asset', false, true)
    on conflict (business_id, code) do nothing;

    -- تحويل الأرصدة الموروثة إلى مواقعها الجديدة في الشجرة
    update public.accounts
       set parent_id = (select id from public.accounts where business_id=v_b.id and code='122'),
           code = '1221', name = 'الصندوق', is_cash = true, is_protected = true, is_system = true, is_group = false
     where business_id = v_b.id and code = '1000';

    update public.accounts
       set parent_id = (select id from public.accounts where business_id=v_b.id and code='12'),
           code = '123', name = 'المخزون', is_protected = true, is_system = true, is_group = false
     where business_id = v_b.id and code = '1100';

    update public.accounts
       set parent_id = (select id from public.accounts where business_id=v_b.id and code='3'),
           code = '31', name = 'رأس المال', is_protected = true, is_system = true, is_group = false
     where business_id = v_b.id and code = '3000';

    update public.accounts
       set parent_id = (select id from public.accounts where business_id=v_b.id and code='4'),
           code = '41', name = 'المبيعات', is_protected = true, is_system = true, is_group = false
     where business_id = v_b.id and code = '4000';

    update public.accounts
       set parent_id = (select id from public.accounts where business_id=v_b.id and code='4'),
           code = '44', name = 'خصومات المبيعات', is_group = false
     where business_id = v_b.id and code = '4001';

    update public.accounts
       set parent_id = (select id from public.accounts where business_id=v_b.id and code='5'),
           code = '51', name = 'تكلفة البضاعة المباعة', is_protected = true, is_system = true, is_group = false
     where business_id = v_b.id and code = '5000';

    -- الموردون 2000 → 221 (مجموعة) إن لم تكن عليه حركات، وإلا يبقى حساب حركة
    select a.id, exists(select 1 from public.journal_entry_lines l where l.account_id = a.id)
      into v_legacy_2000, v_has_2000_lines
      from public.accounts a
     where a.business_id = v_b.id and a.code = '2000';

    if v_legacy_2000 is not null and not v_has_2000_lines then
      update public.accounts
         set parent_id = (select id from public.accounts where business_id=v_b.id and code='22'),
             code = '221', name = 'الموردون', is_group = true, is_protected = true, is_system = true
       where id = v_legacy_2000;
    elsif v_legacy_2000 is not null then
      insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_protected, is_system)
      values (v_b.id, (select id from public.accounts where business_id=v_b.id and code='22'), '221', 'الموردون', 'liability', true, true, true)
      returning id into v_group_221;

      update public.accounts
         set parent_id = v_group_221, code = '221001', name = 'الموردون (عام)', is_group = false
       where id = v_legacy_2000;
    end if;

    -- مصاريف التشغيل 5001 → 52 (مجموعة) إن لم تكن عليها حركات
    select a.id, exists(select 1 from public.journal_entry_lines l where l.account_id = a.id)
      into v_legacy_5001, v_has_5001_lines
      from public.accounts a
     where a.business_id = v_b.id and a.code = '5001';

    if v_legacy_5001 is not null and not v_has_5001_lines then
      update public.accounts
         set parent_id = (select id from public.accounts where business_id=v_b.id and code='5'),
             code = '52', name = 'المصاريف العمومية والإدارية', is_group = true, is_system = true
       where id = v_legacy_5001;
    elsif v_legacy_5001 is not null then
      insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_system)
      values (v_b.id, (select id from public.accounts where business_id=v_b.id and code='5'), '52', 'المصاريف العمومية والإدارية', 'expense', true, true)
      returning id into v_group_52;

      update public.accounts
         set parent_id = v_group_52, code = '5213', name = 'مصاريف التشغيل', is_group = false
       where id = v_legacy_5001;
    end if;

    -- أبناء المصاريف العمومية (52)
    insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_system) values
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '521',  'الرواتب والأجور',              'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '522',  'الإيجارات',                    'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '523',  'الكهرباء والمياه',             'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '524',  'الاتصالات والإنترنت',          'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '525',  'الوقود والمواصلات',            'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '526',  'التسويق والإعلان',             'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '527',  'الصيانة والإصلاح',             'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '528',  'التأمينات',                    'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '529',  'المصاريف البنكية',             'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '5210', 'إهلاك الموجودات الثابتة',     'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '5211', 'القرطاسية والمطبوعات',        'expense', false, false),
      (v_b.id, (select id from public.accounts where business_id=v_b.id and code='52'), '5212', 'مصاريف متنوعة',               'expense', false, false)
    on conflict (business_id, code) do nothing;

    -- تعيين عملة النشاط الأساسية لحسابات هذه الشركة
    if exists (select 1 from pg_tables where schemaname='public' and tablename='currencies') then
      update public.accounts a
         set currency_id = (select c.id from public.currencies c where c.business_id = v_b.id and c.is_base limit 1)
       where a.business_id = v_b.id and a.currency_id is null;
    end if;
  end loop;
end $$;

-- ------------------------------------------------------------
-- 11) ربط الأطراف القائمة بحساباتها المحاسبية (سيتم تفعيلها أيضاً
--     من التطبيق عند إنشاء/تعديل الطرف)
-- ------------------------------------------------------------
do $$
declare
  v_c record;
begin
  for v_c in select c.id
             from public.contacts c
             where (c.account_id is null and c.type in ('customer','both'))
                or (c.supplier_account_id is null and c.type in ('supplier','both'))
  loop
    begin
      perform public.ensure_contact_account(v_c.id);
    exception when others then
      null; -- نُمرّر الأخطاء حتى لا توقف الهجرة (إن كانت الشجرة غير مكتملة)
    end;
  end loop;
end $$;

-- ------------------------------------------------------------
-- 12) حارس الترحيل إلى حسابات تجميعية في القيد اليدوي
-- ------------------------------------------------------------
create or replace function public.create_manual_journal(
  p_date timestamptz,
  p_description text,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_line jsonb;
  v_account uuid;
  v_debit numeric;
  v_credit numeric;
  v_total_debit numeric := 0;
  v_total_credit numeric := 0;
  v_entries int := 0;
  v_entry_number text;
  v_je_id uuid;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  if p_date is null then
    raise exception 'تاريخ القيد مطلوب';
  end if;

  if p_description is null or trim(p_description) = '' then
    raise exception 'وصف القيد مطلوب';
  end if;

  if p_lines is null or jsonb_array_length(p_lines) < 2 then
    raise exception 'يجب إدخال سطرين على الأقل (مدين ودائن)';
  end if;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_account := (v_line->>'account_id')::uuid;
    v_debit := coalesce((v_line->>'debit')::numeric, 0);
    v_credit := coalesce((v_line->>'credit')::numeric, 0);

    if v_account is null then
      raise exception 'خطأ: حساب ناقص في أحد الأسطر';
    end if;

    if v_debit < 0 or v_credit < 0 then
      raise exception 'لا تُقبل القيم السالبة في القيد';
    end if;

    if (v_debit > 0) = (v_credit > 0) then
      raise exception 'كل سطر يجب أن يكون مديناً أو دائناً فقط';
    end if;

    -- الحساب يتبع النشاط ويكون مُفعّلاً ومن نوع حركة (ليس تجميعياً)
    perform 1
    from public.accounts a
    where a.id = v_account
      and a.business_id = v_business_id
      and a.is_active
      and a.is_group = false;

    if not found then
      raise exception 'لا يمكن الترحيل إلى حساب تجميعي أو حساب غير صالح/غير نشط: %', v_account;
    end if;

    v_total_debit := v_total_debit + v_debit;
    v_total_credit := v_total_credit + v_credit;
    v_entries := v_entries + 1;
  end loop;

  if v_entries < 2 then
    raise exception 'يجب إدخال سطرين على الأقل (مدين ودائن)';
  end if;

  if round(v_total_debit, 2) <> round(v_total_credit, 2) then
    raise exception 'القيد غير متوازن: مجموع المدين % لا يساوي مجموع الدائن %',
      round(v_total_debit, 2), round(v_total_credit, 2);
  end if;

  v_entry_number := 'JE-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);

  insert into public.journal_entries
    (business_id, entry_number, date, description,
     total_debit, total_credit, is_posted, source_type,
     branch_id, posted_at, created_by)
  values
    (v_business_id, v_entry_number, p_date, trim(p_description),
     round(v_total_debit, 2), round(v_total_credit, 2), true, 'manual',
     (select branch_id from public.profiles where id = auth.uid()), now(), auth.uid())
  returning id into v_je_id;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    insert into public.journal_entry_lines
      (business_id, journal_entry_id, account_id, debit, credit, description)
    values
      (v_business_id, v_je_id, (v_line->>'account_id')::uuid,
       coalesce((v_line->>'debit')::numeric, 0),
       coalesce((v_line->>'credit')::numeric, 0),
       nullif(trim(coalesce(v_line->>'description', '')), ''));
  end loop;

  return v_je_id;
end;
$$;

grant execute on function public.create_manual_journal(timestamptz, text, jsonb)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 13) إعادة تفعيل الحارس
-- ------------------------------------------------------------
alter table public.accounts enable trigger accounts_tree_guard;

-- ------------------------------------------------------------
-- 14) صلاحيات الدوال الجديدة
-- ------------------------------------------------------------
grant execute on function public.next_account_code(uuid, boolean) to authenticated, service_role;
grant execute on function public.get_account_balance(uuid) to authenticated, service_role;
grant execute on function public.ensure_contact_account(uuid) to authenticated, service_role;

commit;