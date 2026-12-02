-- ============================================================
-- CreateUsers.sql
-- ينشئ مستخدمين تجريبيين حقيقيين في Supabase Auth مع نشاط تجريبي
-- وبيانات بدائية، لاختبار التطبيق والصلاحيات دون إعدادات Auth يدوية.
--
-- شغّله من محرر SQL في لوحة Supabase (Dashboard -> SQL Editor)
-- أو من سطر الأوامر:
--   supabase db query --linked --file sql/CreateUsers.sql
--
-- الحسابات بعد التشغيل:
--   مدير (owner)  : admin@test.com   / 000000
--   مستخدم (viewer): user1@test.com  / 000000
--   كاشير (cashier): user2@test.com  / 000000
--
-- كل مستخدم يحصل على صف في auth.identities (provider='email') —
-- ضروري كي يتمكن GoTrue من التحقق من تسجيل الدخول. بدونه يفشل
-- الدخول بخطأ "Database error querying schema".
--
-- السكربت آمن للإعادة (idempotent) — يمكن تشغيله أكثر من مرة.
-- ============================================================

do $$
declare
  v_admin_uid uuid;
  v_user1_uid uuid;
  v_user2_uid uuid;
  v_biz uuid;  v_branch uuid;
  v_wh uuid;
  v_unit uuid;
  v_cat uuid;
  v_p1 uuid;
  v_p2 uuid;
  v_p3 uuid;
  v_p4 uuid;
