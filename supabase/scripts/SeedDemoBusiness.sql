-- ============================================================
-- SeedDemoBusiness.sql
-- تعبئة نشاط تجريبي ببيانات وهمية: مراكز كلفة + تصنيفات +
-- موردون + زبائن + منتجات (بأسعار ووحدات ومخزون افتتاحي).
--
-- النشاط المستهدف ثابت أعلى السكربت (v_biz).
-- يُشغَّل من Supabase SQL Editor (بصلاحية postgres لتجاوز RLS).
-- آمن للإعادة (idempotent): يتخطى الموجود (بالكود/الاسم/SKU).
-- ============================================================

begin;

do $seed$
declare
  v_biz uuid := 'a6528e8a-c0f0-4b48-9bd2-b48fc8472655';
  v_unit uuid;
  v_price_level uuid;
  v_wh uuid;
  v_cat_food uuid;
  v_cat_clean uuid;
  v_cat_drink uuid;
  v_row record;
  v_json jsonb;
  v_p uuid;
begin
  -----------------------------------------------------------------
  -- 0) تحقق النشاط
  -----------------------------------------------------------------
  if not exists (select 1 from public.businesses where id = v_biz) then
    raise exception 'النشاط % غير موجود في جدول businesses', v_biz;
  end if;

  -----------------------------------------------------------------
  -- 1) مراكز الكلفة (شجرة بالأكواد)
  -----------------------------------------------------------------
  insert into public.cost_centers (business_id, code, name, description, is_group)
  select v_biz, x.code, x.name, x.descr, x.is_group
  from (values
    ('1',  'الإدارة العامة', 'المركز الرئيسي', true),
    ('11', 'المبيعات', 'مبيعات الفروع ونقاط البيع', false),
    ('12', 'المشتريات والمخازن', 'المشتريات والتخزين', false),
    ('13', 'التسويق', 'الحملات والعروض', false)
  ) as x(code, name, descr, is_group)
  where not exists (
    select 1 from public.cost_centers c
     where c.business_id = v_biz and c.code = x.code
  );
  raise notice 'مراكز الكلفة: جاهزة';

  -----------------------------------------------------------------
  -- 2) التصنيفات
  -----------------------------------------------------------------
  for v_row in select * from (values ('مواد غذائية'), ('منظفات'), ('مشروبات')) as t(name)
  loop
    insert into public.categories (business_id, name)
    values (v_biz, v_row.name)
    on conflict do nothing;
  end loop;

  select id into v_cat_food  from public.categories where business_id = v_biz and lower(name) = lower('مواد غذائية') limit 1;
  select id into v_cat_clean from public.categories where business_id = v_biz and lower(name) = lower('منظفات') limit 1;
  select id into v_cat_drink from public.categories where business_id = v_biz and lower(name) = lower('مشروبات') limit 1;
  raise notice 'التصنيفات: جاهزة';

  -----------------------------------------------------------------
  -- 3) وحدة القياس ومستوى السعر الافتراضي
  -----------------------------------------------------------------
  select id into v_unit from public.units
   where business_id = v_biz and lower(name) = 'قطعة' limit 1;
  if v_unit is null then
    insert into public.units (business_id, name, abbreviation, precision)
    values (v_biz, 'قطعة', 'قطعة', 0)
    returning id into v_unit;
  end if;

  select id into v_price_level from public.price_levels
   where business_id = v_biz and is_default limit 1;
  if v_price_level is null then
    insert into public.price_levels (business_id, name, is_default, factor)
    values (v_biz, 'سعر البيع', true, 1)
    returning id into v_price_level;
  end if;

  -----------------------------------------------------------------
  -- 4) المستودع الرئيسي (للمخزون الافتتاحي — يُتخطى المخزون إن لم يوجد)
  -----------------------------------------------------------------
  select id into v_wh from public.warehouses
   where business_id = v_biz and is_main
   order by created_at limit 1;
  if v_wh is null then
    select id into v_wh from public.warehouses
     where business_id = v_biz
     order by created_at limit 1;
  end if;

  -----------------------------------------------------------------
  -- 5) الموردون
  -----------------------------------------------------------------
  for v_json in select * from jsonb_array_elements($json$[
    {"name": "شركة الشام للتوزيع", "phone": "0933123456", "address": "دمشق - شارع بغداد", "tax_number": "3001234567", "credit_limit": 5000000, "notes": "توريد المواد الغذائية والمنظفات - آجل 30 يوماً"},
    {"name": "مؤسسة الفرات للأغذية", "phone": "0944234567", "address": "دير الزور - شارع الحرية", "tax_number": "3102345678", "credit_limit": 3000000, "notes": "توريد المعلبات والحلويات - نقدي"},
    {"name": "شركة حلب للصناعات الغذائية", "phone": "0955345678", "address": "حلب - الشيخ نجار", "tax_number": "3203456789", "credit_limit": 8000000, "notes": "توريد مباشر من المصنع"},
    {"name": "مؤسسة النور للمنظفات", "phone": "0966456789", "address": "دمشق - الزبلطاني", "tax_number": "3304567890", "credit_limit": 2000000, "notes": "توريد المنظفات والمطهرات"},
    {"name": "شركة الينابيع للمشروبات", "phone": "0977567890", "address": "ريف دمشق - عدرا الصناعية", "tax_number": "3405678901", "credit_limit": 4000000, "notes": "توريد المياه والعصائر"}
  ]$json$)
  loop
    insert into public.contacts (business_id, type, name, phone, address, tax_number, credit_limit, notes)
    values (v_biz, 'supplier',
            v_json->>'name', v_json->>'phone', v_json->>'address',
            v_json->>'tax_number', (v_json->>'credit_limit')::numeric, v_json->>'notes')
    on conflict do nothing;
  end loop;
  raise notice 'الموردون: جاهزون';

  -----------------------------------------------------------------
  -- 6) الزبائن
  -----------------------------------------------------------------
  for v_json in select * from jsonb_array_elements($json$[
    {"name": "عميل نقدي", "phone": null, "address": null, "notes": "مبيعات التجزئة النقدية"},
    {"name": "بقالية أبو أحمد", "phone": "0933111222", "address": "دمشق - الميدان", "credit_limit": 500000, "notes": "زبون جملة - سداد أسبوعي"},
    {"name": "سوبرماركت العائلة", "phone": "0944222333", "address": "حمص - الإنشاءات", "credit_limit": 1000000, "notes": "زبون جملة - سداد شهري"},
    {"name": "مطعم الديوان", "phone": "0955333444", "address": "دمشق - باب توما", "credit_limit": 750000, "notes": "توريد يومي للمواد الغذائية"},
    {"name": "كافيه روشن", "phone": "0966444555", "address": "دمشق - الشعلان", "credit_limit": 300000, "notes": "توريد المشروبات والحلويات"}
  ]$json$)
  loop
    insert into public.contacts (business_id, type, name, phone, address, credit_limit, notes)
    values (v_biz, 'customer',
            v_json->>'name', v_json->>'phone', v_json->>'address',
            coalesce((v_json->>'credit_limit')::numeric, 0), v_json->>'notes')
    on conflict do nothing;
  end loop;
  raise notice 'الزبائن: جاهزون';

  -----------------------------------------------------------------
  -- 7) المنتجات + الوحدة الأساسية + سعر البيع + مخزون افتتاحي
  --    (name, sku, barcode, cat, cost, price, qty)
  -----------------------------------------------------------------
  for v_row in select * from (values
    ('رز مصري 5 كغ',        'RICE-EG-5',  '6250100000017', 'food',  42000,  48000,  25),
    ('سكر 5 كغ',            'SUGAR-5',    '6250100000024', 'food',  38000,  43000,  30),
    ('زيت دوار الشمس 1.5ل', 'OIL-SUN-15', '6250100000031', 'food',  22000,  25500,  40),
    ('معكرونة 500غ',        'PASTA-500',  '6250100000048', 'food',   6500,   8000,  60),
    ('شاي 250غ',            'TEA-250',    '6250100000055', 'food',  18000,  21500,  35),
    ('سائل جلي 1ل',         'DISH-1L',    '6250100000062', 'clean',  9500,  12000,  50),
    ('مسحوق غسيل 2كغ',      'WASH-2K',    '6250100000079', 'clean', 27000,  31000,  20),
    ('مطهر أرضيات 1ل',      'DISINF-1L',  '6250100000086', 'clean', 11000,  14000,  45),
    ('مياه معدنية 500مل',   'WTR-500',    '6250100000093', 'drink',   1200,   1500, 200),
    ('عصير برتقال 1ل',      'JUC-OR-1',   '6250100000109', 'drink',   8500,  10500,  70),
    ('كولا 330مل',          'COLA-330',   '6250100000116', 'drink',   3000,   4000, 150),
    ('قهوة 250غ',           'COF-250',    '6250100000123', 'drink',  32000,  38000,  15)
  ) as t(name, sku, barcode, cat, cost, price, qty)
  loop
    -- المنتج (يتخطى الموجود بنفس SKU)
    select id into v_p from public.products
     where business_id = v_biz and sku = v_row.sku limit 1;
    if v_p is null then
      insert into public.products
        (business_id, name, sku, barcode, category_id, unit_id, cost_price, track_inventory, reorder_level)
      values
        (v_biz, v_row.name, v_row.sku, v_row.barcode,
         case v_row.cat when 'food' then v_cat_food when 'clean' then v_cat_clean else v_cat_drink end,
         v_unit, v_row.cost, true, 5)
      returning id into v_p;

      -- الوحدة الأساسية
      insert into public.product_units (business_id, product_id, unit_id, is_base, factor)
      values (v_biz, v_p, v_unit, true, 1)
      on conflict do nothing;

      -- سعر البيع الافتراضي
      insert into public.product_prices (business_id, product_id, unit_id, price_level_id, price)
      values (v_biz, v_p, v_unit, v_price_level, v_row.price)
      on conflict do nothing;

      -- مخزون افتتاحي (إن وُجد مستودع ولم يُخزَّن من قبل)
      if v_wh is not null
         and not exists (select 1 from public.inventory
                          where business_id = v_biz and product_id = v_p and warehouse_id = v_wh) then
        insert into public.inventory_batches
          (business_id, product_id, warehouse_id, quantity, remaining_quantity, unit_cost, source_type)
        values
          (v_biz, v_p, v_wh, v_row.qty, v_row.qty, v_row.cost, 'opening'::public.inventory_tx_type);

        insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
        values (v_biz, v_p, v_wh, v_row.qty);
      end if;
    end if;
  end loop;
  raise notice 'المنتجات والمخزون: جاهزة';

  raise notice 'اكتملت تعبئة النشاط % بنجاح.', v_biz;
end $seed$;

commit;
