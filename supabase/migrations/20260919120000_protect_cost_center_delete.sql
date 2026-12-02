-- ============================================================
-- حماية حذف مراكز الكلفة
-- - منع حذف مركز تجميعي له أبناء (إلا مع الفصل الصريح للأبناء)
-- - منع حذف مركز مرتبط بقيود محاسبية أو فواتير (يحفظ الأثر التاريخي)
-- - حصر الحذف بالصلاحيات owner/admin/manager
-- ============================================================

create or replace function public.delete_cost_center(
  p_id uuid,
  p_detach_children boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_center      public.cost_centers%rowtype;
  v_has_children boolean;
  v_used         boolean;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  if coalesce(public.get_my_role(), '') not in ('owner', 'admin', 'manager') then
    raise exception 'غير مصرح بحذف مراكز الكلفة';
  end if;

  select * into v_center
  from public.cost_centers c
  where c.id = p_id;

  if not found or v_center.business_id <> v_business_id then
    raise exception 'المركز غير صالح لهذا النشاط التجاري';
  end if;

  -- أ) المرجعية في المستندات — لا حذف يحذف الأثر التاريخي
  select exists (
    select 1 from public.journal_entries j
    where j.cost_center_id = p_id
  ) or exists (
    select 1 from public.sale_invoices s
    where s.cost_center_id = p_id
  ) into v_used;

  if v_used then
    raise exception 'لا يمكن حذف المركز — مرتبط بقيود محاسبية أو فواتير؛ عطّله بدلاً من ذلك';
  end if;

  -- ب) الأبناء — منع ما لم يُطلب الفصل صراحةً
  select exists (
    select 1 from public.cost_centers c
    where c.parent_id = p_id
  ) into v_has_children;

  if v_has_children and not p_detach_children then
    raise exception 'المركز يحتوي على مراكز أبناء — احذف/انقل الأبناء أولاً أو اختر فصلها';
  end if;

  if v_has_children then
    -- الفصل: يصعد الأبناء لمستوى المركز المحذوف (يحتفظ الأبناء بمرجعياتهم)
    update public.cost_centers
       set parent_id = v_center.parent_id
     where parent_id = p_id;
  end if;

  delete from public.cost_centers where id = p_id;
end;
$$;

grant execute on function public.delete_cost_center(uuid, boolean)
  to authenticated, service_role;