-- ============================================================
-- 2026-09-04 — إعادة إنشاء trigger إنشاء الملف الشخصي تلقائياً
-- ------------------------------------------------------------
-- قبل ذلك: كان trigger `on_auth_user_created` قد أُسقط مؤقتاً عبر
-- sql/disable_trigger.sql كحلٍ مؤقت، مما جعل المستخدمين الجدد
-- (المُنشأين عبر Admin API أو التسجيل) دون صف في public.profiles.
-- النتيجة: بعد تسجيل الدخول لا يظهر لهم معالج إنشاء المتجر بلا متجر.
--
-- هذا السكربت يعيد إنشاء الدالة والـ trigger القياسيين، فيُعاود أي
-- مستخدم جديد الحصول على ملف شخصي تلقائياً (بالدور الافتراضي viewer
-- وبدون متجر business_id = null، فيتوجَّه إلى /create-store).
--
-- ⚠️ شغّل من SQL Editor بصلاحية postgres/service بعد تطبيق الهجرات.
-- ============================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- تحقق: يجب أن يوجد الـ trigger
select tgname
from pg_trigger
where tgrelid = 'auth.users'::regclass
  and not tgisinternal;

-- ملاحظة: المستخدمون الموجودون حالياً (a/b/c@test.com) حصلوا على
-- صفوف profiles يدوياً، لذا هذا السكربت للمستقبل فقط.
