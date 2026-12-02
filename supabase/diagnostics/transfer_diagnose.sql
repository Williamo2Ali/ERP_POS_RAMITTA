-- ============================================================
-- تشخيص فواتير المناقلة — قراءة فقط (لا يغيّر أي بيانات)
-- الصق في Supabase SQL Editor ثم أرسل لي النتائج
-- ============================================================

-- 1) أي الدوال موجودة وبأعلامها الصحيحة؟
--    المتوقع بعد الإصلاح: create_draft_transfer / update_stock_transfer_draft
--                           post_stock_transfer / reverse_stock_transfer
select
  p.proname                                   as function_name,
  pg_get_function_arguments(p.oid)           as arguments
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'process_stock_transfer', 'post_stock_transfer', 'void_stock_transfer',
    'create_draft_transfer', 'update_stock_transfer_draft',
    'reverse_stock_transfer', 'delete_transfer_draft', 'can_delete_transfer',
    'next_document_number', 'create_manual_journal'
  )
order by 1;

-- 2) الأعمدة المطلوبة موجودة؟
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name in ('stock_transfers', 'stock_transfer_lines')
  and column_name in (
    'voucher_number', 'notes', 'void_reason', 'voided_at', 'voided_by',
    'reversal_of_id', 'reversed_at', 'reversed_by',
    'transport_amount', 'transport_expense_account_id', 'transport_credit_account_id',
    'transport_cost_center_id', 'transport_journal_id', 'reverses_journal_id'
  )
order by table_name, column_name;

-- 3) قيود الحالة على stock_transfers
--    المتوقع بعد الإصلاح: check (... status in ('draft','posted','void'))
select conname, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.stock_transfers'::regclass
  and contype = 'c'
order by conname;

-- 4) سياسات الحذف/التعديل على سندات المناقلة
select policyname, cmd, pg_get_expr(qual, polrelid) as using_expr
from pg_policies
where schemaname = 'public'
  and tablename in ('stock_transfers', 'stock_transfer_lines')
  and cmd in ('DELETE', 'UPDATE', 'INSERT')
order by tablename, cmd, policyname;

-- 5) سندات مرحّلة بلا سطور  ← فخ «الترحيل بلا نقل»
select
  st.voucher_number,
  st.status,
  st.date,
  (select count(*) from public.stock_transfer_lines l
    where l.stock_transfer_id = st.id) as lines_count
from public.stock_transfers st
where st.status = 'posted'
  and not exists (
    select 1 from public.stock_transfer_lines l where l.stock_transfer_id = st.id
  )
order by st.date desc;

-- 6) سندات مرحّلة بلا أي حركة مخزون (الحركة تُسجَّل بـ reference = رقم السند)
select
  st.voucher_number,
  st.status,
  st.date,
  count(it.id) as movements
from public.stock_transfers st
left join public.inventory_transactions it on it.reference = st.voucher_number
where st.status in ('posted', 'void')
group by st.id, st.voucher_number, st.status, st.date
having count(it.id) = 0
order by st.date desc;

-- 7) مسودات بلا سطور (تُرحَّل بنجاح دون نقل — يجب إصلاحها)
select
  st.voucher_number,
  st.status,
  st.date,
  (select count(*) from public.stock_transfer_lines l
    where l.stock_transfer_id = st.id) as lines_count
from public.stock_transfers st
where st.status = 'draft'
  and not exists (
    select 1 from public.stock_transfer_lines l where l.stock_transfer_id = st.id
  )
order by st.date desc;

-- 8) تسوية الأرصدة: inventory مقابل مجموع دفعات المخزون
--    أي صف هنا = مخزون تالف (لا يُصحَّح تلقائياً)
select
  w.name as warehouse,
  p.name as product,
  i.warehouse_id,
  i.product_id,
  i.quantity_on_hand                             as recorded_qty,
  coalesce(b.remaining, 0)                       as batches_qty,
  i.quantity_on_hand - coalesce(b.remaining, 0) as diff
from public.inventory i
join public.products  p on p.id = i.product_id
join public.warehouses w on w.id = i.warehouse_id
left join lateral (
  select sum(ib.remaining_quantity) as remaining
  from public.inventory_batches ib
  where ib.product_id = i.product_id
    and ib.warehouse_id = i.warehouse_id
) b on true
where i.quantity_on_hand <> coalesce(b.remaining, 0)
order by w.name, p.name;
