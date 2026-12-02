-- ============================================================
-- list_stock_paged.sql
-- قائمة المخزون: ترقيم + فلترة + عدّ دقيق + إحصاءات إجمالية (طلب واحد)
-- الدافع: فلتر «منخفض/متوفر» يقارن عمودين (quantity_on_hand مع reorder_level)
--         وهو مستحيل عبر PostgREST — فلا بد من دالة SQL.
--         كما يزيل سقف الـ 500 الصامت في listStock القديمة.
-- إعادة التشغيل آمنة
-- ============================================================

create or replace function public.list_stock_paged(
  p_search       text default '',
  p_search_field text default 'name',   -- name | barcode | sku
  p_warehouse_id uuid default null,
  p_category_id  uuid default null,
  p_status       text default 'all',    -- all | available | low | out
  p_page         int  default 1,
  p_page_size    int  default 20
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz   uuid := public.get_my_business_id();
  v_term  text := trim(coalesce(p_search, ''));
  v_out   int := 0;
  v_low   int := 0;
  v_avail int := 0;
  v_total int := 0;
  v_rows  jsonb := '[]'::jsonb;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  -- 1) إحصاءات إجمالية مستقلة عن الفلاتر (لبطاقات الملخص الثلاث)
  --    منفصلة تماماً: out + low + available = إجمالي الأرصدة
  select
    count(*) filter (where i.quantity_on_hand <= 0),
    count(*) filter (where i.quantity_on_hand > 0 and i.reorder_level > 0 and i.quantity_on_hand <= i.reorder_level),
    count(*) filter (where i.quantity_on_hand > 0 and (i.reorder_level <= 0 or i.quantity_on_hand > i.reorder_level))
    into v_out, v_low, v_avail
    from public.inventory i
    where i.business_id = v_biz;

  -- 2) تجسيد المجموعة المصفّاة مرة واحدة (تُستخدم للعدّ والصفحة)
  create temp table tmp_stock on commit drop as
  select
    i.product_id, i.warehouse_id,
    i.quantity_on_hand, i.reserved_quantity, i.reorder_level, i.updated_at,
    p.name, p.name_latin, p.sku, p.barcode, p.category_id,
    u.id as unit_id, u.name as unit_name, u.abbreviation as unit_abbrev,
    w.name as warehouse_name
  from public.inventory i
  join public.products p on p.id = i.product_id and p.business_id = v_biz
  left join public.units u on u.id = p.unit_id and u.business_id = v_biz
  left join public.warehouses w on w.id = i.warehouse_id and w.business_id = v_biz
  where i.business_id = v_biz
    and (p_warehouse_id is null or i.warehouse_id = p_warehouse_id)
    and (p_category_id  is null or p.category_id = p_category_id)
    and (v_term = ''
         or (p_search_field = 'barcode' and p.barcode ilike '%'||v_term||'%')
         or (p_search_field = 'sku'     and p.sku     ilike '%'||v_term||'%')
         or (p_search_field = 'name'    and (p.name ilike '%'||v_term||'%' or p.name_latin ilike '%'||v_term||'%')))
    and (p_status = 'all'
         or (p_status = 'out'       and i.quantity_on_hand <= 0)
         or (p_status = 'low'       and i.quantity_on_hand > 0 and i.reorder_level > 0 and i.quantity_on_hand <= i.reorder_level)
         or (p_status = 'available' and i.quantity_on_hand > 0 and (i.reorder_level <= 0 or i.quantity_on_hand > i.reorder_level)));

  -- 3) العدّ الكامل للمجموعة المصفّاة (بلا سقف)
  select count(*) into v_total from tmp_stock;

  -- 4) صفوف الصفحة فقط (ترتيب مثبّت)
  select coalesce(jsonb_agg(jsonb_build_object(
      'product_id', t.product_id,
      'warehouse_id', t.warehouse_id,
      'quantity_on_hand', t.quantity_on_hand,
      'reserved_quantity', t.reserved_quantity,
      'reorder_level', t.reorder_level,
      'updated_at', t.updated_at,
      'warehouse', jsonb_build_object('id', t.warehouse_id, 'name', t.warehouse_name),
      'product', jsonb_build_object(
        'id', t.product_id, 'name', t.name, 'name_latin', t.name_latin,
        'sku', t.sku, 'barcode', t.barcode, 'category_id', t.category_id,
        'unit', case when t.unit_id is null then null
                     else jsonb_build_object('id', t.unit_id, 'name', t.unit_name, 'abbreviation', t.unit_abbrev) end))
      order by t.updated_at desc, t.product_id), '[]'::jsonb)
    into v_rows
    from (select * from tmp_stock
          order by updated_at desc, product_id
          offset (p_page - 1) * p_page_size limit p_page_size) t;

  return jsonb_build_object(
    'rows', v_rows,
    'total', v_total,
    'stats', jsonb_build_object('out', v_out, 'low', v_low, 'available', v_avail)
  );
end;
$$;

grant execute on function public.list_stock_paged(text, text, uuid, uuid, text, int, int)
  to authenticated, service_role;
