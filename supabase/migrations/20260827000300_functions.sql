-- ============================================================
-- 003_functions.sql
-- دوال الخادم: قيد البيع الذرّي، إعدادات القيد التلقائي، triggers
-- ============================================================

grant execute on function public.get_my_business_id() to anon, authenticated, service_role;
grant execute on function public.get_my_role() to anon, authenticated, service_role;
grant execute on function public.is_admin() to anon, authenticated, service_role;
grant execute on function public.is_owner() to anon, authenticated, service_role;

-- ------------------------------------------------------------
-- updated_at trigger عام
-- ------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  tbl text;
begin
  foreach tbl in array array['businesses', 'profiles', 'products', 'contacts']
  loop
    execute format('drop trigger if exists trg_%s_updated_at on public.%I;', tbl, tbl);
    execute format(
      'create trigger trg_%s_updated_at before update on public.%I
         for each row execute function public.set_updated_at();',
      tbl, tbl
    );
  end loop;
end $$;

-- ------------------------------------------------------------
-- قراءة إعداد من جدول settings (داخل دوال SECURITY DEFINER)
-- ------------------------------------------------------------
create or replace function public.get_business_setting(p_business_id uuid, p_key text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select value
  from public.settings
  where business_id = p_business_id and key = p_key
  limit 1;
$$;

grant execute on function public.get_business_setting(uuid, text) to authenticated, service_role;

-- ============================================================
-- process_sale — عملية البيع الذرّية
-- ------------------------------------------------------------
-- تلمس 4 جداول مترابطة داخل معاملة واحدة:
--   sale_invoices, sale_invoice_lines, inventory_batches, journal_entries
-- محمية بـ:
--   - FOR UPDATE على دفعات المخزون (يمنع Oversell عند تزامن كاشيرين)
--   - idempotency_key لمنع الفاتورة المكررة عند إعادة الإرسال
-- أي exception داخل الدالة يُلغي المعاملة بالكامل تلقائياً.
-- ============================================================
create or replace function public.process_sale(
  p_idempotency_key text,
  p_warehouse_id uuid,
  p_lines jsonb,
  p_contact_id uuid default null,
  p_branch_id uuid default null,
  p_pos_session_id uuid default null,
  p_payment_method public.payment_method default 'cash',
  p_amount_received numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_invoice_id uuid;
  v_cash_account uuid;
  v_sales_account uuid;
  v_cogs_account uuid;
  v_inventory_account uuid;
  v_line jsonb;
  v_remaining numeric;
  v_batch record;
  v_cogs numeric := 0;
  v_line_cogs numeric;
  v_take numeric;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_total numeric;
  v_paid numeric;
  v_je_id uuid;
  v_entry_number text;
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

  -- 2) إنشاء رأس الفاتورة (draft مبدئياً)
  insert into public.sale_invoices
    (business_id, invoice_number, contact_id, warehouse_id, branch_id,
     pos_session_id, date, is_pos, status, idempotency_key, created_by)
  values
    (v_business_id,
     'INV-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6),
     p_contact_id, p_warehouse_id, p_branch_id, p_pos_session_id,
     now(), true, 'draft', p_idempotency_key, auth.uid())
  returning id into v_invoice_id;

  -- 3) لكل سطر: قفل الدفعات المعنية (FOR UPDATE) واستهلاكها FIFO
  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_remaining := coalesce((v_line->>'quantity')::numeric, 0);
    v_line_cogs := 0;
    v_discount := v_discount + coalesce((v_line->>'discount_amount')::numeric, 0);

    if v_remaining <= 0 then
      raise exception 'كمية غير صالحة في الفاتورة';
    end if;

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
      exit when v_remaining <= 0;

      v_take := least(v_batch.remaining_quantity, v_remaining);

      update public.inventory_batches
        set remaining_quantity = remaining_quantity - v_take
      where id = v_batch.id;

      v_line_cogs := v_line_cogs + (v_take * v_batch.unit_cost);
      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'مخزون غير كافٍ للمنتج %', v_line->>'product_id';
    end if;

    insert into public.sale_invoice_lines
      (business_id, sale_invoice_id, product_id, unit_id, quantity,
       unit_price, unit_cost, discount_amount, total_price, profit)
    values
      (v_business_id, v_invoice_id, (v_line->>'product_id')::uuid,
       (v_line->>'unit_id')::uuid, (v_line->>'quantity')::numeric,
       (v_line->>'unit_price')::numeric,
       case when (v_line->>'quantity')::numeric > 0
            then v_line_cogs / (v_line->>'quantity')::numeric else 0 end,
       coalesce((v_line->>'discount_amount')::numeric, 0),
       (v_line->>'quantity')::numeric * (v_line->>'unit_price')::numeric
         - coalesce((v_line->>'discount_amount')::numeric, 0),
       (v_line->>'quantity')::numeric * (v_line->>'unit_price')::numeric
         - coalesce((v_line->>'discount_amount')::numeric, 0) - v_line_cogs);

    -- تحديث المخزون الحالي (مع ضمان وجود الصف)
    insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
    values (v_business_id, (v_line->>'product_id')::uuid, p_warehouse_id, 0)
    on conflict (business_id, product_id, warehouse_id) do nothing;

    update public.inventory
    set quantity_on_hand = quantity_on_hand - (v_line->>'quantity')::numeric,
        updated_at = now()
    where business_id = v_business_id
      and product_id = (v_line->>'product_id')::uuid
      and warehouse_id = p_warehouse_id;

    insert into public.inventory_transactions
      (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
    values
      (v_business_id, p_warehouse_id, (v_line->>'product_id')::uuid,
       'sale', -(v_line->>'quantity')::numeric, v_line_cogs, 'بيع تلقائي', auth.uid());

    v_subtotal := v_subtotal + (v_line->>'quantity')::numeric * (v_line->>'unit_price')::numeric;
    v_cogs := v_cogs + v_line_cogs;
  end loop;

  v_total := v_subtotal - v_discount;

  v_cash_account := (public.get_business_setting(v_business_id, 'cash_account_id') #>> '{}')::uuid;
  v_sales_account := (public.get_business_setting(v_business_id, 'sales_income_account_id') #>> '{}')::uuid;
  v_cogs_account := (public.get_business_setting(v_business_id, 'cogs_account_id') #>> '{}')::uuid;
  v_inventory_account := (public.get_business_setting(v_business_id, 'inventory_account_id') #>> '{}')::uuid;

  -- 4) القيد المحاسبي التلقائي (نقدي فقط في هذه النسخة)
  if p_payment_method <> 'credit' and v_cash_account is not null and v_sales_account is not null then
    v_entry_number := 'JE-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);

    insert into public.journal_entries
      (business_id, entry_number, date, description, total_debit, total_credit,
       is_posted, source_type, source_id, branch_id, posted_at, created_by)
    values
      (v_business_id, v_entry_number, now(), 'قيد بيع تلقائي',
       v_total + v_cogs, v_total + v_cogs, true, 'sale', v_invoice_id,
       p_branch_id, now(), auth.uid())
    returning id into v_je_id;

    insert into public.journal_entry_lines
      (business_id, journal_entry_id, account_id, debit, credit, description)
    values
      (v_business_id, v_je_id, v_cash_account, v_total, 0, 'نقد/مدفوعات البيع'),
      (v_business_id, v_je_id, v_sales_account, 0, v_total, 'إيراد المبيعات');

    if v_cogs_account is not null and v_inventory_account is not null then
      insert into public.journal_entry_lines
        (business_id, journal_entry_id, account_id, debit, credit, description)
      values
        (v_business_id, v_je_id, v_cogs_account, v_cogs, 0, 'تكلفة البضاعة المباعة'),
        (v_business_id, v_je_id, v_inventory_account, 0, v_cogs, 'خروج المخزون');
    end if;
  end if;

  v_paid := case when p_payment_method = 'credit' then 0
                 else coalesce(p_amount_received, v_total) end;

  if v_paid > 0 and p_payment_method <> 'credit' then
    insert into public.payments
      (business_id, type, method, amount, contact_id, invoice_id, reference, created_by)
    values
      (v_business_id, 'in', p_payment_method, v_paid, p_contact_id,
       v_invoice_id, 'بيع صراف', auth.uid());
  end if;

  -- 5) ترحيل الفاتورة
  update public.sale_invoices
  set status = 'posted',
      subtotal = v_subtotal,
      discount_total = v_discount,
      tax_total = 0,
      total = v_total,
      paid_amount = v_paid
  where id = v_invoice_id;

  return v_invoice_id;
end;
$$;

grant execute on function public.process_sale(text, uuid, jsonb, uuid, uuid, uuid, public.payment_method, numeric)
  to authenticated, service_role;