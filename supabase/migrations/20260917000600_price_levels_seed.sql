-- 20260917000600_price_levels_seed.sql
-- المرحلة 06: بذر مستويات الأسعار القياسية + ضمان افتراضي وحيد.

-- 1) بذر النشاطات القائمة: أي مستوى قياسي ناقص يُدرج (NOT EXISTS لكل اسم يمنع الازدواج)
do $$
declare
  bid uuid;
begin
  for bid in select id from public.businesses loop
    insert into public.price_levels (business_id, name, is_default, factor)
    select bid, t.name, false, 1
    from (values
      ('سعر البيع'),
      ('سعر المستهلك'),
      ('سعر الجملة'),
      ('سعر نصف الجملة'),
      ('سعر الموزع'),
      ('سعر المفرق'),
      ('سعر التصدير')
    ) as t(name)
    where not exists (
      select 1 from public.price_levels pl
      where pl.business_id = bid and pl.name = t.name
    );
  end loop;
end $$;

-- 2) إزالة تكرار الافتراضي إن وُجد (يُفضَّل إبقاء «سعر البيع»)
update public.price_levels set is_default = false
  where id in (
    select id from (
      select id,
             row_number() over (
               partition by business_id
               order by (name = 'سعر البيع') desc, created_at desc, id
             ) as rn
      from public.price_levels
      where is_default
    ) d where d.rn > 1
  );

-- 3) تعيين افتراضي للنشاط الذي لا يملك أياً (يُفضَّل «سعر البيع»)
update public.price_levels pl set is_default = true
  where pl.name = 'سعر البيع'
    and pl.business_id in (
      select b.id from public.businesses b
      where not exists (
        select 1 from public.price_levels p2
        where p2.business_id = b.id and p2.is_default
      )
    );

-- 4) ضمان افتراضي وحيد على مستوى قاعدة البيانات
create unique index if not exists price_levels_one_default_per_business
  on public.price_levels (business_id) where is_default;