-- ============================================================
-- 009_auxiliary.sql
-- الأقسام المساعدة وفق `plans/Auxiliary_Accounting.md`:
--   1) العملات + سجل أسعار الصرف التاريخي
--   2) توسعة contacts  (الشركة/التواصل/الحظر)
--   3) توسعة warehouses (أمين المستودع)
--   4) process_stock_transfer  (نقل FIFO كامل محافظ على التكلفة)
--   5) get_contact_statement   (كشف حساب طرف)،
--      set_currency_rate / set_base_currency
-- إعادة التشغيل آمنة (idempotent)
-- ============================================================

-- ------------------------------------------------------------
-- 1) توسعة contacts
-- ------------------------------------------------------------
alter table public.contacts
  add column if not exists company        text,
  add column if not exists social_links   jsonb,
  add column if not exists is_blocked     boolean not null default false,
  add column if not exists blocked_reason text;

-- ------------------------------------------------------------
-- 2) توسعة warehouses
-- ------------------------------------------------------------
alter table public.warehouses
  add column if not exists keeper_name  text,
  add column if not exists keeper_phone text,
  add column if not exists keeper_notes text;

-- ------------------------------------------------------------
-- 3) العملات + سجل الأسعار (نظام أحادي العملة الأساسية)
-- ------------------------------------------------------------
create table if not exists public.currencies (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses (id) on delete cascade,
  code          text not null,
  name          text not null,
  symbol        text,
  exchange_rate numeric(18, 6) not null default 1,
  is_base       boolean not null default false,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index if not exists currencies_business_code_uq
  on public.currencies (business_id, upper(code));
create unique index if not exists currencies_business_base_uniq
  on public.currencies (business_id) where is_base;
create index if not exists currencies_business_id_idx
  on public.currencies (business_id);

create table if not exists public.currency_rates (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  currency_id uuid not null references public.currencies (id) on delete cascade,
  rate        numeric(18, 6) not null,
  valid_from  timestamptz not null default now(),
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now()
);

create index if not exists currency_rates_currency_idx
  on public.currency_rates (currency_id, valid_from desc);

-- بذر: تحويل عملة النشاط المختزنة في businesses.currency إلى عملة أساسية
insert into public.currencies (business_id, code, name, symbol, exchange_rate, is_base)
select b.id, b.currency, b.currency, b.currency, 1, true
from public.businesses b
where not exists (select 1 from public.currencies c where c.business_id = b.id);

alter table public.currencies     enable row level security;
alter table public.currency_rates enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array['currencies', 'currency_rates']
  loop
    execute format('drop policy if exists "members_select_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "members_select_%I" on public.%I
         for select using (business_id = public.get_my_business_id());',
      tbl, tbl
    );
    execute format('drop policy if exists "managers_insert_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "managers_insert_%I" on public.%I
         for insert with check (business_id = public.get_my_business_id() and public.is_admin());',
      tbl, tbl
    );
    execute format('drop policy if exists "managers_update_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "managers_update_%I" on public.%I
         for update using (business_id = public.get_my_business_id() and public.is_admin());',
      tbl, tbl
    );
    execute format('drop policy if exists "managers_delete_%I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "managers_delete_%I" on public.%I
         for delete using (business_id = public.get_my_business_id() and public.is_admin());',
      tbl, tbl
    );
  end loop;
end $$;

-- ------------------------------------------------------------
-- تحديث سعر الصرف + تسجيل تاريخي
-- ------------------------------------------------------------
create or replace function public.set_currency_rate(p_currency_id uuid, p_rate numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;
  if p_rate is null or p_rate <= 0 then
    raise exception 'سعر صرف غير صالح';
  end if;

  update public.currencies
     set exchange_rate = p_rate,
         updated_at = now()
   where id = p_currency_id and business_id = v_business_id;

  if not found then
    raise exception 'عملة غير صالحة';
  end if;

  insert into public.currency_rates (business_id, currency_id, rate, created_by)
  values (v_business_id, p_currency_id, p_rate, auth.uid());
end;
$$;

grant execute on function public.set_currency_rate(uuid, numeric)
  to authenticated, service_role;

-- تعيين العملة الأساسية (وحيدة لكل نشاط)
create or replace function public.set_base_currency(p_currency_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  perform 1
  from public.currencies c
  where c.id = p_currency_id and c.business_id = v_business_id;

  if not found then
    raise exception 'عملة غير صالحة';
  end if;

  update public.currencies
     set is_base = false,
         updated_at = now()
   where business_id = v_business_id;

  update public.currencies
     set is_base = true,
         exchange_rate = 1,
         updated_at = now()
   where id = p_currency_id;
end;
$$;

grant execute on function public.set_base_currency(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- 4) process_stock_transfer — نقل FIFO كامل
-- مخزن → مخزن، مع إعادة إنشاء الدفعات بالمقابل محافظة على التكلفة
-- ------------------------------------------------------------
create or replace function public.process_stock_transfer(
  p_from_warehouse_id uuid,
  p_to_warehouse_id   uuid,
  p_lines             jsonb,
  p_reference         text default null,
  p_date              timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_line jsonb;
  v_product uuid;
  v_qty numeric;
  v_remaining numeric;
  v_batch record;
  v_take numeric;
  v_cost_total numeric;
  v_transfer_id uuid;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  if p_from_warehouse_id = p_to_warehouse_id then
    raise exception 'يجب أن يختلف مستودعا التحويل';
  end if;

  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'لا توجد أصناف في التحويل';
  end if;

  perform 1 from public.warehouses
  where id = p_from_warehouse_id and business_id = v_business_id and is_active;
  if not found then
    raise exception 'مستودع المصدر غير صالح أو غير نشط';
  end if;

  perform 1 from public.warehouses
  where id = p_to_warehouse_id and business_id = v_business_id and is_active;
  if not found then
    raise exception 'مستودع الوجهة غير صالح أو غير نشط';
  end if;

  create temp table t_moves_temp on commit drop as
    select 1::numeric as unit_cost, now()::timestamptz as expiry, 1::numeric as qty
    where false;

  insert into public.stock_transfers
    (business_id, from_warehouse_id, to_warehouse_id, date, status, reference, created_by)
  values
    (v_business_id, p_from_warehouse_id, p_to_warehouse_id,
     coalesce(p_date, now()), 'completed', p_reference, auth.uid())
  returning id into v_transfer_id;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_product := (v_line->>'product_id')::uuid;
    v_qty := coalesce((v_line->>'quantity')::numeric, 0);

    if v_product is null or v_qty <= 0 then
      raise exception 'بيانات صنف غير صالحة في التحويل';
    end if;

    perform 1 from public.products
    where id = v_product and business_id = v_business_id;
    if not found then
      raise exception 'منتج غير صالح: %', v_product;
    end if;

    insert into public.stock_transfer_lines
      (business_id, stock_transfer_id, product_id, quantity)
    values
      (v_business_id, v_transfer_id, v_product, v_qty);

    -- استهلاك الدفعات في مستودع المصدر (الأقدم أولاً) مع قفلها
    v_remaining := v_qty;
    v_cost_total := 0;
    delete from t_moves_temp;

    for v_batch in
      select b.id, b.remaining_quantity, b.unit_cost, b.expiry_date
      from public.inventory_batches b
      where b.business_id = v_business_id
        and b.product_id = v_product
        and b.warehouse_id = p_from_warehouse_id
        and b.remaining_quantity > 0
      order by b.created_at asc, b.id asc
      for update of b
    loop
      exit when v_remaining <= 0;

      v_take := least(v_batch.remaining_quantity, v_remaining);

      update public.inventory_batches
         set remaining_quantity = remaining_quantity - v_take
       where id = v_batch.id;

      insert into t_moves_temp (unit_cost, expiry, qty)
      values (v_batch.unit_cost, v_batch.expiry_date, v_take);

      v_cost_total := v_cost_total + v_take * v_batch.unit_cost;
      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'مخزون غير كافٍ لعنصر التحويل %', v_product;
    end if;

    -- إنشاء دفعات في مستودع الوجهة (مجموعة حسب تكلفة + تاريخ الصلاحية)
    insert into public.inventory_batches
      (business_id, product_id, warehouse_id, quantity, remaining_quantity,
       unit_cost, received_at, expiry_date, source_type, source_id)
    select
      v_business_id, v_product, p_to_warehouse_id,
      sum(qty), sum(qty), unit_cost, coalesce(p_date, now()), expiry,
      'transfer', v_transfer_id
    from t_moves_temp
    group by unit_cost, expiry;

    -- الأرصدة الحالية
    insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
    values (v_business_id, v_product, p_from_warehouse_id, 0)
    on conflict (business_id, product_id, warehouse_id) do nothing;

    update public.inventory
       set quantity_on_hand = quantity_on_hand - v_qty, updated_at = now()
     where business_id = v_business_id
       and product_id = v_product
       and warehouse_id = p_from_warehouse_id;

    insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
    values (v_business_id, v_product, p_to_warehouse_id, 0)
    on conflict (business_id, product_id, warehouse_id) do nothing;

    update public.inventory
       set quantity_on_hand = quantity_on_hand + v_qty, updated_at = now()
     where business_id = v_business_id
       and product_id = v_product
       and warehouse_id = p_to_warehouse_id;

    -- سجلّات الحركة
    insert into public.inventory_transactions
      (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
    values
      (v_business_id, p_from_warehouse_id, v_product, 'transfer_out', -v_qty,
       v_cost_total, 'نقل تلقائي', auth.uid()),
      (v_business_id, p_to_warehouse_id, v_product, 'transfer_in', v_qty,
       v_cost_total, 'نقل تلقائي', auth.uid());

    delete from t_moves_temp;
  end loop;

  drop table t_moves_temp;

  return v_transfer_id;
end;
$$;

grant execute on function public.process_stock_transfer(uuid, uuid, jsonb, text, timestamptz)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 5) get_contact_statement — كشف حساب الطرف
-- الفواتير المُرحّلة + السندات العامة (بلا رقم فاتورة) + الرصيد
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

    v_balance := v_balance + coalesce((
      select sum(total - paid_amount)::numeric
      from public.sale_invoices
      where business_id = v_business_id
        and contact_id = p_contact_id
        and status = 'posted'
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
    -- قبض من الزبون يخفض مديونيته، صرف له يرفعها
    v_balance := v_balance + coalesce((
      select sum(case when type = 'out' then amount else -amount end)::numeric
      from public.payments
      where business_id = v_business_id
        and contact_id = p_contact_id
        and invoice_id is null
    ), 0);
  end if;

  if v_contact.type in ('supplier', 'both') then
    -- صرف للمورد يخفض ما علينا، رجوع منه يرفعه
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