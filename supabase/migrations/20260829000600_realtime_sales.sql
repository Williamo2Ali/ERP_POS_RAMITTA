-- ============================================================
-- 006_realtime_sales.sql
-- المرحلة ج — بث المبيعات لحظياً إلى لوحة المدير:
--   إضافة sale_invoices إلى منشور supabase_realtime
--   حتى يستقبل المدير أحداث insert/update لحظة تسجيل البيع.
-- إعادة التشغيل آمنة
-- ============================================================

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'sale_invoices'
  ) then
    alter publication supabase_realtime add table public.sale_invoices;
  end if;
end;
$$;
