-- ------------------------------------------------------------
-- 20260917000900_process_sale_serial.sql
-- المرحلة 10: الأرقام التسلسلية في المبيعات.
--   - process_sale: معامل جديد p_serials jsonb (خريطة product_id → [serial_no])
--       • مادة has_serial_number + require_serial_out ⇒ عدد السيريالات = الكمية
--       • التحقق أن كل رقم in_stock لنفس المادة/النشاط (قفل FOR UPDATE)
--       • نقل in_stock → sold + sold_invoice_id داخل نفس المعاملة
--   - void_sale_invoice: إعادة سيريالات الفاتورة إلى in_stock
-- ملاحظة: المرتجعات (create_sales_return) لا تُرجِع السيريالات بعد (قيد موثّق).
-- ------------------------------------------------------------

-- حذف التوقيع القديم (15 معاملاً) لتفادي التحميل الزائد
drop function if exists public.process_sale(
  text, uuid, jsonb, uuid, uuid, uuid, public.payment_method, numeric,
  timestamptz, uuid, uuid, numeric, text, boolean, uuid
);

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
  p_cost_center_id uuid default null,
  p_serials jsonb default '{}'::jsonb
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
  v_sold_cost numeric := 0;
  v_gift_cost numeric := 0;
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
  -- الأرقام التسلسلية
  v_has_serial boolean;
  v_require_out boolean;
  v_prod_id uuid;
  v_total_base numeric;
  v_serials_list jsonb;
  v_serial_count int;
  v_serial_updated int;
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

    select p.cost_method::text, p.has_serial_number, p.require_serial_out
      into v_cost_method, v_has_serial, v_require_out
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

    -- 4b) الأرقام التسلسلية (بيع + هدية بالوحدات الأساس)
    if v_has_serial then
      v_prod_id := (v_line->>'product_id')::uuid;
      v_total_base := v_sold_base * v_factor + v_gift_base * v_factor;

      select coalesce(jsonb_agg(value), '[]'::jsonb)
        into v_serials_list
      from jsonb_array_elements(coalesce(p_serials -> v_prod_id::text, '[]'::jsonb)) as value;

      v_serial_count := jsonb_array_length(v_serials_list);

      if v_require_out and v_serial_count <> v_total_base then
        raise exception 'المادة % تتطلب % رقماً تسلسلياً (تم إدخال %)',
          (v_line->>'product_id'), v_total_base, v_serial_count;
      end if;

      if v_serial_count > 0 then
        with target as (
          select s.id
          from public.product_serial_numbers s
          where s.business_id = v_business_id
            and s.product_id = v_prod_id
            and s.status = 'in_stock'
            and s.serial_no in (
              select value #>> '{}' from jsonb_array_elements(v_serials_list)
            )
          for update
        )
        update public.product_serial_numbers s
           set status = 'sold', sold_invoice_id = v_invoice_id
          from target t
         where s.id = t.id;

        get diagnostics v_serial_updated = row_count;

        if v_serial_updated <> v_serial_count then
          raise exception 'أرقام تسلسلية غير صالحة أو مكررة أو غير متوفرة للمادة %', (v_line->>'product_id');
        end if;
      end if;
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

grant execute on function public.process_sale(
  text, uuid, jsonb, uuid, uuid, uuid, public.payment_method, numeric,
  timestamptz, uuid, uuid, numeric, text, boolean, uuid, jsonb
) to authenticated, service_role;