begin
  -----------------------------------------------------------------
  -- 1) المستخدمون الثلاثة
  -----------------------------------------------------------------
  select id into v_admin_uid from auth.users where email = 'admin@test.com';
  if v_admin_uid is null then
    insert into auth.users
      (instance_id, id, aud, role, email, encrypted_password,
       email_confirmed_at, confirmation_token, recovery_token, email_change,
       email_change_token_new, confirmation_sent_at, invited_at,
       raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values
      ('00000000-0000-0000-0000-000000000000',
       gen_random_uuid(), 'authenticated', 'authenticated',
       'admin@test.com',
       extensions.crypt('000000', extensions.gen_salt('bf')),
       now(), '', '', '', '', now(), now(),
       '{"provider":"email","providers":["email"]}',
       ('{"email":"admin@test.com","email_verified":true,"phone_verified":false,"sub":"' || gen_random_uuid()::text || '"}')::jsonb,
       now(), now())
    returning id into v_admin_uid;

    update auth.users set
      raw_user_meta_data = jsonb_build_object('sub', id::text, 'email', email,
                                              'email_verified', true, 'phone_verified', false)
    where id = v_admin_uid;
  end if;

  -- هوية البريد (ضرورية للتحقق من تسجيل الدخول)
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (v_admin_uid, v_admin_uid, gen_random_uuid(), 'email',
          jsonb_build_object('sub', v_admin_uid::text, 'email', 'admin@test.com',
                             'email_verified', true, 'phone_verified', false),
          now(), now(), now())
  on conflict (id) do nothing;

  select id into v_user1_uid from auth.users where email = 'user1@test.com';
  if v_user1_uid is null then
    insert into auth.users
      (instance_id, id, aud, role, email, encrypted_password,
       email_confirmed_at, confirmation_token, recovery_token, email_change,
       email_change_token_new, confirmation_sent_at, invited_at,
       raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values
      ('00000000-0000-0000-0000-000000000000',
       gen_random_uuid(), 'authenticated', 'authenticated',
       'user1@test.com',
       extensions.crypt('000000', extensions.gen_salt('bf')),
       now(), '', '', '', '', now(), now(),
       '{"provider":"email","providers":["email"]}',
       ('{"email":"user1@test.com","email_verified":true,"phone_verified":false,"sub":"' || gen_random_uuid()::text || '"}')::jsonb,
       now(), now())
    returning id into v_user1_uid;

    update auth.users set
      raw_user_meta_data = jsonb_build_object('sub', id::text, 'email', email,
                                              'email_verified', true, 'phone_verified', false)
    where id = v_user1_uid;
  end if;

  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (v_user1_uid, v_user1_uid, gen_random_uuid(), 'email',
          jsonb_build_object('sub', v_user1_uid::text, 'email', 'user1@test.com',
                             'email_verified', true, 'phone_verified', false),
          now(), now(), now())
  on conflict (id) do nothing;

  select id into v_user2_uid from auth.users where email = 'user2@test.com';
  if v_user2_uid is null then
    insert into auth.users
      (instance_id, id, aud, role, email, encrypted_password,
       email_confirmed_at, confirmation_token, recovery_token, email_change,
       email_change_token_new, confirmation_sent_at, invited_at,
       raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values
      ('00000000-0000-0000-0000-000000000000',
       gen_random_uuid(), 'authenticated', 'authenticated',
       'user2@test.com',
       extensions.crypt('000000', extensions.gen_salt('bf')),
       now(), '', '', '', '', now(), now(),
       '{"provider":"email","providers":["email"]}',
       ('{"email":"user2@test.com","email_verified":true,"phone_verified":false,"sub":"' || gen_random_uuid()::text || '"}')::jsonb,
       now(), now())
    returning id into v_user2_uid;

    update auth.users set
      raw_user_meta_data = jsonb_build_object('sub', id::text, 'email', email,
                                              'email_verified', true, 'phone_verified', false)
    where id = v_user2_uid;
  end if;

  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (v_user2_uid, v_user2_uid, gen_random_uuid(), 'email',
          jsonb_build_object('sub', v_user2_uid::text, 'email', 'user2@test.com',
                             'email_verified', true, 'phone_verified', false),
          now(), now(), now())
  on conflict (id) do nothing;

  -----------------------------------------------------------------
  -- 2) النشاط التجاري التجريبي + الفرع + المستودع
  -----------------------------------------------------------------
  select id into v_biz from public.businesses where name = 'النشاط التجريبي' limit 1;
  if v_biz is null then
    insert into public.businesses (name, owner_id, currency)
    values ('النشاط التجريبي', v_admin_uid, 'SAR')
    returning id into v_biz;

    insert into public.warehousesbranches (business_id, name, code)
    values (v_biz, 'الفرع الرئيسي', 'Main')
    returning id into v_branch;

    insert into public.warehouses (business_id, name, code)
    values (v_biz, 'المستودع الرئيسي', 'Main')
    returning id into v_wh;

    -- شجرة الحسابات الأولية
    insert into public.accounts (business_id, code, name, type, is_cash, is_system) values
      (v_biz, '1000', 'الصندوق', 'asset', true, true),
      (v_biz, '1100', 'المخزون', 'asset', false, true),
      (v_biz, '2000', 'الموردون', 'liability', false, true),
      (v_biz, '3000', 'رأس المال', 'equity', false, true),
      (v_biz, '4000', 'المبيعات', 'income', false, true),
      (v_biz, '5000', 'تكلفة البضاعة المباعة', 'expense', false, true);

    insert into public.price_levels (business_id, name, is_default, factor)
    values (v_biz, 'سعر البيع', true, 1);

    -- حسابات القيد التلقائي
    insert into public.settings (business_id, key, value)
    select v_biz, kv.k, to_jsonb(a.id)
    from (values
      ('cash_account_id', '1000'),
      ('inventory_account_id', '1100'),
      ('sales_income_account_id', '4000'),
      ('cogs_account_id', '5000')
    ) as kv(k, code)
    join public.accounts a on a.business_id = v_biz and a.code = kv.code;
  else
    select id into v_branch from public.warehousesbranches where business_id = v_biz order by id limit 1;
    select id into v_wh from public.warehouses where business_id = v_biz order by id limit 1;
    if v_branch is null then
      insert into public.warehousesbranches (business_id, name, code)
      values (v_biz, 'الفرع الرئيسي', 'Main') returning id into v_branch;
    end if;
    if v_wh is null then
      insert into public.warehouses (business_id, name, code)
      values (v_biz, 'المستودع الرئيسي', 'Main') returning id into v_wh;
    end if;
  end if;

  -----------------------------------------------------------------
  -- 3) ربط المستخدمين بالنشاط والأدوار
  -----------------------------------------------------------------
  insert into public.profiles (id, business_id, branch_id, full_name, role)
  values (v_admin_uid, v_biz, v_branch, 'مدير التطبيق', 'owner')
  on conflict (id) do update set
    business_id = excluded.business_id,
    branch_id   = excluded.branch_id,
    full_name   = excluded.full_name,
    role        = excluded.role;

  insert into public.profiles (id, business_id, branch_id, full_name, role)
  values (v_user1_uid, v_biz, v_branch, 'مستخدم تجريبي', 'viewer')
  on conflict (id) do update set
    business_id = excluded.business_id,
    branch_id   = excluded.branch_id,
    full_name   = excluded.full_name,
    role        = excluded.role;

  insert into public.profiles (id, business_id, branch_id, full_name, role)
  values (v_user2_uid, v_biz, v_branch, 'كاشير تجريبي', 'cashier')
  on conflict (id) do update set
    business_id = excluded.business_id,
    branch_id   = excluded.branch_id,
    full_name   = excluded.full_name,
    role        = excluded.role;

  -----------------------------------------------------------------
  -- 4) بيانات تجريبية: وحدة، تصنيف، عميل، منتجات، ومخزون افتتاحي
  -----------------------------------------------------------------
  insert into public.units (business_id, name, abbreviation, precision)
  values (v_biz, 'قطعة', 'قطعة', 0)
  on conflict do nothing;

  select id into v_unit from public.units where business_id = v_biz and name = 'قطعة' limit 1;

  insert into public.categories (business_id, name)
  values (v_biz, 'مشروبات')
  on conflict do nothing;

  select id into v_cat from public.categories where business_id = v_biz and name = 'مشروبات' limit 1;

  insert into public.contacts (business_id, type, name)
  values (v_biz, 'customer', 'عميل نقدي')
  on conflict do nothing;

  -- المنتجات
  insert into public.products (business_id, name, sku, barcode, category_id, unit_id, cost_price, track_inventory, reorder_level)
  values (v_biz, 'مياه معدنية 500ml', 'WTR-500', '6250123456781', v_cat, v_unit, 0.75, true, 10)
  on conflict do nothing returning id into v_p1;

  insert into public.products (business_id, name, sku, barcode, category_id, unit_id, cost_price, track_inventory, reorder_level)
  values (v_biz, 'عصير برتقال 1L', 'JUC-OR-1', '6250123456782', v_cat, v_unit, 1.50, true, 5)
  on conflict do nothing returning id into v_p2;

  insert into public.products (business_id, name, sku, barcode, category_id, unit_id, cost_price, track_inventory, reorder_level)
  values (v_biz, 'قهوة سوداء 250g', 'COF-BLK', '6250123456783', v_cat, v_unit, 8.00, true, 5)
  on conflict do nothing returning id into v_p3;

  insert into public.products (business_id, name, sku, barcode, category_id, unit_id, cost_price, track_inventory, reorder_level)
  values (v_biz, 'شاي أخضر 100 كيس', 'TEA-GRN', '6250123456784', v_cat, v_unit, 5.25, true, 8)
  on conflict do nothing returning id into v_p4;

  -- أسعار البيع الافتراضية
  insert into public.product_prices (business_id, product_id, unit_id, price_level_id, price)
  select v_biz, p.id, v_unit, pl.id, p.price
  from public.price_levels pl
  cross join (values
    (v_p1, 1.00), (v_p2, 2.25), (v_p3, 12.00), (v_p4, 7.50)
  ) as p(id, price)
  where pl.business_id = v_biz and pl.is_default and p.id is not null
  on conflict (product_id, unit_id, price_level_id) do nothing;

  -- مخزون افتتاحي (دفعات + الرصيد الحالي لكل منتج)
  insert into public.inventory_batches (business_id, product_id, warehouse_id, quantity, remaining_quantity, unit_cost, source_type)
  select v_biz, p.id, v_wh, p.q, p.q, p.c, 'opening'::public.inventory_tx_type
  from (values
    (v_p1, 50, 0.75), (v_p2, 30, 1.50), (v_p3, 20, 8.00), (v_p4, 40, 5.25)
  ) as p(id, q, c)
  where p.id is not null;

  insert into public.inventory (business_id, product_id, warehouse_id, quantity_on_hand)
  select v_biz, p.id, v_wh, p.q
  from (values
    (v_p1, 50), (v_p2, 30), (v_p3, 20), (v_p4, 40)
  ) as p(id, q)
  where p.id is not null
  on conflict (business_id, product_id, warehouse_id) do nothing;

  raise notice 'تم إنشاء المستخدمين والنشاط التجريبي بنجاح.';
end $$;