-- ============================================================
-- 007_sync_engine.sql
-- محرك المزامنة الهجينة (الجانب السحابي):
--  1) جدول الأجهزة devices + تسجيل الجهاز + نبض الاتصال
--  2) سجل التغييرات sync_changelog + triggers على جداول الكتالوج
--  3) RPC pull_sync_changes لسحب التغييرات المتراكمة بالدفعات
--  4) ترقية process_sale لدعم p_date (توقيت البيع المحلي)
--  5) RPC push_sales_batch لرفع مبيعات وضع عدم الاتصال وبيان نتائج كل فاتورة
-- إعادة التشغيل آمنة
-- ============================================================

-- ============================================================
-- 1) devices
-- ============================================================
create table if not exists public.devices (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses (id) on delete cascade,
  name          text not null,
  platform      text not null default 'tauri',
  license_token text,
  last_seen_at  timestamptz,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists devices_business_idx on public.devices (business_id);

alter table public.devices enable row level security;

drop policy if exists "business_members_select_devices" on public.devices;
create policy "business_members_select_devices"
  on public.devices for select
  using (business_id = public.get_my_business_id());

drop policy if exists "managers_insert_devices" on public.devices;
create policy "managers_insert_devices"
  on public.devices for insert
  with check (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_update_devices" on public.devices;
create policy "managers_update_devices"
  on public.devices for update
  using (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_delete_devices" on public.devices;
create policy "managers_delete_devices"
  on public.devices for delete
  using (business_id = public.get_my_business_id() and public.is_admin());

-- تسجيل جهاز جديد
create or replace function public.register_device(p_name text, p_platform text default 'tauri')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_dev public.devices%rowtype;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  insert into public.devices (business_id, name, platform, last_seen_at)
  values (
    v_biz,
    coalesce(nullif(p_name, ''), 'جهاز غير مسمّى'),
    coalesce(nullif(p_platform, ''), 'tauri'),
    now()
  )
  returning * into v_dev;

  return to_jsonb(v_dev);
end;
$$;

grant execute on function public.register_device(text, text) to authenticated, service_role;

-- نبض اتصال الجهاز (تحديث آخر تواجد)
create or replace function public.ping_device(p_device_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
begin
  if v_biz is null then
    return false;
  end if;

  update public.devices
  set last_seen_at = now()
  where id = p_device_id and business_id = v_biz;

  return found;
end;
$$;

grant execute on function public.ping_device(uuid) to authenticated, service_role;

-- ============================================================
-- 2) sync_changelog + triggers
-- ============================================================
create table if not exists public.sync_changelog (
  id          bigint generated always as identity primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  table_name  text not null,
  record_id   uuid,
  op          text not null check (op in ('insert', 'update', 'delete')),
  old_row     jsonb,
  new_row     jsonb,
  changed_at  timestamptz not null default now()
);

create index if not exists sync_changelog_pull_idx on public.sync_changelog (business_id, id);

alter table public.sync_changelog enable row level security;

-- قراءة الأعضاء (السحب عبر RPC بالأساس)
drop policy if exists "business_members_select_sync_changelog" on public.sync_changelog;
create policy "business_members_select_sync_changelog"
  on public.sync_changelog for select
  using (business_id = public.get_my_business_id());

-- دالة تسجيل التغيير (تعمل بصلاحيات المالك عبر security definer)
create or replace function public.log_sync_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_old jsonb;
  v_new jsonb;
  v_record_id uuid;
begin
  if tg_op = 'DELETE' then
    v_business := old.business_id;
    v_old := to_jsonb(old);
    v_record_id := (v_old->>'id')::uuid;
    insert into public.sync_changelog (business_id, table_name, record_id, op, old_row, new_row)
    values (v_business, tg_table_name, v_record_id, 'delete', v_old, null);
    return old;
  elsif tg_op = 'UPDATE' then
    v_business := new.business_id;
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_record_id := (v_new->>'id')::uuid;
    insert into public.sync_changelog (business_id, table_name, record_id, op, old_row, new_row)
    values (v_business, tg_table_name, v_record_id, 'update', v_old, v_new);
    return new;
  else
    v_business := new.business_id;
    v_new := to_jsonb(new);
    v_record_id := (v_new->>'id')::uuid;
    insert into public.sync_changelog (business_id, table_name, record_id, op, old_row, new_row)
    values (v_business, tg_table_name, v_record_id, 'insert', null, v_new);
    return new;
  end if;
end;
$$;

-- ربط ال triggers بجداول الكتالوج المراد مزامنتها
do $$
declare
  t text;
begin
  foreach t in array array['products', 'product_units', 'product_prices', 'units', 'categories', 'warehouses', 'contacts', 'inventory']
  loop
    execute format('drop trigger if exists sync_%s_ai on public.%I', t, t);
    execute format('drop trigger if exists sync_%s_au on public.%I', t, t);
    execute format('drop trigger if exists sync_%s_ad on public.%I', t, t);
    execute format('create trigger sync_%s_ai after insert on public.%I for each row execute function public.log_sync_change()', t, t);
    execute format('create trigger sync_%s_au after update on public.%I for each row execute function public.log_sync_change()', t, t);
    execute format('create trigger sync_%s_ad after delete on public.%I for each row execute function public.log_sync_change()', t, t);
  end loop;
end $$;

-- ============================================================
-- 3) pull_sync_changes — سحب التغييرات المتراكمة بالدفعات
--    يعيد [id, table_name, record_id, op, old_row, new_row, changed_at]
-- ============================================================
create or replace function public.pull_sync_changes(p_last_changelog_id bigint default 0, p_batch_size int default 500)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_rows jsonb;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'changelog_id', c.id,
      'table_name', c.table_name,
      'record_id', c.record_id,
      'op', c.op,
      'old_row', c.old_row,
      'new_row', c.new_row,
      'changed_at', c.changed_at
    ) order by c.id
  ), '[]'::jsonb)
  into v_rows
  from public.sync_changelog c
  where c.business_id = v_biz
    and c.id > p_last_changelog_id
  limit least(greatest(p_batch_size, 1), 5000);

  return v_rows;
