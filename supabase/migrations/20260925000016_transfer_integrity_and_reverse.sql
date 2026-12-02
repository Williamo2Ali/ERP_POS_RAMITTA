-- ============================================================
-- 20260925000016_transfer_integrity_and_reverse.sql
-- ------------------------------------------------------------
-- ملف موحّد وقابل للتكرار (idempotent) — الصقه في Supabase SQL Editor
-- يغطي الناقص من 00013 + 00014 + 00015 ويضيف:
--
--   1) حواجز التدقيق: لا حذف ولا تعديل لأي فاتورة مرحّلة
--      (على مستوى الخادم — مستحيل التجاوز من المتصفح)
--   2) تحديث ذرّي للمسودة (حذف+إدراج السطور في معاملة واحدة)
--   3) تشديد process/post: يرفضان الفاتورة الفارغة (فخ «ترحيل بلا نقل»)
--   4) قيد أجور النقل يُنشأ على الخادم داخل نفس معاملة الترحيل
--      ويُخزَّن رابطه بالفاتورة (transport_journal_id)
--   5) الفاتورة المناقلة العكسية كآلية التراجع الحصرية — مسودة للمراجعة:
--      العكسية مخزنية فقط، بلا قيد عكسي تلقائي (قيد الأصل يبقى)،
--      ووسم الأصل (reversed_at) يحدث عند ترحيل العكسية صراحةً
--      + إبطال void_stock_transfer
--
-- المرجع: plans/Bills/مناقلة.md · plans/Bills/ansr.txt
-- ============================================================

-- ------------------------------------------------------------
-- 0) المخطط: أعمدة الفواتير وسطورها
-- ------------------------------------------------------------
alter table public.stock_transfers
  add column if not exists voucher_number         text,
  add column if not exists notes                  text,
  add column if not exists void_reason            text,
  add column if not exists voided_at              timestamptz,
  add column if not exists voided_by              uuid references public.profiles (id),
  add column if not exists reversal_of_id         uuid,
  add column if not exists reversed_at            timestamptz,
  add column if not exists reversed_by            uuid references public.profiles (id),
  add column if not exists transport_amount       numeric(15, 2),
  add column if not exists transport_expense_account_id uuid references public.accounts (id),
  add column if not exists transport_credit_account_id  uuid references public.accounts (id),
  add column if not exists transport_cost_center_id      uuid references public.cost_centers (id),
  add column if not exists transport_journal_id    uuid,
  add column if not exists reverses_journal_id     uuid;

alter table public.stock_transfer_lines
  add column if not exists notes text;

-- أعمدة اليومية (قد لا تكون مطبّقة في قواعد أقدم)
alter table public.journal_entries
  add column if not exists voucher_type text;
alter table public.journal_entry_lines
  add column if not exists cost_center_id uuid references public.cost_centers (id) on delete set null;
create index if not exists journal_entry_lines_cost_center_idx
  on public.journal_entry_lines (business_id, cost_center_id);

-- إسقاط التوقيعات القديمة (من 00014/00015 إن طُبّقت) لضمان تكرار آمن للملف
drop function if exists public.create_draft_transfer(uuid, uuid, jsonb, text, timestamptz);
drop function if exists public.update_stock_transfer_draft(uuid, uuid, uuid, jsonb, text, timestamptz);
drop function if exists public.post_stock_transfer(uuid, boolean);
drop function if exists public.reverse_stock_transfer(uuid, text);
drop function if exists public.can_delete_transfer(uuid, text);
drop function if exists public.delete_transfer_draft(uuid, text);

-- رابط العكس كقيد مرجعي فعلي
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'stock_transfers_reversal_of_id_fkey'
  ) then
    alter table public.stock_transfers
      add constraint stock_transfers_reversal_of_id_fkey
      foreign key (reversal_of_id) references public.stock_transfers (id);
  end if;
end $$;

-- ترقيم السندات القديمة التي بلا رقم + ضبط العدّاد
do $$
declare
  r record;
  v_seq bigint;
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
end $$;

-- توحيد الحالات القديمة + قيد الحالة الجديد
-- ملاحظة: القيد القديم يُسقط أولاً وإلا رفض تحديث القيم القديمة
alter table public.stock_transfers drop constraint if exists stock_transfers_status_check;

update public.stock_transfers set status = 'draft'  where status = 'pending';
update public.stock_transfers set status = 'posted' where status = 'completed';
update public.stock_transfers set status = 'void'   where status = 'cancelled';

alter table public.stock_transfers
  add constraint stock_transfers_status_check check (status in ('draft', 'posted', 'void'));

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'stock_transfer_lines_quantity_check'
  ) then
    alter table public.stock_transfer_lines
      add constraint stock_transfer_lines_quantity_check check (quantity > 0);
  end if;
end $$;

-- فهارس
create unique index if not exists stock_transfers_business_voucher_uniq
  on public.stock_transfers (business_id, voucher_number);
create index if not exists stock_transfers_business_status_date_idx
  on public.stock_transfers (business_id, status, date desc);
