-- ============================================================
-- rename_branches.sql
-- إعادة تسمية جدول الفروع: public.branches ← public.warehousesbranches
-- + إعادة تعريف الدوال الحية التي تقرأه (list_branches / register_business)
-- آمنة لأي ترتيب: إن تمت التسمية يدوياً مسبقاً يتجاوزها بـ IF EXISTS
-- ملاحظة: السياسات والفهارس والمفاتيح الأجنبية تتبع الجدول تلقائياً
-- (أسماؤها القديمة تبقى لكنها تعمل) — لا حاجة لأي RLS جديدة.
-- إعادة التشغيل آمنة
-- ============================================================

alter table if exists public.branches rename to warehousesbranches;

-- 1) قراءة الفروع (كانت تقرأ الاسم القديم فتكسرت بعده)
create or replace function public.list_branches()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'code', b.code))
    from public.warehousesbranches b
    where b.business_id = v_biz and b.is_active
    order by b.name
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.list_branches() to authenticated, service_role;

-- 2) تسجيل نشاط جديد (النسخة الحية ذات الوسائط الخمس — كانت تُدخل في الاسم القديم
--    فسينكسر أي تسجيل جديد بعد التسمية ما لم تُحدَّث)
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
    insert into public.warehousesbranches (business_id, name, code)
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