end;
$$;

grant execute on function public.pull_sync_changes(bigint, int) to authenticated, service_role;

-- ------------------------------------------------------------
-- pull_catalog_snapshot — نسخة أولى كاملة من الكتالوج لجهاز جديد
--    يعيد { products, product_units, prices, units, categories,
--           warehouses, contacts, inventory, cursor }
--    (cursor = أعلى sync_changelog id، لبدء السحب التزايدي منه)
-- ------------------------------------------------------------
create or replace function public.pull_catalog_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  return jsonb_build_object(
    'products',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.products t where t.business_id = v_biz), '[]'::jsonb),
    'product_units',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.product_units t where t.business_id = v_biz), '[]'::jsonb),
    'product_prices',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.product_prices t where t.business_id = v_biz), '[]'::jsonb),
    'units',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.units t where t.business_id = v_biz), '[]'::jsonb),
    'categories',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.categories t where t.business_id = v_biz), '[]'::jsonb),
    'warehouses',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.warehouses t where t.business_id = v_biz), '[]'::jsonb),
    'contacts',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.contacts t where t.business_id = v_biz), '[]'::jsonb),
    'inventory',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.inventory t where t.business_id = v_biz), '[]'::jsonb),
    'cursor',
      coalesce((select max(c.id) from public.sync_changelog c where c.business_id = v_biz), 0)
  );
end;
$$;

grant execute on function public.pull_catalog_snapshot() to authenticated, service_role;

-- ============================================================
-- 4) ترقية process_sale: إضافة p_date (توقيت البيع المحلي)
--    النسخة النهائية الحالية (تستبدل نسخة 006)
-- ============================================================
create or replace function public.process_sale(
  p_idempotency_key text,
  p_warehouse_id uuid,
  p_lines jsonb,
  p_contact_id uuid default null,
  p_branch_id uuid default null,
  p_pos_session_id uuid default null,
  p_payment_method public.payment_method default 'cash',
  p_amount_received numeric default null,
  p_date timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_invoice_date timestamptz := coalesce(p_date, now());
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
     v_invoice_date, true, 'draft', p_idempotency_key, auth.uid())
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
    v_entry_number := 'JE-' || to_char(v_invoice_date, 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);

    insert into public.journal_entries
      (business_id, entry_number, date, description, total_debit, total_credit,
       is_posted, source_type, source_id, branch_id, posted_at, created_by)
    values
      (v_business_id, v_entry_number, v_invoice_date, 'قيد بيع تلقائي',
       v_total + v_cogs, v_total + v_cogs, true, 'sale', v_invoice_id,
       p_branch_id, v_invoice_date, auth.uid())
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

grant execute on function public.process_sale(text, uuid, jsonb, uuid, uuid, uuid, public.payment_method, numeric, timestamptz)
  to authenticated, service_role;

-- ============================================================
-- 5) push_sales_batch — رفع مبيعات وضع عدم الاتصال
--    المدخل: [{local_key, warehouse_id, lines[], contact_id?,
--              branch_id?, pos_session_id?, payment_method,
--              amount_received?, sold_at?}]
--    الناتج: [{local_key, status, invoice_id?, message?}]
--    يعتمد process_sale لإزالة التكرار (local_key = idempotency_key)
-- ============================================================
create or replace function public.push_sales_batch(p_sales jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_sale jsonb;
  v_result jsonb := '[]'::jsonb;
  v_status jsonb;
  v_invoice uuid;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  if p_sales is null or jsonb_typeof(p_sales) <> 'array' then
    raise exception 'يجب إرسال صفيف json';
  end if;

  for v_sale in select * from jsonb_array_elements(p_sales)
  loop
    begin
      v_invoice := public.process_sale(
        p_idempotency_key := coalesce(
          nullif(v_sale->>'local_key', ''),
          'offline-' || gen_random_uuid()::text
        ),
        p_warehouse_id := (v_sale->>'warehouse_id')::uuid,
        p_lines := coalesce(v_sale->'lines', '[]'::jsonb),
        p_contact_id := nullif(v_sale->>'contact_id', '')::uuid,
        p_branch_id := nullif(v_sale->>'branch_id', '')::uuid,
        p_pos_session_id := nullif(v_sale->>'pos_session_id', '')::uuid,
        p_payment_method := coalesce(nullif(v_sale->>'payment_method', ''), 'cash')::public.payment_method,
        p_amount_received := nullif(v_sale->>'amount_received', '')::numeric,
        p_date := nullif(v_sale->>'sold_at', '')::timestamptz
      );
      v_status := jsonb_build_object('local_key', v_sale->>'local_key', 'status', 'ok', 'invoice_id', v_invoice);
    exception
      when others then
        v_status := jsonb_build_object(
          'local_key', v_sale->>'local_key',
          'status', 'error',
          'message', sqlerrm
        );
    end;
    v_result := v_result || jsonb_build_array(v_status);
  end loop;

  return v_result;
end;
$$;

grant execute on function public.push_sales_batch(jsonb) to authenticated, service_role;