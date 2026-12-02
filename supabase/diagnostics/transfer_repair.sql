-- ============================================================
-- إصلاح بيانات المناقلة التالفة — يُشغَّل بعد تطبيق
-- 20260925000016_transfer_integrity_and_reverse.sql
--
-- ⚠️ راجع نتائج القسم (أ) أولاً قبل تنفيذ القسم (ب)
--    كل تعليمة في (ب) معطّلة (commented) وتُنفَّذ يدوياً بعد المراجعة
-- ============================================================

-- ============================================================
-- (أ) تقرير: ماذا يحتاج إصلاحاً؟  (قراءة فقط)
-- ============================================================

-- أ1) فواتير مرحّلة بلا سطور: حُرّلت بلا نقل (أثرها على المخزون = صفر)
select
  st.voucher_number,
  st.date,
  st.from_warehouse_id,
  st.to_warehouse_id,
  (select count(*) from public.inventory_transactions it
     where it.reference = st.voucher_number) as movements
from public.stock_transfers st
where st.status = 'posted'
  and not exists (
    select 1 from public.stock_transfer_lines l where l.stock_transfer_id = st.id
  )
order by st.date desc;

-- أ2) فواتير مرحّلة سطورها موجودة لكن بلا حركة مخزون
--     (يجب أن تكون فارغة — إن ظهرت فهناك خلل أعمق يستحق مراجعة يدوية)
select
  st.voucher_number,
  st.date,
  (select count(*) from public.stock_transfer_lines l
     where l.stock_transfer_id = st.id) as lines_count,
  (select count(*) from public.inventory_transactions it
     where it.reference = st.voucher_number) as movements
from public.stock_transfers st
where st.status = 'posted'
  and exists (select 1 from public.stock_transfer_lines l where l.stock_transfer_id = st.id)
  and not exists (select 1 from public.inventory_transactions it where it.reference = st.voucher_number)
order by st.date desc;

-- أ3) مسودات بلا سطور: ستُرحَّل فارغة (الخادم الجديد يرفضها، لكنها تحتاج تنظيفاً)
select st.voucher_number, st.date
from public.stock_transfers st
where st.status = 'draft'
  and not exists (select 1 from public.stock_transfer_lines l where l.stock_transfer_id = st.id)
order by st.date desc;

-- أ4) تسوية الأرصدة (تقرير فقط — لا يُصحَّح تلقائياً)
select
  w.name as warehouse,
  p.name as product,
  i.quantity_on_hand                             as recorded_qty,
  coalesce(b.remaining, 0)                       as batches_qty,
  i.quantity_on_hand - coalesce(b.remaining, 0) as diff
from public.inventory i
join public.products   p on p.id = i.product_id
join public.warehouses w on w.id = i.warehouse_id
left join lateral (
  select sum(ib.remaining_quantity) as remaining
  from public.inventory_batches ib
  where ib.product_id = i.product_id and ib.warehouse_id = i.warehouse_id
) b on true
where i.quantity_on_hand <> coalesce(b.remaining, 0)
order by w.name, p.name;

-- ============================================================
-- (ب) الإصلاح — نفّذ ما يلزم فقط بعد مراجعة (أ)
-- ملاحظة: لا نحذف أي فاتورة مرحّلة (سياسة التدقيق)
--         الفاتورة الفارغة التي «رُحّلت» لم تحرّك مخزوناً إطلاقاً،
--         لذلك تحويلها إلى «ملغي» بتوثيق تقني يحفظ السجل بلا أثر.
-- ============================================================

-- ب0) تأكيد أن حواجز الحماية مثبّتة (قراءة فقط)
-- select tgname, tgenabled
--   from pg_trigger
--  where tgrelid in ('public.stock_transfers'::regclass, 'public.stock_transfer_lines'::regclass)
--    and not tgisinternal
--  order by tgname;

-- ب1) تحويل الفواتير المرحّلة الفارغة إلى «ملغي» بتوثيق تقني
--     (نفّذه فقط إن كان أ1 قد أظهر صفوفاً)
--
--     ⚠️ مهم: التحديث هنا يمنعه trigger التجميد (لا يجوز تغيير حالة
--     فاتورة مرحّلة)، لذلك يجب رفع الراية الداخلية داخل نفس
--     المعاملة. DO block أدناه نفّذها في معاملة واحدة، وهي آمنة
--     لأنها لا تفتح المعاملة ولا تلمس أي صف غير فارغ.
--
-- do $$
-- begin
--   perform set_config('app.transfer_internal', '1', true);
--
--   update public.stock_transfers st
--      set status = 'void',
--          void_reason = 'تصحيح تقني: فاتورة مرحّلة بلا أصناف — لم تحرّك أي مخزون',
--          voided_at = now()
--    where st.status = 'posted'
--      and not exists (
--        select 1 from public.stock_transfer_lines l where l.stock_transfer_id = st.id
--      );
-- end $$;
--
--     (بديل إن رفض SQL Editor كتلة DO — نفّذها كنص واحد:
--      begin;
--        select set_config('app.transfer_internal', '1', true);
--        update ... ;
--      commit;
--     )

-- ب2) المسودات الفارغة: احذفها بعد أخذ نسخة من محتواها
--     (مسودات فقط — الحذف مسموح ومسجل)
--     أولاً: دوّن أرقامها لتوثيقها
-- select voucher_number, date from public.stock_transfers
--  where status = 'draft'
--    and not exists (select 1 from public.stock_transfer_lines l where l.stock_transfer_id = stock_transfers.id);
--
-- ثانياً: الحذف (يعمل على المسودات الفارغة فقط، وحاجز الحذف يسمح بالمسودات)
-- delete from public.stock_transfers st
--   where st.status = 'draft'
--     and not exists (select 1 from public.stock_transfer_lines l where l.stock_transfer_id = st.id);

-- ب3) فحص نهائي: يجب أن تُرجع أ1 و أ2 و أ3 صفاً صفراً
select
  (select count(*) from public.stock_transfers st
    where st.status = 'posted'
      and not exists (select 1 from public.stock_transfer_lines l
                       where l.stock_transfer_id = st.id))                    as posted_without_lines,
  (select count(*) from public.stock_transfers st
    where st.status = 'draft'
      and not exists (select 1 from public.stock_transfer_lines l
                       where l.stock_transfer_id = st.id))                    as empty_drafts,
  (select count(*) from public.stock_transfers st
    where st.status = 'posted'
      and st.reversed_at is not null
      and not exists (select 1 from public.stock_transfers r
                       where r.reversal_of_id = st.id))                        as marked_but_not_reversed;
