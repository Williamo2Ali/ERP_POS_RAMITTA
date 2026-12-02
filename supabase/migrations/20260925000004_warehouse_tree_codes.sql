-- ============================================================
-- 20260925000004_warehouse_tree_codes.sql
-- 1) عمود الأب: شجرة المستودعات (رئيسي 01 ← أبناء 011/012/013)
-- 2) is_main becomes derived from the parent
-- 3) ترقيم البيانات القائمة + منع تكرار الكود داخل النشاط
-- 4) مولّد الكود التالي (نفس نمط next_account_code)
-- يتطلّب: 20260925000002 (غير إجباري) — إعادة التشغيل آمنة
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1) عمود الأب (self-FK)
-- ------------------------------------------------------------
alter table public.warehouses
  add column if not exists parent_warehouse_id uuid
  references public.warehouses (id) on delete set null;

create index if not exists warehouses_parent_idx
  on public.warehouses (parent_warehouse_id);

-- ------------------------------------------------------------
-- 2) is_main مشتق: لا أب ⇒ رئيسي
-- ------------------------------------------------------------
create or replace function public.tg_warehouses_is_main()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.is_main := (new.parent_warehouse_id is null);
  return new;
end;
$$;

drop trigger if exists trg_warehouses_is_main on public.warehouses;
create trigger trg_warehouses_is_main
  before insert or update on public.warehouses
  for each row execute function public.tg_warehouses_is_main();

-- ------------------------------------------------------------
-- 3) ترقيم القائم: جذر واحد لكل نشاط + أبناء + أكواد
-- ------------------------------------------------------------
create or replace function public.renumber_warehouses()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  -- نشاط بلا مستودع رئيسي: أقدم صف يصبح الجذر
  update public.warehouses w
     set is_main = true
   where not w.is_main
     and not exists (
       select 1 from public.warehouses x
        where x.business_id = w.business_id and x.is_main
     )
     and w.id = (
       select y.id from public.warehouses y
        where y.business_id = w.business_id
        order by y.created_at, y.id
        limit 1
     );

  -- ما ليس جذراً يصبح ابن أول جذر في نشاطه
  -- ملاحظة: الـ alias يُسمّى m لا r تفادياً لتعارضه مع المتغير r أعلاه
  update public.warehouses w
     set parent_warehouse_id = (
       select m.id from public.warehouses m
        where m.business_id = w.business_id and m.is_main
        order by m.created_at, m.id
        limit 1
     )
   where not w.is_main
     and w.parent_warehouse_id is null;

  -- الجذور: 01, 02, 03 ...
  for r in
    select id,
           row_number() over (partition by business_id order by created_at, id) as seq
      from public.warehouses
     where parent_warehouse_id is null
     order by business_id, created_at, id
  loop
    update public.warehouses
       set code = lpad(r.seq::text, 2, '0')
     where id = r.id;
  end loop;

  -- أبناء كل جذر: 011, 012, 013 ...
  for r in
    select c.id,
           p.code as parent_code,
           row_number() over (partition by c.parent_warehouse_id
                              order by c.created_at, c.id) as seq
      from public.warehouses c
      join public.warehouses p on p.id = c.parent_warehouse_id
     where c.parent_warehouse_id is not null
     order by c.parent_warehouse_id, c.created_at, c.id
  loop
    update public.warehouses
       set code = r.parent_code || lpad(r.seq::text, 1, '0')
     where id = r.id;
  end loop;
end;
$$;

revoke execute on function public.renumber_warehouses() from public, anon, authenticated;
select public.renumber_warehouses();
drop function public.renumber_warehouses();

-- ------------------------------------------------------------
-- 4) مولّد الكود التالي
--    الجذر  →  01, 02, 03
--    الابن  →  011, 012, 013 (يتّسع تلقائياً بعد 9)
-- ------------------------------------------------------------
create or replace function public.next_warehouse_code(p_parent_warehouse_id uuid default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_parent_code text;
  v_seq int;
  v_digits int := 1;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  -- منع تصادم الترقيم بين مستخدمين متزامنين
  perform pg_advisory_xact_lock(hashtextextended(v_biz::text, 0));

  if p_parent_warehouse_id is null then
    select coalesce(max(w.code::int), 0) + 1 into v_seq
      from public.warehouses w
     where w.business_id = v_biz
       and w.parent_warehouse_id is null
       and w.code ~ '^[0-9]+$';
    return lpad(v_seq::text, 2, '0');
  end if;

  select w.code into v_parent_code
    from public.warehouses w
   where w.id = p_parent_warehouse_id and w.business_id = v_biz;

  if v_parent_code is null then
    raise exception 'المستودع الأب غير صالح';
  end if;

  select coalesce(max((substr(w.code, length(v_parent_code) + 1))::int), 0) + 1,
         coalesce(max(length(w.code) - length(v_parent_code)), 1)
    into v_seq, v_digits
    from public.warehouses w
   where w.parent_warehouse_id = p_parent_warehouse_id
     and w.code like v_parent_code || '%'
     and length(w.code) > length(v_parent_code)
     and substr(w.code, length(v_parent_code) + 1) ~ '^[0-9]+$';

  return v_parent_code || lpad(v_seq::text, greatest(v_digits, 1), '0');
end;
$$;

grant execute on function public.next_warehouse_code(uuid) to authenticated, service_role;

-- ------------------------------------------------------------
-- 5) تفرّد الكود داخل النشاط (غير موجود مسبقاً)
-- ------------------------------------------------------------
create unique index if not exists warehouses_business_code_uq
  on public.warehouses (business_id, code)
  where code is not null;

commit;
