-- ============================================================
-- 03_suppliers.sql  (3 من 5)
-- 15 مورداً (شركات + أشخاص). يُنفَّذ من SQL Editor.
-- آمن للإعادة (يتخطى الموجود — bare ON CONFLICT).
-- ============================================================

begin;

do $seed$
declare
  v_biz uuid := 'a6528e8a-c0f0-4b48-9bd2-b48fc8472655';
  v_json jsonb;
begin
  if not exists (select 1 from public.businesses where id = v_biz) then
    raise exception 'النشاط % غير موجود في جدول businesses', v_biz;
  end if;

  for v_json in select * from jsonb_array_elements($json$[
    {"name": "شركة الشام للتوزيع", "phone": "0933123456", "address": "دمشق - شارع بغداد", "tax_number": "3001234567", "credit_limit": 5000000, "notes": "توريد المواد الغذائية والمنظفات - آجل 30 يوماً"},
    {"name": "مؤسسة الفرات للأغذية", "phone": "0944234567", "address": "دير الزور - شارع الحرية", "tax_number": "3102345678", "credit_limit": 3000000, "notes": "توريد المعلبات والحلويات - نقدي"},
    {"name": "شركة حلب للصناعات الغذائية", "phone": "0955345678", "address": "حلب - الشيخ نجار", "tax_number": "3203456789", "credit_limit": 8000000, "notes": "توريد مباشر من المصنع"},
    {"name": "مؤسسة النور للمنظفات", "phone": "0966456789", "address": "دمشق - الزبلطاني", "tax_number": "3304567890", "credit_limit": 2000000, "notes": "توريد المنظفات والمطهرات"},
    {"name": "شركة الينابيع للمشروبات", "phone": "0977567890", "address": "ريف دمشق - عدرا الصناعية", "tax_number": "3405678901", "credit_limit": 4000000, "notes": "توريد المياه والعصائر"},
    {"name": "شركة الأمل للتجارة العامة", "phone": "0933777888", "address": "دمشق - الحريقة", "tax_number": "3506789012", "credit_limit": 6000000, "notes": "استيراد وتوزيع عام"},
    {"name": "مؤسسة البركة للمواد الغذائية", "phone": "0944888999", "address": "حمص - سوق الهال", "tax_number": "3607890123", "credit_limit": 3500000, "notes": "توريد البقوليات والحبوب"},
    {"name": "شركة قاسيون للاستيراد", "phone": "0955999000", "address": "دمشق - الجسر الأبيض", "tax_number": "3708901234", "credit_limit": 9000000, "notes": "استيراد - دفع اعتمادات"},
    {"name": "أبو محمد خيري", "phone": "0933111222", "address": "دمشق - الميدان", "credit_limit": 500000, "notes": "موزع ألبان وأجبان - يومي"},
    {"name": "أحمد العيسى", "phone": "0944222333", "address": "دير الزور", "credit_limit": 800000, "notes": "موزع حلويات ومعلبات"},
    {"name": "محمود الحلبي", "phone": "0955333444", "address": "حلب", "credit_limit": 1200000, "notes": "موزع بهارات ومكسرات"},
    {"name": "سامر حداد", "phone": "0966444555", "address": "دمشق - جرمانا", "credit_limit": 400000, "notes": "موزع منظفات - أسبوعي"},
    {"name": "خالد المصري", "phone": "0977555666", "address": "حماة", "credit_limit": 600000, "notes": "موزع زيوت وسمنة"},
    {"name": "أبو عمر النابلسي", "phone": "0933666777", "address": "دمشق - باب مصلى", "credit_limit": 700000, "notes": "موزع مخللات وزيتون"},
    {"name": "فادي سمعان", "phone": "0944777888", "address": "دمشق - القصاع", "credit_limit": 450000, "notes": "موزع مشروبات - نقدي"}
  ]$json$)
  loop
    insert into public.contacts (business_id, type, name, phone, address, tax_number, credit_limit, notes)
    values (v_biz, 'supplier',
            v_json->>'name', v_json->>'phone', v_json->>'address',
            v_json->>'tax_number', (v_json->>'credit_limit')::numeric, v_json->>'notes')
    on conflict do nothing;
  end loop;

  raise notice 'الموردون: جاهزون (15)';
end $seed$;

commit;
