-- ============================================================
-- country_account_charts.sql
-- شجرة الحسابات حسب الدليل المحاسبي المبسط للدولة
--   • سوريا (افتراضي)  — plans/Accounts_Tree/SryianSimpleGuid.txt
--   • السعودية          — plans/Accounts_Tree/SaudiSimpleGuid.txt
--   • العراق            — plans/Accounts_Tree/Irag.txt
--   • لبنان             — plans/Accounts_Tree/LEBANON.TXT
--
-- ما تقدمه هذه الهجرة:
--   1) seed_full_chart(p_business_id, p_chart) تُبذر الشجرة حسب الدليل
--      المختار (الافتراضي: سوريا) من بيانات JSON مدمجة.
--   2) register_business يقبل p_chart ويمرره للبذر، ويضبط حسابات
--      القيد التلقائي حسب رموز الدليل نفسه.
--   3) حسابات دعم المحرك (128 حسابات الزبائن، 53/533 هدايا العملاء)
--      تُضاف لجميع الدلائل حفاظاً على توافق process_sale.
--
-- ملاحظة: تُطبَّق يدوياً في Supabase SQL Editor. لا يُعاد تشغيلها.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1) بذر الشجرة الكاملة حسب الدليل المختار
-- ------------------------------------------------------------
create or replace function public.seed_full_chart(p_business_id uuid, p_chart text default 'syria')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chart text := coalesce(lower(p_chart), 'syria');
  v_data  jsonb;
  v_row   jsonb;
