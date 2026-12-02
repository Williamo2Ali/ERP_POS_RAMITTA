-- إصلاح مؤقت: تعطيل trigger قد يسبب "Database error querying schema"
drop trigger if exists on_auth_user_created on auth.users;
