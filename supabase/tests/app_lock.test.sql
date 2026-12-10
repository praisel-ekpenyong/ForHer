-- App Lock in the database (issue #14, ADR-0009): the PIN, trusted sessions,
-- the history gate, cooldowns and their 24-hour recovery, support's reset and
-- who may call what. Everything is undone by the rollback.

begin;
create extension if not exists pgtap with schema extensions;

select no_plan();

-- Ada has two sessions (two phones); Bisi has one.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000a001', 'lock-ada@example.com'),
  ('00000000-0000-4000-8000-00000000a002', 'lock-bisi@example.com');

insert into auth.sessions (id, user_id) values
  ('00000000-0000-4000-8000-00000000c001', '00000000-0000-4000-8000-00000000a001'),
  ('00000000-0000-4000-8000-00000000c002', '00000000-0000-4000-8000-00000000a001'),
  ('00000000-0000-4000-8000-00000000c003', '00000000-0000-4000-8000-00000000a002');

-- A history table as #5 will write it, made only for this test.
create table public.history_gate_probe (user_id uuid not null, note text not null);
grant select, insert on table public.history_gate_probe to authenticated;
create policy "probe: her history, when unlocked"
  on public.history_gate_probe for select to authenticated
  using ((select auth.uid()) = user_id and (select private.may_read_history()));
create policy "probe: her history, written when unlocked"
  on public.history_gate_probe for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.may_read_history()));
insert into public.history_gate_probe values
  ('00000000-0000-4000-8000-00000000a001', 'ada'),
  ('00000000-0000-4000-8000-00000000a002', 'bisi');

create function pg_temp.as_session(who text, session text) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', who, 'role', 'authenticated', 'session_id', session)::text,
    true
  );
$$;

create function pg_temp.history_rows() returns bigint language sql as $$
  select count(*) from public.history_gate_probe;
$$;

-- Who may call what ---------------------------------------------------------

select ok(not has_schema_privilege('authenticated', 'private', 'USAGE'), 'authenticated has no USAGE on private');
select ok(not has_table_privilege('authenticated', 'private.app_lock', 'SELECT'), 'PIN hashes are not readable');
select ok(not has_table_privilege('authenticated', 'private.trusted_sessions', 'SELECT'), 'trusted sessions are not readable');
select ok(has_function_privilege('authenticated', 'private.may_read_history()', 'EXECUTE'), 'policies may call the history gate');
select ok(not has_function_privilege('authenticated', 'private.check_pin_at(uuid, text, timestamptz)', 'EXECUTE'), 'the timed PIN check is not callable');
select ok(not has_function_privilege('authenticated', 'private.reset_pin(uuid)', 'EXECUTE'), 'support''s reset is not callable by Users');
select ok(not has_function_privilege('authenticated', 'private.trust_current_session(uuid)', 'EXECUTE'), 'a session cannot trust itself');
select ok(not has_function_privilege('authenticated', 'private.pin_cooldown(integer)', 'EXECUTE'), 'the cooldown table is not callable');
select ok(has_function_privilege('authenticated', 'public.verify_pin(text)', 'EXECUTE'), 'a signed-in User can verify her PIN');
select ok(not has_function_privilege('anon', 'public.verify_pin(text)', 'EXECUTE'), 'signed-out visitors cannot verify a PIN');
select ok(not has_function_privilege('anon', 'public.set_pin(text, text)', 'EXECUTE'), 'signed-out visitors cannot set a PIN');
select ok(not has_function_privilege('anon', 'public.remove_pin(text)', 'EXECUTE'), 'signed-out visitors cannot remove a PIN');
select ok(not has_function_privilege('anon', 'public.app_lock_status()', 'EXECUTE'), 'signed-out visitors cannot read lock status');

-- The cooldown table ----------------------------------------------------------

select is(
  (select array_agg(private.pin_cooldown(n) order by n) from generate_series(0, 11) n),
  array[
    interval '0', interval '0', interval '0', interval '0', interval '0',
    interval '1 minute', interval '5 minutes', interval '15 minutes',
    interval '1 hour', interval '4 hours', interval '24 hours', interval '24 hours'
  ],
  'cooldowns: none for 1-4 failures, then 1 min, 5 min, 15 min, 1 h, 4 h, 24 h at most'
);

-- Setting a PIN, and trusted sessions ----------------------------------------

set local role authenticated;
select pg_temp.as_session('00000000-0000-4000-8000-00000000a001', '00000000-0000-4000-8000-00000000c002');

select is(public.app_lock_status(), '{"pin_set": false, "session_trusted": false, "retry_after_seconds": 0}'::jsonb, 'no PIN at first');
select is(pg_temp.history_rows(), 1::bigint, 'without a PIN, every session of hers reads her history');