begin
  if v_chart not in ('syria', 'saudi', 'iraq', 'lebanon') then
    raise exception 'دليل محاسبي غير معروف: %', p_chart;
  end if;

  v_data := case v_chart
    -- ------------------------------------------------------------------
    when 'syria' then '{
      "level2": [
        ["11", "1", "الأصول الثابتة", "asset", true],
        ["12", "1", "الأصول المتداولة", "asset", true],
        ["21", "2", "الالتزامات طويلة الأجل", "liability", true],
        ["22", "2", "الالتزامات قصيرة الأجل", "liability", true],
        ["31", "3", "رأس المال", "equity", true],
        ["32", "3", "الأرباح والخسائر", "equity", true],
        ["41", "4", "المبيعات والإيرادات", "income", true],
        ["51", "5", "المشتريات والتكاليف", "expense", true],
        ["52", "5", "المصروفات الإدارية والتشغيلية", "expense", true],
        ["53", "5", "مصروفات البيع والتوزيع", "expense", true]
      ],
      "level3": [
        ["111", "11", "الأراضي", "asset", false, false, false],
        ["112", "11", "المباني", "asset", false, false, false],
        ["113", "11", "الآلات والمعدات", "asset", false, false, false],
        ["114", "11", "وسائل النقل", "asset", false, false, false],
        ["115", "11", "الأثاث والمكتبيات", "asset", false, false, false],
        ["121", "12", "الزبائن (العملاء)", "asset", true, false, false],
        ["122", "12", "الصندوق", "asset", false, true, false],
        ["123", "12", "البنوك", "asset", false, false, true],
        ["124", "12", "المستودع (المخزون)", "asset", false, false, false],
        ["125", "12", "المدينون", "asset", false, false, false],
        ["211", "21", "القروض", "liability", false, false, false],
        ["221", "22", "الموردون", "liability", true, false, false],
        ["222", "22", "المصروفات المستحقة", "liability", false, false, false],
        ["223", "22", "الدائنون", "liability", false, false, false],
        ["311", "31", "رأس المال", "equity", false, false, false],
        ["312", "31", "المسحوبات الشخصية", "equity", false, false, false],
        ["321", "32", "الأرباح المبقاة", "equity", false, false, false],
        ["322", "32", "أرباح وخسائر العام", "equity", false, false, false],
        ["411", "41", "إيرادات المبيعات", "income", false, false, false],
        ["412", "41", "مردودات المبيعات", "income", false, false, false],
        ["413", "41", "الحسم الممنوح", "income", false, false, false],
        ["511", "51", "المشتريات", "expense", false, false, false],
        ["512", "51", "مردودات المشتريات", "expense", false, false, false],
        ["514", "51", "الحسم المكتسب", "expense", false, false, false],
        ["521", "52", "الرواتب والأجور", "expense", false, false, false],
        ["522", "52", "الإيجار", "expense", false, false, false],
        ["523", "52", "الماء والكهرباء", "expense", false, false, false],
        ["524", "52", "القرطاسية والصيانة", "expense", false, false, false]
      ]
    }'::jsonb
    -- ------------------------------------------------------------------
    when 'saudi' then '{
      "level2": [
        ["11", "1", "الأصول غير المتداولة (الثابتة)", "asset", true],
        ["12", "1", "الأصول المتداولة", "asset", true],
        ["21", "2", "الالتزامات غير المتداولة (طويلة الأجل)", "liability", true],
        ["22", "2", "الالتزامات المتداولة (قصير الأجل)", "liability", true],
        ["31", "3", "رأس المال والاحتياطيات", "equity", true],
        ["32", "3", "الأرباح والخسائر", "equity", true],
        ["41", "4", "إيرادات النشاط الرئيسي", "income", true],
        ["42", "4", "الإيرادات الأخرى", "income", true],
        ["51", "5", "تكلفة المبيعات / التكاليف المباشرة", "expense", true],
        ["52", "5", "المصروفات التشغيلية والعمومية والإدارية", "expense", true],
        ["53", "5", "مصروفات البيع والتوزيع", "expense", true]
      ],
      "level3": [
        ["111", "11", "الأراضي", "asset", false, false, false],
        ["112", "11", "المباني والإنشاءات", "asset", false, false, false],
        ["113", "11", "الآلات والمعدات", "asset", false, false, false],
        ["114", "11", "وسائل النقل والانتقال", "asset", false, false, false],
        ["115", "11", "الأثاث والمكتبيات والأجهزة", "asset", false, false, false],
        ["116", "11", "المشاريع تحت التنفيذ", "asset", false, false, false],
        ["121", "12", "العملاء (الذمم المدينة)", "asset", true, false, false],
        ["122", "12", "النقدية وما في حكمها (الصناديق والبنوك)", "asset", false, true, false],
        ["123", "12", "المخزون السلعي", "asset", false, false, false],
        ["124", "12", "المدينون الآخرون والأرصدة المدينة الأخرى", "asset", false, false, false],
        ["125", "12", "المصروفات المدفوعة مقدماً", "asset", false, false, false],
        ["211", "21", "القروض طويلة الأجل", "liability", false, false, false],
        ["212", "21", "مخصص مكافأة نهاية الخدمة للعاملين", "liability", false, false, false],
        ["221", "22", "الموردون (الذمم الدائنة)", "liability", true, false, false],
        ["222", "22", "الدائنون الآخرون والأرصدة الدائنة الأخرى", "liability", false, false, false],
        ["223", "22", "المصروفات المستحقة الدفع", "liability", false, false, false],
        ["224", "22", "ضريبة القيمة المضافة المستحقة", "liability", false, false, false],
        ["225", "22", "الزكاة الشرعية / ضريبة الدخل المستحقة", "liability", false, false, false],
        ["226", "22", "الإيرادات المقبوضة مقدماً", "liability", false, false, false],
        ["311", "31", "رأس المال", "equity", false, false, false],
        ["312", "31", "الاحتياطي النظامي", "equity", false, false, false],
        ["313", "31", "الاحتياطي الاختياري", "equity", false, false, false],
        ["314", "31", "المسحوبات الشخصية", "equity", false, false, false],
        ["321", "32", "الأرباح المبقاة", "equity", false, false, false],
        ["322", "32", "أرباح / خسائر الفترة الحالية", "equity", false, false, false],
        ["411", "41", "إيرادات المبيعات / تقديم الخدمات", "income", false, false, false],
        ["412", "41", "مردودات ومسموحات المبيعات", "income", false, false, false],
        ["413", "41", "الحسم الممنوح", "income", false, false, false],
        ["421", "42", "الإيرادات المتنوعة والأرباح الرأسمالية", "income", false, false, false],
        ["422", "42", "فوائد وإيرادات بنكية دائنة", "income", false, false, false],
        ["511", "51", "تكلفة البضاعة المباعة", "expense", false, false, false],
        ["512", "51", "المشتريات", "expense", false, false, false],
        ["513", "51", "مردودات ومسموحات المشتريات", "expense", false, false, false],
        ["514", "51", "الحسم المكتسب", "expense", false, false, false],
        ["515", "51", "مصاريف الشحن والتوريد المباشرة", "expense", false, false, false],
        ["521", "52", "الرواتب والأجور والمزايا الوظيفية", "expense", false, false, false],
        ["522", "52", "مصروف الإيجار", "expense", false, false, false],
        ["523", "52", "مصروف الخدمات العامة", "expense", false, false, false],
        ["524", "52", "مصروف الدعاية والإعلان", "expense", false, false, false],
        ["525", "52", "مصروف الصيانة والقرطاسية", "expense", false, false, false],
        ["526", "52", "الأتعاب المهنية والاستشارات", "expense", false, false, false],
        ["527", "52", "مصروف الإهلاك والاستهلاك للأصول الثابتة", "expense", false, false, false],
        ["528", "52", "الغرامات والرسوم الحكومية", "expense", false, false, false]
      ]
    }'::jsonb
    -- ------------------------------------------------------------------
    when 'iraq' then '{
      "level2": [
        ["11", "1", "الأصول غير المتداولة (الثابتة)", "asset", true],
        ["12", "1", "الأصول المتداولة", "asset", true],
        ["21", "2", "الالتزامات غير المتداولة (طويلة الأجل)", "liability", true],
        ["22", "2", "الالتزامات المتداولة (قصير الأجل)", "liability", true],
        ["31", "3", "رأس المال والاحتياطيات", "equity", true],
        ["32", "3", "نتائج الأعمال", "equity", true],
        ["41", "4", "إيرادات النشاط الجاري (المبيعات)", "income", true],
        ["42", "4", "الإيرادات الأخرى", "income", true],
        ["51", "5", "تكلفة المبيعات والمشتريات", "expense", true],
        ["52", "5", "المصروفات التشغيلية والإدارية والعمومية", "expense", true],
        ["53", "5", "مصروفات البيع والتوزيع", "expense", true]
      ],
      "level3": [
        ["111", "11", "الأراضي", "asset", false, false, false],
        ["112", "11", "المباني والإنشاءات", "asset", false, false, false],
        ["113", "11", "الآلات والمعدات", "asset", false, false, false],
        ["114", "11", "وسائل النقل والانتقال", "asset", false, false, false],
        ["115", "11", "الأثاث والمكتبيات والأجهزة", "asset", false, false, false],
        ["121", "12", "الزبائن (المدينون / الذمم المدينة)", "asset", true, false, false],
        ["122", "12", "النقدية في الصندوق (الصناديق)", "asset", false, true, false],
        ["123", "12", "البنوك (المصارف)", "asset", false, false, true],
        ["124", "12", "المخزون السلعي (البضاعة آخر المدة)", "asset", false, false, false],
        ["125", "12", "المدينون الآخرون والسلف والعهد", "asset", false, false, false],
        ["211", "21", "القروض طويلة الأجل (المصرفية)", "liability", false, false, false],
        ["221", "22", "الموردون (الدائنون / الذمم الدائنة)", "liability", true, false, false],
        ["222", "22", "الدائنون الآخرون", "liability", false, false, false],
        ["223", "22", "المصروفات المستحقة الدفع", "liability", false, false, false],
        ["224", "22", "الضرائب المستحقة (الهيئة العامة للضرائب)", "liability", false, false, false],
        ["311", "31", "رأس المال (الأساسي للمنشأة أو الشركة)", "equity", false, false, false],
        ["312", "31", "المسحوبات الشخصية (للشركات الفردية)", "equity", false, false, false],
        ["313", "31", "الاحتياطي القانوني والاحتياطيات الأخرى", "equity", false, false, false],
        ["321", "32", "الأرباح المحتجزة (المبقاة)", "equity", false, false, false],
        ["322", "32", "أرباح / خسائر السنة المالية الحالية", "equity", false, false, false],
        ["411", "41", "إيرادات المبيعات البضائع العامة", "income", false, false, false],
        ["412", "41", "مردودات ومسموحات المبيعات (حساب عكسي)", "income", false, false, false],
        ["413", "41", "الحسم الممنوح (حسم الإصدار أو التعجيل بالسداد)", "income", false, false, false],
        ["421", "42", "إيرادات متنوعة وأرباح رأسمالية", "income", false, false, false],
        ["511", "51", "مشتريات البضائع", "expense", false, false, false],
        ["512", "51", "مردودات ومسموحات المشتريات", "expense", false, false, false],
        ["513", "51", "مصاريف الشراء والنقل المباشرة", "expense", false, false, false],
        ["514", "51", "الحسم المكتسب", "expense", false, false, false],
        ["521", "52", "الرواتب والأجور والمخصصات", "expense", false, false, false],
        ["522", "52", "مصروف الإيجار", "expense", false, false, false],
        ["523", "52", "مصروف الخدمات (الكهرباء، الماء، الاتصالات)", "expense", false, false, false],
        ["524", "52", "مصروف الدعاية والإعلان", "expense", false, false, false],
        ["525", "52", "المصاريف القانونية والمهنية", "expense", false, false, false],
        ["526", "52", "مصروف الإهلاك للأصول الثابتة", "expense", false, false, false]
      ]
    }'::jsonb
    -- ------------------------------------------------------------------
    when 'lebanon' then '{
      "level2": [
        ["11", "1", "الأصول الثابتة (الموجودات الثابتة)", "asset", true],
        ["12", "1", "الأصول المتداولة (الموجودات المتداولة)", "asset", true],
        ["21", "2", "الديون طويلة الأجل (المطلوبات غير المتداولة)", "liability", true],
        ["22", "2", "الالتزامات قصيرة الأجل (المطلوبات المتداولة)", "liability", true],
        ["31", "3", "رأس المال والاحتياطيات", "equity", true],
        ["32", "3", "النتائج", "equity", true],
        ["41", "4", "إيرادات النشاط الجاري (المبيعات)", "income", true],
        ["42", "4", "الإيرادات الأخرى", "income", true],
        ["51", "5", "المشتريات والتكاليف المباشرة", "expense", true],
        ["52", "5", "المصروفات التشغيلية والإدارية والعمومية", "expense", true],
        ["53", "5", "مصروفات البيع والتوزيع", "expense", true]
      ],
      "level3": [
        ["111", "11", "الأراضي", "asset", false, false, false],
        ["112", "11", "المباني والإنشاءات", "asset", false, false, false],
        ["113", "11", "الآلات والمعدات والتركيبات", "asset", false, false, false],
        ["114", "11", "وسائل النقل والانتقال", "asset", false, false, false],
        ["115", "11", "الأثاث والمكتبيات والتجهيزات المكتبية", "asset", false, false, false],
        ["121", "12", "الزبائن (العملاء / المدينون المختلفون)", "asset", true, false, false],
        ["122", "12", "الصندوق (النقدية في الصناديق)", "asset", false, true, false],
        ["123", "12", "المصارف (البنوك الجارية)", "asset", false, false, true],
        ["124", "12", "المخزون (البضائع في المستودعات)", "asset", false, false, false],
        ["125", "12", "المدينون الآخرون والرسوم المدفوعة مقدماً", "asset", false, false, false],
        ["211", "21", "القروض المصرفية طويلة الأجل", "liability", false, false, false],
        ["221", "22", "الموردون (الدائنون ومستحقو البضائع)", "liability", true, false, false],
        ["222", "22", "الدائنون الآخرون والأرصدة الدائنة", "liability", false, false, false],
        ["223", "22", "المصروفات المستحقة الدفع", "liability", false, false, false],
        ["224", "22", "الضرائب والرسوم المستحقة", "liability", false, false, false],
        ["225", "22", "صندوق الضمان الاجتماعي المستحق", "liability", false, false, false],
        ["311", "31", "رأس المال الأساسي", "equity", false, false, false],
        ["312", "31", "الاحتياطي القانوني واحتياطيات أخرى", "equity", false, false, false],
        ["321", "32", "الأرباح المدورة (المبقاة)", "equity", false, false, false],
        ["322", "32", "أرباح أو خسائر السنة المالية الحالية", "equity", false, false, false],
        ["411", "41", "إيرادات مبيعات البضائع", "income", false, false, false],
        ["412", "41", "مردودات ومسموحات المبيعات (حساب عكسي)", "income", false, false, false],
        ["413", "41", "الحسم الممنوح (حسم الإصدار أو التعجيل بالسداد)", "income", false, false, false],
        ["421", "42", "الإيرادات المتنوعة", "income", false, false, false],
        ["511", "51", "مشتريات البضائع", "expense", false, false, false],
        ["512", "51", "مردودات ومسموحات المشتريات", "expense", false, false, false],
        ["513", "51", "مصاريف النقل والشحن والتخليص الجمركي للمشتريات", "expense", false, false, false],
        ["514", "51", "الحسم المكتسب", "expense", false, false, false],
        ["521", "52", "الرواتب والأجور والمخصصات الاجتماعية", "expense", false, false, false],
        ["522", "52", "مصروف الإيجار", "expense", false, false, false],
        ["523", "52", "مصروف الخدمات العامة", "expense", false, false, false],
        ["524", "52", "مصروف الدعاية والإعلان", "expense", false, false, false],
        ["525", "52", "المصاريف المهنية والاستشارات", "expense", false, false, false],
        ["526", "52", "مصروف الاهتلاك السنوي للأصول الثابتة", "expense", false, false, false]
      ]
    }'::jsonb
    else '{}'::jsonb
  end;

  -- الجذور (مشتركة لجميع الدلائل)
  insert into public.accounts (business_id, code, name, type, is_group, is_system) values
    (p_business_id, '1', 'الأصول',                    'asset',     true, false),
    (p_business_id, '2', 'الالتزامات والخصوم',        'liability', true, false),
    (p_business_id, '3', 'حقوق الملكية',              'equity',    true, false),
    (p_business_id, '4', 'الإيرادات',                 'income',    true, false),
    (p_business_id, '5', 'المصروفات والتكاليف',       'expense',   true, false)
  on conflict (business_id, code) do nothing;

  -- المستوى الثاني
  for v_row in select * from jsonb_array_elements(v_data -> 'level2')
  loop
    insert into public.accounts (business_id, parent_id, code, name, type, is_group)
    values (
      p_business_id,
      (select id from public.accounts where business_id = p_business_id and code = v_row ->> 1 limit 1),
      v_row ->> 0,
      v_row ->> 2,
      (v_row ->> 3)::public.account_type,
      (v_row ->> 4)::boolean
    )
    on conflict (business_id, code) do nothing;
  end loop;

  -- المستوى الثالث
  for v_row in select * from jsonb_array_elements(v_data -> 'level3')
  loop
    insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_cash, is_bank)
    values (
      p_business_id,
      (select id from public.accounts where business_id = p_business_id and code = v_row ->> 1 limit 1),
      v_row ->> 0,
      v_row ->> 2,
      (v_row ->> 3)::public.account_type,
      (v_row ->> 4)::boolean,
      (v_row ->> 5)::boolean,
      (v_row ->> 6)::boolean
    )
    on conflict (business_id, code) do nothing;
  end loop;

  -- حسابات دعم المحرك (مشتركة لجميع الدلائل):
  --   128 حسابات الزبائن (احتياطي الذمم عند غياب ربط الطرف)
  --   53  مصروفات البيع والتوزيع (مجموعة)
  --   533 هدايا العملاء (مصروف الهدايا في المبيعات)
  insert into public.accounts (business_id, parent_id, code, name, type, is_group)
  values (p_business_id, (select id from public.accounts where business_id = p_business_id and code = '5' limit 1),
          '53', 'مصروفات البيع والتوزيع', 'expense', true)
  on conflict (business_id, code) do nothing;

  insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_system, is_protected)
  values (p_business_id, (select id from public.accounts where business_id = p_business_id and code = '12' limit 1),
          '128', 'حسابات الزبائن', 'asset', false, true, true)
  on conflict (business_id, code) do nothing;

  insert into public.accounts (business_id, parent_id, code, name, type, is_group, is_system, is_protected)
  values (p_business_id, (select id from public.accounts where business_id = p_business_id and code = '53' limit 1),
          '533', 'هدايا العملاء', 'expense', false, true, true)
  on conflict (business_id, code) do nothing;
