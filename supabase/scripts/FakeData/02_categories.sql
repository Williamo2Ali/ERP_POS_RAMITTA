-- ============================================================
-- 02_categories.sql  (2 من 5)
-- 25 تصنيفاً للنشاط. يُنفَّذ من SQL Editor.
-- آمن للإعادة (يتخطى الموجود بالاسم).
-- ============================================================

begin;

do $seed$
declare
  v_biz uuid := 'a6528e8a-c0f0-4b48-9bd2-b48fc8472655';
  r record;
  v_code int;
begin
  if not exists (select 1 from public.businesses where id = v_biz) then
    raise exception 'النشاط % غير موجود في جدول businesses', v_biz;
  end if;

  for r in select * from (values
    ('مواد غذائية أساسية'),
    ('معلبات ومحفوظات'),
    ('ألبان وأجبان'),
    ('مشروبات غازية'),
    ('عصائر طبيعية'),
    ('مياه معدنية'),
    ('شاي وقهوة'),
    ('حلويات وشوكولا'),
    ('بسكويت وكرواسون'),
    ('منظفات الغسيل'),
    ('منظفات منزلية'),
    ('عناية شخصية'),
    ('زيوت وسمنة'),
    ('بقوليات وحبوب'),
    ('بهارات وتوابل'),
    ('أغذية مجمدة'),
    ('حبوب الإفطار'),
    ('زيتون ومخللات'),
    ('تمور ومكسرات'),
    ('أغذية أطفال'),
    ('أدوات منزلية'),
    ('قرطاسية ومدرسية'),
    ('عطور وبخور'),
    ('صلصات ومايونيز'),
    ('أكياس وتغليف')
  ) as t(name)
  loop
    if not exists (select 1 from public.categories
                    where business_id = v_biz and lower(name) = lower(r.name)) then
      select coalesce(max(code::int), 0) + 1 into v_code
        from public.categories
       where business_id = v_biz
         and parent_id is null
         and code ~ '^[0-9]+$';
      insert into public.categories (business_id, name, code)
      values (v_biz, r.name, v_code::text);
    end if;
  end loop;

  raise notice 'التصنيفات: جاهزة (25)';
end $seed$;

commit;
