-- ============================================================
-- إصلاح عاجل — عوائق الترحيل (ساخن، يُلصق مرة واحدة)
-- ------------------------------------------------------------
-- (1) read_transport كانت تعتمد معاملات OUT، وOUT لا تدخل في مطابقة اسم
-- الدالة، فاستدعاؤها بتمريرها كوسائط إضافية يفشل بالخطأ:
--   function public.read_transport(uuid, jsonb, numeric, uuid, uuid, uuid) does not exist
-- الحل: أعيدت كـ jsonb بلا OUT، مع إعادة إنشاء الدوال المستدعاة.
-- (2) safeupdate مفعّل على القاعدة: أي DELETE بلا WHERE داخل الدوال
-- يفشل بالخطأ 21000 (delete from t_transfer_mv ← where true).
-- وهذا سبب بقاء TRF-000005 مسودة بعد ظهور الخطأ: الإنشاء نجح والترحيل مات.
--
-- هذا الملف مُستخرج حرفياً من 20260925000016 (نسخته الصحيحة)،
-- فالمشروع كله متسق. الملف الأصلي مُصحَّح أيضاً — لا حاجة لإعادة لصقه.
-- ============================================================

-- 1) إسقاط النسختين القديمة (الإسقاط ضروري: تغيير نوع الإرجاع
--    لا يُسمح به في CREATE OR REPLACE)
drop function if exists public.read_transport(uuid, jsonb);
drop function if exists public.read_transport(jsonb, numeric, uuid, uuid, uuid);

-- 2) الدالة المصححة (بلا معاملات OUT)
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


-- 3) إعادة إنشاء الدوال المستدعاة بالاستدعاء الجديد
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


-- 4) إصلاح safeupdate في محرك الحركة (بدونها يفشل الترحيل بالخطأ 21000
--    وتُترك الفاتورة مسودة — وهذا بالضبط ما حدث مع TRF-000005)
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


-- 5) العكسية مسودة للمراجعة + بلا قيد عكسي (البصمة تغيّرت: إسقاط القديمة أولاً)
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


-- 6) وسم الأصل صار عند ترحيل العكسية (post يختم reversed_at)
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


-- 7) فحص: يجب أن تُرجع الدالة 2 وسائط إدخال ونوع إرجاع jsonb
select p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_function_result(p.oid)                    as returns
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('read_transport', 'create_draft_transfer',
                     'update_stock_transfer_draft', 'apply_stock_transfer_movement',
                     'reverse_stock_transfer', 'post_stock_transfer')
 order by p.proname;

-- 8) فحص: لا يجوز أن يبقى أي DELETE بلا WHERE داخل دوال المناقلة
select p.proname as still_broken
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('apply_stock_transfer_movement', 'post_stock_transfer',
                     'reverse_stock_transfer', 'update_stock_transfer_draft')
   and pg_get_functiondef(p.oid) ~* 'delete\s+from\s+\w+\s*;'
 order by 1;