end;
$$;

-- ------------------------------------------------------------
-- 2) إعادة تعريف register_business بقبول الدليل المحاسبي
--    (نفس سلوك v2 مع إضافة p_chart وبذر الشجرة حسب الدليل)
-- ------------------------------------------------------------
drop function if exists public.register_business(text, text);
drop function if exists public.register_business(text, text, int, int);

create or replace function public.register_business(
  p_name text,
  p_currency text default 'SAR',
  p_branch_count int default 1,
  p_pos_count int default 1,
  p_chart text default 'syria'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_biz uuid;
  v_branch uuid;
  v_main_branch uuid;
  v_warehouse uuid;
  v_plan_max_branches int;
  v_plan_max_pos int;
  v_i int;
  v_chart text := coalesce(lower(p_chart), 'syria');
begin
  -- التحقق من صحة الدليل المحاسبي قبل أي إنشاء (ذرّية)
  if v_chart not in ('syria', 'saudi', 'iraq', 'lebanon') then
    raise exception 'دليل محاسبي غير معروف: %', p_chart;
  end if;

  -- التحقق من وجود مستخدم
  if v_owner is null then
    raise exception 'غير مصرح';
  end if;

  -- منع إنشاء متجر ثانٍ لنفس المستخدم (حتى مع الطلبات المتزامنة)
  if exists (
    select 1 from public.profiles
    where id = v_owner and business_id is not null
    for update
  ) then
    raise exception 'لديك متجر بالفعل';
  end if;

  -- التحقق من مدى القيم قبل أي إنشاء
  if p_branch_count is null or p_branch_count < 1 then
    raise exception 'عدد الفروع غير صالح';
  end if;
  if p_pos_count is null or p_pos_count < 1 then
    raise exception 'عدد نقاط البيع غير صالح';
  end if;

  -- قراءة حدود الباقة الافتراضية p4 من قاعدة البيانات (مصدر الحقيقة الوحيد)
  select max_warehouses, max_pos
    into v_plan_max_branches, v_plan_max_pos
  from public.subscription_plans
  where code = 'p4';

  -- fallback: إن لم توجد خطة p4، نستخدم حداً افتراضياً آمناً
  if v_plan_max_branches is null then v_plan_max_branches := 1; end if;
  if v_plan_max_pos is null then v_plan_max_pos := 1; end if;

  -- التحقق من أن القيم لا تتجاوز حد الباقة
  if p_branch_count > v_plan_max_branches then
    raise exception 'عدد الفروع يتجاوز حد باقتك الحالية (% / %)', p_branch_count, v_plan_max_branches;
  end if;
  if p_pos_count > v_plan_max_pos then
    raise exception 'عدد نقاط البيع يتجاوز حد باقتك الحالية (% / %)', p_pos_count, v_plan_max_pos;
  end if;

  -- 1. إنشاء النشاط التجاري
  insert into public.businesses (name, owner_id, currency)
  values (p_name, v_owner, coalesce(p_currency, 'SAR'))
  returning id into v_biz;

  -- 2. إنشاء الفروع (الفرع الأول = الفرع الرئيسي)
  for v_i in 1..p_branch_count loop
    insert into public.branches (business_id, name, code)
    values (
      v_biz,
      case when v_i = 1 then 'الفرع الرئيسي' else 'فرع ' || v_i end,
      case when v_i = 1 then 'Main' else 'B' || v_i end
    )
    returning id into v_branch;

    -- حفظ الفرع الرئيسي في متغير مستقل (وليس آخر فرع)
    if v_i = 1 then
      v_main_branch := v_branch;
    end if;
  end loop;

  -- 3. إنشاء المستودع الرئيسي
  insert into public.warehouses (business_id, name, code)
  values (v_biz, 'المستودع الرئيسي', 'Main')
  returning id into v_warehouse;

  -- 4. ربط المستخدم بالمتجر (دائماً بالفرع الرئيسي)
  update public.profiles
  set business_id = v_biz,
      role = 'owner',
      branch_id = v_main_branch,
      updated_at = now()
  where id = v_owner;

  -- 5. العملة الأساسية: يضيفها trigger البذر trg_currencies_seed_on_business
  perform public.seed_default_currencies(v_biz);

  -- 6. شجرة الحسابات حسب الدليل المحاسبي المختار
  perform public.seed_full_chart(v_biz, v_chart);

  -- 7. مستوى الأسعار الافتراضي
  insert into public.price_levels (business_id, name, is_default, factor) values
    (v_biz, 'سعر البيع', true, 1),
    (v_biz, 'سعر المستهلك', false, 1),
    (v_biz, 'سعر الجملة', false, 1),
    (v_biz, 'سعر نصف الجملة', false, 1),
    (v_biz, 'سعر الموزع', false, 1),
    (v_biz, 'سعر المفرق', false, 1),
    (v_biz, 'سعر التصدير', false, 1);

  -- 8. حسابات القيد التلقائي الافتراضية
  --    الصندوق = 122 (جميع الدلائل) • المخزون = 124 عدا السعودية 123
  --    الإيرادات = 411 • التكلفة = 511 • الذمم = 128 • هدايا = 533
  insert into public.settings (business_id, key, value) values
    (v_biz, 'cash_account_id',         to_jsonb((select id from public.accounts where business_id = v_biz and code = '122'))),
    (v_biz, 'inventory_account_id',    to_jsonb((select id from public.accounts where business_id = v_biz and code = case when v_chart = 'saudi' then '123' else '124' end))),
    (v_biz, 'sales_income_account_id', to_jsonb((select id from public.accounts where business_id = v_biz and code = '411'))),
    (v_biz, 'cogs_account_id',         to_jsonb((select id from public.accounts where business_id = v_biz and code = '511'))),
    (v_biz, 'ar_account_id',           to_jsonb((select id from public.accounts where business_id = v_biz and code = '128'))),
    (v_biz, 'gifts_expense_account_id', to_jsonb((select id from public.accounts where business_id = v_biz and code = '533')));

  -- 9. نقاط البيع (كلها مرتبطة بالفرع الرئيسي)
  for v_i in 1..p_pos_count loop
    insert into public.pos_stations (business_id, branch_id, name)
    values (
      v_biz,
      v_main_branch,
      case when v_i = 1 then 'نقطة البيع 1' else 'نقطة البيع ' || v_i end
    );
  end loop;

  -- 10. اشتراك افتراضي p4
  insert into public.subscriptions (business_id, plan, status, started_at)
  values (v_biz, 'p4', 'active', now())
  on conflict (business_id) do nothing;

  return v_biz;
end;
$$;

grant execute on function public.register_business(text, text, int, int, text) to authenticated;
grant execute on function public.register_business(text, text, int, int, text) to service_role;

-- ------------------------------------------------------------
-- 3) النشاطات القائمة تبقى على شجرتها الحالية (لا نعدّل الهيكل
--    حفاظاً على القيود المرحلة)؛ ويمكن لمن يريد التحويل تشغيل
--    seed_full_chart يدوياً بدليل جديد لشركة محددة.
-- ------------------------------------------------------------

commit;