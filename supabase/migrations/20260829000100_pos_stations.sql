-- ============================================================
-- 001_pos_stations.sql
-- نقاط البيع — تُخزَّن سحابياً وتُرتبط بالفرع والنشاط التجاري:
--   1) جدول pos_stations (branch_id يربط النقطة بفرع المستخدم)
--   2) RLS (قراءة للأعضاء، كتابة للمدراء)
--   3) تضمين pos_stations في محرك المزامنة (trigger + snapshot)
--   4) RPC push_pos_stations لرفع تعديلات نقاط البيع من الأجهزة
-- إعادة التشغيل آمنة
-- ============================================================

-- ------------------------------------------------------------
-- 1) pos_stations
-- ------------------------------------------------------------
create table if not exists public.pos_stations (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references public.businesses (id) on delete cascade,
  branch_id       uuid references public.branches (id) on delete set null,
  name            text not null,
  allow_oversell  boolean not null default false,
  payment_methods jsonb not null default '[]'::jsonb,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists pos_stations_business_idx on public.pos_stations (business_id);
create index if not exists pos_stations_branch_idx on public.pos_stations (branch_id);

-- ------------------------------------------------------------
-- 2) RLS
-- ------------------------------------------------------------
alter table public.pos_stations enable row level security;

drop policy if exists "business_members_select_pos_stations" on public.pos_stations;
create policy "business_members_select_pos_stations"
  on public.pos_stations for select
  using (business_id = public.get_my_business_id());

drop policy if exists "managers_insert_pos_stations" on public.pos_stations;
create policy "managers_insert_pos_stations"
  on public.pos_stations for insert
  with check (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_update_pos_stations" on public.pos_stations;
create policy "managers_update_pos_stations"
  on public.pos_stations for update
  using (business_id = public.get_my_business_id() and public.is_admin());

drop policy if exists "managers_delete_pos_stations" on public.pos_stations;
create policy "managers_delete_pos_stations"
  on public.pos_stations for delete
  using (business_id = public.get_my_business_id() and public.is_admin());

-- ------------------------------------------------------------
-- 3) تضمين في المزامنة (trigger + snapshot)
-- ------------------------------------------------------------
drop trigger if exists sync_pos_stations_ai on public.pos_stations;
drop trigger if exists sync_pos_stations_au on public.pos_stations;
drop trigger if exists sync_pos_stations_ad on public.pos_stations;

create trigger sync_pos_stations_ai after insert on public.pos_stations
  for each row execute function public.log_sync_change();
create trigger sync_pos_stations_au after update on public.pos_stations
  for each row execute function public.log_sync_change();
create trigger sync_pos_stations_ad after delete on public.pos_stations
  for each row execute function public.log_sync_change();

-- ------------------------------------------------------------
-- 4) pull_catalog_snapshot — تضمين نقاط البيع في النسخة الكاملة
-- ------------------------------------------------------------
create or replace function public.pull_catalog_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  return jsonb_build_object(
    'products',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.products t where t.business_id = v_biz), '[]'::jsonb),
    'product_units',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.product_units t where t.business_id = v_biz), '[]'::jsonb),
    'product_prices',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.product_prices t where t.business_id = v_biz), '[]'::jsonb),
    'units',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.units t where t.business_id = v_biz), '[]'::jsonb),
    'categories',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.categories t where t.business_id = v_biz), '[]'::jsonb),
    'warehouses',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.warehouses t where t.business_id = v_biz), '[]'::jsonb),
    'contacts',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.contacts t where t.business_id = v_biz), '[]'::jsonb),
    'inventory',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.inventory t where t.business_id = v_biz), '[]'::jsonb),
    'pos_stations',
      coalesce((select jsonb_agg(to_jsonb(t)) from public.pos_stations t where t.business_id = v_biz), '[]'::jsonb),
    'cursor',
      coalesce((select max(c.id) from public.sync_changelog c where c.business_id = v_biz), 0)
  );
end;
$$;

grant execute on function public.pull_catalog_snapshot() to authenticated, service_role;

-- ------------------------------------------------------------
-- 5) push_pos_stations — رفع تعديلات نقاط البيع من الأجهزة
--    المدخل: [{local_id, name, branch_id?, allow_oversell,
--              payment_methods, deleted?}]
--    الناتج: [{local_id, status, id?, message?}]
--    يُنشئ/يُحدّث/يحذف حسب الحاجة ويُعيد الخريطة المحلية ← سحابية
-- ------------------------------------------------------------
create or replace function public.push_pos_stations(p_stations jsonb, p_branch_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.get_my_business_id();
  v_eff_branch uuid := coalesce(p_branch_id, public.get_my_branch_id());
  v_station jsonb;
  v_result jsonb := '[]'::jsonb;
  v_status jsonb;
  v_existing uuid;
  v_existing_row public.pos_stations%rowtype;
  v_deleted boolean;
  v_new_id uuid;
begin
  if v_biz is null then
    raise exception 'غير مصرح';
  end if;

  if p_stations is null or jsonb_typeof(p_stations) <> 'array' then
    raise exception 'يجب إرسال صفيف json';
  end if;

  for v_station in select * from jsonb_array_elements(p_stations)
  loop
    begin
      v_deleted := coalesce((v_station->>'deleted')::boolean, false);

      if v_deleted then
        delete from public.pos_stations
        where business_id = v_biz and id = (v_station->>'id')::uuid;
        v_status := jsonb_build_object('local_id', v_station->>'local_id', 'status', 'ok', 'deleted', true);
      else
        v_new_id := (v_station->>'id')::uuid;
        if v_new_id is null then
          v_new_id := gen_random_uuid();
        end if;

        insert into public.pos_stations
          (id, business_id, branch_id, name, allow_oversell, payment_methods)
        values
          (v_new_id, v_biz, coalesce(nullif(v_station->>'branch_id', '')::uuid, v_eff_branch),
           v_station->>'name',
           coalesce((v_station->>'allow_oversell')::boolean, false),
           coalesce(v_station->'payment_methods', '[]'::jsonb))
        on conflict (id) do update
          set name = excluded.name,
              branch_id = excluded.branch_id,
              allow_oversell = excluded.allow_oversell,
              payment_methods = excluded.payment_methods,
              updated_at = now();

        v_status := jsonb_build_object('local_id', v_station->>'local_id', 'status', 'ok', 'id', v_new_id);
      end if;
    exception
      when others then
        v_status := jsonb_build_object(
          'local_id', v_station->>'local_id',
          'status', 'error',
          'message', sqlerrm
        );
    end;
    v_result := v_result || jsonb_build_array(v_status);
  end loop;

  return v_result;
end;
$$;

grant execute on function public.push_pos_stations(jsonb, uuid) to authenticated, service_role;