-- عكس واحد فقط لكل فاتورة
create unique index if not exists stock_transfers_reversal_uniq
  on public.stock_transfers (reversal_of_id)
  where reversal_of_id is not null;

-- ------------------------------------------------------------
-- 1) حواجز التدقيق
--    الراية الداخلية app.transfer_internal تستعملها دوال الترحيل
--    والعكس وحدها (set_config ... true = ضمن المعاملة الحالية)
-- ------------------------------------------------------------
create or replace function public.transfer_internal_flag_on()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.transfer_internal', '1', true);
end $$;

create or replace function public.guard_stock_transfer_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status <> 'draft' then
    raise exception 'لا يمكن حذف فاتورة مناقلة بحالة «%» — الحذف متاح للمسودات فقط، والتراجع عن المرحّل يتم بفاتورة مناقلة عكسية', old.status;
  end if;
  return old;
end $$;

create or replace function public.guard_stock_transfer_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status in ('posted', 'void')
     and coalesce(current_setting('app.transfer_internal', true), '0') <> '1' then
    raise exception 'فاتورة المناقلة % مرحّلة — لا يجوز تعديلها أو تغيير حالتها (التراجع بفاتورة مناقلة عكسية)', coalesce(old.voucher_number, old.id::text);
  end if;
  return new;
end $$;

create or replace function public.guard_stock_transfer_lines()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent uuid;
  v_status text;
begin
  if coalesce(current_setting('app.transfer_internal', true), '0') = '1' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    v_parent := old.stock_transfer_id;
  else
    v_parent := new.stock_transfer_id;
  end if;

  select status into v_status from public.stock_transfers where id = v_parent;
  if v_status is distinct from 'draft' then
    raise exception 'لا يمكن تعديل سطور فاتورة غير مسودة (الحالة: %) — استخدم الفاتورة المناقلة العكسية', coalesce(v_status, 'محذوفة');
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists trg_stock_transfers_no_delete on public.stock_transfers;
create trigger trg_stock_transfers_no_delete
  before delete on public.stock_transfers
  for each row execute function public.guard_stock_transfer_delete();

drop trigger if exists trg_stock_transfers_no_edit_posted on public.stock_transfers;
create trigger trg_stock_transfers_no_edit_posted
  before update on public.stock_transfers
  for each row execute function public.guard_stock_transfer_update();

drop trigger if exists trg_stock_transfer_lines_guard on public.stock_transfer_lines;
create trigger trg_stock_transfer_lines_guard
  before insert or update or delete on public.stock_transfer_lines
  for each row execute function public.guard_stock_transfer_lines();

-- ------------------------------------------------------------
-- 2) تشديد سياسات RLS: الكتابة على المسودات فقط
-- ------------------------------------------------------------
drop policy if exists "managers_delete_stock_transfers" on public.stock_transfers;
create policy "managers_delete_stock_transfers" on public.stock_transfers
  for delete using (
    business_id = public.get_my_business_id()
    and public.is_admin()
    and status = 'draft'
  );

