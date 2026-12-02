-- ============================================================
-- 01_cost_centers.sql  (1 من 5)
-- 5 مراكز كلفة للنشاط (شجرة: مركز رئيسي + 4 تابعة).
-- يُنفَّذ من SQL Editor. آمن للإعادة (يتخطى الموجود بالكود).
-- ============================================================

begin;

do $seed$
declare
  v_biz uuid := 'a6528e8a-c0f0-4b48-9bd2-b48fc8472655';
  v_parent uuid;
  r record;
begin
  if not exists (select 1 from public.businesses where id = v_biz) then
    raise exception 'النشاط % غير موجود في جدول businesses', v_biz;
  end if;

  -- المركز الرئيسي أولاً
  insert into public.cost_centers (business_id, code, name, description, is_group)
  values (v_biz, '1', 'الإدارة العامة', 'المركز الرئيسي', true)
  on conflict do nothing;

  select id into v_parent from public.cost_centers
   where business_id = v_biz and code = '1' limit 1;

  -- المراكز التابعة
  for r in select * from (values
    ('11', 'المبيعات والتسويق', 'مبيعات الفروع ونقاط البيع والحملات'),
    ('12', 'المشتريات والمخازن', 'المشتريات والتخزين والجرد'),
    ('13', 'المحاسبة والمالية', 'الحسابات والرواتب والمصاريف'),
    ('14', 'الخدمات والصيانة', 'الصيانة والخدمات اللوجستية')
  ) as t(code, name, descr)
  loop
    insert into public.cost_centers (business_id, parent_id, code, name, description, is_group)
    values (v_biz, v_parent, r.code, r.name, r.descr, false)
    on conflict do nothing;
  end loop;

  raise notice 'مراكز الكلفة: جاهزة (5)';
end $seed$;

commit;
