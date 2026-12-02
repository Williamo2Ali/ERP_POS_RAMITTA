-- ------------------------------------------------------------
-- 00013: فواتير المناقلة المخزنية (TRF-)
-- توسيع stock_transfers: ترقيم تسلسلي + مسودة/مرحّل/ملغي + إلغاء مقيد
-- المرجع: plans/Bills/مناقلة.md
-- ------------------------------------------------------------

-- 1) أعمدة جديدة
alter table public.stock_transfers
  add column if not exists voucher_number text,
  add column if not exists notes text,
  add column if not exists void_reason text,
  add column if not exists voided_at timestamptz,
  add column if not exists voided_by uuid references public.profiles (id);

-- 2) ترحيل الحالات القديمة إلى الجديدة
update public.stock_transfers set status = 'draft' where status = 'pending';
update public.stock_transfers set status = 'posted' where status = 'completed';
update public.stock_transfers set status = 'void' where status = 'cancelled';

-- 3) توحيد قيد الحالة
alter table public.stock_transfers drop constraint if exists stock_transfers_status_check;
alter table public.stock_transfers
  add constraint stock_transfers_status_check check (status in ('draft', 'posted', 'void'));

-- 4) ترقيم السندات القديمة التي بلا رقم + ضبط العداد
do $$
declare
  r record;
  v_seq int;
begin
  for r in
    select id, business_id
      from public.stock_transfers
     where voucher_number is null
     order by created_at asc, id asc
  loop
    select coalesce(max(last_number), 0) + 1 into v_seq
      from public.document_sequences
     where business_id = r.business_id and doc_type = 'transfer';

    insert into public.document_sequences (business_id, doc_type, last_number)
    values (r.business_id, 'transfer', v_seq)
    on conflict (business_id, doc_type)
    do update set last_number = excluded.last_number;

    update public.stock_transfers
       set voucher_number = 'TRF-' || lpad(v_seq::text, 6, '0')
     where id = r.id;
  end loop;
end;
$$;

-- 5) تفرّد الرقم لكل نشاط + فهرس بحث
create unique index if not exists stock_transfers_business_voucher_uniq
  on public.stock_transfers (business_id, voucher_number);
create index if not exists stock_transfers_business_status_date_idx
  on public.stock_transfers (business_id, status, date desc);

