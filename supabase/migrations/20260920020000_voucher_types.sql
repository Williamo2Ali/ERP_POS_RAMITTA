-- ============================================================
-- voucher_types
-- نوع سند القيد (voucher_type) على journal_entries
-- + create_manual_journal يقبل نوع السند وبادئته
-- تُنفَّذ يدوياً من SQL Editor بصلاحية postgres
-- ============================================================

-- ------------------------------------------------------------
-- 1) عمود نوع السند + قيد القيم المسموحة + فهرس
-- ------------------------------------------------------------
alter table public.journal_entries
  add column voucher_type text not null default 'manual';

alter table public.journal_entries
  add constraint journal_entries_voucher_type_check
  check (voucher_type in ('manual','receipt','payment','transfer','adjustment',
                          'multi_receipt','multi_payment'));

create index journal_entries_voucher_type_idx
  on public.journal_entries (business_id, voucher_type, date);

-- ------------------------------------------------------------
-- 2) create_manual_journal — يقبل نوع السند ويولّد البادئة المناسبة
-- ------------------------------------------------------------
create or replace function public.create_manual_journal(
  p_date timestamptz,
  p_description text,
  p_lines jsonb,
  p_cost_center_id uuid default null,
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
  v_number_prefix text;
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

  -- نوع السند: ضمن القائمة المسموحة فقط
  v_number_prefix := case p_voucher_type
    when 'receipt'       then 'RC'
    when 'payment'       then 'PY'
    when 'transfer'      then 'TR'
    when 'adjustment'    then 'AD'
    when 'multi_receipt' then 'MR'
    when 'multi_payment' then 'MP'
    when 'manual'        then 'JE'
    else null
  end;

  if v_number_prefix is null then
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

    -- مركز كلفة السطر (اختياري): نصفّره من السطر أو نحتفظ بالرأس كاحتياط
    v_cost_center := coalesce(nullif(v_line->>'cost_center_id', '')::uuid, p_cost_center_id);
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

  v_entry_number := v_number_prefix || '-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);

  insert into public.journal_entries
    (business_id, entry_number, date, description,
     total_debit, total_credit, is_posted, source_type,
     branch_id, posted_at, created_by, cost_center_id, voucher_type)
  values
    (v_business_id, v_entry_number, p_date, trim(p_description),
     round(v_total_debit, 2), round(v_total_credit, 2), true, 'manual',
     (select branch_id from public.profiles where id = auth.uid()), now(), auth.uid(),
     p_cost_center_id, p_voucher_type)
  returning id into v_je_id;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    insert into public.journal_entry_lines
      (business_id, journal_entry_id, account_id, debit, credit, description, cost_center_id)
    values
      (v_business_id, v_je_id, (v_line->>'account_id')::uuid,
       coalesce((v_line->>'debit')::numeric, 0),
       coalesce((v_line->>'credit')::numeric, 0),
       nullif(trim(coalesce(v_line->>'description', '')), ''),
       coalesce(nullif(v_line->>'cost_center_id', '')::uuid, p_cost_center_id));
  end loop;

  return v_je_id;
end;
$$;

grant execute on function public.create_manual_journal(timestamptz, text, jsonb, uuid, text)
  to authenticated, service_role;