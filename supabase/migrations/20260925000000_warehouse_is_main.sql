-- ============================================================
-- warehouse_is_main.sql
-- نوع المستودع: رئيسي أم فرعي (مطلوب للتصنيف)
-- إعادة التشغيل آمنة
-- ملاحظة: نفّذ هذا الملف في SQL Editor (كالأعمدة السابقة)
-- ============================================================

alter table public.warehouses
  add column if not exists is_main boolean not null default false;
