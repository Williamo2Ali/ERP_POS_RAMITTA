-- ============================================================
-- 04_customers.sql  (4 من 5)
-- 25 زبوناً (نقدي + محلات + أفراد). يُنفَّذ من SQL Editor.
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
    {"name": "عميل نقدي", "notes": "مبيعات التجزئة النقدية"},
    {"name": "بقالية أبو أحمد", "phone": "0933111222", "address": "دمشق - الميدان", "credit_limit": 500000, "notes": "زبون جملة - سداد أسبوعي"},
    {"name": "سوبرماركت العائلة", "phone": "0944222333", "address": "حمص - الإنشاءات", "credit_limit": 1000000, "notes": "زبون جملة - سداد شهري"},
    {"name": "مطعم الديوان", "phone": "0955333444", "address": "دمشق - باب توما", "credit_limit": 750000, "notes": "توريد يومي للمواد الغذائية"},
    {"name": "كافيه روشن", "phone": "0966444555", "address": "دمشق - الشعلان", "credit_limit": 300000, "notes": "توريد المشروبات والحلويات"},
    {"name": "صيدلية الشفاء", "phone": "0977555666", "address": "دمشق - المزة", "credit_limit": 400000, "notes": "توريد العناية الشخصية"},
    {"name": "بقالية أم خالد", "phone": "0933222333", "address": "دمشق - الزاهرة", "credit_limit": 250000, "notes": "سداد أسبوعي"},
    {"name": "سوبرماركت التوفير", "phone": "0944333444", "address": "ريف دمشق - دوما", "credit_limit": 1500000, "notes": "زبون جملة كبير"},
    {"name": "مطعم البيت الدمشقي", "phone": "0955444555", "address": "دمشق - الشاغور", "credit_limit": 900000, "notes": "توريد يومي"},
    {"name": "كافيه الياسمين", "phone": "0966555666", "address": "دمشق - أبو رمانة", "credit_limit": 350000, "notes": "توريد القهوة والحلويات"},
    {"name": "بقالية الحارة", "phone": "0933333444", "address": "دمشق - كفرسوسة", "credit_limit": 200000, "notes": "نقدي غالباً"},
    {"name": "حلويات الشرق", "phone": "0944444555", "address": "حماة - السوق", "credit_limit": 800000, "notes": "توريد السمنة والمكسرات"},
    {"name": "أفران التنور", "phone": "0955555666", "address": "دمشق - برزة", "credit_limit": 600000, "notes": "توريد الطحين والسكر"},
    {"name": "مطعم مشاوي حلب", "phone": "0966666777", "address": "حلب - الفرقان", "credit_limit": 1100000, "notes": "توريد اللحوم والبهارات"},
    {"name": "سوبرماركت المدينة", "phone": "0977777888", "address": "اللاذقية - الزراعة", "credit_limit": 1300000, "notes": "زبون جملة"},
    {"name": "بقالية النور", "phone": "0933888999", "address": "دمشق - التضامن", "credit_limit": 180000, "notes": "سداد أسبوعي"},
    {"name": "كافيه ريف", "phone": "0944999000", "address": "بلودان", "credit_limit": 280000, "notes": "توريد صيفي مكثف"},
    {"name": "صيدلية الحياة", "phone": "0955000111", "address": "دمشق - جرمانا", "credit_limit": 320000, "notes": "توريد العناية والأطفال"},
    {"name": "بقالية أبو فادي", "phone": "0966111222", "address": "دمشق - الدويلعة", "credit_limit": 220000, "notes": "نقدي غالباً"},
    {"name": "مطعم فول وحمص", "phone": "0977222333", "address": "دمشق - الحميدية", "credit_limit": 500000, "notes": "توريد البقوليات والزيوت"},
    {"name": "سوبرماركت البركة", "phone": "0933444555", "address": "درعا", "credit_limit": 950000, "notes": "زبون جملة"},
    {"name": "كشك الجامعة", "phone": "0944555666", "address": "دمشق - البرامكة", "credit_limit": 150000, "notes": "مبيعات التجزئة للطلاب"},
    {"name": "بقالية الزهور", "phone": "0955666777", "address": "دمشق - المهاجرين", "credit_limit": 260000, "notes": "سداد أسبوعي"},
    {"name": "مطعم البستان", "phone": "0966777888", "address": "الزبداني", "credit_limit": 700000, "notes": "توريد موسمي"},
    {"name": "محل أبو كرم", "phone": "0977888999", "address": "دمشق - ساروجة", "credit_limit": 300000, "notes": "زبون قديم وثقة"}
  ]$json$)
  loop
    insert into public.contacts (business_id, type, name, phone, address, credit_limit, notes)
    values (v_biz, 'customer',
            v_json->>'name', v_json->>'phone', v_json->>'address',
            coalesce((v_json->>'credit_limit')::numeric, 0), v_json->>'notes')
    on conflict do nothing;
  end loop;

  raise notice 'الزبائن: جاهزون (25)';
end $seed$;

commit;
