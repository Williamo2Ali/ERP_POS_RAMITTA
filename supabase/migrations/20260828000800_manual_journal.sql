-- ============================================================
-- 008_manual_journal.sql
-- قيد اليومية اليدوي مع التحقق من التوازن على الخادم
-- (متطلب قسم «1. النظام المحاسبي المالي» في خطة employ_users_flare)
-- ============================================================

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

  -- مصادقة الأسطر: كل سطر قيدٌ على جانب واحد فقط، والمجاميع متطابقة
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

    -- الحساب يتبع النشاط التجاري ويكون مُفعّلاً
    perform 1
    from public.accounts a
    where a.id = v_account and a.business_id = v_business_id and a.is_active;

    if not found then
      raise exception 'حساب غير صالح أو غير نشط: %', v_account;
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