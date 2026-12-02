-- ------------------------------------------------------------
-- 20260906010000_customer_accounts.sql
-- تصحيح محاسبي خلفي 100% — بلا أي مساس بأي واجهة.
--
-- الرصيد الآجل لفاتورة البيع يُرحَّل على حساب الزبون الفرعي
-- (contacts.account_id تحت مجموعة 121 «الزبائن») بدلاً من الحساب
-- الموحّد (إعداد ar_account_id أو الرمز 128)، بحيث يطابق رصيد
-- دفتر الأستاذ بطاقة الزبون.
--
-- المنطق الجديد لحل حساب الذمم (v_ar_account):
--   1) contacts.account_id (مع حراسة: نفس business وليس حساب مجموعة)
--   2) احتياطي: إعداد ar_account_id
--   3) احتياطي أخير: الرمز 128  (السلوك القديم)
-- عندما لا يوجد زبون (POS/مشي) يبقى السلوك القديم حرفياً.
--
-- الدوال المعاد تعريفها بنفس التوقيعات تماماً:
--   - public.process_sale(text, uuid, jsonb, uuid, uuid, uuid,
--       public.payment_method, numeric, timestamptz, uuid, uuid,
--       numeric, text, boolean, uuid)
--   - public.create_sales_return(jsonb, uuid, uuid, uuid, text, text)
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- 1) process_sale — الرصيد الآجل على حساب الزبون الفرعي
--    (نفس الجسد الحالي بالكامل؛ تغيير كتلة حل حساب الذمم فقط)
-- ------------------------------------------------------------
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
  p_is_pos boolean default true,
  p_cost_center_id uuid default null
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

  perform public.validate_cost_center(v_business_id, p_cost_center_id);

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
     notes, payment_method, price_level_id, currency_id, exchange_rate, cost_center_id)
  values
    (v_business_id, v_invoice_number, p_contact_id, p_warehouse_id, p_branch_id,
     p_pos_session_id, v_invoice_date, p_is_pos, 'draft', p_idempotency_key, auth.uid(),
     p_notes, p_payment_method, p_price_level_id, v_currency, v_rate, p_cost_center_id)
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

  -- 6b) حساب الزبون: من بطاقة الطرف (تحت 121 «الزبائن») ثم إعداد/128 احتياطي
  if p_contact_id is not null then
    select a.id into v_ar_account
    from public.contacts c
    join public.accounts a on a.id = c.account_id
    where c.id = p_contact_id
      and c.business_id = v_business_id
      and a.business_id = v_business_id
      and a.is_group = false;
  end if;

  if v_ar_account is null then
    select (s.value #>> '{}')::uuid into v_ar_account
    from public.settings s
    where s.business_id = v_business_id and s.key = 'ar_account_id';
  end if;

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
       is_posted, source_type, source_id, branch_id, posted_at, created_by, cost_center_id)
    values
      (v_business_id, v_entry_number, v_invoice_date, 'قيد بيع تلقائي',
       v_total + v_sold_cost + v_gift_cost, v_total + v_sold_cost + v_gift_cost,
       true, 'sale', v_invoice_id, p_branch_id, v_invoice_date, auth.uid(), p_cost_center_id)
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

