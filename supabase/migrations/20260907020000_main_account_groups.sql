-- ============================================================
-- 20260907020000_main_account_groups.sql
-- السماح بحسابات رئيسية (جذرية) جديدة تتجاوز 1..5
--
-- الهدف:
--   • المودال يسمح للمستخدم بتحديد «رئيسي» أو «فرعي».
--   • إذا كان الحساب المضاف رئيسياً يُنشأ جذراً برمز تسلسلي:
--        6، 7، 8، ...  (بعد الجذور المحجوزة 1..5)
--     وترقيم الأبناء التلقائي يتبع النمط:
--        61 ← أبناء رقم 6        (611، 612، ...)
--        62 ← أبناء              (621، 622، ...)
--     وهكذا — عن طريق next_account_code الحالي.
--
-- ملاحظة: تُطبَّق يدوياً في Supabase SQL Editor. لا تُعاد تشغيلها.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1) تعديل accounts_tree_guard:
--    الجذور 1..5 تبقى محجوزة ومرتبطة بأنواعها،
--    والجذور الجديدة (6+) تصبح حسابات رئيسية برموز صحيحة موجبة.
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
    -- الحسابات الجذرية المحجوزة 1..5 مرتبطة برقم ثابت حسب النوع
    if new.code in ('1', '2', '3', '4', '5') then
      if    new.type = 'asset'     and new.code <> '1' then raise exception 'جذر الأصول رمزه 1';
      elsif new.type = 'liability' and new.code <> '2' then raise exception 'جذر الخصوم رمزه 2';
      elsif new.type = 'equity'    and new.code <> '3' then raise exception 'جذر حقوق الملكية رمزه 3';
      elsif new.type = 'income'    and new.code <> '4' then raise exception 'جذر الإيرادات رمزه 4';
      elsif new.type = 'expense'   and new.code <> '5' then raise exception 'جذر المصروفات رمزه 5';
      end if;
    else
      -- حساب رئيسي جديد (6+): رمز رقمي موجب غير محجوز
      if not (new.code ~ '^[1-9][0-9]*$') then
        raise exception 'رمز الحساب الرئيسي الجديد يجب أن يكون رقماً صحيحاً موجباً (6، 7، ...)';
      end if;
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

-- إعادة ربط المُرحّل (للتأكد من أن المحفّز يشير للدالة المحدَّثة)
drop trigger if exists accounts_tree_guard on public.accounts;
create trigger accounts_tree_guard
  before insert or update or delete on public.accounts
  for each row execute function public.accounts_tree_guard();

-- ------------------------------------------------------------
-- 2) توليد الرمز التالي لحساب رئيسي (جذري) جديد:
--    أعلى رمز جذري موجود + 1  (1..5 محجوزة ⇒ النتيجة تبدأ من 6)
-- ------------------------------------------------------------
create or replace function public.next_root_account_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_max int := 5;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  select coalesce(max(a.code::int), 5) into v_max
    from public.accounts a
   where a.business_id = v_business_id
     and a.parent_id is null
     and a.code ~ '^[0-9]+$';

  return (v_max + 1)::text;
end;
$$;

grant execute on function public.next_root_account_code() to authenticated;
grant execute on function public.next_root_account_code() to service_role;

commit;