drop policy if exists "managers_update_stock_transfers" on public.stock_transfers;
create policy "managers_update_stock_transfers" on public.stock_transfers
  for update using (
    business_id = public.get_my_business_id()
    and public.is_admin()
    and (status = 'draft'
         or coalesce(current_setting('app.transfer_internal', true), '0') = '1')
  )
  with check (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_delete_stock_transfer_lines" on public.stock_transfer_lines;
create policy "managers_delete_stock_transfer_lines" on public.stock_transfer_lines
  for delete using (
    business_id = public.get_my_business_id()
    and public.is_admin()
    and exists (
      select 1 from public.stock_transfers st
       where st.id = stock_transfer_id and st.status = 'draft'
    )
  );

drop policy if exists "managers_update_stock_transfer_lines" on public.stock_transfer_lines;
create policy "managers_update_stock_transfer_lines" on public.stock_transfer_lines
  for update using (
    business_id = public.get_my_business_id()
    and public.is_admin()
    and exists (
      select 1 from public.stock_transfers st
       where st.id = stock_transfer_id and st.status = 'draft'
    )
  )
  with check (business_id = public.get_my_business_id() and public.is_admin());

-- ------------------------------------------------------------
-- 3) أدوات مشتركة
-- ------------------------------------------------------------
create or replace function public.assert_transfer_warehouses(
  p_business_id uuid, p_from uuid, p_to uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_from is null or p_to is null then
    raise exception 'اختر المستودع المصدر والمستقبل';
  end if;
  if p_from = p_to then
    raise exception 'يجب أن يختلف المستودع المصدر عن المستقبل';
  end if;
  perform 1 from public.warehouses
   where id = p_from and business_id = p_business_id and is_active;
  if not found then
    raise exception 'المستودع المصدر غير موجود أو غير نشط';
  end if;
  perform 1 from public.warehouses
   where id = p_to and business_id = p_business_id and is_active;
  if not found then
    raise exception 'المستودع المستقبل غير موجود أو غير نشط';
  end if;
end $$;

-- إدراج سطور الفاتورة مع تحقق كامل (يرفض الفارغ)
create or replace function public.insert_transfer_lines(
  p_business_id uuid, p_transfer_id uuid, p_lines jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line jsonb;
  v_product uuid;
  v_qty numeric;
begin
  if p_lines is null or jsonb_array_length(p_lines) = 0 then
    raise exception 'أضف صنفاً واحداً على الأقل';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_product := nullif(v_line->>'product_id', '')::uuid;
    v_qty := coalesce(nullif(v_line->>'quantity', '')::numeric, 0);
    if v_product is null or v_qty <= 0 then
      raise exception 'بيانات صنف غير صالحة في الفاتورة';
    end if;
    perform 1 from public.products p
     where p.id = v_product and p.business_id = p_business_id;
    if not found then
      raise exception 'صنف غير موجود في قوائمك: %', v_product;
    end if;
    insert into public.stock_transfer_lines
      (business_id, stock_transfer_id, product_id, quantity, notes)
    values (
      p_business_id, p_transfer_id, v_product, v_qty,
      nullif(trim(coalesce(v_line->>'notes', '')), '')
    );
  end loop;
end $$;

-- قراءة أجور النقل من الحزمة وتوحيدها (تُخزَّن مع الفاتورة للتدقيق)
--
-- ملاحظة مهمة: لا تستخدم معاملات OUT هنا. معاملات OUT لا تدخل في مطابقة
-- اسم الدالة (المطابقة على وسائط الإدخال فقط)، فاستدعاؤها بتمريرها
-- كوسائط إضافية يفشل بـ:
--   function public.read_transport(uuid, jsonb, numeric, uuid, uuid, uuid) does not exist
-- لذلك تُعيد jsonb وتُقرأ حقوله في المستدعي.
drop function if exists public.read_transport(uuid, jsonb);
drop function if exists public.read_transport(jsonb, numeric, uuid, uuid, uuid);

create or replace function public.read_transport(
  p_business_id uuid,
  p_transport jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount numeric;
  v_expense uuid;
  v_credit uuid;
  v_cost_center uuid;
begin
  v_amount := coalesce(nullif(trim(coalesce(p_transport->>'amount', '')), '')::numeric, 0);
  v_expense := nullif(p_transport->>'expense_account_id', '')::uuid;
  v_credit := nullif(p_transport->>'credit_account_id', '')::uuid;
  v_cost_center := nullif(p_transport->>'cost_center_id', '')::uuid;

  if v_amount < 0 then
    raise exception 'مبلغ أجور النقل يجب أن يكون رقماً غير سالب';
  end if;
  if v_amount = 0 then
    return jsonb_build_object(
      'amount', 0,
      'expense_account_id', null,
      'credit_account_id', null,
      'cost_center_id', null
    );
  end if;
  if v_expense is null or v_credit is null then
    raise exception 'أجور النقل: اختر حساب المصروف والحساب الدائن — أو اترك المبلغ صفراً';
  end if;
  if v_expense = v_credit then
    raise exception 'أجور النقل: حساب المصروف والحساب الدائن لا يجوز أن يتطابقا';
  end if;
  perform 1 from public.accounts a
   where a.id = v_expense
     and a.business_id = p_business_id
     and a.is_active and a.is_group = false;
  if not found then
    raise exception 'حساب مصروف النقل غير موجود في دليل الحسابات أو غير نشط';
  end if;
  perform 1 from public.accounts a
   where a.id = v_credit
     and a.business_id = p_business_id
     and a.is_active and a.is_group = false;
  if not found then
    raise exception 'حساب دائن النقل غير موجود في دليل الحسابات أو غير نشط';
  end if;
  perform public.validate_cost_center(p_business_id, v_cost_center);

  return jsonb_build_object(
    'amount', v_amount,
    'expense_account_id', v_expense,
    'credit_account_id', v_credit,
    'cost_center_id', v_cost_center
  );
end $$;

-- إنشاء قيد متوازن (مستخدم للترحيل والعكس معاً)
create or replace function public.create_transfer_journal(
  p_business_id uuid,
  p_date timestamptz,
  p_description text,
  p_lines jsonb,
  p_cost_center_id uuid,
  p_voucher_type text,
  p_source_type text,
  p_source_id uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_je uuid;
  v_entry_number text;
  v_total_debit numeric := 0;
  v_total_credit numeric := 0;
  v_line jsonb;
  v_account uuid;
  v_debit numeric;
  v_credit numeric;
  v_src public.journal_source_type;
begin
  if p_date is null then
    raise exception 'تاريخ القيد مطلوب';
  end if;
  if p_lines is null or jsonb_array_length(p_lines) < 2 then
    raise exception 'القيد يحتاج طرفين على الأقل';
  end if;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_account := nullif(v_line->>'account_id', '')::uuid;
    v_debit := coalesce(nullif(v_line->>'debit', '')::numeric, 0);
    v_credit := coalesce(nullif(v_line->>'credit', '')::numeric, 0);
    if v_account is null then
      raise exception 'حساب غير صالح في القيد';
    end if;
    if (v_debit > 0 and v_credit > 0) or (v_debit = 0 and v_credit = 0) then
      raise exception 'كل سطر في القيد يجب أن يكون مديناً أو دائناً (ليس كليهما)';
    end if;
    perform 1 from public.accounts a
     where a.id = v_account
       and a.business_id = p_business_id
       and a.is_active and a.is_group = false;
    if not found then
      raise exception 'لا يمكن الترحيل إلى حساب تجميعي أو حساب غير صالح/غير نشط: %', v_account;
    end if;
    v_total_debit := v_total_debit + v_debit;
    v_total_credit := v_total_credit + v_credit;
  end loop;

  if round(v_total_debit, 2) <> round(v_total_credit, 2) then
    raise exception 'القيد غير متوازن: مدين % ودائن %', round(v_total_debit, 2), round(v_total_credit, 2);
  end if;
  if v_total_debit <= 0 then
    raise exception 'إجمالي القيد صفر';
  end if;

  perform public.validate_cost_center(p_business_id, p_cost_center_id);

  -- ترقيم متسق مع بقية السندات: TR- لأجور النقل
  v_entry_number := 'TR-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || substr(md5(random()::text), 1, 6);

  v_src := 'transfer'::public.journal_source_type;
  if p_source_type is not null then
    v_src := p_source_type::public.journal_source_type;
  end if;

  -- source_type = 'transfer' حتى لا يفتح محرر السندات اليدوية على القيد
  -- (update_manual_voucher يعرض source_type = 'manual' فقط)
  insert into public.journal_entries
    (business_id, entry_number, date, description, total_debit, total_credit,
     is_posted, source_type, source_id, branch_id, posted_at, created_by,
     cost_center_id, voucher_type)
  values
    (p_business_id, v_entry_number, p_date, trim(p_description),
     round(v_total_debit, 2), round(v_total_credit, 2), true, v_src, p_source_id,
     (select branch_id from public.profiles where id = auth.uid()), now(), auth.uid(),
     p_cost_center_id, coalesce(p_voucher_type, 'transfer'))
  returning id into v_je;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    insert into public.journal_entry_lines
      (business_id, journal_entry_id, account_id, debit, credit, description, cost_center_id)
    values
      (p_business_id, v_je, nullif(v_line->>'account_id', '')::uuid,
       coalesce(nullif(v_line->>'debit', '')::numeric, 0),
       coalesce(nullif(v_line->>'credit', '')::numeric, 0),
       nullif(trim(coalesce(v_line->>'description', '')), ''),
       p_cost_center_id);
  end loop;

  return v_je;
end $$;

-- ------------------------------------------------------------
-- 4) محرك نقل المخزون (FIFO) — يخدم الترحيل والعكس
-- ------------------------------------------------------------
create or replace function public.apply_stock_transfer_movement(
  p_business_id uuid,
  p_transfer_id uuid,
  p_from_warehouse_id uuid,
  p_to_warehouse_id uuid,
  p_date timestamptz,
  p_reference text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_line record;
  v_batch record;
  v_take numeric;
  v_remaining numeric;
  v_cost_total numeric;
begin
  drop table if exists t_transfer_mv;
  create temp table t_transfer_mv on commit drop as
    select 1::numeric as unit_cost, now()::timestamptz as expiry, 1::numeric as qty
    where false;

  for v_line in
    select l.product_id, l.quantity
      from public.stock_transfer_lines l
     where l.stock_transfer_id = p_transfer_id
       and l.business_id = p_business_id
     order by l.id
  loop
    if v_line.quantity is null or v_line.quantity <= 0 then
      raise exception 'كمية غير صالحة في الفاتورة للصنف %', v_line.product_id;
    end if;

    v_remaining := v_line.quantity;
    v_cost_total := 0;
    -- safeupdate مفعّل على القاعدة: DELETE بلا WHERE محظور (خطأ 21000)
    -- حتى على الجداول المؤقتة داخل الدوال — لذلك «where true» الصريح
    delete from t_transfer_mv where true;

    -- استهلاك الدفعات من المصدر (الأقدم أولاً) مع قفلها
    for v_batch in
      select b.id, b.remaining_quantity, b.unit_cost, b.expiry_date
        from public.inventory_batches b
       where b.business_id = p_business_id
         and b.product_id = v_line.product_id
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
      insert into t_transfer_mv (unit_cost, expiry, qty)
      values (v_batch.unit_cost, v_batch.expiry_date, v_take);
      v_cost_total := v_cost_total + v_take * v_batch.unit_cost;
      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'مخزون غير كافٍ لنقل الصنف % — الناقص %', v_line.product_id, v_remaining;
    end if;

    -- دفعات جديدة في الوجهة بنفس التكلفة والصلاحية
    -- source_type عمود من نوع inventory_tx_type وليس نصاً:
    -- القيم المتاحة purchase/sale/transfer_in/transfer_out/adjustment/stocktake/opening
    insert into public.inventory_batches
      (business_id, product_id, warehouse_id, quantity, remaining_quantity,
       unit_cost, received_at, expiry_date, source_type, source_id)
    select
      p_business_id, v_line.product_id, p_to_warehouse_id,
      sum(qty), sum(qty), unit_cost, p_date, expiry, 'transfer_in', p_transfer_id
    from t_transfer_mv
    group by unit_cost, expiry;

    insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
    values (p_business_id, v_line.product_id, p_from_warehouse_id, 0)
    on conflict (business_id, product_id, warehouse_id) do nothing;
    update public.inventory
       set quantity_on_hand = quantity_on_hand - v_line.quantity, updated_at = now()
     where business_id = p_business_id
       and product_id = v_line.product_id
       and warehouse_id = p_from_warehouse_id;

    insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
    values (p_business_id, v_line.product_id, p_to_warehouse_id, 0)
    on conflict (business_id, product_id, warehouse_id) do nothing;
    update public.inventory
       set quantity_on_hand = quantity_on_hand + v_line.quantity, updated_at = now()
     where business_id = p_business_id
       and product_id = v_line.product_id
       and warehouse_id = p_to_warehouse_id;

    insert into public.inventory_transactions
      (business_id, warehouse_id, product_id, type, quantity, unit_cost, reference, created_by)
    values
      (p_business_id, p_from_warehouse_id, v_line.product_id, 'transfer_out',
       -v_line.quantity, v_cost_total, p_reference, auth.uid()),
      (p_business_id, p_to_warehouse_id, v_line.product_id, 'transfer_in',
       v_line.quantity, v_cost_total, p_reference, auth.uid());

    -- safeupdate مفعّل على القاعدة: DELETE بلا WHERE محظور (خطأ 21000)
    -- حتى على الجداول المؤقتة داخل الدوال — لذلك «where true» الصريح
    delete from t_transfer_mv where true;
  end loop;

  drop table if exists t_transfer_mv;
end $$;

-- ------------------------------------------------------------
-- 5) إنشاء/تعديل المسودة (ذرّي بالكامل)
-- ------------------------------------------------------------
create or replace function public.create_draft_transfer(
  p_from_warehouse_id uuid,
  p_to_warehouse_id uuid,
  p_lines jsonb,
  p_notes text default null,
  p_date timestamptz default null,
  p_transport jsonb default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_id uuid;
  v_voucher text;
  v_tr jsonb;
  v_amount numeric;
  v_expense uuid;
  v_credit uuid;
  v_cost_center uuid;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;
  if not public.is_admin() then
    raise exception 'صلاحية المدير مطلوبة';
  end if;

  perform public.assert_transfer_warehouses(v_business_id, p_from_warehouse_id, p_to_warehouse_id);
  v_tr := public.read_transport(v_business_id, p_transport);
  v_amount := coalesce((v_tr->>'amount')::numeric, 0);
  v_expense := nullif(v_tr->>'expense_account_id', '')::uuid;
  v_credit := nullif(v_tr->>'credit_account_id', '')::uuid;
  v_cost_center := nullif(v_tr->>'cost_center_id', '')::uuid;

  v_voucher := 'TRF-' || lpad(public.next_document_number('transfer')::text, 6, '0');

  insert into public.stock_transfers
    (business_id, voucher_number, from_warehouse_id, to_warehouse_id, date, status,
     notes, created_by, transport_amount, transport_expense_account_id,
     transport_credit_account_id, transport_cost_center_id)
  values
    (v_business_id, v_voucher, p_from_warehouse_id, p_to_warehouse_id,
     coalesce(p_date, now()), 'draft', nullif(trim(coalesce(p_notes, '')), ''), auth.uid(),
     nullif(v_amount, 0), v_expense, v_credit, v_cost_center)
  returning id into v_id;

  perform public.insert_transfer_lines(v_business_id, v_id, p_lines);

  return v_id;
end $$;

grant execute on function public.create_draft_transfer(uuid, uuid, jsonb, text, timestamptz, jsonb)
  to authenticated, service_role;

create or replace function public.update_stock_transfer_draft(
  p_transfer_id uuid,
  p_from_warehouse_id uuid,
  p_to_warehouse_id uuid,
  p_lines jsonb,
  p_notes text default null,
  p_date timestamptz default null,
  p_transport jsonb default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_status text;
  v_tr jsonb;
  v_amount numeric;
  v_expense uuid;
  v_credit uuid;
  v_cost_center uuid;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;
  if not public.is_admin() then
    raise exception 'صلاحية المدير مطلوبة';
  end if;

  select status into v_status
    from public.stock_transfers
   where id = p_transfer_id and business_id = v_business_id
   for update;
  if not found then
    raise exception 'فاتورة المناقلة غير موجودة';
  end if;
  if v_status <> 'draft' then
    raise exception 'لا يمكن تعديل فاتورة بحالة «%» — التعديل متاح للمسودات فقط', v_status;
  end if;

  perform public.assert_transfer_warehouses(v_business_id, p_from_warehouse_id, p_to_warehouse_id);
  v_tr := public.read_transport(v_business_id, p_transport);
  v_amount := coalesce((v_tr->>'amount')::numeric, 0);
  v_expense := nullif(v_tr->>'expense_account_id', '')::uuid;
  v_credit := nullif(v_tr->>'credit_account_id', '')::uuid;
  v_cost_center := nullif(v_tr->>'cost_center_id', '')::uuid;

  update public.stock_transfers
     set from_warehouse_id = p_from_warehouse_id,
         to_warehouse_id = p_to_warehouse_id,
         notes = nullif(trim(coalesce(p_notes, '')), ''),
         date = coalesce(p_date, stock_transfers.date),
         transport_amount = nullif(v_amount, 0),
         transport_expense_account_id = v_expense,
         transport_credit_account_id = v_credit,
         transport_cost_center_id = v_cost_center
   where id = p_transfer_id and business_id = v_business_id;

  -- حذف+إدراج داخل نفس المعاملة: لا يمكن أن تبقى المسودة بلا سطور
  delete from public.stock_transfer_lines
   where stock_transfer_id = p_transfer_id and business_id = v_business_id;

  perform public.insert_transfer_lines(v_business_id, p_transfer_id, p_lines);
end $$;

grant execute on function public.update_stock_transfer_draft(uuid, uuid, uuid, jsonb, text, timestamptz, jsonb)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 6) الحذف المحمي + تقرير الحذف (نمط can_delete_warehouse)
-- ------------------------------------------------------------
create or replace function public.can_delete_transfer(p_transfer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_row record;
  v_lines bigint;
  v_reversal text;
begin
  if v_business_id is null then
    raise exception 'غير مصرح';
  end if;

  select * into v_row
    from public.stock_transfers
   where id = p_transfer_id and business_id = v_business_id;
  if not found then
    raise exception 'فاتورة المناقلة غير موجودة';
  end if;

  select count(*) into v_lines
    from public.stock_transfer_lines
   where stock_transfer_id = p_transfer_id and business_id = v_business_id;

  select t.voucher_number into v_reversal
    from public.stock_transfers t
   where t.reversal_of_id = p_transfer_id and t.business_id = v_business_id
   limit 1;

  return jsonb_build_object(
    'voucher_number', v_row.voucher_number,
    'status', v_row.status,
    'lines', v_lines,
    'is_manager', public.is_admin(),
    'reversal_voucher', v_reversal,
    'can_delete', v_row.status = 'draft' and public.is_admin()
  );
end $$;

grant execute on function public.can_delete_transfer(uuid) to authenticated, service_role;

create or replace function public.delete_transfer_draft(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_status text;
begin
  if v_business_id is null then
    raise exception 'غير مصرح';
  end if;
  if not public.is_admin() then
    raise exception 'صلاحية المدير مطلوبة لحذف المسودة';
  end if;

  select status into v_status
    from public.stock_transfers
   where id = p_transfer_id and business_id = v_business_id
   for update;
  if not found then
    raise exception 'فاتورة المناقلة غير موجودة';
  end if;
  if v_status <> 'draft' then
    raise exception 'لا يمكن حذف فاتورة بحالة «%» — التراجع عن المرحّل بفاتورة مناقلة عكسية', v_status;
  end if;

  delete from public.stock_transfer_lines
   where stock_transfer_id = p_transfer_id and business_id = v_business_id;
  delete from public.stock_transfers
   where id = p_transfer_id and business_id = v_business_id;
end $$;

grant execute on function public.delete_transfer_draft(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- 7) الترحيل — مشدّد + قيد أجور النقل في نفس المعاملة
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
  v_lines bigint;
  v_bad numeric;
  v_je uuid;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;
  if not public.is_admin() then
    raise exception 'صلاحية المدير مطلوبة للترحيل';
  end if;

  select * into v_header
    from public.stock_transfers
   where id = p_transfer_id and business_id = v_business_id
   for update;
  if not found then
    raise exception 'فاتورة المناقلة غير موجودة';
  end if;

  if v_header.status = 'posted' then
    return; -- إعادة محاولة بعد نجاح سابق: لا تكرار
  end if;
  if v_header.status <> 'draft' then
    raise exception 'لا يمكن ترحيل فاتورة بحالة «%»', v_header.status;
  end if;

  perform public.assert_transfer_warehouses(
    v_business_id, v_header.from_warehouse_id, v_header.to_warehouse_id
  );

  -- حارس الفاتورة الفارغة: لا ترحيل بلا أصناف صالحة
  select count(*) into v_lines
    from public.stock_transfer_lines
   where stock_transfer_id = p_transfer_id and business_id = v_business_id;
  if v_lines = 0 then
    raise exception 'لا يمكن ترحيل فاتورة بلا أصناف — أضف صنفاً واحداً على الأقل';
  end if;

  select coalesce(sum(quantity), 0) into v_bad
    from public.stock_transfer_lines
   where stock_transfer_id = p_transfer_id
     and business_id = v_business_id
     and (quantity <= 0 or product_id is null);
  if v_bad > 0 then
    raise exception 'الفاتورة تحتوي أصنافاً غير صالحة — راجع السطور';
  end if;

  perform public.transfer_internal_flag_on();

  -- حركة المخزون
  perform public.apply_stock_transfer_movement(
    v_business_id, p_transfer_id,
    v_header.from_warehouse_id, v_header.to_warehouse_id,
    v_header.date, v_header.voucher_number
  );

  -- قيد أجور النقل: ذرّي مع الترحيل + رابط للتدقيق
  if coalesce(v_header.transport_amount, 0) > 0 then
    v_je := public.create_transfer_journal(
      v_business_id,
      v_header.date,
      'أجور نقل — فاتورة مناقلة ' || v_header.voucher_number,
      jsonb_build_array(
        jsonb_build_object(
          'account_id', v_header.transport_expense_account_id,
          'debit', v_header.transport_amount, 'credit', 0,
          'description', 'أجور نقل المناقلة ' || v_header.voucher_number
        ),
        jsonb_build_object(
          'account_id', v_header.transport_credit_account_id,
          'debit', 0, 'credit', v_header.transport_amount,
          'description', 'أجور نقل المناقلة ' || v_header.voucher_number
        )
      ),
      v_header.transport_cost_center_id,
      'transfer',
      'transfer',
      p_transfer_id
    );
  end if;

  update public.stock_transfers
     set status = 'posted',
         transport_journal_id = v_je
   where id = p_transfer_id and business_id = v_business_id;

  -- وسم الأصل عند ترحيل عكسية: الأصل يبقى مرحّلاً (سجل تدقيق) موسوماً
  -- بالعكس. (الراية الداخلية مرفوعة — حاجز التجميد يسمح.)
  if v_header.reversal_of_id is not null then
    perform 1
      from public.stock_transfers o
     where o.id = v_header.reversal_of_id
       and o.business_id = v_business_id
       and o.status = 'posted';
    if not found then
      raise exception 'لا يمكن ترحيل العكسية: الفاتورة الأصلية ليست مرحّلة';
    end if;

    update public.stock_transfers
       set reversed_at = now(), reversed_by = auth.uid()
     where id = v_header.reversal_of_id and business_id = v_business_id;
  end if;
end $$;

grant execute on function public.post_stock_transfer(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- 8) الفاتورة المناقلة العكسية — آلية التراجع الحصرية
--    الأصل يبقى مرحّلاً (سجل تدقيق) ووسم معكوسة + رقم العكس
-- ------------------------------------------------------------
-- ------------------------------------------------------------
-- 8) الفاتورة المناقلة العكسية — مسودة للمراجعة حصراً
--    السياسة المعتمدة: العكسية مخزنية فقط. لا قيد عكسي تلقائي لأجور
--    النقل — قيد الأصل يبقى (مصروف مدفوع). أجور رحلة العودة (إن وجدت)
--    تُدخل على المسودة وتنشئ قيدها الخاص عند ترحيلها صراحةً.
--
--    ملاحظة: البصمة تغيّرت (وسيط رابع p_transport)، فإسقاط القديمة
--    إجباري — وإلا تعايشت كـ overload وأربكت PostgREST.
-- ------------------------------------------------------------
drop function if exists public.reverse_stock_transfer(uuid, text, timestamptz);

create or replace function public.reverse_stock_transfer(
  p_transfer_id uuid,
  p_reason text,
  p_date timestamptz default null,
  p_transport jsonb default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_header record;
  v_reversal_no text;
  v_new_id uuid;
  v_new_voucher text;
  v_lines bigint;
  v_short record;
  v_tr jsonb;
  v_amount numeric;
  v_expense uuid;
  v_credit uuid;
  v_cost_center uuid;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;
  if not public.is_admin() then
    raise exception 'صلاحية المدير مطلوبة للعكس';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'سبب العكس إجباري';
  end if;

  select * into v_header
    from public.stock_transfers
   where id = p_transfer_id and business_id = v_business_id
   for update;
  if not found then
    raise exception 'فاتورة المناقلة غير موجودة';
  end if;
  if v_header.status <> 'posted' then
    raise exception 'العكس متاح للفاتورة المرحّلة فقط (الحالة: %)', v_header.status;
  end if;

  select t.voucher_number into v_reversal_no
    from public.stock_transfers t
   where t.reversal_of_id = p_transfer_id and t.business_id = v_business_id
   limit 1;
  if v_reversal_no is not null then
    raise exception 'هذه الفاتورة معكوسة مسبقاً بالفاتورة %', v_reversal_no;
  end if;

  select count(*) into v_lines
    from public.stock_transfer_lines
   where stock_transfer_id = p_transfer_id and business_id = v_business_id;
  if v_lines = 0 then
    raise exception 'لا يمكن عكس فاتورة بلا أصناف';
  end if;

  -- قاعدة: لا رصيد سالب — البضاعة قد تكون مُباعة، فالعكس يُرفض
  select l.product_id, l.quantity, coalesce(i.quantity_on_hand, 0) as available
    into v_short
    from public.stock_transfer_lines l
    left join public.inventory i
      on i.business_id = v_business_id
     and i.product_id = l.product_id
     and i.warehouse_id = v_header.to_warehouse_id
   where l.stock_transfer_id = p_transfer_id and l.business_id = v_business_id
     and coalesce(i.quantity_on_hand, 0) < l.quantity
   limit 1;
  if found then
    raise exception 'تعذّر العكس: رصيد المستودع المستقبل غير كافٍ للصنف % (المطلوب % والمتاح %) — البضاعة قد تكون مُباعة، عالجها بفاتورة مبيعات أو قيد جري قبل العكس',
      v_short.product_id, v_short.quantity, v_short.available;
  end if;

  v_new_voucher := 'TRF-' || lpad(public.next_document_number('transfer')::text, 6, '0');

  -- أجور رحلة العودة (اختيارية): تُتحقق الآن وتُحفظ على المسودة،
  -- وقيدها الخاص يُنشأ عند ترحيل المسودة صراحةً — لا عبث بقيد الأصل
  v_tr := public.read_transport(v_business_id, p_transport);
  v_amount := coalesce((v_tr->>'amount')::numeric, 0);
  v_expense := nullif(v_tr->>'expense_account_id', '')::uuid;
  v_credit := nullif(v_tr->>'credit_account_id', '')::uuid;
  v_cost_center := nullif(v_tr->>'cost_center_id', '')::uuid;

  -- الفاتورة العكسية: مسودة للمراجعة فقط — لا حركة مخزون ولا قيد
  -- ولا وسم للأصل هنا. كل ذلك يحدث عند ترحيل المسودة صراحةً
  -- (المستخدم يراها أولاً في المحرر).
  insert into public.stock_transfers
    (business_id, voucher_number, from_warehouse_id, to_warehouse_id, date, status,
     notes, created_by, reversal_of_id, transport_amount,
     transport_expense_account_id, transport_credit_account_id, transport_cost_center_id)
  values
    (v_business_id, v_new_voucher, v_header.to_warehouse_id, v_header.from_warehouse_id,
     coalesce(p_date, now()), 'draft',
     'عكس فاتورة مناقلة ' || coalesce(v_header.voucher_number, v_header.id::text)
       || ' — السبب: ' || btrim(p_reason),
     auth.uid(), v_header.id, nullif(v_amount, 0),
     v_expense, v_credit, v_cost_center)
  returning id into v_new_id;

  insert into public.stock_transfer_lines
    (business_id, stock_transfer_id, product_id, quantity, notes)
  select
    v_business_id, v_new_id, l.product_id, l.quantity, l.notes
  from public.stock_transfer_lines l
  where l.stock_transfer_id = p_transfer_id and l.business_id = v_business_id;

  return v_new_id;
end $$;

grant execute on function public.reverse_stock_transfer(uuid, text, timestamptz, jsonb)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 9) إبطال الإلغاء المباشر (كان يمحو الدليل المحاسبي)
-- ------------------------------------------------------------
create or replace function public.void_stock_transfer(p_transfer_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'الإلغاء المباشر للمناقلة غير مسموح — استخدم «فاتورة مناقلة عكسية» للتراجع عن فاتورة مرحّلة';
end $$;

revoke execute on function public.void_stock_transfer(uuid, text) from authenticated;

-- ------------------------------------------------------------
-- 10) process_stock_transfer: محفوظ للتوافق + تفويض للمحرك الجديد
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
  v_transfer_id uuid;
  v_voucher text;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;
  if not public.is_admin() then
    raise exception 'صلاحية المدير مطلوبة';
  end if;
  if p_status is null or p_status not in ('draft', 'posted') then
    raise exception 'حالة السند يجب أن تكون مسودة أو مرحّلاً';
  end if;

  perform public.assert_transfer_warehouses(v_business_id, p_from_warehouse_id, p_to_warehouse_id);

  v_voucher := 'TRF-' || lpad(public.next_document_number('transfer')::text, 6, '0');

  -- الرأس يُنشأ مسودة دائماً: حاجز السطور يمنع أي إدراج تحت فاتورة مرحّلة
  insert into public.stock_transfers
    (business_id, voucher_number, from_warehouse_id, to_warehouse_id, date, status,
     reference, notes, created_by)
  values
    (v_business_id, v_voucher, p_from_warehouse_id, p_to_warehouse_id,
     coalesce(p_date, now()), 'draft', p_reference,
     nullif(trim(coalesce(p_notes, '')), ''), auth.uid())
  returning id into v_transfer_id;

  perform public.insert_transfer_lines(v_business_id, v_transfer_id, p_lines);

  if p_status = 'draft' then
    return v_transfer_id;
  end if;

  perform public.transfer_internal_flag_on();
  perform public.apply_stock_transfer_movement(
    v_business_id, v_transfer_id, p_from_warehouse_id, p_to_warehouse_id,
    coalesce(p_date, now()), v_voucher
  );

  update public.stock_transfers
     set status = 'posted'
   where id = v_transfer_id and business_id = v_business_id;

  return v_transfer_id;
end $$;

grant execute on function public.process_stock_transfer(uuid, uuid, jsonb, text, timestamptz, text, text)
  to authenticated, service_role;