-- ------------------------------------------------------------
-- 2) create_sales_return — رد «رصيد عميل» على حساب الزبون الفرعي
--    (نفس الجسد الحالي بالكامل؛ تغيير كتلة حل حساب الذمم فقط)
-- ------------------------------------------------------------
create or replace function public.create_sales_return(
  p_lines jsonb,
  p_original_sale_invoice_id uuid default null,
  p_contact_id uuid default null,
  p_warehouse_id uuid default null,
  p_refund_method text default 'cash',
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_inv public.sale_invoices%rowtype;
  v_ret_id uuid;
  v_line_id uuid;
  v_batch_id uuid;
  v_invoice_number text;
  v_warehouse uuid;

  v_factor numeric;
  v_line_ret_base numeric;
  v_line_gift_base numeric := 0;
  v_rb numeric;
  v_gb numeric;
  v_retail numeric;
  v_take numeric;

  v_line record;
  v_b record;
  v_g record;

  v_paid_total numeric := 0;
  v_gift_total numeric := 0;
  v_avail numeric := 0;
  v_gift_avail numeric := 0;
  v_ret_inv_line uuid;
  v_line_rest_cost numeric := 0;
  v_line_gift_cost numeric := 0;
  v_rest_cost numeric := 0;
  v_gift_cost numeric := 0;
  v_cost numeric := 0;

  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_total numeric := 0;

  v_je_id uuid;
  v_entry_number text;
  v_cash_account uuid;
  v_ar_account uuid;
  v_sales_account uuid;
  v_cogs_account uuid;
  v_inventory_account uuid;
  v_gifts_account uuid;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  if lower(p_refund_method) not in ('cash', 'store_credit') then
    raise exception 'طريقة الرد غير صالحة (cash أو store_credit فقط)';
  end if;

  -- -------------------- التحقق من السياق --------------------
  if p_original_sale_invoice_id is not null then
    select * into v_inv
    from public.sale_invoices
    where id = p_original_sale_invoice_id and business_id = v_business_id;

    if not found then
      raise exception 'الفاتورة الأصلية غير صالحة لهذا النشاط التجاري';
    end if;
    if v_inv.status <> 'posted' then
      raise exception 'لا يمكن إرجاع فاتورة ليست مُرحّلة (الحالة %)', v_inv.status;
    end if;

    v_warehouse := v_inv.warehouse_id;
    if p_warehouse_id is not null and p_warehouse_id <> v_warehouse then
      raise exception 'المرتجع المرتبط يُرجع لنفس مستودع الفاتورة الأصلية';
    end if;
  else
    if p_warehouse_id is null then
      raise exception 'يجب تحديد المستودع للمرتجع المستقل';
    end if;
    v_warehouse := p_warehouse_id;
  end if;

  if lower(p_refund_method) = 'store_credit' and p_contact_id is null then
    raise exception 'الرد كرصيد عميل يتطلب اختيار الزبون';
  end if;

  -- -------------------- الرأس + الترقيم --------------------
  v_invoice_number := 'RTRN-' || lpad(public.next_document_number('return')::text, 6, '0');

  insert into public.sales_returns
    (business_id, invoice_number, return_date, contact_id, warehouse_id,
     original_sale_invoice_id, status, refund_method, notes, created_by)
  values
    (v_business_id, v_invoice_number, now(), p_contact_id, v_warehouse,
     p_original_sale_invoice_id, 'approved', p_refund_method, p_notes, auth.uid())
  returning id into v_ret_id;

  -- -------------------- الأسطر --------------------
  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_line_ret_base := coalesce((v_line->>'quantity')::numeric, 0);
    if v_line_ret_base <= 0 then
      raise exception 'كمية مرتجع غير صالحة';
    end if;

    v_factor := public.product_unit_factor(
      (v_line->>'product_id')::uuid,
      nullif(v_line->>'unit_id', '')::uuid
    );
    if v_factor is null or v_factor <= 0 then
      v_factor := 1;
    end if;
    v_line_ret_base := v_line_ret_base * v_factor;
    v_rb := v_line_ret_base;
    v_gb := v_line_gift_base;
    v_line_rest_cost := 0;
    v_line_gift_cost := 0;

    if p_original_sale_invoice_id is not null then
      -- ---------- الوضع المرتبط ----------
      select l.id, coalesce(l.unit_price, 0)
        into v_ret_inv_line, v_retail
      from public.sale_invoice_lines l
      where l.sale_invoice_id = p_original_sale_invoice_id
        and l.product_id = (v_line->>'product_id')::uuid
      limit 1;

      if v_ret_inv_line is null then
        raise exception 'المنتج المطلوب ارتجاعه غير موجود في الفاتورة الأصلية';
      end if;

      -- المبيعات الكلية / المتاح للإرجاع (بوحدات الأساس)
      select coalesce(sum(a.quantity), 0),
             coalesce(sum(a.quantity - a.returned_qty), 0),
             coalesce(sum(a.gift_quantity), 0),
             coalesce(sum(a.gift_quantity - a.returned_gift_qty), 0)
        into v_paid_total, v_avail, v_gift_total, v_gift_avail
      from public.sale_invoice_batches a
      where a.sale_invoice_line_id = v_ret_inv_line;

      if v_rb > v_avail + 0.0001 then
        raise exception 'كمية المرتجع تتجاوز المتاح للإرجاع لهذا المنتج';
      end if;

      -- الهدايا تُستعاد بالتناسب مع الكمية المُرجعة (بحد أقصى المتاح)
      v_gb := least(
        v_gift_avail,
        round(v_rb * (v_gift_total / nullif(v_paid_total, 0)), 3)
      );
      v_line_gift_base := v_gb;

      -- استعادة الجزء المباع FIFO من نفس الدفعات المُصرفة
      for v_b in
        select a.id, a.batch_id, a.unit_cost,
               (a.quantity - a.returned_qty) as left_qty
        from public.sale_invoice_batches a
        join public.inventory_batches b on b.id = a.batch_id
        where a.sale_invoice_line_id = v_ret_inv_line
        order by b.created_at asc, b.id asc
      loop
        exit when v_rb <= 0;
        v_take := least(v_b.left_qty, v_rb);
        if v_take > 0 then
          update public.sale_invoice_batches
             set returned_qty = returned_qty + v_take
           where id = v_b.id;
          update public.inventory_batches
             set remaining_quantity = remaining_quantity + v_take
           where id = v_b.batch_id;
          v_line_rest_cost := v_line_rest_cost + v_take * v_b.unit_cost;
          v_rb := v_rb - v_take;
        end if;
      end loop;

      -- استعادة الهدايا المتاحة بالتناسب
      for v_g in
        select a.id, a.unit_cost,
               (a.gift_quantity - a.returned_gift_qty) as left_g
        from public.sale_invoice_batches a
        join public.inventory_batches b on b.id = a.batch_id
        where a.sale_invoice_line_id = v_ret_inv_line
        order by b.created_at asc, b.id asc
      loop
        exit when v_gb <= 0;
        v_take := least(v_g.left_g, v_gb);
        if v_take > 0 then
          update public.sale_invoice_batches
             set returned_gift_qty = returned_gift_qty + v_take
           where id = v_g.id;
          update public.inventory_batches
             set remaining_quantity = remaining_quantity + v_take
           where id = v_g.batch_id;
          v_line_gift_cost := v_line_gift_cost + v_take * v_g.unit_cost;
          v_gb := v_gb - v_take;
        end if;
      end loop;
    else
      -- ---------- الوضع المستقل (سند أرجع من المخزون) ----------
      v_retail := coalesce((v_line->>'unit_price')::numeric, 0);
      if v_retail <= 0 then
        raise exception 'سعر مرتجع غير صالح للمنتج %', v_line->>'product_id';
      end if;

      select coalesce(avg(unit_cost), 0) into v_cost
      from public.inventory_batches
      where business_id = v_business_id
        and product_id = (v_line->>'product_id')::uuid
        and warehouse_id = v_warehouse;

      insert into public.inventory_batches
        (business_id, product_id, warehouse_id, quantity, remaining_quantity,
         unit_cost, received_at, source_type, source_id, created_by)
      values
        (v_business_id, (v_line->>'product_id')::uuid, v_warehouse,
         v_rb, v_rb, v_cost, now(), 'sale_return', v_ret_id, auth.uid())
      returning id into v_batch_id;

      v_line_rest_cost := v_line_rest_cost + v_rb * v_cost;
    end if;

    v_rest_cost := v_rest_cost + v_line_rest_cost;
    v_gift_cost := v_gift_cost + v_line_gift_cost;

    -- المخزون الكلي + حركة مرتجع
    insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
    values (v_business_id, (v_line->>'product_id')::uuid, v_warehouse, 0)
    on conflict (business_id, product_id, warehouse_id) do nothing;

    update public.inventory
       set quantity_on_hand = quantity_on_hand + v_line_ret_base + v_line_gift_base,
           updated_at = now()
     where business_id = v_business_id
       and product_id = (v_line->>'product_id')::uuid
       and warehouse_id = v_warehouse;

    insert into public.inventory_transactions
      (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
    values
      (v_business_id, v_warehouse, (v_line->>'product_id')::uuid,
       'sale_return', v_line_ret_base + v_line_gift_base,
       (case when (v_line_ret_base + v_line_gift_base) > 0
             then (v_line_rest_cost + v_line_gift_cost) / (v_line_ret_base + v_line_gift_base)
             else 0 end),
       'مرتجع بيع: ' || coalesce(v_inv.invoice_number, v_invoice_number), auth.uid());

    -- سطر السند (الرد يُحتسب من الكمية المباعة فقط، الهدايا تُسترد عينياً)
    insert into public.sales_return_lines
      (business_id, sales_return_id, product_id, unit_id, quantity,
       unit_price, unit_cost, discount_amount, total_price)
    values
      (v_business_id, v_ret_id, (v_line->>'product_id')::uuid,
       nullif(v_line->>'unit_id', '')::uuid, v_line_ret_base / v_factor,
       v_retail, v_line_rest_cost / nullif(v_line_ret_base, 0),
       coalesce((v_line->>'discount_amount')::numeric, 0),
       v_line_ret_base * v_retail - coalesce((v_line->>'discount_amount')::numeric, 0));

    v_subtotal := v_subtotal + v_line_ret_base * v_retail;
    v_discount := v_discount + coalesce((v_line->>'discount_amount')::numeric, 0);
  end loop;

  v_total := v_subtotal - v_discount;

  update public.sales_returns
     set subtotal = v_subtotal,
         discount_total = v_discount,
         total = v_total
   where id = v_ret_id;

  -- -------------------- الحسابات --------------------
  v_cash_account := (public.get_business_setting(v_business_id, 'cash_account_id') #>> '{}')::uuid;
  v_sales_account := (public.get_business_setting(v_business_id, 'sales_income_account_id') #>> '{}')::uuid;
  v_cogs_account := (public.get_business_setting(v_business_id, 'cogs_account_id') #>> '{}')::uuid;
  v_inventory_account := (public.get_business_setting(v_business_id, 'inventory_account_id') #>> '{}')::uuid;

  -- حساب الزبون (رصيد عميل): من بطاقة الطرف ثم إعداد/128 احتياطي
  if p_contact_id is not null then
    select a.id into v_ar_account
    from public.contacts c
    join public.accounts a on a.id = c.account_id
    where c.id = p_contact_id
      and c.business_id = v_business_id
      and a.business_id = v_business_id
      and a.is_group = false;
  end if;

  if v_ar_account is null then
    select (s.value #>> '{}')::uuid into v_ar_account
    from public.settings s
    where s.business_id = v_business_id and s.key = 'ar_account_id';
  end if;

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

  -- -------------------- القيد المعاكس (+ نسخ مركز الكلفة) --------------------
  if v_sales_account is not null then
    v_entry_number := 'JE-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);

    insert into public.journal_entries
      (business_id, entry_number, date, description, total_debit, total_credit,
       is_posted, source_type, source_id, branch_id, posted_at, created_by, cost_center_id)
    values
      (v_business_id, v_entry_number, now(), 'قيد مرتجع بيع تلقائي',
       v_total + v_rest_cost + v_gift_cost, v_total + v_rest_cost + v_gift_cost,
       true, 'sale_return', v_ret_id, null, now(), auth.uid(),
       v_inv.cost_center_id)
    returning id into v_je_id;

    insert into public.journal_entry_lines
      (business_id, journal_entry_id, account_id, debit, credit, description)
    values
      (v_business_id, v_je_id, v_sales_account, v_total, 0, 'عكس إيراد المرتجع');

    if lower(p_refund_method) = 'cash' and v_cash_account is not null then
      insert into public.journal_entry_lines
        (business_id, journal_entry_id, account_id, debit, credit, description)
      values
        (v_business_id, v_je_id, v_cash_account, 0, v_total, 'رد نقدي للمرتجع');
    elsif lower(p_refund_method) = 'store_credit' and v_ar_account is not null then
      insert into public.journal_entry_lines
        (business_id, journal_entry_id, account_id, debit, credit, description)
      values
        (v_business_id, v_je_id, v_ar_account, 0, v_total, 'رصيد عميل (مرتجع بيع)');
    end if;

    if v_inventory_account is not null then
      insert into public.journal_entry_lines
        (business_id, journal_entry_id, account_id, debit, credit, description)
      values
        (v_business_id, v_je_id, v_inventory_account, v_rest_cost + v_gift_cost, 0, 'عودة المخزون (مرتجع)');
    end if;

    if v_cogs_account is not null and v_rest_cost > 0 then
      insert into public.journal_entry_lines
        (business_id, journal_entry_id, account_id, debit, credit, description)
      values
        (v_business_id, v_je_id, v_cogs_account, 0, v_rest_cost, 'عكس تكلفة البضاعة (مرتجع)');
    end if;

    if v_gifts_account is not null and v_gift_cost > 0 then
      insert into public.journal_entry_lines
        (business_id, journal_entry_id, account_id, debit, credit, description)
      values
        (v_business_id, v_je_id, v_gifts_account, 0, v_gift_cost, 'عكس مصروف هدايا (مرتجع)');
    end if;
  end if;

  -- -------------------- سجل الرد النقدي فقط --------------------
  if lower(p_refund_method) = 'cash' and v_total > 0 then
    insert into public.payments
      (business_id, type, method, amount, contact_id, invoice_id, reference, created_by)
    values
      (v_business_id, 'out', 'cash', v_total, p_contact_id,
       v_ret_id, 'مرتجع بيع: ' || v_invoice_number, auth.uid());
  end if;

  return v_ret_id;
end;
$$;

-- ------------------------------------------------------------
-- 3) حلقة أمان: ربط أي طرف ناقص الحساب بحسابه الفرعي تلقائياً
--    (بدون جلسة — تعمل كأمر نظام عبر ensure_contact_account)
-- ------------------------------------------------------------
do $backfill$
declare
  v_c record;
begin
  for v_c in
    select c.id
    from public.contacts c
    where (c.type in ('customer', 'both') and c.account_id is null)
       or (c.type in ('supplier', 'both') and c.supplier_account_id is null)
  loop
    begin
      perform public.ensure_contact_account(v_c.id);
    exception when others then
      null;
    end;
  end loop;
end;
$backfill$;

-- ------------------------------------------------------------
-- 4) صلاحيات الدوال (نفس التوقيعات)
-- ------------------------------------------------------------
grant execute on function public.process_sale(text, uuid, jsonb, uuid, uuid, uuid, public.payment_method, numeric, timestamptz, uuid, uuid, numeric, text, boolean, uuid)
  to authenticated, service_role;

grant execute on function public.create_sales_return(jsonb, uuid, uuid, uuid, text, text)
  to authenticated, service_role;