select pg_temp.as_session('00000000-0000-4000-8000-00000000a001', '00000000-0000-4000-8000-00000000c001');
select is(public.set_pin('12345'), '{"result": "invalid"}'::jsonb, 'a PIN has exactly 6 digits');
select is(public.set_pin('１２３４５６'), '{"result": "invalid"}'::jsonb, 'only ASCII digits count');
select is(public.set_pin('123456'), '{"result": "ok"}'::jsonb, 'she sets her first PIN');
select is(public.app_lock_status(), '{"pin_set": true, "session_trusted": true, "retry_after_seconds": 0}'::jsonb, 'the session that set it is trusted');
select is(pg_temp.history_rows(), 1::bigint, 'and reads her history');

select pg_temp.as_session('00000000-0000-4000-8000-00000000a001', '00000000-0000-4000-8000-00000000c002');
select is(public.app_lock_status() ->> 'session_trusted', 'false', 'her other session, from before the PIN, is not trusted');
select is(pg_temp.history_rows(), 0::bigint, 'and reads none of her history');
select throws_ok(
  $$insert into public.history_gate_probe values ('00000000-0000-4000-8000-00000000a001', 'planted')$$,
  '42501', null, 'and cannot write history'
);

select pg_temp.as_session('00000000-0000-4000-8000-00000000a002', '00000000-0000-4000-8000-00000000c003');
select is(public.app_lock_status() ->> 'pin_set', 'false', 'another User''s PIN is not hers');
select is(pg_temp.history_rows(), 1::bigint, 'and she reads only her own history');

select pg_temp.as_session('00000000-0000-4000-8000-00000000a001', '00000000-0000-4000-8000-00000000c002');
select is(public.verify_pin('000000'), '{"result": "wrong", "retry_after_seconds": 0}'::jsonb, 'a wrong PIN is refused');
select is(public.app_lock_status() ->> 'session_trusted', 'false', 'and trusts nothing');
select is(public.verify_pin('123456'), '{"result": "ok"}'::jsonb, 'the right PIN is accepted');
select is(public.app_lock_status() ->> 'session_trusted', 'true', 'and trusts this session');
select is(pg_temp.history_rows(), 1::bigint, 'which now reads her history');

-- Changing the PIN --------------------------------------------------------------

select pg_temp.as_session('00000000-0000-4000-8000-00000000a001', '00000000-0000-4000-8000-00000000c001');
select is(public.set_pin('654321', '000000') ->> 'result', 'wrong', 'changing the PIN needs the current one');
select is(public.set_pin('654321'), '{"result": "invalid"}'::jsonb, 'even when it is left out');
select is(public.set_pin('654321', '123456'), '{"result": "ok"}'::jsonb, 'she changes her PIN');
select is(public.app_lock_status() ->> 'session_trusted', 'true', 'the session that changed it stays trusted');
select is(public.verify_pin('123456') ->> 'result', 'wrong', 'the old PIN no longer works');

select pg_temp.as_session('00000000-0000-4000-8000-00000000a001', '00000000-0000-4000-8000-00000000c002');
select is(public.app_lock_status() ->> 'session_trusted', 'false', 'changing it takes trust away from her other sessions');
select is(public.verify_pin('654321') ->> 'result', 'ok', 'the new PIN works there');

reset role;
select ok(
  (select pin_hash like '$2a$10$%' and pin_hash not like '%654321%' from private.app_lock where user_id = '00000000-0000-4000-8000-00000000a001'),
  'only a bcrypt hash of the PIN is stored'
);
select is(
  (select failed_attempts from private.app_lock where user_id = '00000000-0000-4000-8000-00000000a001'),
  0,
  'a right PIN clears the failures before it'
);

-- A session that has ended is not trusted, even with a trust row.
delete from auth.sessions where id = '00000000-0000-4000-8000-00000000c002';
set local role authenticated;
select is(public.app_lock_status() ->> 'session_trusted', 'false', 'an ended session is not trusted');
select is(pg_temp.history_rows(), 0::bigint, 'and reads none of her history');
reset role;

