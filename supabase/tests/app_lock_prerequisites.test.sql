-- What App Lock (issue #14, ADR-0009) relies on in the database, checked
-- before any of it is built. Everything here is undone by the rollback: no
-- table, function or row outlives the test.

begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

-- The PIN's slow hash: bcrypt from pgcrypto, in the `extensions` schema.
select is(
  (select extnamespace::regnamespace::text from pg_extension where extname = 'pgcrypto'),
  'extensions',
  'pgcrypto is installed in the extensions schema'
);

select ok(
  extensions.crypt('123456', extensions.gen_salt('bf', 10)) like '$2a$10$%',
  'gen_salt(''bf'') gives a bcrypt hash'
);

create temporary table probe_hash on commit drop as
  select extensions.crypt('123456', extensions.gen_salt('bf', 10)) as hash;

select ok(
  (select extensions.crypt('123456', hash) = hash from probe_hash),
  'the right PIN matches its bcrypt hash'
);

select ok(
  (select extensions.crypt('654321', hash) <> hash from probe_hash),
  'a wrong PIN does not match'
);

-- Nothing in `private` is reachable by a signed-in User: no USAGE on the
-- schema, so not even a function with the default EXECUTE grant can be
-- called by name. App Lock keeps it that way and grants no USAGE.
select ok(
  not has_schema_privilege('authenticated', 'private', 'USAGE'),
  'authenticated has no USAGE on the private schema'
);

select ok(
  not has_schema_privilege('anon', 'private', 'USAGE'),
  'anon has no USAGE on the private schema'
);

-- A User with a session, and a second User, made only for this test.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000a001', 'probe-ada@example.com'),
  ('00000000-0000-4000-8000-00000000a002', 'probe-bisi@example.com');

insert into auth.sessions (id, user_id) values
  ('00000000-0000-4000-8000-00000000c001', '00000000-0000-4000-8000-00000000a001'),
  ('00000000-0000-4000-8000-00000000c002', '00000000-0000-4000-8000-00000000a002');

-- The shape of `private.may_read_history()`: a security definer function in
-- `private` that reads `auth.sessions` for the session in her access token,
-- granted to `authenticated` and called from a row-level security policy.
create function private.probe_session_is_live()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.sessions
    where id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and user_id = auth.uid()
  );
$$;

revoke all on function private.probe_session_is_live() from public, anon;
grant execute on function private.probe_session_is_live() to authenticated;

create table public.app_lock_probe (
  user_id uuid not null,
  note text not null
);
grant select on table public.app_lock_probe to authenticated;

create policy "probe: own rows, live session"
  on public.app_lock_probe for select
  to authenticated
  using ((select auth.uid()) = user_id and (select private.probe_session_is_live()));

insert into public.app_lock_probe (user_id, note) values
  ('00000000-0000-4000-8000-00000000a001', 'ada'),
  ('00000000-0000-4000-8000-00000000a002', 'bisi');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.app_lock_probe'::regclass),
  'a new public table gets row-level security on its own'
);

-- Ada, signed in with a session that exists.
set local request.jwt.claims = '{"sub": "00000000-0000-4000-8000-00000000a001", "role": "authenticated", "session_id": "00000000-0000-4000-8000-00000000c001"}';

-- Called directly, so as its owner: a signed-in User cannot name anything in
-- `private`, and reaches it only through the policy below.
select ok(private.probe_session_is_live(), 'a security definer function can read auth.sessions');

set local role authenticated;

select results_eq(
  'select note from public.app_lock_probe',
  $$values ('ada')$$,
  'a policy calling a private function works without USAGE on the schema'
);

select throws_ok(
  'select private.delete_abandoned_accounts()',
  '42501',
  null,
  'a signed-in User cannot call other private functions'
);

-- The same User, with a session id that is not hers.
set local request.jwt.claims = '{"sub": "00000000-0000-4000-8000-00000000a001", "role": "authenticated", "session_id": "00000000-0000-4000-8000-00000000c002"}';

select is_empty('select note from public.app_lock_probe', 'another User''s session does not count as hers');

-- The same User, with a session that no longer exists (signed out).
set local request.jwt.claims = '{"sub": "00000000-0000-4000-8000-00000000a001", "role": "authenticated", "session_id": "00000000-0000-4000-8000-00000000c009"}';

select is_empty('select note from public.app_lock_probe', 'a session that has ended does not count');

reset role;

-- A submitted PIN reaches the database as an RPC argument. Neither statement
-- logging nor error logging may record arguments.
select ok(
  current_setting('log_statement') in ('none', 'ddl'),
  'statements that carry arguments are not logged (log_statement)'
);

select ok(
  current_setting('log_parameter_max_length_on_error') = '0'
  and (current_setting('log_min_duration_statement') = '-1' or current_setting('log_parameter_max_length') = '0'),
  'statement arguments are not written to the log on error or by duration'
);

select * from finish();
rollback;
