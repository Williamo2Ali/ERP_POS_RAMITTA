-- 20260917001100_category_tree_codes.sql
-- المرحلة 12: ترميز هرمي للمجموعات + توليد رمز المادة من رمز مجموعتها.
-- القاعدة (مثل شجرة الحسابات تماماً): رمز الابن = رمز الأب + الرقم التسلسلي التالي
-- (الأب 1 ← الابن 11، الابن الثاني 12 ← ابن الابن الأول 111، ابن الابن الثاني 121
--  ← ابن ابن الابن الأول 1111، ابن ابن الابن الثاني 1211 … وهكذا).
-- البيانات الحالية تجريبية (mock) لذلك يُعاد ترميز المجموعات والمواد كلها من الصفر.

-- ------------------------------------------------------------
-- 1) عمود الرمز للمجموعات
-- ------------------------------------------------------------
alter table public.categories
  add column if not exists code text;

-- ------------------------------------------------------------
-- 2) إعادة ترميز المجموعات من الصفر:
--    الجذور 1، 2، 3… (لكل نشاط)، والأبناء: رمز الأب + تسلسل الإخوة
-- ------------------------------------------------------------
with recursive coded as (
  select
    c.id,
    c.parent_id,
    c.business_id,
    (row_number() over (partition by c.business_id order by c.created_at, c.id))::text as code
  from public.categories c
  where c.parent_id is null
  union all
  select
    c.id,
    c.parent_id,
    c.business_id,
    p.code || (row_number() over (partition by c.parent_id order by c.created_at, c.id))::text
  from public.categories c
  join coded p on p.id = c.parent_id
)
update public.categories cat
set code = coded.code
from coded
where cat.id = coded.id;

alter table public.categories
  alter column code set not null;

create unique index if not exists categories_business_code_uq
  on public.categories (business_id, code);

-- ------------------------------------------------------------
-- 3) إعادة ترميز المواد من الصفر:
--    رمز المادة = رمز مجموعتها + تسلسلها داخل المجموعة
-- ------------------------------------------------------------
with numbered as (
  select
    p.id,
    cat.code || (row_number() over (partition by p.business_id, p.category_id order by p.created_at, p.id))::text as code
  from public.products p
  join public.categories cat on cat.id = p.category_id
)
update public.products p
set code = numbered.code
from numbered
where p.id = numbered.id;

-- مواد بلا مجموعة (حالة استثنائية): تسلسل عام بعد آخر رمز جذري في نشاطها
with roots as (
  select business_id, coalesce(max(code::integer), 0) as max_root
  from public.categories
  where parent_id is null
    and code ~ '^[0-9]+$'
  group by business_id
),
orphans as (
  select
    p.id,
    p.business_id,
    row_number() over (partition by p.business_id order by p.created_at, p.id) as rn
  from public.products p
  where p.category_id is null
)
update public.products p
set code = (coalesce(roots.max_root, 0) + orphans.rn)::text
from orphans
left join roots on roots.business_id = orphans.business_id
where p.id = orphans.id;

-- ------------------------------------------------------------
-- 4) توليد رمز المجموعة التالية (ابن): رمز الأب + التسلسل التالي
--    (مطابق لمنطق next_account_code في الوضع العادي)
-- ------------------------------------------------------------
create or replace function public.next_category_code(p_parent_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_business uuid := public.get_my_business_id();
  v_business_id uuid;
  v_parent_code text;
  v_max_suf int := 0;
  v_digits  int := 1;
begin
  if p_parent_id is null then
    raise exception 'يجب تحديد مجموعة أب';
  end if;

  select c.business_id, c.code into v_business_id, v_parent_code
    from public.categories c
   where c.id = p_parent_id;

  if not found then
    raise exception 'المجموعة الأب غير صالحة';
  end if;

  if v_session_business is not null and v_session_business <> v_business_id then
    raise exception 'غير مصرح بتوليد رمز لمجموعة من نشاط آخر';
  end if;

  select
    coalesce(max((substr(c.code, length(v_parent_code) + 1))::int), 0),
    coalesce(max(length(c.code) - length(v_parent_code)), 0)
    into v_max_suf, v_digits
  from public.categories c
  where c.business_id = v_business_id
    and c.parent_id  = p_parent_id
    and c.code like v_parent_code || '%'
    and length(c.code) > length(v_parent_code)
    and (substr(c.code, length(v_parent_code) + 1)) ~ '^[0-9]+$';

  return v_parent_code || lpad((v_max_suf + 1)::text, greatest(v_digits, 1), '0');
end;
$$;

-- ------------------------------------------------------------
-- 5) توليد رمز مجموعة جذرية جديدة: 1، 2، 3…
-- ------------------------------------------------------------
create or replace function public.next_root_category_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid := public.get_my_business_id();
  v_max int := 0;
begin
  if v_business_id is null then
    raise exception 'لا يوجد نشاط تجاري مرتبط بالمستخدم';
  end if;

  select coalesce(max(c.code::int), 0) into v_max
    from public.categories c
   where c.business_id = v_business_id
     and c.parent_id is null
     and c.code ~ '^[0-9]+$';

  return (v_max + 1)::text;
end;
$$;

-- ------------------------------------------------------------
-- 6) توليد رمز المادة التالية داخل مجموعتها:
--    رمز المجموعة + التسلسل التالي (مطابق لمنطق الحسابات)
-- ------------------------------------------------------------
create or replace function public.next_product_code(p_category_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_business uuid := public.get_my_business_id();
  v_business_id uuid;
  v_cat_code text;
  v_max_suf int := 0;
  v_digits  int := 1;
  v_len     int;
begin
  if p_category_id is null then
    raise exception 'يجب تحديد مجموعة المادة';
  end if;

  select c.business_id, c.code into v_business_id, v_cat_code
    from public.categories c
   where c.id = p_category_id;

  if not found then
    raise exception 'المجموعة غير صالحة';
  end if;

  if v_session_business is not null and v_session_business <> v_business_id then
    raise exception 'غير مصرح بتوليد رمز لمجموعة من نشاط آخر';
  end if;

  v_len := length(v_cat_code);

  select
    coalesce(max((substr(p.code, v_len + 1))::int), 0),
    coalesce(max(length(p.code) - v_len), 0)
    into v_max_suf, v_digits
  from public.products p
  where p.business_id = v_business_id
    and p.category_id = p_category_id
    and p.code like v_cat_code || '%'
    and length(p.code) > v_len
    and (substr(p.code, v_len + 1)) ~ '^[0-9]+$';

  return v_cat_code || lpad((v_max_suf + 1)::text, greatest(v_digits, 1), '0');
end;
$$;

grant execute on function public.next_category_code(uuid) to authenticated, service_role;
grant execute on function public.next_root_category_code() to authenticated, service_role;
grant execute on function public.next_product_code(uuid) to authenticated, service_role;
