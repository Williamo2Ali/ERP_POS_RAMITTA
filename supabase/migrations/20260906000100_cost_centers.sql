-- ============================================================
-- مراكز الكلفة (Cost Centers)
-- جدول شجري + ربط على مستوى الرأس (journal_entries + sale_invoices) +
-- توليد أكواد هرمية + تحقق موحد + RLS
-- ============================================================

-- ------------------------------------------------------------
-- 1) الجدول الشجري (على غرار شجرة الحسابات)
-- ------------------------------------------------------------
create table public.cost_centers (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  parent_id   uuid references public.cost_centers (id) on delete set null,
  code        text not null,
  name        text not null,
  description text,
  is_group    boolean not null default false,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (business_id, code)
);

create index cost_centers_business_parent_idx on public.cost_centers (business_id, parent_id);

-- ------------------------------------------------------------
-- 2) ربط على مستوى الرأس حصراً — لا ميول في journal_entry_lines
-- ------------------------------------------------------------
alter table public.journal_entries
  add column cost_center_id uuid references public.cost_centers (id) on delete set null;

alter table public.sale_invoices
  add column cost_center_id uuid references public.cost_centers (id) on delete set null;

create index journal_entries_cost_center_idx on public.journal_entries (business_id, cost_center_id);
create index sale_invoices_cost_center_idx    on public.sale_invoices (business_id, cost_center_id);

-- ------------------------------------------------------------
-- 3) RLS — نسخ نمط كتلة journal_entries (select للكل، كتابة للرئيسيات+المحاسب)
-- ------------------------------------------------------------
alter table public.cost_centers enable row level security;

drop policy if exists "business_members_select_cost_centers" on public.cost_centers;
create policy "business_members_select_cost_centers"
  on public.cost_centers for select
  using (business_id = public.get_my_business_id());

drop policy if exists "writes_cost_centers" on public.cost_centers;
create policy "writes_cost_centers"
  on public.cost_centers for all
  using (
    business_id = public.get_my_business_id()
    and coalesce(public.get_my_role() in ('owner','admin','manager','accountant'), false)
  )
  with check (
    business_id = public.get_my_business_id()
    and coalesce(public.get_my_role() in ('owner','admin','manager','accountant'), false)
  );

-- ------------------------------------------------------------
-- 4) توليد الكود الهرمي التالي
--    - بلا أب: 01, 02, ...
--    - ابن: يلصق الرقم التالي بعد كود الأب (01 → 0101, 0102)
-- ------------------------------------------------------------
create or replace function public.next_cost_center_code(p_parent_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_parent_business uuid;
  v_parent_code text := '';
  v_max_suf int := 0;
  v_digits int := 1;
begin
  if p_parent_id is not null then
    select c.business_id, c.code into v_parent_business, v_parent_code
    from public.cost_centers c
    where c.id = p_parent_id;

    if not found then
      raise exception 'مركز الكلفة الأب غير صالح';
    end if;

    if v_business_id is not null and v_business_id <> v_parent_business then
      raise exception 'غير مصرح بتوليد رمز لمركز من نشاط آخر';
    end if;
  else
    v_parent_business := v_business_id;
  end if;

  if v_parent_business is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  select
    coalesce(max((substr(c.code, length(v_parent_code) + 1))::int), 0),
    coalesce(max(length(c.code) - length(v_parent_code)), 0)
    into v_max_suf, v_digits
  from public.cost_centers c
  where c.business_id = v_parent_business
    and c.parent_id is not distinct from p_parent_id
    and length(c.code) > length(v_parent_code)
    and (substr(c.code, length(v_parent_code) + 1)) ~ '^[0-9]+$';

  return v_parent_code || lpad((v_max_suf + 1)::text, greatest(v_digits, 1), '0');
end;
$$;

-- ------------------------------------------------------------
-- 5) تحقق موحد: نفس النشاط + غير تجميعي + نشط
-- ------------------------------------------------------------
create or replace function public.validate_cost_center(p_business_id uuid, p_cost_center_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exists boolean;
begin
  if p_cost_center_id is null then
    return;
  end if;

  select exists (
    select 1 from public.cost_centers c
    where c.id = p_cost_center_id
      and c.business_id = p_business_id
      and c.is_group = false
      and c.is_active
  ) into v_exists;

  if not v_exists then
    raise exception 'مركز كلفة غير صالح أو تجميعي أو موقوف أو تابع لنشاط آخر';
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 6) create_manual_journal — توقيع موسَّع بـ p_cost_center_id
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

  perform public.validate_cost_center(v_business_id, p_cost_center_id);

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

-- ------------------------------------------------------------
-- 7) process_sale — توقيع موسَّع بـ p_cost_center_id (رأس الفاتورة + القيد)
--    (نفس الجسد الأصلي + المتغير الجديد فقط)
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

  select (s.value #>> '{}')::uuid into v_ar_account
  from public.settings s
  where s.business_id = v_business_id and s.key = 'ar_account_id';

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
-- 8) void_sale_invoice — نسخ مركز الكلفة في القيد المعاكس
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

-- ------------------------------------------------------------
-- 9) create_sales_return — نسخ مركز الكلفة من الفاتورة الأصلية
--    (القيد المعاكس للمرتجع)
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

  select (s.value #>> '{}')::uuid into v_ar_account
  from public.settings s
  where s.business_id = v_business_id and s.key = 'ar_account_id';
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
-- 10) صلاحيات الدوال
-- ------------------------------------------------------------
grant execute on function public.next_cost_center_code(uuid) to authenticated, service_role;
grant execute on function public.validate_cost_center(uuid, uuid) to authenticated, service_role;

grant execute on function public.create_manual_journal(timestamptz, text, jsonb, uuid)
  to authenticated, service_role;

grant execute on function public.process_sale(text, uuid, jsonb, uuid, uuid, uuid, public.payment_method, numeric, timestamptz, uuid, uuid, numeric, text, boolean, uuid)
  to authenticated, service_role;

grant execute on function public.void_sale_invoice(uuid, text) to authenticated, service_role;

grant execute on function public.create_sales_return(jsonb, uuid, uuid, uuid, text, text)
  to authenticated, service_role;