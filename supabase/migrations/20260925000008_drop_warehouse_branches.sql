-- ============================================================
-- 20260925000008_drop_warehouse_branches.sql
-- فصل كامل: لا شيء يجمع قسم المستودعات وقسم فروع المتجر
-- 1) إسقاط جدول الربط warehouse_branches
-- 2) إسقاط دوال الربط الأربع
-- 3) إسقاط عمود حد الفروع من خطط الاشتراك
-- 4) إعادة كتابة can_delete_branch و delete_branch بلا أي أثر للربط
-- إعادة التشغيل آمنة
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1+2) إسقاط الجدول والدوال
-- ------------------------------------------------------------
drop table if exists public.warehouse_branches;

drop function if exists public.set_warehouse_branches(uuid, uuid[]);
drop function if exists public.get_warehouse_branches_limit(uuid);
drop function if exists public.get_branch_warehouses(uuid);
drop function if exists public.set_branch_warehouses(uuid, uuid[]);

-- ------------------------------------------------------------
-- 3) عمود الحد صار بلا معنى
-- ------------------------------------------------------------
alter table public.subscription_plans drop column if exists max_branches_per_warehouse;

-- ------------------------------------------------------------
-- 4) فحص وحذف الفرع: مستخدمون + نقاط بيع + جلسات فقط
-- ------------------------------------------------------------
create or replace function public.can_delete_branch(p_branch_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_name text;
  v_users int;
  v_stations int;
  v_open int;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  select b.name into v_name
    from public.branches b
   where b.id = p_branch_id and b.business_id = v_biz;

  if v_name is null then
    raise exception 'الفرع غير موجود';
  end if;

  select count(*) into v_users
    from public.profiles where branch_id = p_branch_id and business_id = v_biz and is_active;

  select count(*) into v_stations
    from public.pos_stations where branch_id = p_branch_id and business_id = v_biz;

  select count(*) into v_open
    from public.pos_sessions
   where branch_id = p_branch_id and business_id = v_biz and status = 'open';

  return jsonb_build_object(
    'name', v_name,
    'users', v_users,
    'pos_stations', v_stations,
    'open_sessions', v_open,
    'can_delete', v_open = 0
  );
end;
$$;

grant execute on function public.can_delete_branch(uuid) to authenticated, service_role;

create or replace function public.delete_branch(p_branch_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_name text;
  v_open int;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;
  if not public.is_admin() then
    raise exception 'صلاحية المدير مطلوبة للحذف';
  end if;

  select b.name into v_name
    from public.branches b
   where b.id = p_branch_id and b.business_id = v_biz;

  if v_name is null then
    raise exception 'الفرع غير موجود';
  end if;

  select count(*) into v_open
    from public.pos_sessions
   where branch_id = p_branch_id and business_id = v_biz and status = 'open';

  if v_open > 0 then
    raise exception 'لا يمكن حذف الفرع «%» لأن فيه % جلسة نقطة بيع مفتوحة. أغلق الجلسات أولاً.', v_name, v_open;
  end if;

  update public.profiles           set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.pos_stations       set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.sale_invoices      set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.purchase_invoices  set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.journal_entries    set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.pos_sessions       set branch_id = null where branch_id = p_branch_id and business_id = v_biz;

  delete from public.branches where id = p_branch_id and business_id = v_biz;
end;
$$;

grant execute on function public.delete_branch(uuid) to authenticated, service_role;

commit;
