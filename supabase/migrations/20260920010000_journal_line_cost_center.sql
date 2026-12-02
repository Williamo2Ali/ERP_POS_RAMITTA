-- ============================================================
-- journal_line_cost_center
-- مركز الكلفة على مستوى سطر القيد (journal_entry_lines)
-- + تحديث create_manual_journal لدعم كلفة لكل سطر
-- تُنفَّذ يدوياً من SQL Editor بصلاحية postgres
-- ============================================================

-- ------------------------------------------------------------
-- 1) عمود كلفة لكل سطر (يُحفظ الأثر التاريخي عبر ON DELETE SET NULL)
-- ------------------------------------------------------------
alter table public.journal_entry_lines
  add column cost_center_id uuid references public.cost_centers (id) on delete set null;

create index journal_entry_lines_cost_center_idx
  on public.journal_entry_lines (business_id, cost_center_id);

-- ------------------------------------------------------------
-- 2) create_manual_journal — يدعم كلفة لكل سطر
--    (يبقى p_cost_center_id كخيار رأس للتوافق مع الاستخدامات السابقة)
-- ------------------------------------------------------------
create or replace function public.create_manual_journal(
  p_date timestamptz,
  p_description text,
  p_lines jsonb,
  p_cost_center_id uuid default null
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

  v_entry_number := 'JE-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);

  insert into public.journal_entries
    (business_id, entry_number, date, description,
     total_debit, total_credit, is_posted, source_type,
     branch_id, posted_at, created_by, cost_center_id)
  values
    (v_business_id, v_entry_number, p_date, trim(p_description),
     round(v_total_debit, 2), round(v_total_credit, 2), true, 'manual',
     (select branch_id from public.profiles where id = auth.uid()), now(), auth.uid(),
     p_cost_center_id)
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

grant execute on function public.create_manual_journal(timestamptz, text, jsonb, uuid)
  to authenticated, service_role;