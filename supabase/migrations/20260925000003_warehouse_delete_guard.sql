-- ============================================================
-- 20260925000003_warehouse_delete_guard.sql
-- can_delete_warehouse : تقرير بكل الجداول المرتبطة بالمستودع
--                        (المفاتيح على delete cascade = advisory)
--                        (المفاتيح على NO ACTION/RESTRICT = حاجز حذف)
-- delete_warehouse    : حذف محمي (يفحص الحواجز على الخادم)
-- الفحص ديناميكي: يقرأ المفاتيح الأجنبية من pg_constraint فلا يفوته
-- أي جدول جديد يُضاف لاحقاً
-- ============================================================

create or replace function public.can_delete_warehouse(p_warehouse_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_name text;
  rec record;
  v_count bigint;
  v_has_stock boolean := false;
  v_blockers jsonb := '{}'::jsonb;
  v_cascade jsonb := '{}'::jsonb;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  select w.name into v_name
  from public.warehouses w
  where w.id = p_warehouse_id and w.business_id = v_biz;

  if v_name is null then
    raise exception 'المستودع غير موجود';
  end if;

  for rec in
    select c.conrelid::regclass::text as tbl,
           (
             select a.attname
             from unnest(c.conkey) with ordinality k(attnum, ord)
             join pg_attribute a
               on a.attrelid = c.conrelid and a.attnum = k.attnum
             order by k.ord
             limit 1
           ) as col,
           c.confdeltype
    from pg_constraint c
    where c.contype = 'f'
      and c.confrelid = 'public.warehouses'::regclass
      and array_length(c.conkey, 1) = 1
  loop
    execute format('select count(*) from %s t where t.%I = $1', rec.tbl, rec.col)
      into v_count
      using p_warehouse_id;

    if v_count > 0 then
      if rec.confdeltype = 'c' then
        v_cascade := v_cascade || jsonb_build_object(rec.tbl, v_count);
        if rec.tbl = 'inventory' then
          v_has_stock := true;
        end if;
      else
        v_blockers := v_blockers || jsonb_build_object(rec.tbl, v_count);
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'name', v_name,
    'has_stock', v_has_stock,
    'blockers', v_blockers,
    'cascade', v_cascade,
    'can_delete', v_blockers = '{}'::jsonb
  );
end;
$$;

grant execute on function public.can_delete_warehouse(uuid) to authenticated, service_role;

create or replace function public.delete_warehouse(p_warehouse_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_name text;
  v_report jsonb;
  v_details text;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;
  if not public.is_admin() then
    raise exception 'صلاحية المدير مطلوبة للحذف';
  end if;

  select w.name into v_name
  from public.warehouses w
  where w.id = p_warehouse_id and w.business_id = v_biz;

  if v_name is null then
    raise exception 'المستودع غير موجود';
  end if;

  v_report := public.can_delete_warehouse(p_warehouse_id);

  if not (v_report ->> 'can_delete')::boolean then
    select string_agg(tbl || ' (' || cnt || ')', '، ')
      into v_details
      from jsonb_each_text(v_report -> 'blockers') as e(tbl, cnt);
    raise exception 'لا يمكن حذف المستودع «%» لارتباطه بسجلات: % — أوقفه بدلاً من حذفه.', v_name, v_details;
  end if;

  delete from public.warehouses where id = p_warehouse_id and business_id = v_biz;
end;
$$;

grant execute on function public.delete_warehouse(uuid) to authenticated, service_role;
