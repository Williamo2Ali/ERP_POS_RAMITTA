-- ============================================================
-- 006_process_sale_units_wac.sql
-- تحديث process_sale ليدعم:
--  1) تحويل وحدات القياس الهرمية (factor في product_units)
--  2) طريقة التكلفة WAC (المتوسط المرجح) بدل FIFO للمنتجات average
-- إعادة التشغيل آمنة (create or replace)
-- ============================================================

-- ------------------------------------------------------------
-- معامل تحويل الوحدة إلى وحدة الأساس
-- ------------------------------------------------------------
create or replace function public.product_unit_factor(p_product_id uuid, p_unit_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select pu.factor
       from public.product_units pu
      where pu.product_id = p_product_id
        and pu.unit_id = p_unit_id
        and pu.is_active),
    1)
$$;

grant execute on function public.product_unit_factor(uuid, uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- متوسط التكلفة المرجح للأرصدة المتبقية
-- ------------------------------------------------------------
create or replace function public.product_avg_cost(p_business_id uuid, p_product_id uuid, p_warehouse_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    round((sum(b.remaining_quantity * b.unit_cost) / nullif(sum(b.remaining_quantity), 0))::numeric, 4),
    0)
  from public.inventory_batches b
  where b.business_id = p_business_id
    and b.product_id = p_product_id
    and b.warehouse_id = p_warehouse_id
    and b.remaining_quantity > 0
$$;

grant execute on function public.product_avg_cost(uuid, uuid, uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- process_sale — النسخة المحدثة
-- ------------------------------------------------------------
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
  v_factor numeric;
  v_qty_base numeric;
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
  v_cost_method text;
  v_avg numeric := 0;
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

  -- 3) لكل سطر: تحويل الوحدة إلى الأساس، ثم استهلاك الدفعات
  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_remaining := coalesce((v_line->>'quantity')::numeric, 0);
    v_line_cogs := 0;
    v_discount := v_discount + coalesce((v_line->>'discount_amount')::numeric, 0);

    if v_remaining <= 0 then
      raise exception 'كمية غير صالحة في الفاتورة';
    end if;

    -- معامل التحويل إلى وحدة الأساس (افتراضي 1)
    v_factor := public.product_unit_factor(
      (v_line->>'product_id')::uuid,
      nullif(v_line->>'unit_id', '')::uuid
    );
    if v_factor is null or v_factor <= 0 then
      v_factor := 1;
    end if;
    v_qty_base := v_remaining * v_factor;

    -- طريقة التكلفة للمنتج
    select p.cost_method::text into v_cost_method
    from public.products p
    where p.id = (v_line->>'product_id')::uuid;

    if v_cost_method = 'average' then
      v_avg := public.product_avg_cost(v_business_id, (v_line->>'product_id')::uuid, p_warehouse_id);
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
      exit when v_qty_base <= 0;

      v_take := least(v_batch.remaining_quantity, v_qty_base);

      update public.inventory_batches
        set remaining_quantity = remaining_quantity - v_take
      where id = v_batch.id;

      if v_cost_method = 'average' then
        v_line_cogs := v_line_cogs + (v_take * v_avg);
      else
        v_line_cogs := v_line_cogs + (v_take * v_batch.unit_cost);
      end if;

      v_qty_base := v_qty_base - v_take;
    end loop;

    if v_qty_base > 0 then
      raise exception 'مخزون غير كافٍ للمنتج %', v_line->>'product_id';
    end if;

    insert into public.sale_invoice_lines
      (business_id, sale_invoice_id, product_id, unit_id, quantity,
       unit_price, unit_cost, discount_amount, total_price, profit)
    values
      (v_business_id, v_invoice_id, (v_line->>'product_id')::uuid,
       nullif(v_line->>'unit_id', '')::uuid, v_remaining,
       (v_line->>'unit_price')::numeric,
       case when v_remaining > 0 then v_line_cogs / v_remaining else 0 end,
       coalesce((v_line->>'discount_amount')::numeric, 0),
       v_remaining * (v_line->>'unit_price')::numeric
         - coalesce((v_line->>'discount_amount')::numeric, 0),
       v_remaining * (v_line->>'unit_price')::numeric
         - coalesce((v_line->>'discount_amount')::numeric, 0) - v_line_cogs);

    -- تحديث المخزون الحالي (بوحدات الأساس)
    insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
    values (v_business_id, (v_line->>'product_id')::uuid, p_warehouse_id, 0)
    on conflict (business_id, product_id, warehouse_id) do nothing;

    update public.inventory
    set quantity_on_hand = quantity_on_hand - (v_remaining * v_factor),
        updated_at = now()
    where business_id = v_business_id
      and product_id = (v_line->>'product_id')::uuid
      and warehouse_id = p_warehouse_id;

    insert into public.inventory_transactions
      (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
    values
      (v_business_id, p_warehouse_id, (v_line->>'product_id')::uuid,
       'sale', -(v_remaining * v_factor), v_line_cogs, 'بيع تلقائي', auth.uid());

    v_subtotal := v_subtotal + v_remaining * (v_line->>'unit_price')::numeric;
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