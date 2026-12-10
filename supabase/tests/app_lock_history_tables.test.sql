-- App Lock on the real tables (issue #14, ADR-0009), after
-- 20261218000001_replace_first_app_lock.sql: Logs, custom symptoms and
-- Circle Members are behind the PIN, meal preferences are not, the
-- first App Lock is gone, and support's reset and Quick Wipe use the new
-- tables. Everything is undone by the rollback.

begin;
create extension if not exists pgtap with schema extensions;

select no_plan();

-- Ada has two sessions: one she unlocks with her PIN, one she doesn't.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000b001', 'tables-ada@example.com'),
  ('00000000-0000-4000-8000-00000000b002', 'tables-staff@example.com');

insert into auth.sessions (id, user_id) values
  ('00000000-0000-4000-8000-00000000d001', '00000000-0000-4000-8000-00000000b001'),
  ('00000000-0000-4000-8000-00000000d002', '00000000-0000-4000-8000-00000000b001'),
  ('00000000-0000-4000-8000-00000000d003', '00000000-0000-4000-8000-00000000b002');

insert into public.profiles (user_id, display_name, year_of_birth, adult_confirmed, consent_version) values
  ('00000000-0000-4000-8000-00000000b001', 'Ada', 1996, true, '2026-12-10'),
  ('00000000-0000-4000-8000-00000000b002', 'Staff', 1990, true, '2026-12-10');

insert into public.logs (user_id, id, date, flow, updated_at) values
  ('00000000-0000-4000-8000-00000000b001', gen_random_uuid(), '2026-12-01', 'light', now());
insert into public.custom_symptoms (user_id, id, name, updated_at) values
  ('00000000-0000-4000-8000-00000000b001', gen_random_uuid(), 'Back ache', now());
insert into public.circle_members (user_id, id, name, phone, channel, updated_at) values
  ('00000000-0000-4000-8000-00000000b001', gen_random_uuid(), 'Chi', '+2348031234567', 'sms', now());
insert into public.preferences (user_id, key, ids, updated_at) values
  ('00000000-0000-4000-8000-00000000b001', 'liked-meals', '{}', now());

create function pg_temp.as_session(who text, session text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', who, 'role', 'authenticated', 'session_id', session)::text,
    true
  );
$$;

create function pg_temp.visible() returns text language sql as $$
  select concat_ws(',',
    'logs=' || (select count(*) from public.logs),
    'symptoms=' || (select count(*) from public.custom_symptoms),
    'circle=' || (select count(*) from public.circle_members),
    'preferences=' || (select count(*) from public.preferences)
  );
$$;

-- The first App Lock is gone ----------------------------------------------------

select ok(to_regclass('private.app_lock_credentials') is null, 'the first App Lock''s PIN table is gone');
select ok(to_regclass('private.trusted_devices') is null, 'its trusted devices are gone');
select ok(to_regclass('private.pin_unlock_grants') is null, 'its unlock grants are gone');
select ok(to_regprocedure('private.can_access_history()') is null, 'its history gate is gone');
select ok(to_regprocedure('public.verify_app_lock_pin(text, text)') is null, 'its RPCs are gone');
select is(
  (select count(*)::integer from pg_policies where coalesce(qual, '') || coalesce(with_check, '') like '%can_access_history%'),
  0,
  'no policy calls the old gate'
);
select ok(not has_schema_privilege('authenticated', 'private', 'USAGE'), 'authenticated has no USAGE on private');

-- No PIN: every session reads everything ----------------------------------------

set local role authenticated;
select pg_temp.as_session('00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-00000000d002');
select is(pg_temp.visible(), 'logs=1,symptoms=1,circle=1,preferences=1', 'without a PIN, a session reads all of her data');

-- She sets a PIN in her first session.
select pg_temp.as_session('00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-00000000d001');
select is(public.set_pin('135790') ->> 'result', 'ok', 'she sets a PIN');
select is(pg_temp.visible(), 'logs=1,symptoms=1,circle=1,preferences=1', 'the session that set it reads everything');

-- Her other session has not entered it.
select pg_temp.as_session('00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-00000000d002');
select is(
  pg_temp.visible(),
  'logs=0,symptoms=0,circle=0,preferences=1',
  'an untrusted session reads no Logs, custom symptoms or Circle Members, only meal preferences'
);
select throws_ok(
  $$insert into public.logs (id, date, flow, updated_at) values (gen_random_uuid(), '2026-12-02', 'light', now())$$,
  '42501', null, 'and cannot write a Log'
);
select throws_ok(
  $$insert into public.custom_symptoms (id, name, updated_at) values (gen_random_uuid(), 'Planted', now())$$,
  '42501', null, 'or a custom symptom'
);
select throws_ok(
  $$insert into public.circle_members (id, name, phone, channel, updated_at) values (gen_random_uuid(), 'Planted', '+2348031234568', 'sms', now())$$,
  '42501', null, 'or a Circle Member'
);

select is(public.verify_pin('135790') ->> 'result', 'ok', 'she enters her PIN there');
select is(pg_temp.visible(), 'logs=1,symptoms=1,circle=1,preferences=1', 'and that session reads everything');
reset role;

-- Support's reset (#19) ---------------------------------------------------------

insert into public.support_staff (user_id) values ('00000000-0000-4000-8000-00000000b002');
set local role authenticated;
select pg_temp.as_session('00000000-0000-4000-8000-00000000b002', '00000000-0000-4000-8000-00000000d003');
select is(
  public.admin_lookup_account('tables-ada@example.com') ->> 'has_app_lock_pin',
  'true',
  'staff see that she has a PIN'
);
select is(
  public.admin_reset_pin('00000000-0000-4000-8000-00000000b001'),
  '{"ok": true, "had_pin": true}'::jsonb,
  'staff reset her PIN'
);
select is(
  public.admin_lookup_account('tables-ada@example.com') ->> 'has_app_lock_pin',
  'false',
  'after which she has none'
);
reset role;
select ok(
  not exists (select 1 from private.trusted_sessions where user_id = '00000000-0000-4000-8000-00000000b001'),
  'and no trusted session is left'
);

-- Quick Wipe (#18) --------------------------------------------------------------

set local role authenticated;
select pg_temp.as_session('00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-00000000d001');
select is(public.set_pin('246802') ->> 'result', 'ok', 'she sets a PIN again');
reset role;
do $$ begin perform private.delete_user_data('00000000-0000-4000-8000-00000000b001'); end $$;
select ok(
  not exists (select 1 from private.app_lock where user_id = '00000000-0000-4000-8000-00000000b001'),
  'Quick Wipe deletes her PIN hash'
);
select ok(
  not exists (select 1 from private.trusted_sessions where user_id = '00000000-0000-4000-8000-00000000b001'),
  'and her trusted sessions'
);

select * from finish();
rollback;
