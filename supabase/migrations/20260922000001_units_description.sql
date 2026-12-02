-- ============================================================
-- 20260922000001_units_description.sql
-- إضافة عمود الوصف لجدول وحدات القياس — تُنفَّذ يدوياً من SQL Editor.
-- آمنة إعادة التشغيل (idempotent).
-- ============================================================

alter table public.units
  add column if not exists description text;