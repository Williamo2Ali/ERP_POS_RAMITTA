-- ============================================================
-- journal_advanced
-- دفتر اليومية المتقدم وفق تطبيق «الأمين» (خطة plans/Jornal/plan1.md)
--   1) get_journal_page   — صفحة قيود خادمية (فلاتر/فرز/ترقيم صفحات)
--   2) get_journal_totals — مجاميع الفترة المفلترة (لشريط المجاميع والتوازن)
--   3) حارس الترحيل       — منع تعديل/حذف القيود المرحّلة (سلامة التدقيق)
-- تُنفَّذ يدوياً من SQL Editor بصلاحية postgres
-- ============================================================

-- ------------------------------------------------------------
-- 1) get_journal_page — صفحة قيود بفلاتر وفرز وترقيم صفحات
--    الفلاتر كلها تُطبَّق على الخادم بجواب JOIN/EXISTS واحد (لا .in(ids))
--    يعيد: jsonb { total, entries[] , ... }
-- ------------------------------------------------------------
create or replace function public.get_journal_page(
  p_date_from timestamptz default null,
  p_date_to timestamptz default null,
  p_search text default null,
  p_posted text default 'all',
  p_voucher_type text default null,
  p_account_id uuid default null,
  p_cost_center_id uuid default null,
  p_sort text default 'date_desc',
  p_page int default 1,
  p_page_size int default 50
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_search text := nullif(replace(coalesce(trim(p_search), ''), ',', ''), '');
  v_posted text := case when p_posted in ('posted','unposted') then p_posted else 'all' end;
  v_limit int := least(greatest(coalesce(p_page_size, 50), 1), 500);
  v_offset int := greatest(coalesce(p_page, 1), 1) * v_limit - v_limit;
  v_order text := case p_sort
    when 'date_asc'    then 'date asc, created_at asc, id asc'
    when 'date_desc'   then 'date desc, created_at desc, id desc'
    when 'number_asc'  then 'entry_number asc, id asc'
    when 'number_desc' then 'entry_number desc, id desc'
    when 'amount_asc'  then 'total_debit asc, id asc'
    when 'amount_desc' then 'total_debit desc, id desc'
    else 'date desc, created_at desc, id desc'
  end;
  v_result jsonb;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  execute format($sql$
    with base as (
      select je.*
      from public.journal_entries je
      where je.business_id = $1
        and ($2::timestamptz is null or je.date >= $2)
        and ($3::timestamptz is null or je.date <= $3)
        and ($4::text = 'all'
             or ($4::text = 'posted' and je.is_posted)
             or ($4::text = 'unposted' and not je.is_posted))
        and ($5::text is null or je.voucher_type = $5)
        and ($6::uuid is null or exists (
              select 1 from public.journal_entry_lines l
              where l.journal_entry_id = je.id and l.account_id = $6))
        and ($7::uuid is null
             or je.cost_center_id = $7
             or exists (
               select 1 from public.journal_entry_lines l
               where l.journal_entry_id = je.id and l.cost_center_id = $7))
        and ($8::text is null
             or je.entry_number ilike $8
             or coalesce(je.description, '') ilike $8
             or exists (
               select 1
               from public.journal_entry_lines l
               join public.accounts a on a.id = l.account_id
               where l.journal_entry_id = je.id
                 and (a.code ilike $8 or a.name ilike $8 or coalesce(l.description, '') ilike $8)))
    ),
    counted as (
      select count(*) as total from base
    )
    select jsonb_build_object(
      'total', (select total from counted),
      'entries', coalesce(
        (select jsonb_agg(to_jsonb(x) order by %s)
         from (select b.* from base b order by %s limit $9 offset $10) x),
        '[]'::jsonb
      )
    )
  $sql$, v_order, v_order) into v_result
  using v_business_id, p_date_from, p_date_to, v_posted, p_voucher_type,
        p_account_id, p_cost_center_id,
        case when v_search is null then null else '%' || v_search || '%' end,
        v_limit, v_offset;

  return v_result;
end;
$$;

grant execute on function public.get_journal_page(timestamptz, timestamptz, text, text, text, uuid, uuid, text, int, int)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 2) get_journal_totals — مجاميع الفترة المفلترة كاملة
--    (تُغذّي شريط المجاميع والتوازن في دفتر اليومية)
--    يعيد: jsonb { total_debit, total_credit, diff, entry_count }
-- ------------------------------------------------------------
create or replace function public.get_journal_totals(
  p_date_from timestamptz default null,
  p_date_to timestamptz default null,
  p_search text default null,
  p_posted text default 'all',
  p_voucher_type text default null,
  p_account_id uuid default null,
  p_cost_center_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_search text := nullif(replace(coalesce(trim(p_search), ''), ',', ''), '');
  v_posted text := case when p_posted in ('posted','unposted') then p_posted else 'all' end;
  v_result jsonb;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  select jsonb_build_object(
    'total_debit', round(coalesce(sum(je.total_debit), 0), 2),
    'total_credit', round(coalesce(sum(je.total_credit), 0), 2),
    'diff', round(abs(coalesce(sum(je.total_debit), 0) - coalesce(sum(je.total_credit), 0)), 2),
    'entry_count', count(*)
  ) into v_result
  from public.journal_entries je
  where je.business_id = v_business_id
    and (p_date_from is null or je.date >= p_date_from)
    and (p_date_to is null or je.date <= p_date_to)
    and (v_posted = 'all'
         or (v_posted = 'posted' and je.is_posted)
         or (v_posted = 'unposted' and not je.is_posted))
    and (p_voucher_type is null or je.voucher_type = p_voucher_type)
    and (p_account_id is null or exists (
          select 1 from public.journal_entry_lines l
          where l.journal_entry_id = je.id and l.account_id = p_account_id))
    and (p_cost_center_id is null
         or je.cost_center_id = p_cost_center_id
         or exists (
           select 1 from public.journal_entry_lines l
           where l.journal_entry_id = je.id and l.cost_center_id = p_cost_center_id))
    and (v_search is null
         or je.entry_number ilike '%' || v_search || '%'
         or coalesce(je.description, '') ilike '%' || v_search || '%'
         or exists (
           select 1
           from public.journal_entry_lines l
           join public.accounts a on a.id = l.account_id
           where l.journal_entry_id = je.id
             and (a.code ilike '%' || v_search || '%'
                  or a.name ilike '%' || v_search || '%'
                  or coalesce(l.description, '') ilike '%' || v_search || '%')));

  return v_result;
end;
$$;

grant execute on function public.get_journal_totals(timestamptz, timestamptz, text, text, text, uuid, uuid)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 3) حارس الترحيل — منع تعديل/حذف القيود المرحّلة إلى دفتر اليومية
--    (الحل: قيد عكسي/سند تسوية للتصحيح — سلامة التدقيق Audit Trail)
-- ------------------------------------------------------------
create or replace function public.update_manual_voucher(
  p_voucher_id uuid,
  p_date timestamptz,
  p_description text,
  p_lines jsonb,
  p_voucher_type text default 'manual'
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
  v_cost_center uuid;
  v_total_debit numeric := 0;
  v_total_credit numeric := 0;
  v_entries int := 0;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  if p_voucher_id is null then
    raise exception 'معرف السند مطلوب';
  end if;

  -- لا نعدّل إلا سنداً يدوياً يتبع النشاط الحالي
  perform 1
  from public.journal_entries je
  where je.id = p_voucher_id
    and je.business_id = v_business_id
    and je.source_type = 'manual';

  if not found then
    raise exception 'لا يمكن تعديل سند غير يدوي أو غير موجود';
  end if;

  -- حماية سلامة التدقيق: القيد المرحَّل يُمنع تعديله مباشرة
  perform 1
  from public.journal_entries je
  where je.id = p_voucher_id
    and je.business_id = v_business_id
    and je.is_posted;

  if found then
    raise exception 'القيد مُرحَّل ولا يمكن تعديله مباشرة؛ لتصحيح أي خطأ أنشئ قيداً عكسياً أو سند تسوية';
  end if;

  if p_date is null then
    raise exception 'تاريخ السند مطلوب';
  end if;

  if p_description is null or trim(p_description) = '' then
    raise exception 'وصف السند مطلوب';
  end if;

  if p_lines is null or jsonb_array_length(p_lines) < 2 then
    raise exception 'يجب إدخال سطرين على الأقل (مدين ودائن)';
  end if;

  if p_voucher_type not in ('manual','receipt','payment','transfer','adjustment',
                            'multi_receipt','multi_payment') then
    raise exception 'نوع سند غير صالح: %', p_voucher_type;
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

    perform 1
    from public.accounts a
    where a.id = v_account
      and a.business_id = v_business_id
      and a.is_active
      and a.is_group = false;

    if not found then
      raise exception 'لا يمكن الترحيل إلى حساب تجميعي أو حساب غير صالح/غير نشط: %', v_account;
    end if;

    v_cost_center := nullif(v_line->>'cost_center_id', '')::uuid;
    perform public.validate_cost_center(v_business_id, v_cost_center);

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

  update public.journal_entries
     set date = p_date,
         description = trim(p_description),
         total_debit = round(v_total_debit, 2),
         total_credit = round(v_total_credit, 2),
         voucher_type = p_voucher_type
   where id = p_voucher_id;

  delete from public.journal_entry_lines where journal_entry_id = p_voucher_id;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    insert into public.journal_entry_lines
      (business_id, journal_entry_id, account_id, debit, credit, description, cost_center_id)
    values
      (v_business_id, p_voucher_id, (v_line->>'account_id')::uuid,
       coalesce((v_line->>'debit')::numeric, 0),
       coalesce((v_line->>'credit')::numeric, 0),
       nullif(trim(coalesce(v_line->>'description', '')), ''),
       nullif(v_line->>'cost_center_id', '')::uuid);
  end loop;

  return p_voucher_id;
end;
$$;

grant execute on function public.update_manual_voucher(uuid, timestamptz, text, jsonb, text)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 3ب) delete_manual_voucher — حارس الحذف لنفس السبب
-- ------------------------------------------------------------
create or replace function public.delete_manual_voucher(p_voucher_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_found int := 0;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  -- الحماية: مصدر السند يدوي فقط (لا تُحذف قيود المبيعات/الشراء)
  select count(*) into v_found
  from public.journal_entries je
  where je.id = p_voucher_id
    and je.business_id = v_business_id
    and je.source_type = 'manual';

  if v_found = 0 then
    raise exception 'لا يمكن حذف سند غير يدوي أو غير موجود';
  end if;

  -- حماية سلامة التدقيق: القيد المرحَّل يُمنع حذفه مباشرة
  perform 1
  from public.journal_entries je
  where je.id = p_voucher_id
    and je.business_id = v_business_id
    and je.is_posted;

  if found then
    raise exception 'القيد مُرحَّل ولا يمكن حذفه مباشرة؛ لتصحيح أي خطأ أنشئ قيداً عكسياً أو سند تسوية';
  end if;

  delete from public.journal_entries where id = p_voucher_id;
  return true;
end;
$$;

grant execute on function public.delete_manual_voucher(uuid)
  to authenticated, service_role;