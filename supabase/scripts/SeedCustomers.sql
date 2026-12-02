-- ============================================================
-- SeedCustomers.sql
-- إضافة 20 زبوناً كاملين البيانات إلى جدول public.contacts
-- أول زبون: «زبون نقدي» — الزبون الافتراضي للمبيعات النقدية (نقدي).
--
-- ملاحظات:
--   • السكربت ذوّي (idempotent): إعادة تشغيله آمنة — يُضاف فقط
--     الزبائن غير الموجودين (بالاسم داخل نفس النشاط).
--   • يُشغَّل في Supabase SQL Editor (بصلاحية postgres لتجاوز RLS) أو psql.
--   • بعد الإدراج يُربط كل زبون بحسابه المحاسبي عبر ensure_contact_account
--     (تحت مجموعة 121 الزبائن)؛ إن لم تكن شجرة الحسابات مُبذَّرة بعد
--     فسيُدرَج الزبون دون ربط مع تنبيه (warning) بدل فشل السكربت.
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
  -- 2) الزبائن 1-6 (الأول: زبون نقدي — الافتراضي)
  ----------------------------------------------------------------
  for v_json in select * from jsonb_array_elements($json$[
    {
      "name": "زبون نقدي",
      "company": "",
      "phone": "",
      "email": "",
      "address": "",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 0,
      "notes": "الزبون الافتراضي للمبيعات النقدية — يُستخدم تلقائياً في فواتير POS عند البيع دون تحديد زبون."
    },
    {
      "name": "أحمد المحمد",
      "company": "",
      "phone": "0933112233",
      "email": "ahmad.almohammad@gmail.com",
      "address": "دمشق - حي الميدان - شارع النصر، بناء 12",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 500000,
      "notes": "زبون دائم - مكتبة قرطاسية. آجل أسبوع."
    },
    {
      "name": "فاطمة العلي",
      "company": "",
      "phone": "0944223344",
      "email": "fatima.ali@outlook.com",
      "address": "دمشق - المزة - شارع الربوة، عمارة 7",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 300000,
      "notes": "زبونة تجزئة - مطبخ منزلي صغير. الدفع نقدي غالباً."
    },
    {
      "name": "خالد الحسن",
      "company": "مطعم الشلة للوجبات السريعة",
      "phone": "0955334455",
      "email": "khaled.hasan@yahoo.com",
      "address": "ريف دمشق - جرمانا - شارع الجيش، بناء 33",
      "tax_number": "4101234567",
      "opening_balance": 150000,
      "credit_limit": 2000000,
      "notes": "عميل آجل (مطعم) - توريد شهري للخضار والمعلبات. أجله حتى 45 يوماً."
    },
    {
      "name": "مريم إبراهيم",
      "company": "",
      "phone": "0966445566",
      "email": "mariam.ibrahim@gmail.com",
      "address": "حلب - حي الشعار - شارع القوتلي، عمارة 21",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 200000,
      "notes": "زبونة نصف شهرية - مواد غذائية منزلية."
    },
    {
      "name": "عمر الخطيب",
      "company": "بقالة الأصدقاء",
      "phone": "0933556677",
      "email": "omar.khatib@hotmail.com",
      "address": "حمص - حي الوعر - شارع دمشق، دكان 4",
      "tax_number": "4202345678",
      "opening_balance": 50000,
      "credit_limit": 1000000,
      "notes": "بقالة تجزئة - طلبات أسبوعية ثابتة. آجل 15 يوماً."
    }
  ]$json$) loop
    if not exists (
      select 1 from public.contacts c
       where c.business_id = v_biz and c.type = 'customer' and c.name = v_json ->> 'name'
    ) then
      insert into public.contacts
        (business_id, type, name, company, phone, email, address,
         tax_number, opening_balance, credit_limit, notes, is_active)
      values
        (v_biz, 'customer',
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
  -- 3) الزبائن 7-13
  ----------------------------------------------------------------
  for v_json in select * from jsonb_array_elements($json$[
    {
      "name": "زينب السيد",
      "company": "",
      "phone": "0944667788",
      "email": "zainab.sayed@gmail.com",
      "address": "اللاذقية - حي الأمل - شارع بغدادي، عمارة 15",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 250000,
      "notes": "زبونة دائمة - حلويات ومعلبات. الدفع نقداً."
    },
    {
      "name": "يوسف عبدالله",
      "company": "كافتيريا الجامعة",
      "phone": "0955778899",
      "email": "yousef.abdullah@yahoo.com",
      "address": "دمشق - البرامكة - شارع الجامعة، بناء 9",
      "tax_number": "4303456789",
      "opening_balance": 200000,
      "credit_limit": 1500000,
      "notes": "عميل آجل (كافتيريا) - توريد أسبوعي للمواد الغذائية."
    },
    {
      "name": "نور الدين حمود",
      "company": "",
      "phone": "0966889900",
      "email": "nour.hamoud@outlook.com",
      "address": "ريف دمشق - دوما - سوق البلد، دكان 18",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 400000,
      "notes": "تاجر تجزئة - يلتقط بضاعته من المحل. آجل 10 أيام."
    },
    {
      "name": "سارة الأحمد",
      "company": "",
      "phone": "0933990011",
      "email": "sara.ahmad@gmail.com",
      "address": "حلب - حي السليمانية - شارع فورة، عمارة 44",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 300000,
      "notes": "زبونة - أدوات منزلية ومواد تنظيف."
    },
    {
      "name": "محمود الدياب",
      "company": "سوبرماركت الدياب",
      "phone": "0944001122",
      "email": "mahmoud.dyab@hotmail.com",
      "address": "حمص - حي الكرم - شارع حماة، بناء 27",
      "tax_number": "4404567890",
      "opening_balance": 350000,
      "credit_limit": 3000000,
      "notes": "سوبرماركت - أكبر عميل آجل. توريد أسبوعي، أجله 30 يوماً."
    },
    {
      "name": "ليلى القاسم",
      "company": "",
      "phone": "0955112233",
      "email": "layla.qassem@yahoo.com",
      "address": "اللاذقية - مشروع الإنشاء - شارع 7، عمارة 3",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 150000,
      "notes": "زبونة أسبوعية - خضار وفواكه."
    },
    {
      "name": "حسن الجابري",
      "company": "ورشة الجابري للصناعة",
      "phone": "0966223344",
      "email": "hassan.jabri@gmail.com",
      "address": "حلب - المنيصة الصناعية - شارع الصناعة، ورشة 5",
      "tax_number": "4505678901",
      "opening_balance": 100000,
      "credit_limit": 1000000,
      "notes": "عميل آجل (ورشة) - مواد غذائية للعمال بالجملة."
    }
  ]$json$) loop
    if not exists (
      select 1 from public.contacts c
       where c.business_id = v_biz and c.type = 'customer' and c.name = v_json ->> 'name'
    ) then
      insert into public.contacts
        (business_id, type, name, company, phone, email, address,
         tax_number, opening_balance, credit_limit, notes, is_active)
      values
        (v_biz, 'customer',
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
  -- 4) الزبائن 14-20
  ----------------------------------------------------------------
  for v_json in select * from jsonb_array_elements($json$[
    {
      "name": "رهف المهايني",
      "company": "",
      "phone": "0933778899",
      "email": "rahaf.muhaini@gmail.com",
      "address": "طرطوس - المشروع السادس - عمارة 11",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 200000,
      "notes": "زبونة - مواد حلويات وسمسمية."
    },
    {
      "name": "سمير الحلبي",
      "company": "محل الحلبي للحلويات",
      "phone": "0944889900",
      "email": "samir.halabi@yahoo.com",
      "address": "حلب - حي العزيزية - شارع مكة، دكان 2",
      "tax_number": "4606789012",
      "opening_balance": 80000,
      "credit_limit": 1200000,
      "notes": "محل حلويات - توريد نصف شهري. آجل 20 يوماً."
    },
    {
      "name": "هدى الشرع",
      "company": "",
      "phone": "0955990011",
      "email": "huda.sharaa@outlook.com",
      "address": "ريف دمشق - صحنايا - شارع الوفاء، عمارة 8",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 100000,
      "notes": "زبونة - مواد غذائية أساسية."
    },
    {
      "name": "فادي النابلسي",
      "company": "شركة النابلسي للمقاولات",
      "phone": "0966001122",
      "email": "fadi.nabulsi@gmail.com",
      "address": "دمشق - الركن الديني - شارع الرافدين، مبنى الأمل",
      "tax_number": "4707890123",
      "opening_balance": 250000,
      "credit_limit": 2500000,
      "notes": "عميل آجل (مقاولات) - مواد غذائية لأفراد الورديات."
    },
    {
      "name": "رنا حداد",
      "company": "",
      "phone": "0933114455",
      "email": "rana.haddad@yahoo.com",
      "address": "حمص - حي الظهور - شارع الأكاديمية، عمارة 19",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 250000,
      "notes": "زبونة - مواد مخبزية وحلويات."
    },
    {
      "name": "عصام بركات",
      "company": "كافتيريا البركات",
      "phone": "0944225566",
      "email": "essam.barakat@hotmail.com",
      "address": "اللاذقية - حي رمل الجبلة - شارع حلب، بناء 5",
      "tax_number": "4808901234",
      "opening_balance": 120000,
      "credit_limit": 800000,
      "notes": "عميل آجل (مطعم صغير) - توريد أسبوعي."
    },
    {
      "name": "جمانة صالح",
      "company": "",
      "phone": "0955336677",
      "email": "jumana.saleh@gmail.com",
      "address": "دمشق - الشعلان - شارع التضامن، عمارة 23",
      "tax_number": "",
      "opening_balance": 0,
      "credit_limit": 150000,
      "notes": "زبونة أسبوعية - منظفات ومواد منزلية."
    }
  ]$json$) loop
    if not exists (
      select 1 from public.contacts c
       where c.business_id = v_biz and c.type = 'customer' and c.name = v_json ->> 'name'
    ) then
      insert into public.contacts
        (business_id, type, name, company, phone, email, address,
         tax_number, opening_balance, credit_limit, notes, is_active)
      values
        (v_biz, 'customer',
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
  -- 5) ربط الزبائن بحساباتهم المحاسبية (تحت مجموعة 121 الزبائن)
  --    الدالة آمنة لإعادة الاستدعاء؛ نلتقط الأخطاء بمجرد تنبيه
  --    كي لا يفشل السكربت كله إن لم تكن شجرة الحسابات مُبذَّرة.
  ----------------------------------------------------------------
  for v_row in
    select id, name from public.contacts
     where business_id = v_biz and type = 'customer'
  loop
    begin
      perform public.ensure_contact_account(v_row.id);
    exception when others then
      raise warning 'تعذر ربط الزبون "%" بحساب محاسبي: % (راجع بذر شجرة الحسابات)', v_row.name, sqlerrm;
    end;
  end loop;

  raise notice 'تم إدراج % زبون جديد للنشاط % (إجمالي الزبائن: %)',
    v_inserted, v_biz,
    (select count(*) from public.contacts where business_id = v_biz and type = 'customer');
end;
$seed$;

commit;