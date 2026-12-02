-- ============================================================
-- SeedSuppliers.sql
-- إضافة 10 موردين كاملين البيانات إلى جدول public.contacts
--
-- ملاحظات:
--   • السكربت ذوّي (idempotent): إعادة تشغيله آمنة — يُضاف فقط
--     الموردون غير الموجودين (بالاسم داخل نفس النشاط).
--   • يُشغَّل في Supabase SQL Editor (بصلاحية postgres لتجاوز RLS) أو psql.
--   • بعد الإدراج يُربط كل مورد بحسابه المحاسبي عبر ensure_contact_account
--     (تحت مجموعة 221 الموردون)؛ إن لم تكن شجرة الحسابات مُبذَّرة بعد
--     فسيُدرَج المورد دون ربط مع تنبيه (warning) بدل فشل السكربت.
-- ============================================================

begin;

do $seed$
declare
  ----------------------------------------------------------------
  -- 0) النشاط التجاري المستهدف (business_id):
  --    يُكتشف تلقائياً إن وُجد نشاط واحد فقط، أو يُحدد يدوياً هنا.
  ----------------------------------------------------------------
  v_biz       uuid := 'ac957a85-a757-4999-9f60-be63ae1ed637'; -- النشاط التجاري المستهدف
  v_biz_count int;
  v_inserted  int := 0;
  v_row       record;
  v_json      jsonb;
