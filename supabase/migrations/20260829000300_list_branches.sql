-- ============================================================
-- 003_list_branches.sql
-- المرحلة ب — إكمال ربط الفرع:
--   RPC list_branches() يعيد فروع النشاط التجاري الحالي
--   لاختيار فرع كل نقطة بيع (المدراء) وربطه تلقائياً.
-- إعادة التشغيل آمنة
-- ============================================================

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
    from public.branches b
    where b.business_id = v_biz and b.is_active
    order by b.name
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.list_branches() to authenticated, service_role;
