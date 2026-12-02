-- ============================================================
-- 20260925000002_warehouses_all_view.sql
-- 1) view موحّد يعرض المستودعات والفروع في قائمة واحدة
-- 2) can_delete_branch / delete_branch مع حراسة الجلسات المفتوحة
-- 3) تصحيح FK في pos_sessions.branch_id إلى on delete set null
-- إعادة التشغيل آمنة
-- ============================================================

-- ------------------------------------------------------------
-- 0) تصحيح FK: الجلسات كانت تمنع حذف الفرع نهائياً (NO ACTION)
-- ------------------------------------------------------------
alter table public.pos_sessions
  drop constraint if exists pos_sessions_branch_id_fkey;

alter table public.pos_sessions
  add constraint pos_sessions_branch_id_fkey
  foreign key (branch_id) references public.warehousesbranches (id) on delete set null;

-- ------------------------------------------------------------
-- 1) warehouses_all — قائمة موحّدة (مستودع + فرع)
--    security_invoker إلزامي: بدونه تتخطى الـview سياسات RLS
--    ويسرّب بيانات الأنشطة الأخرى
-- ------------------------------------------------------------
create or replace view public.warehouses_all
with (security_invoker = on)
as
select
  'warehouse'::text        as entity_type,
  w.id,
  w.business_id,
  w.name,
  w.code,
  w.address,
  null::text                as phone,
  w.keeper_name,
  w.keeper_phone,
  w.keeper_notes,
  w.notes,
  w.branch_id,
  w.is_main,
  w.is_active,
  w.created_at,
  0::bigint                 as child_count,
  0::bigint                 as users_count,
  0::bigint                 as open_sessions
from public.warehouses w

union all

select
  'branch'::text,
  b.id,
  b.business_id,
  b.name,
  b.code,
  b.address,
  b.phone,
  null::text,               -- keeper_name
  null::text,               -- keeper_phone
  null::text,               -- keeper_notes
  null::text,               -- notes
  null::uuid,               -- branch_id
  false,                    -- is_main
  b.is_active,
  b.created_at,
  (select count(*) from public.warehouses w2 where w2.branch_id = b.id) as child_count,
  (select count(*) from public.profiles p where p.branch_id = b.id and p.is_active) as users_count,
  (select count(*) from public.pos_sessions s where s.branch_id = b.id and s.status = 'open') as open_sessions
from public.warehousesbranches b;

grant select on public.warehouses_all to authenticated, service_role;

-- ------------------------------------------------------------
-- 2) فحص إمكانية الحذف + الحذف المحمي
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
  v_warehouses int;
  v_users int;
  v_stations int;
  v_open int;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  select b.name into v_name
  from public.warehousesbranches b
  where b.id = p_branch_id and b.business_id = v_biz;

  if v_name is null then
    raise exception 'الفرع غير موجود';
  end if;

  select count(*) into v_warehouses
  from public.warehouses where branch_id = p_branch_id and business_id = v_biz;

  select count(*) into v_users
  from public.profiles where branch_id = p_branch_id and business_id = v_biz and is_active;

  select count(*) into v_stations
  from public.pos_stations where branch_id = p_branch_id and business_id = v_biz;

  select count(*) into v_open
  from public.pos_sessions
  where branch_id = p_branch_id and business_id = v_biz and status = 'open';

  return jsonb_build_object(
    'name', v_name,
    'warehouses', v_warehouses,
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
  from public.warehousesbranches b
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

  -- فكّ الارتباطات (المفاتيح الخارجية set null أيضاً — هذا للتوضيح والأمان)
  update public.warehouses       set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.profiles         set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.pos_stations     set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.sale_invoices    set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.purchase_invoices set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.journal_entries  set branch_id = null where branch_id = p_branch_id and business_id = v_biz;
  update public.pos_sessions     set branch_id = null where branch_id = p_branch_id and business_id = v_biz;

  delete from public.warehousesbranches where id = p_branch_id and business_id = v_biz;
end;
$$;

grant execute on function public.delete_branch(uuid) to authenticated, service_role;
