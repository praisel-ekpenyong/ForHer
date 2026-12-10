-- App Lock (issue #14, ADR-0009): her 6-digit PIN, checked only here, and
-- the auth sessions she has unlocked with it.
--
-- Nothing in this file is reachable through the API except the functions
-- granted to `authenticated` at the end. The PIN hash, the attempt count and
-- the trusted sessions live in `private`, where signed-in Users have no USAGE
-- (supabase/tests/app_lock_prerequisites.test.sql). Support staff (#19) get
-- `private.reset_pin` only, never the hashes.
--
-- A submitted PIN arrives as a function argument. No function here raises an
-- error that could carry it: wrong, refused or malformed PINs are answers,
-- not errors, which also means a failed attempt is always committed.

create table private.app_lock (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- bcrypt, from pgcrypto's crypt() and gen_salt('bf').
  pin_hash text not null,
  -- Consecutive failed attempts, forgiven after a day without one.
  failed_attempts integer not null default 0 constraint failed_attempts_not_negative check (failed_attempts >= 0),
  last_failed_at timestamptz,
  -- No attempt is checked before this.
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- Auth sessions in which she has entered her PIN. A row outlives its session
-- harmlessly: trust also needs the session to exist in auth.sessions.
create table private.trusted_sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null,
  trusted_at timestamptz not null default now(),
  primary key (user_id, session_id)
);

alter table private.app_lock enable row level security;
alter table private.trusted_sessions enable row level security;
revoke all on table private.app_lock, private.trusted_sessions from public, anon, authenticated;

-- How long she waits before the next attempt after this many consecutive
-- failures (ADR-0009).
create function private.pin_cooldown(failures integer)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case
    when failures < 5 then interval '0'
    when failures = 5 then interval '1 minute'
    when failures = 6 then interval '5 minutes'
    when failures = 7 then interval '15 minutes'
    when failures = 8 then interval '1 hour'
    when failures = 9 then interval '4 hours'
    else interval '24 hours'
  end;
$$;

-- A day without a failed attempt forgives the earlier ones.
create function private.pin_failures_at(lock private.app_lock, at timestamptz)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when lock.last_failed_at is null or at >= lock.last_failed_at + interval '24 hours' then 0
    else lock.failed_attempts
  end;
$$;

-- The session in the caller's access token.
create or replace function private.current_session_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'session_id', '')::uuid;
$$;

-- Whether the caller's session exists and she has entered her PIN in it.
create function private.session_is_trusted(me uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.trusted_sessions trusted
    join auth.sessions on sessions.id = trusted.session_id and sessions.user_id = trusted.user_id
    where trusted.user_id = me
      and trusted.session_id = private.current_session_id()
  );
$$;

-- Trusts the caller's session, if it exists.
create function private.trust_current_session(me uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.trusted_sessions (user_id, session_id)
  select me, sessions.id
  from auth.sessions
  where sessions.id = private.current_session_id() and sessions.user_id = me
  on conflict do nothing;
$$;

-- Checks `pin` against her hash at time `at`, counting a failure. The caller
-- must hold her row lock. Answers: ok, wrong, locked, invalid, no-pin.
-- `at` is a parameter so tests can move time (spec, Testing Decisions).
create function private.check_pin_at(me uuid, pin text, at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  lock private.app_lock;
  failures integer;
  cooldown interval;
begin
  select * into lock from private.app_lock where user_id = me for update;
  if not found then
    return jsonb_build_object('result', 'no-pin');
  end if;
  if lock.locked_until is not null and at < lock.locked_until then
    -- Refused without checking or counting, so it never extends the wait.
    return jsonb_build_object('result', 'locked', 'retry_after_seconds', ceil(extract(epoch from lock.locked_until - at))::integer);
  end if;
  if pin is null or pin !~ '^[0-9]{6}$' then
    return jsonb_build_object('result', 'invalid');
  end if;

  if extensions.crypt(pin, lock.pin_hash) = lock.pin_hash then
    update private.app_lock
    set failed_attempts = 0, last_failed_at = null, locked_until = null
    where user_id = me;
    return jsonb_build_object('result', 'ok');
  end if;

  failures := private.pin_failures_at(lock, at) + 1;
  cooldown := private.pin_cooldown(failures);
  update private.app_lock
  set failed_attempts = failures,
      last_failed_at = at,
      locked_until = case when cooldown > interval '0' then at + cooldown end
  where user_id = me;
  return jsonb_build_object('result', 'wrong', 'retry_after_seconds', extract(epoch from cooldown)::integer);
end;
$$;

-- Server-side history gate for #5 and every later history table: add
-- `and (select private.may_read_history())` to each of its policies. True
-- when she has no PIN, or has entered it in this session.
create function private.may_read_history()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and (
      not exists (select 1 from private.app_lock where user_id = auth.uid())
      or private.session_is_trusted(auth.uid())
    );
$$;

-- Support's PIN reset (#19): removes her PIN, its attempt count and cooldown,
-- and every trusted session. Granted to no one here; #19 grants it to the
-- staff role and records each use.
create function private.reset_pin(target uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.trusted_sessions where user_id = target;
  delete from private.app_lock where user_id = target;
$$;

-- What the app needs to decide whether to lock: whether she has a PIN, whether
-- this session is trusted, and how long until another attempt is checked.
create function public.app_lock_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  lock private.app_lock;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  select * into lock from private.app_lock where user_id = me;
  if not found then
    return jsonb_build_object('pin_set', false, 'session_trusted', false, 'retry_after_seconds', 0);
  end if;
  return jsonb_build_object(
    'pin_set', true,
    'session_trusted', private.session_is_trusted(me),
    'retry_after_seconds', greatest(0, coalesce(ceil(extract(epoch from lock.locked_until - now()))::integer, 0))
  );
end;
$$;

-- Unlocks this session with her PIN.
create function public.verify_pin(pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  answer jsonb;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  answer := private.check_pin_at(me, pin, now());
  if answer ->> 'result' = 'ok' then
    perform private.trust_current_session(me);
  end if;
  return answer;
end;
$$;

-- Sets her first PIN, which trusts only this session; or changes it, which
-- needs the current PIN and takes trust away from every other session.
create function public.set_pin(new_pin text, current_pin text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  answer jsonb;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if new_pin is null or new_pin !~ '^[0-9]{6}$' then
    return jsonb_build_object('result', 'invalid');
  end if;
  if private.current_session_id() is null then
    return jsonb_build_object('result', 'invalid');
  end if;

  -- Serializes setting and changing her PIN, including two first PINs at once.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('app_lock:' || me::text));

  if exists (select 1 from private.app_lock where user_id = me) then
    answer := private.check_pin_at(me, current_pin, now());
    if answer ->> 'result' <> 'ok' then
      return answer;
    end if;
    update private.app_lock
    set pin_hash = extensions.crypt(new_pin, extensions.gen_salt('bf', 10)), updated_at = now()
    where user_id = me;
    delete from private.trusted_sessions
    where user_id = me and session_id is distinct from private.current_session_id();
  else
    insert into private.app_lock (user_id, pin_hash)
    values (me, extensions.crypt(new_pin, extensions.gen_salt('bf', 10)));
    delete from private.trusted_sessions where user_id = me;
  end if;

  perform private.trust_current_session(me);
  return jsonb_build_object('result', 'ok');
end;
$$;

-- Removes her PIN, after checking it.
create function public.remove_pin(current_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  answer jsonb;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  answer := private.check_pin_at(me, current_pin, now());
  if answer ->> 'result' <> 'ok' then
    return answer;
  end if;
  delete from private.trusted_sessions where user_id = me;
  delete from private.app_lock where user_id = me;
  return jsonb_build_object('result', 'ok');
end;
$$;

-- Every function starts with EXECUTE for PUBLIC: take it back, then grant
-- only what the app calls. Nothing in `private` is granted to anyone except
-- the history gate, which policies call on her behalf.
revoke all on function
  private.pin_cooldown(integer),
  private.pin_failures_at(private.app_lock, timestamptz),
  private.current_session_id(),
  private.session_is_trusted(uuid),
  private.trust_current_session(uuid),
  private.check_pin_at(uuid, text, timestamptz),
  private.may_read_history(),
  private.reset_pin(uuid),
  public.app_lock_status(),
  public.verify_pin(text),
  public.set_pin(text, text),
  public.remove_pin(text)
from public, anon, authenticated;

grant execute on function private.may_read_history() to authenticated;
grant execute on function
  public.app_lock_status(),
  public.verify_pin(text),
  public.set_pin(text, text),
  public.remove_pin(text)
to authenticated;
