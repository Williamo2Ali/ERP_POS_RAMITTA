-- ============================================================
-- 20260925000011_fix_register_wrapper.sql
-- إصلاح غلاف register_business (كان يمنع إنشاء أي متجر):
-- 1) دوال النوافذ ممنوعة في UPDATE — نُقل الترقيم إلى استعلام فرعي
-- 2) حذف الإدراج في warehouse_branches (الجدول أُسقط في 00008 — فصل كامل)
-- إعادة التشغيل آمنة
-- ============================================================

begin;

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
  v_biz uuid;
  v_main_warehouse uuid;
begin
  v_biz := public.register_business_legacy(p_name, p_currency, p_branch_count, p_pos_count, p_chart);

  -- أكواد الفروع: B01, B02, ... (عبر استعلام فرعي — دوال النوافذ ممنوعة في SET)
  update public.branches b
     set code = 'B' || lpad(s.rn::text, 2, '0')
    from (
      select id, row_number() over (order by created_at, id) as rn
        from public.branches
       where business_id = v_biz
    ) s
   where b.id = s.id;

  -- المستودع الرئيسي: الكود 01 وبدون أب
  update public.warehouses w
     set code = '01',
         is_main = true,
         parent_warehouse_id = null
   where w.business_id = v_biz and w.code = 'Main'
  returning w.id into v_main_warehouse;

  if v_main_warehouse is null then
    select id into v_main_warehouse
      from public.warehouses
     where business_id = v_biz
     order by created_at, id
     limit 1;
    update public.warehouses
       set code = '01', is_main = true, parent_warehouse_id = null
     where id = v_main_warehouse;
  end if;

  return v_biz;
end;
$$;

grant execute on function public.register_business(text, text, int, int, text) to authenticated;
grant execute on function public.register_business(text, text, int, int, text) to service_role;

commit;
