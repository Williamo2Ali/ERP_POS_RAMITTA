-- ============================================================
-- 004_get_my_branch_id.sql
-- المرحلة ب — دالة مساعدة تعيد فرع المستخدم الحالي من حسابه
-- (تُستخدم كفرع افتراضي لنقاط البيع ونقل المبيعات).
-- إعادة التشغيل آمنة
-- ============================================================

create or replace function public.get_my_branch_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.branch_id
  from public.profiles p
  where p.id = auth.uid()
  limit 1;
$$;

grant execute on function public.get_my_branch_id() to authenticated, service_role;