begin
  ----------------------------------------------------------------
  -- 1) حلّ النشاط التجاري
  ----------------------------------------------------------------
  if v_biz is null then
    select count(*) into v_biz_count from public.businesses;
    if v_biz_count = 1 then
      select id into v_biz from public.businesses limit 1;
    elsif v_biz_count = 0 then
      raise exception 'لا يوجد أي نشاط تجاري في القاعدة — أنشئ النشاط أولاً';
    else
      raise exception 'يوجد أكثر من نشاط تجاري (%) — حدّد business_id في أعلى السكربت', v_biz_count;
    end if;
  else
    if not exists (select 1 from public.businesses where id = v_biz) then
      raise exception 'النشاط المحدد % غير موجود في جدول businesses', v_biz;
    end if;
  end if;

  ----------------------------------------------------------------
  -- 2) الموردون 1-3
  ----------------------------------------------------------------
  for v_json in select * from jsonb_array_elements($json$[
    {
      "name": "شركة الشام للتوزيع العامة",
      "company": "الشام القابضة للتجارة والتوزيع",
      "phone": "0933123456",
      "email": "sales@sham-dist.com",
      "address": "دمشق - شارع بغداد - بناء 45، الطابق الثاني",
      "tax_number": "3001234567",
      "opening_balance": 250000,
      "credit_limit": 5000000,
      "notes": "مسؤول التواصل: أبو محمد خيري. شروط الدفع: آجل 30 يوماً. يورّد المواد الغذائية والمنظفات."
    },
    {
      "name": "مؤسسة الفرات للأغذية",
      "company": "مؤسسة الفرات التجارية",
      "phone": "0944234567",
      "email": "info@furat-foods.com",
      "address": "دير الزور - شارع الحرية - مقابل البنك المركزي",
      "tax_number": "3102345678",
      "opening_balance": 0,
      "credit_limit": 3000000,
      "notes": "مسؤول التواصل: أحمد العيسى. توريد السمسمية والحلويات والمعلبات. الدفع نقدي أو بضاعة مقابل بضاعة."
    },
    {
      "name": "شركة حلب للصناعات الغذائية",
      "company": "حلب للصناعات الغذائية المساهمة",
      "phone": "0955345678",
      "email": "orders@aleppo-food.com",
      "address": "حلب - المنطقة الصناعية الشيخ نجار - قطعة 12",
      "tax_number": "3203456789",
      "opening_balance": 120000,
      "credit_limit": 8000000,
      "notes": "مسؤول التواصل: م. سامر الحلبي. مصنع معسل ومربى وحلويات. هاتف المكتب: 021 4567890."
    }
  ]$json$) loop
    if not exists (
      select 1 from public.contacts c
       where c.business_id = v_biz and c.type = 'supplier' and c.name = v_json ->> 'name'
    ) then
      insert into public.contacts
        (business_id, type, name, company, phone, email, address,
         tax_number, opening_balance, credit_limit, notes, is_active)
      values
        (v_biz, 'supplier',
         v_json ->> 'name',
         nullif(v_json ->> 'company', ''),
         nullif(v_json ->> 'phone', ''),
         nullif(v_json ->> 'email', ''),
         nullif(v_json ->> 'address', ''),
         nullif(v_json ->> 'tax_number', ''),
         coalesce((v_json ->> 'opening_balance')::numeric, 0),
         coalesce((v_json ->> 'credit_limit')::numeric, 0),
         nullif(v_json ->> 'notes', ''),
         true);
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  ----------------------------------------------------------------
  -- 3) الموردون 4-7
  ----------------------------------------------------------------
  for v_json in select * from jsonb_array_elements($json$[
    {
      "name": "مؤسسة اللاذقية للتجهيزات المكتبية",
      "company": "اللاذقية للورق والمكتبيات",
      "phone": "0966456789",
      "email": "contact@latakia-office.com",
      "address": "اللاذقية - شارع بغدادي - عمارة الياسمين",
      "tax_number": "3304567890",
      "opening_balance": 0,
      "credit_limit": 1500000,
      "notes": "مسؤول التواصل: رياض القباني. توريد الأوراق والقرطاسية وأحبار الطابعات."
    },
    {
      "name": "شركة حمص الحديثة للتجارة",
      "company": "حمص الحديثة للاستيراد والتصدير",
      "phone": "0933567890",
      "email": "homs.modern@gmail.com",
      "address": "حمص - شارع الحديقة - برج الصفا",
      "tax_number": "3405678901",
      "opening_balance": 180000,
      "credit_limit": 4000000,
      "notes": "مسؤول التواصل: وليد العبدالله. توريد البهارات والأعشاب والتوابل بالجملة."
    },
    {
      "name": "مؤسسة طرطوس للورق والقرطاسية",
      "company": "مؤسسة الساحل للطباعة والنشر",
      "phone": "0998678901",
      "email": "tartous.paper@scs-net.org",
      "address": "طرطوس - شارع الأمير - حي الأمانة",
      "tax_number": "3506789012",
      "opening_balance": 0,
      "credit_limit": 1000000,
      "notes": "مسؤول التواصل: مازن مصطفى. توريد الورق المقوى والكرتون وأكياس التغليف."
    },
    {
      "name": "شركة الرقة للتبريد والتخزين",
      "company": "الرقة للسلسل الثلاجية",
      "phone": "0912789012",
      "email": "cold@raqqa-storage.com",
      "address": "الرقة - الطريق الدائري الشرقي - مجمع المخازن 7",
      "tax_number": "3607890123",
      "opening_balance": 300000,
      "credit_limit": 6000000,
      "notes": "مسؤول التواصل: عبدالرحمن الحليبي. توريد الألبان والأجبان المجمدة وبدائل اللحوم."
    }
  ]$json$) loop
    if not exists (
      select 1 from public.contacts c
       where c.business_id = v_biz and c.type = 'supplier' and c.name = v_json ->> 'name'
    ) then
      insert into public.contacts
        (business_id, type, name, company, phone, email, address,
         tax_number, opening_balance, credit_limit, notes, is_active)
      values
        (v_biz, 'supplier',
         v_json ->> 'name',
         nullif(v_json ->> 'company', ''),
         nullif(v_json ->> 'phone', ''),
         nullif(v_json ->> 'email', ''),
         nullif(v_json ->> 'address', ''),
         nullif(v_json ->> 'tax_number', ''),
         coalesce((v_json ->> 'opening_balance')::numeric, 0),
         coalesce((v_json ->> 'credit_limit')::numeric, 0),
         nullif(v_json ->> 'notes', ''),
         true);
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  ----------------------------------------------------------------
  -- 4) الموردون 8-10
  ----------------------------------------------------------------
  for v_json in select * from jsonb_array_elements($json$[
    {
      "name": "مؤسسة درعا الزراعية",
      "company": "درعا للإنتاج الزراعي",
      "phone": "0993890123",
      "email": "daraa.agri@yahoo.com",
      "address": "درعا - شارع الكيلو 7 - أمام سوق الخضار المركزي",
      "tax_number": "3708901234",
      "opening_balance": 0,
      "credit_limit": 2000000,
      "notes": "مسؤول التواصل: أبو ياسر الزعبي. توريد الخضار والفواكه الموسمية مباشرة من المزارع."
    },
    {
      "name": "شركة إدلب للألبان والأجبان",
      "company": "إدلب للحلويات والمنتجات المحلية",
      "phone": "0944901234",
      "email": "idlib.dairy@outlook.com",
      "address": "إدلب - شارع الجمهورية - بناء النور، الطابق الأرضي",
      "tax_number": "3809012345",
      "opening_balance": 75000,
      "credit_limit": 2500000,
      "notes": "مسؤول التواصل: طلال عيسى. توريد الحلبة والزبدة البلدية والأجبان المشكلة."
    },
    {
      "name": "شركة دمشق للإلكترونيات الحديثة",
      "company": "دمشق تك للإلكترونيات",
      "phone": "0955123489",
      "email": "support@damashtech.sy",
      "address": "دمشق - حي المزة - شارع النور - مبنى الأعمال 3",
      "tax_number": "3901234567",
      "opening_balance": 0,
      "credit_limit": 7000000,
      "notes": "مسؤول التواصل: م. فراس الخطيب. توريد أجهزة الكاشير وشاشات العرض وأطقم POS."
    }
  ]$json$) loop
    if not exists (
      select 1 from public.contacts c
       where c.business_id = v_biz and c.type = 'supplier' and c.name = v_json ->> 'name'
    ) then
      insert into public.contacts
        (business_id, type, name, company, phone, email, address,
         tax_number, opening_balance, credit_limit, notes, is_active)
      values
        (v_biz, 'supplier',
         v_json ->> 'name',
         nullif(v_json ->> 'company', ''),
         nullif(v_json ->> 'phone', ''),
         nullif(v_json ->> 'email', ''),
         nullif(v_json ->> 'address', ''),
         nullif(v_json ->> 'tax_number', ''),
         coalesce((v_json ->> 'opening_balance')::numeric, 0),
         coalesce((v_json ->> 'credit_limit')::numeric, 0),
         nullif(v_json ->> 'notes', ''),
         true);
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  ----------------------------------------------------------------
  -- 5) ربط الموردين بحساباتهم المحاسبية (تحت مجموعة 221 الموردون)
  --    الدالة آمنة لإعادة الاستدعاء؛ نلتقط الأخطاء بمجرد تنبيه
  --    كي لا يفشل السكربت كله إن لم تكن شجرة الحسابات مُبذَّرة.
  ----------------------------------------------------------------
  for v_row in
    select id, name from public.contacts
     where business_id = v_biz and type = 'supplier'
  loop
    begin
      perform public.ensure_contact_account(v_row.id);
    exception when others then
      raise warning 'تعذر ربط المورد "%" بحساب محاسبي: % (راجع بذر شجرة الحسابات)', v_row.name, sqlerrm;
    end;
  end loop;

  raise notice 'تم إدراج % مورد جديد للنشاط % (إجمالي الموردين: %)',
    v_inserted, v_biz,
    (select count(*) from public.contacts where business_id = v_biz and type = 'supplier');
end;
$seed$;

commit;