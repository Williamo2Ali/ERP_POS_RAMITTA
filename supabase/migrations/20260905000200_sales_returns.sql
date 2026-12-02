-- ============================================================
-- 20260905000200_sales_returns.sql
-- المرحلة 1 لقسم المبيعات — جزء المرتجعات (المرجع: plans/Sales/Sales.md)
--   1) إنوم return_status + جدولا sales_returns / sales_return_lines
--   2) create_sales_return بوضعين:
--      أ) مرتبط: original_sale_invoice_id (استعادة نفس دُفعات FIFO
--         + هدايا بالتناسب + منع الإرجاع المتجاوز)
--      ب) مستقل: بلا فاتورة أصلية (فتح دُفعة مُرجع جديد)
--   3) القيد المحاسبي المعاكس (إيراد 41 / نقد 1221 أو ذمم 128 /
--      مخزون 123 / COGS 51 / هدايا 533)
--   4) سجل صرف (payments out) عند الرد النقدي فقط
--   5) توسيع get_contact_statement لخصم المرتجعات من الرصيد
--   6) RLS للجدولين
-- إعادة التشغيل آمنة (idempotent)
-- ============================================================

-- ------------------------------------------------------------
-- 1) الإنوم والجداول
-- ------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type t where t.typname = 'return_status') then
    create type public.return_status as enum ('pending', 'approved');
  end if;
end $$;

create table if not exists public.sales_returns (
  id                        uuid primary key default gen_random_uuid(),
  business_id               uuid not null references public.businesses (id) on delete cascade,
  invoice_number            text not null,
  return_date               timestamptz not null default now(),
  contact_id                uuid references public.contacts (id) on delete set null,
  warehouse_id              uuid not null references public.warehouses (id),
  original_sale_invoice_id  uuid references public.sale_invoices (id) on delete set null,
  status                    public.return_status not null default 'approved',
  subtotal                  numeric(15, 2) not null default 0,
  discount_total            numeric(15, 2) not null default 0,
  total                     numeric(15, 2) not null default 0,
  refund_method             text not null default 'cash',
  notes                     text,
  created_by                uuid references public.profiles (id),
  created_at                timestamptz not null default now(),
  unique (business_id, invoice_number)
);

create index if not exists sales_returns_business_date_idx on public.sales_returns (business_id, return_date desc);
create index if not exists sales_returns_original_invoice_idx on public.sales_returns (original_sale_invoice_id);

create table if not exists public.sales_return_lines (
  id               uuid primary key default gen_random_uuid(),
  business_id      uuid not null references public.businesses (id) on delete cascade,
  sales_return_id  uuid not null references public.sales_returns (id) on delete cascade,
  product_id       uuid not null references public.products (id),
  unit_id          uuid references public.units (id),
  quantity         numeric(15, 3) not null,               -- بوحدات البيع
  unit_price       numeric(15, 2) not null default 0,     -- سعر الرد (المبيع سابقاً أو سعر المرتجع المستقل)
  unit_cost        numeric(15, 2) not null default 0,     -- تكلفة الوحدة المستعادة
  discount_amount  numeric(15, 2) not null default 0,
  total_price      numeric(15, 2) not null default 0
);

create index if not exists sales_return_lines_return_idx on public.sales_return_lines (sales_return_id);

-- ------------------------------------------------------------
-- 2) create_sales_return — تسجيل سند مرتجع (مرتبط أو مستقل)
-- p_lines: [{ product_id, unit_id?, quantity, unit_price? , discount_amount? }]
-- p_refund_method: 'cash' (رد نقدي) | 'store_credit' (رصيد ذمم/ائتمان)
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

  -- -------------------- القيد المعاكس --------------------
  if v_sales_account is not null then
    v_entry_number := 'JE-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);

    insert into public.journal_entries
      (business_id, entry_number, date, description, total_debit, total_credit,
       is_posted, source_type, source_id, branch_id, posted_at, created_by)
    values
      (v_business_id, v_entry_number, now(), 'قيد مرتجع بيع تلقائي',
       v_total + v_rest_cost + v_gift_cost, v_total + v_rest_cost + v_gift_cost,
       true, 'sale_return', v_ret_id, null, now(), auth.uid())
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

