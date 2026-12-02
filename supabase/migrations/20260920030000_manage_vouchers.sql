-- ============================================================
-- manage_vouchers
-- تعديل/حذف السندات اليدوية + فهرس المصدر
-- تُنفَّذ يدوياً من SQL Editor بصلاحية postgres
-- ملاحظة: عمود source_id موجود أصلاً على journal_entries
-- (source_type + source_id) ودوال المبيعات تملؤه تلقائياً.
-- ============================================================

-- ------------------------------------------------------------
-- 1) فهرس للبحث عن السندات حسب مصدرها
-- ------------------------------------------------------------
create index if not exists journal_entries_source_idx
  on public.journal_entries (business_id, source_id);

-- ------------------------------------------------------------
-- 2) update_manual_voucher — تعديل سند يدوي (يعيد بناء أسطره)
--    يحافظ على رقم السند والمصدر (source_id) والحالة المرحلة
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

-- ------------------------------------------------------------
-- 3) delete_manual_voucher — حذف سند يدوي فقط
--    (الأسطر تُحذف كاسكيداً تلقائياً)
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

  delete from public.journal_entries where id = p_voucher_id;
  return true;
end;
$$;

grant execute on function public.update_manual_voucher(uuid, timestamptz, text, jsonb, text)
  to authenticated, service_role;

grant execute on function public.delete_manual_voucher(uuid)
  to authenticated, service_role;