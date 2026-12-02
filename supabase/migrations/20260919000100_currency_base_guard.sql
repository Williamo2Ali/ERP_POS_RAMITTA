-- ============================================================
-- currency_base_guard.sql
-- منع حذف العملة الأساسية على مستوى قاعدة البيانات (دفاع في العمق).
-- تُنفَّذ يدوياً من SQL Editor (بصلاحية postgres) كبقية هجرات العملات.
-- ============================================================

create or replace function public.protect_base_currency_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.is_base then
    raise exception 'لا يمكن حذف العملة الأساسية — اعتمد عملة أخرى أساسية أولاً';
  end if;
  return old;
end;
$$;

drop trigger if exists trg_currencies_no_delete_base on public.currencies;
create trigger trg_currencies_no_delete_base
  before delete on public.currencies
  for each row
  execute function public.protect_base_currency_delete();

grant execute on function public.protect_base_currency_delete() to authenticated, service_role;