grant execute on function public.create_sales_return(jsonb, uuid, uuid, uuid, text, text)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 3) توسيع get_contact_statement لخصم سندات المرتجعات
-- ------------------------------------------------------------
create or replace function public.get_contact_statement(p_contact_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_contact public.contacts%rowtype;
  v_invoices jsonb;
  v_payments jsonb;
  v_balance numeric := 0;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  select * into v_contact
  from public.contacts
  where id = p_contact_id and business_id = v_business_id;

  if not found then
    raise exception 'الطرف غير صالح';
  end if;

  v_balance := coalesce(v_contact.opening_balance, 0);
  v_invoices := '[]'::jsonb;
  v_payments := '[]'::jsonb;

  if v_contact.type in ('customer', 'both') then
    v_invoices := v_invoices || coalesce((
      select jsonb_agg(x order by x.date)
      from (
        select id, invoice_number as number, date, total, paid_amount,
               (total - paid_amount) as balance, 'sale' as kind
        from public.sale_invoices
        where business_id = v_business_id
          and contact_id = p_contact_id
          and status = 'posted'
      ) x
    ), '[]'::jsonb);

    -- سندات المرتجعات: تقلّل الرصيد المطلوب من الزبون
    v_invoices := v_invoices || coalesce((
      select jsonb_agg(x order by x.date)
      from (
        select id, invoice_number as number, return_date as date, total,
               0 as paid_amount, total as balance, 'return' as kind
        from public.sales_returns
        where business_id = v_business_id
          and contact_id = p_contact_id
          and status = 'approved'
      ) x
    ), '[]'::jsonb);

    v_balance := v_balance + coalesce((
      select sum(total - paid_amount)::numeric
      from public.sale_invoices
      where business_id = v_business_id
        and contact_id = p_contact_id
        and status = 'posted'
    ), 0);

    v_balance := v_balance - coalesce((
      select sum(total)::numeric
      from public.sales_returns
      where business_id = v_business_id
        and contact_id = p_contact_id
        and status = 'approved'
    ), 0);
  end if;

  if v_contact.type in ('supplier', 'both') then
    v_invoices := v_invoices || coalesce((
      select jsonb_agg(x order by x.date)
      from (
        select id, invoice_number as number, date, total, paid_amount,
               (total - paid_amount) as balance, 'purchase' as kind
        from public.purchase_invoices
        where business_id = v_business_id
          and supplier_id = p_contact_id
          and status = 'posted'
      ) x
    ), '[]'::jsonb);

    v_balance := v_balance + coalesce((
      select sum(total - paid_amount)::numeric
      from public.purchase_invoices
      where business_id = v_business_id
        and supplier_id = p_contact_id
        and status = 'posted'
    ), 0);
  end if;

  -- السندات العامة فقط (بلا رقم فاتورة) حتى لا يُزدوج الحساب مع paid_amount
  v_payments := v_payments || coalesce((
    select jsonb_agg(x order by x.paid_at)
    from (
      select id, type, method, amount, paid_at, reference
      from public.payments
      where business_id = v_business_id
        and contact_id = p_contact_id
        and invoice_id is null
    ) x
  ), '[]'::jsonb);

  -- أثر السندات على الرصيد
  if v_contact.type in ('customer', 'both') then
    v_balance := v_balance + coalesce((
      select sum(case when type = 'out' then amount else -amount end)::numeric
      from public.payments
      where business_id = v_business_id
        and contact_id = p_contact_id
        and invoice_id is null
    ), 0);
  end if;

  if v_contact.type in ('supplier', 'both') then
    v_balance := v_balance + coalesce((
      select sum(case when type = 'in' then amount else -amount end)::numeric
      from public.payments
      where business_id = v_business_id
        and contact_id = p_contact_id
        and invoice_id is null
    ), 0);
  end if;

  v_balance := round(v_balance, 2);

  return jsonb_build_object(
    'contact', jsonb_build_object(
      'id', v_contact.id,
      'type', v_contact.type,
      'name', v_contact.name,
      'phone', v_contact.phone,
      'company', v_contact.company,
      'opening_balance', coalesce(v_contact.opening_balance, 0),
      'credit_limit', coalesce(v_contact.credit_limit, 0),
      'is_blocked', v_contact.is_blocked
    ),
    'opening_balance', coalesce(v_contact.opening_balance, 0),
    'invoices', v_invoices,
    'payments', v_payments,
    'balance', v_balance,
    'over_credit_limit', (v_contact.type in ('customer', 'both') and v_balance > coalesce(v_contact.credit_limit, 0) and coalesce(v_contact.credit_limit, 0) > 0)
  );
end;
$$;

grant execute on function public.get_contact_statement(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- 4) RLS للجدولين الجديدين
-- ------------------------------------------------------------
alter table public.sales_returns enable row level security;
alter table public.sales_return_lines enable row level security;

drop policy if exists "business_members_select_sales_returns" on public.sales_returns;
create policy "business_members_select_sales_returns"
  on public.sales_returns for select
  using (business_id = public.get_my_business_id());

drop policy if exists "managers_insert_sales_returns" on public.sales_returns;
create policy "managers_insert_sales_returns"
  on public.sales_returns for insert
  with check (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_update_sales_returns" on public.sales_returns;
create policy "managers_update_sales_returns"
  on public.sales_returns for update
  using (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_delete_sales_returns" on public.sales_returns;
create policy "managers_delete_sales_returns"
  on public.sales_returns for delete
  using (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "business_members_select_sales_return_lines" on public.sales_return_lines;
create policy "business_members_select_sales_return_lines"
  on public.sales_return_lines for select
  using (business_id = public.get_my_business_id());

drop policy if exists "managers_insert_sales_return_lines" on public.sales_return_lines;
create policy "managers_insert_sales_return_lines"
  on public.sales_return_lines for insert
  with check (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_delete_sales_return_lines" on public.sales_return_lines;
create policy "managers_delete_sales_return_lines"
  on public.sales_return_lines for delete
  using (business_id = public.get_my_business_id() and public.is_admin());