-- Cooldowns and recovery, with time moved by hand (Bisi's PIN) ----------------

set local role authenticated;
select pg_temp.as_session('00000000-0000-4000-8000-00000000a002', '00000000-0000-4000-8000-00000000c003');
select is(public.set_pin('111111') ->> 'result', 'ok', 'Bisi sets a PIN');
reset role;

create function pg_temp.attempt(pin text, at text) returns jsonb language sql as $$
  select private.check_pin_at('00000000-0000-4000-8000-00000000a002', pin, at::timestamptz);
$$;
create function pg_temp.failures() returns integer language sql as $$
  select failed_attempts from private.app_lock where user_id = '00000000-0000-4000-8000-00000000a002';
$$;

select is(pg_temp.attempt('000000', '2030-01-01 00:00:00Z') ->> 'retry_after_seconds', '0', 'failure 1: no wait');
select is(pg_temp.attempt('000000', '2030-01-01 00:00:01Z') ->> 'retry_after_seconds', '0', 'failure 2: no wait');
select is(pg_temp.attempt('000000', '2030-01-01 00:00:02Z') ->> 'retry_after_seconds', '0', 'failure 3: no wait');
select is(pg_temp.attempt('000000', '2030-01-01 00:00:03Z') ->> 'retry_after_seconds', '0', 'failure 4: no wait');
select is(pg_temp.attempt('000000', '2030-01-01 00:00:04Z'), '{"result": "wrong", "retry_after_seconds": 60}'::jsonb, 'failure 5: 1 minute');
select is(pg_temp.attempt('111111', '2030-01-01 00:00:34Z'), '{"result": "locked", "retry_after_seconds": 30}'::jsonb, 'during the cooldown even the right PIN is refused');
select is(pg_temp.attempt('abc', '2030-01-01 00:00:35Z') ->> 'result', 'locked', 'anything sent during the cooldown is refused');
select is(pg_temp.failures(), 5, 'and nothing sent during the cooldown counts');
select is(pg_temp.attempt('000000', '2030-01-01 00:01:04Z'), '{"result": "wrong", "retry_after_seconds": 300}'::jsonb, 'failure 6: 5 minutes');
select is(pg_temp.attempt('000000', '2030-01-01 00:06:04Z') ->> 'retry_after_seconds', '900', 'failure 7: 15 minutes');
select is(pg_temp.attempt('000000', '2030-01-01 00:21:04Z') ->> 'retry_after_seconds', '3600', 'failure 8: 1 hour');
select is(pg_temp.attempt('000000', '2030-01-01 01:21:04Z') ->> 'retry_after_seconds', '14400', 'failure 9: 4 hours');
select is(pg_temp.attempt('000000', '2030-01-01 05:21:04Z') ->> 'retry_after_seconds', '86400', 'failure 10: 24 hours');
select is(pg_temp.attempt('000000', '2030-01-02 05:21:03Z') ->> 'result', 'locked', 'the 24-hour wait holds until it ends');
select is(pg_temp.attempt('000000', '2030-01-02 05:21:04Z'), '{"result": "wrong", "retry_after_seconds": 0}'::jsonb, 'a day after the last failure, the count starts again');
select is(pg_temp.failures(), 1, 'counting this failure as the first');
select is(pg_temp.attempt('xyz', '2030-01-02 05:21:05Z') ->> 'result', 'invalid', 'a malformed PIN is refused');
select is(pg_temp.failures(), 1, 'without counting');
select is(pg_temp.attempt('111111', '2030-01-02 05:21:06Z'), '{"result": "ok"}'::jsonb, 'the right PIN is accepted');
select is(pg_temp.failures(), 0, 'and clears the count');

-- Five failures, then one more just inside a day: still counted.
do $$ begin perform pg_temp.attempt('000000', '2030-02-01 00:00:0' || n || 'Z') from generate_series(0, 4) n; end $$;
select is(pg_temp.attempt('000000', '2030-02-01 23:59:03Z') ->> 'retry_after_seconds', '300', 'a failure inside the day continues the count (failure 6)');

-- Five failures, then one a day later: forgiven.
do $$ begin
  perform pg_temp.attempt('111111', '2030-02-02 00:10:00Z');
  perform pg_temp.attempt('000000', '2030-03-01 00:00:0' || n || 'Z') from generate_series(0, 4) n;
end $$;
select is(pg_temp.failures(), 5, 'five more failures after a right PIN');
select is(pg_temp.attempt('000000', '2030-03-02 00:00:04Z'), '{"result": "wrong", "retry_after_seconds": 0}'::jsonb, 'a failure a day later counts as the first');

-- Support's reset and removing the PIN ---------------------------------------

do $$ begin perform private.reset_pin('00000000-0000-4000-8000-00000000a002'); end $$;
select ok(not exists (select 1 from private.app_lock where user_id = '00000000-0000-4000-8000-00000000a002'), 'support''s reset removes the PIN and its count');
select ok(not exists (select 1 from private.trusted_sessions where user_id = '00000000-0000-4000-8000-00000000a002'), 'and every trusted session');

set local role authenticated;
select pg_temp.as_session('00000000-0000-4000-8000-00000000a002', '00000000-0000-4000-8000-00000000c003');
select is(public.app_lock_status() ->> 'pin_set', 'false', 'after the reset she has no PIN');
select is(public.set_pin('222222') ->> 'result', 'ok', 'and can set a new one');
select is(public.remove_pin('000000') ->> 'result', 'wrong', 'removing the PIN needs it');
select is(public.remove_pin('222222'), '{"result": "ok"}'::jsonb, 'she removes her PIN');
select is(public.app_lock_status(), '{"pin_set": false, "session_trusted": false, "retry_after_seconds": 0}'::jsonb, 'and has none');
select is(public.verify_pin('222222') ->> 'result', 'no-pin', 'there is nothing to verify');
reset role;

-- Signed out ------------------------------------------------------------------

set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select throws_ok('select public.verify_pin(''123456'')', '42501', null, 'signed out, no PIN can be tried');
select throws_ok('select public.app_lock_status()', '42501', null, 'signed out, no status can be read');
reset role;

select * from finish();
rollback;
