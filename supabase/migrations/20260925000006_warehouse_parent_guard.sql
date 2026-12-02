-- ============================================================
-- 20260925000006_warehouse_parent_guard.sql
-- 1) الأب يجب أن يكون مستودعاً رئيسياً دائماً (لا مستودع فرعي)
-- 2) منع دورة التبعية (مستودع أب لنفسه / دورات أطول)
-- 3) تسطيح أي تسلسل غير صالح موجود مسبقاً
-- يتطلّب: 20260925000004 (عمود parent_warehouse_id)
-- إعادة التشغيل آمنة
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1) تسطيح السلاسل غير الصالحة قبل تفعيل الحماية
--    الأبناء يلتقطون الجذر الأعلى، وأعضاء أي دورة يصبحون رئيسيين
-- ------------------------------------------------------------
do $$
declare
  w record;
  v_root uuid;
  v_depth int;
begin
  for w in
    select id, parent_warehouse_id
      from public.warehouses
     where parent_warehouse_id is not null
  loop
    v_root := w.parent_warehouse_id;
    v_depth := 0;
    while v_depth < 20 loop
      v_depth := v_depth + 1;
      exit when v_root is null;
      exit when exists (
        select 1 from public.warehouses p
         where p.id = v_root and p.parent_warehouse_id is null
      );
      select p.parent_warehouse_id into v_root
        from public.warehouses p
       where p.id = v_root;
    end loop;

    -- لم نصل إلى جذر (دورة): نجعل هذا المستودع رئيسياً
    if not exists (
      select 1 from public.warehouses p
       where p.id = v_root and p.parent_warehouse_id is null
    ) then
      v_root := null;
    end if;

    update public.warehouses
       set parent_warehouse_id = v_root
     where id = w.id
       and parent_warehouse_id is distinct from v_root;
  end loop;
end;
$$;

-- ------------------------------------------------------------
-- 2) حارس التبعية
-- ------------------------------------------------------------
create or replace function public.tg_warehouses_parent_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_parent_is_root boolean;
begin
  if new.parent_warehouse_id is null then
    return new;
  end if;

  if new.parent_warehouse_id = new.id then
    raise exception 'لا يمكن أن يكون المستودع تابعاً لنفسه';
  end if;

  select (p.parent_warehouse_id is null) into v_parent_is_root
    from public.warehouses p
   where p.id = new.parent_warehouse_id;

  if v_parent_is_root is null then
    raise exception 'المستودع الأب غير موجود';
  end if;

  if not v_parent_is_root then
    raise exception 'الأب يجب أن يكون مستودعاً رئيسياً — لا يمكن جعل مستودع فرعي أباً';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_warehouses_parent_guard on public.warehouses;
create trigger trg_warehouses_parent_guard
  before insert or update of parent_warehouse_id on public.warehouses
  for each row execute function public.tg_warehouses_parent_guard();

commit;
