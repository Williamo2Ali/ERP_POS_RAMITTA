-- ============================================================
-- seed_syria_chart_54774952.sql
-- إضافة الدليل المحاسبي المبسط السوري إلى نشاط:
--   المستخدم/النشاط المرجع: 54774952-170e-4a1e-b988-ae2de7ec4603
--
-- ملاحظات:
--   • السكربت ذوّي (idempotent): يعمل حتى لو أُعيد تشغيله،
--     ولا يحذف أي حساب موجود، فقط يضيف الناقص (on conflict do nothing).
--   • لا يعتمد على تطبيق هجرة 20260907010000 — يضمّن دالته الخاصة.
--   • يُشغَّل يدوياً في Supabase SQL Editor. لا يُعاد بعد نجاحه إلا إذا أردت.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1) الدالة التي تبذر الدليل المحاسبي المبسط السوري
--    (سوريا فقط — مدمجة هنا لضمان الاستقلالية)
-- ------------------------------------------------------------
create or replace function public.ensure_syria_chart(p_business_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_level2 jsonb := '[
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
  ]'::jsonb;
  v_level3 jsonb := '[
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
  ]'::jsonb;
begin
  -- الجذور الخمسة (محجوزة 1..5)
  insert into public.accounts (business_id, code, name, type, is_group, is_system) values
    (p_business_id, '1', 'الأصول',                    'asset',     true, false),
    (p_business_id, '2', 'الالتزامات والخصوم',        'liability', true, false),
    (p_business_id, '3', 'حقوق الملكية',              'equity',    true, false),
    (p_business_id, '4', 'الإيرادات',                 'income',    true, false),
    (p_business_id, '5', 'المصروفات والتكاليف',       'expense',   true, false)
  on conflict (business_id, code) do nothing;

  -- المستوى الثاني
  for v_row in select * from jsonb_array_elements(v_level2)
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
  for v_row in select * from jsonb_array_elements(v_level3)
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

  -- حسابات دعم المحرك: 53 مجموعة + 128 حسابات الزبائن + 533 هدايا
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

grant execute on function public.ensure_syria_chart(uuid) to authenticated;
grant execute on function public.ensure_syria_chart(uuid) to service_role;

-- ------------------------------------------------------------
-- 2) تحديد النشاط التجاري المستهدف
--    المعرّف قد يكون business_id أو owner_id (مستخدم) — نحلّ الاثنين.
-- ------------------------------------------------------------
do $$
declare
  v_target uuid := '54774952-170e-4a1e-b988-ae2de7ec4603';
  v_biz uuid;
begin
  -- الحالة 1: المعرّف نفسه نشاط
  select id into v_biz from public.businesses where id = v_target;
  if v_biz is null then
    -- الحالة 2: المعرّف مستخدم (صاحب نشاط)
    select business_id into v_biz
      from public.profiles
     where id = v_target and business_id is not null
     limit 1;
  end if;
  if v_biz is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمعرّف % — تحقق من أنه business_id أو owner_id صحيح', v_target;
  end if;

  -- بذر شجرة الحسابات السورية (إضافة الناقص فقط)
  perform public.ensure_syria_chart(v_biz);

  -- ضبط حسابات القيد التلقائي لتوافق المحرك (لا تكسر أي شيء، تؤكد صحة الأربطة)
  insert into public.settings (business_id, key, value) values
    (v_biz, 'cash_account_id',          to_jsonb((select id from public.accounts where business_id = v_biz and code = '122' limit 1))),
    (v_biz, 'inventory_account_id',     to_jsonb((select id from public.accounts where business_id = v_biz and code = '124' limit 1))),
    (v_biz, 'sales_income_account_id',  to_jsonb((select id from public.accounts where business_id = v_biz and code = '411' limit 1))),
    (v_biz, 'cogs_account_id',          to_jsonb((select id from public.accounts where business_id = v_biz and code = '511' limit 1))),
    (v_biz, 'ar_account_id',            to_jsonb((select id from public.accounts where business_id = v_biz and code = '128' limit 1))),
    (v_biz, 'gifts_expense_account_id', to_jsonb((select id from public.accounts where business_id = v_biz and code = '533' limit 1))),
    (v_biz, 'suppliers_account_id',     to_jsonb((select id from public.accounts where business_id = v_biz and code = '221' limit 1)))
  on conflict (business_id, key) do update set value = excluded.value;

  raise notice 'تمت إضافة الدليل المحاسبي السوري للنشاط: %', v_biz;
end;
$$;

commit;