-- ------------------------------------------------------------
-- 6) process_stock_transfer: دعم المسودة + الترقيم TRF-
-- متوافقة رجعياً: الاستدعاءات القديمة (بلا p_status) ترحّل فوراً كما قبل
-- ------------------------------------------------------------
create or replace function public.process_stock_transfer(
  p_from_warehouse_id uuid,
  p_to_warehouse_id   uuid,
  p_lines             jsonb,
  p_reference         text default null,
  p_date              timestamptz default null,
  p_status            text default 'posted',
  p_notes             text default null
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
  v_voucher text;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  if p_status is null or p_status not in ('draft', 'posted') then
    raise exception 'حالة السند يجب أن تكون مسودة أو مرحّلاً';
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

  v_voucher := 'TRF-' || lpad(public.next_document_number('transfer')::text, 6, '0');

  insert into public.stock_transfers
    (business_id, voucher_number, from_warehouse_id, to_warehouse_id, date, status, reference, notes, created_by)
  values
    (v_business_id, v_voucher, p_from_warehouse_id, p_to_warehouse_id,
     coalesce(p_date, now()), p_status, p_reference, p_notes, auth.uid())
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
  end loop;

  -- المسودة: حفظ فقط بلا تحريك مخزون
  if p_status = 'draft' then
    return v_transfer_id;
  end if;

  create temp table t_moves_temp on commit drop as
    select 1::numeric as unit_cost, now()::timestamptz as expiry, 1::numeric as qty
    where false;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_product := (v_line->>'product_id')::uuid;
    v_qty := coalesce((v_line->>'quantity')::numeric, 0);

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

    -- سجلّات الحركة (بلا قيد محاسبي: مناقلة كمية بحتة)
    insert into public.inventory_transactions
      (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
    values
      (v_business_id, p_from_warehouse_id, v_product, 'transfer_out', -v_qty,
       v_cost_total, v_voucher, auth.uid()),
      (v_business_id, p_to_warehouse_id, v_product, 'transfer_in', v_qty,
       v_cost_total, v_voucher, auth.uid());

    delete from t_moves_temp;
  end loop;

  drop table t_moves_temp;

  return v_transfer_id;
end;
$$;

grant execute on function public.process_stock_transfer(uuid, uuid, jsonb, text, timestamptz, text, text)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 7) post_stock_transfer: ترحيل مسودة قائمة (يقفلها ضد التعديل)
-- ------------------------------------------------------------
create or replace function public.post_stock_transfer(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_header record;
  v_line record;
  v_remaining numeric;
  v_batch record;
  v_take numeric;
  v_cost_total numeric;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  select * into v_header
    from public.stock_transfers
   where id = p_transfer_id and business_id = v_business_id
   for update;
  if not found then
    raise exception 'سند المناقلة غير موجود';
  end if;
  if v_header.status <> 'draft' then
    raise exception 'لا يمكن ترحيل سند غير مسودة';
  end if;
  if v_header.from_warehouse_id = v_header.to_warehouse_id then
    raise exception 'يجب أن يختلف مستودعا التحويل';
  end if;

  create temp table t_post_temp on commit drop as
    select 1::numeric as unit_cost, now()::timestamptz as expiry, 1::numeric as qty
    where false;

  for v_line in
    select * from public.stock_transfer_lines
     where stock_transfer_id = p_transfer_id and business_id = v_business_id
     order by id
  loop
    v_remaining := v_line.quantity;
    v_cost_total := 0;
    delete from t_post_temp;

    for v_batch in
      select b.id, b.remaining_quantity, b.unit_cost, b.expiry_date
      from public.inventory_batches b
      where b.business_id = v_business_id
        and b.product_id = v_line.product_id
        and b.warehouse_id = v_header.from_warehouse_id
        and b.remaining_quantity > 0
      order by b.created_at asc, b.id asc
      for update of b
    loop
      exit when v_remaining <= 0;
      v_take := least(v_batch.remaining_quantity, v_remaining);
      update public.inventory_batches
         set remaining_quantity = remaining_quantity - v_take
       where id = v_batch.id;
      insert into t_post_temp (unit_cost, expiry, qty)
      values (v_batch.unit_cost, v_batch.expiry_date, v_take);
      v_cost_total := v_cost_total + v_take * v_batch.unit_cost;
      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'مخزون غير كافٍ لعنصر التحويل %', v_line.product_id;
    end if;

    insert into public.inventory_batches
      (business_id, product_id, warehouse_id, quantity, remaining_quantity,
       unit_cost, received_at, expiry_date, source_type, source_id)
    select
      v_business_id, v_line.product_id, v_header.to_warehouse_id,
      sum(qty), sum(qty), unit_cost, v_header.date, expiry,
      'transfer', p_transfer_id
    from t_post_temp
    group by unit_cost, expiry;

    insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
    values (v_business_id, v_line.product_id, v_header.from_warehouse_id, 0)
    on conflict (business_id, product_id, warehouse_id) do nothing;

    update public.inventory
       set quantity_on_hand = quantity_on_hand - v_line.quantity, updated_at = now()
     where business_id = v_business_id
       and product_id = v_line.product_id
       and warehouse_id = v_header.from_warehouse_id;

    insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
    values (v_business_id, v_line.product_id, v_header.to_warehouse_id, 0)
    on conflict (business_id, product_id, warehouse_id) do nothing;

    update public.inventory
       set quantity_on_hand = quantity_on_hand + v_line.quantity, updated_at = now()
     where business_id = v_business_id
       and product_id = v_line.product_id
       and warehouse_id = v_header.to_warehouse_id;

    insert into public.inventory_transactions
      (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
    values
      (v_business_id, v_header.from_warehouse_id, v_line.product_id, 'transfer_out', -v_line.quantity,
       v_cost_total, v_header.voucher_number, auth.uid()),
      (v_business_id, v_header.to_warehouse_id, v_line.product_id, 'transfer_in', v_line.quantity,
       v_cost_total, v_header.voucher_number, auth.uid());

    delete from t_post_temp;
  end loop;

  drop table t_post_temp;

  update public.stock_transfers set status = 'posted' where id = p_transfer_id;
end;
$$;

grant execute on function public.post_stock_transfer(uuid)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 8) void_stock_transfer: إلغاء سند مرحّل (مدير فقط + سبب إجباري)
-- قاعدة المهلة: بعد 7 أيام لا يلغي المدير، بل المالك/المشرف فقط
-- ------------------------------------------------------------
create or replace function public.void_stock_transfer(p_transfer_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_role text := public.get_my_role();
  v_header record;
  v_line record;
  v_remaining numeric;
  v_batch record;
  v_take numeric;
  v_cost_total numeric;
  v_onhand numeric;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  if v_role is null or v_role not in ('owner', 'admin', 'manager') then
    raise exception 'إلغاء سند المناقلة مقيد بالمديرين فقط';
  end if;

  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'سبب الإلغاء إجباري';
  end if;

  select * into v_header
    from public.stock_transfers
   where id = p_transfer_id and business_id = v_business_id
   for update;
  if not found then
    raise exception 'سند المناقلة غير موجود';
  end if;
  if v_header.status <> 'posted' then
    raise exception 'لا يمكن إلغاء سند غير مرحّل';
  end if;

  if v_header.date < now() - interval '7 days' and v_role not in ('owner', 'admin') then
    raise exception 'تجاوز السند مهلة الإلغاء (7 أيام) — الإلغاء الآن بصلاحية المالك أو المشرف فقط';
  end if;

  create temp table t_void_temp on commit drop as
    select 1::numeric as unit_cost, now()::timestamptz as expiry, 1::numeric as qty
    where false;

  for v_line in
    select * from public.stock_transfer_lines
     where stock_transfer_id = p_transfer_id and business_id = v_business_id
     order by id
  loop
    -- تحقق الإمكانية: رصيد الوجهة يكفي للإرجاع
    select quantity_on_hand into v_onhand
      from public.inventory
     where business_id = v_business_id
       and product_id = v_line.product_id
       and warehouse_id = v_header.to_warehouse_id;
    if v_onhand is null or v_onhand < v_line.quantity then
      raise exception 'لا يمكن إلغاء السند: رصيد الوجهة غير كافٍ للإرجاع (قد تكون البضاعة بيعت)';
    end if;

    -- استهلاك دفعات الوجهة (الأقدم أولاً) وإعادتها للمصدر بنفس التكلفة
    v_remaining := v_line.quantity;
    v_cost_total := 0;
    delete from t_void_temp;

    for v_batch in
      select b.id, b.remaining_quantity, b.unit_cost, b.expiry_date
      from public.inventory_batches b
      where b.business_id = v_business_id
        and b.product_id = v_line.product_id
        and b.warehouse_id = v_header.to_warehouse_id
        and b.remaining_quantity > 0
      order by b.created_at asc, b.id asc
      for update of b
    loop
      exit when v_remaining <= 0;
      v_take := least(v_batch.remaining_quantity, v_remaining);
      update public.inventory_batches
         set remaining_quantity = remaining_quantity - v_take
       where id = v_batch.id;
      insert into t_void_temp (unit_cost, expiry, qty)
      values (v_batch.unit_cost, v_batch.expiry_date, v_take);
      v_cost_total := v_cost_total + v_take * v_batch.unit_cost;
      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'لا يمكن إلغاء السند: دفعات الوجهة غير كافية للإرجاع';
    end if;

    insert into public.inventory_batches
      (business_id, product_id, warehouse_id, quantity, remaining_quantity,
       unit_cost, received_at, expiry_date, source_type, source_id)
    select
      v_business_id, v_line.product_id, v_header.from_warehouse_id,
      sum(qty), sum(qty), unit_cost, now(), expiry,
      'transfer', p_transfer_id
    from t_void_temp
    group by unit_cost, expiry;

    update public.inventory
       set quantity_on_hand = quantity_on_hand + v_line.quantity, updated_at = now()
     where business_id = v_business_id
       and product_id = v_line.product_id
       and warehouse_id = v_header.from_warehouse_id;

    update public.inventory
       set quantity_on_hand = quantity_on_hand - v_line.quantity, updated_at = now()
     where business_id = v_business_id
       and product_id = v_line.product_id
       and warehouse_id = v_header.to_warehouse_id;

    insert into public.inventory_transactions
      (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
    values
      (v_business_id, v_header.to_warehouse_id, v_line.product_id, 'transfer_out', -v_line.quantity,
       v_cost_total, 'إلغاء ' || v_header.voucher_number, auth.uid()),
      (v_business_id, v_header.from_warehouse_id, v_line.product_id, 'transfer_in', v_line.quantity,
       v_cost_total, 'إلغاء ' || v_header.voucher_number, auth.uid());

    delete from t_void_temp;
  end loop;

  drop table t_void_temp;

  update public.stock_transfers
     set status = 'void',
         void_reason = btrim(p_reason),
         voided_at = now(),
         voided_by = auth.uid()
   where id = p_transfer_id;
end;
$$;

grant execute on function public.void_stock_transfer(uuid, text)
  to authenticated, service_role;