-- ------------------------------------------------------------
-- void_sale_invoice — إعادة سيريالات الفاتورة إلى in_stock
-- ------------------------------------------------------------
create or replace function public.void_sale_invoice(p_invoice_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_inv public.sale_invoices%rowtype;
  v_je_id uuid;
  v_rev_id uuid;
  v_entry_number text;
  v_line record;
  v_prod record;
  v_qty numeric;
  v_cost numeric;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  select * into v_inv
  from public.sale_invoices
  where id = p_invoice_id and business_id = v_business_id;

  if not found then
    raise exception 'الفاتورة غير صالحة أو ليست لهذا النشاط التجاري';
  end if;

  if v_inv.status <> 'posted' then
    raise exception 'لا يمكن إلغاء فاتورة غير مُرحّلة (الحالة %)', v_inv.status;
  end if;

  -- 1) إرجاع الدفعات المستهلكة (المتبقي غير المُرجَع عبر سندات مرتجعات سابقة)
  for v_line in
    select a.batch_id,
           (a.quantity + a.gift_quantity - a.returned_qty - a.returned_gift_qty) as qty,
           l.product_id
    from public.sale_invoice_batches a
    join public.sale_invoice_lines l on l.id = a.sale_invoice_line_id
    where l.sale_invoice_id = p_invoice_id
  loop
    if v_line.qty > 0 then
      update public.inventory_batches
         set remaining_quantity = remaining_quantity + v_line.qty
       where id = v_line.batch_id;
    end if;
  end loop;

  -- تحديث رصيد المخزون + حركة إلغاء (بالوحدات الأساس من الإسناد)
  for v_prod in
    select l.product_id,
           coalesce(sum(a.quantity + a.gift_quantity - a.returned_qty - a.returned_gift_qty), 0) as qty,
           coalesce(sum(a.unit_cost * (a.quantity + a.gift_quantity)), 0) as cost
    from public.sale_invoice_lines l
    left join public.sale_invoice_batches a on a.sale_invoice_line_id = l.id
    where l.sale_invoice_id = p_invoice_id
    group by l.product_id
  loop
    if v_prod.qty > 0 then
      update public.inventory
         set quantity_on_hand = quantity_on_hand + v_prod.qty, updated_at = now()
       where business_id = v_business_id
         and product_id = v_prod.product_id
         and warehouse_id = v_inv.warehouse_id;

      insert into public.inventory_transactions
        (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
      values
        (v_business_id, v_inv.warehouse_id, v_prod.product_id,
         'void', v_prod.qty, v_prod.cost, 'إلغاء فاتورة: ' || coalesce(p_reason, ''), auth.uid());
    end if;
  end loop;

  -- 1b) إعادة الأرقام التسلسلية المرتبطة بهذه الفاتورة إلى in_stock
  update public.product_serial_numbers
     set status = 'in_stock', sold_invoice_id = null
   where business_id = v_business_id
     and sold_invoice_id = p_invoice_id
     and status = 'sold';

  -- 2) القيد المعاكس (عكس بنود قيد البيع الأصلي + نسخ مركز الكلفة)
  select id into v_je_id
  from public.journal_entries
  where business_id = v_business_id and source_id = p_invoice_id and source_type = 'sale' and is_posted
  limit 1;

  if v_je_id is not null then
    v_entry_number := 'JE-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);

    insert into public.journal_entries
      (business_id, entry_number, date, description, total_debit, total_credit,
       is_posted, source_type, source_id, branch_id, posted_at, created_by, cost_center_id)
    select
      v_business_id, v_entry_number, now(), 'إلغاء فاتورة: ' || coalesce(p_reason, ''),
      total_credit, total_debit, true, 'reversal', p_invoice_id,
      branch_id, now(), auth.uid(), cost_center_id
    from public.journal_entries where id = v_je_id
    returning id into v_rev_id;

    insert into public.journal_entry_lines
      (business_id, journal_entry_id, account_id, debit, credit, description)
    select business_id, v_rev_id, account_id, credit, debit, 'عكس: ' || coalesce(description, '')
    from public.journal_entry_lines
    where journal_entry_id = v_je_id;
  end if;

  -- 3) استرداد المبلغ المدفوع فعلاً (كل المدفوع يعاد للزبون)
  if coalesce(v_inv.paid_amount, 0) > 0 then
    insert into public.payments
      (business_id, type, method, amount, contact_id, invoice_id, reference, created_by)
    values
      (v_business_id, 'out', coalesce(v_inv.payment_method, 'cash'), v_inv.paid_amount,
       v_inv.contact_id, p_invoice_id, 'استرداد إلغاء فاتورة', auth.uid());
  end if;

  -- 4) تعليم الفاتورة ملغاة
  update public.sale_invoices
     set status = 'void',
         void_reason = p_reason,
         voided_at = now(),
         voided_by = auth.uid()
   where id = p_invoice_id;
end;
$$;

grant execute on function public.void_sale_invoice(uuid, text) to authenticated, service_role;