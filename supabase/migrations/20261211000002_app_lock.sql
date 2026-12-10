-- App Lock (issue #14): a PIN that protects her history and Logs, checked on
-- the server and stored as a slow bcrypt hash (pgcrypto). After a few wrong
-- tries she is locked out for a while, on the server. A sign-in session
-- holds no Log access until the PIN unlocks it, so a new-device sign-in
-- cannot read Logs with only her email code (spec, Authentication).
--
-- The hash and attempts live in `private`, never readable through the API:
-- anyone holding a session token still cannot take the hash away to crack
-- a 4–6 digit PIN offline. Only the functions below touch them.
--
-- A forgotten PIN is reset by support after identity checks (spec, story
-- 99); that staff action belongs to the admin ticket, so there is no
-- self-service reset here.

create extension if not exists pgcrypto with schema extensions;

-- Mirrors of the client constants in src/applock/appLock.ts. The server is
-- authoritative: a modified app cannot guess around them.
--   PIN: 4–6 digits. Attempts before lockout: 5. Lockout: 15 minutes.

create table private.app_lock_credentials (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pin_hash text not null,
  failed_attempts integer not null default 0
    constraint failed_attempts_never_negative check (failed_attempts >= 0),
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Devices that have entered the PIN (or set it). A device id is made on the
-- phone and kept there (src/applock/device.ts); the server only records
-- that ForHer has seen it.
create table private.trusted_devices (
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id text not null
    constraint device_id_given check (char_length(device_id) between 1 and 200),
  first_seen_at timestamptz not null default now(),
  last_pin_verified_at timestamptz not null default now(),
  primary key (user_id, device_id)
);

-- A successful PIN entry unlocks Logs for one sign-in session, for a while.
-- Row-level security on history tables asks `can_access_history` below, so
-- this grant — created only by a correct PIN on the server — is what a
-- new-device session is missing.
create table private.pin_unlock_grants (
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null,
  device_id text not null,
  unlocked_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (user_id, session_id)
);

revoke all on table private.app_lock_credentials from public, anon, authenticated;
revoke all on table private.trusted_devices from public, anon, authenticated;
revoke all on table private.pin_unlock_grants from public, anon, authenticated;

create function private.current_session_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'session_id', '')::uuid;
$$;

create function private.register_device(me uuid, device text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.trusted_devices (user_id, device_id)
  values (me, device)
  on conflict (user_id, device_id) do update
    set last_pin_verified_at = now();
end;
$$;

-- 30 days: a phone she keeps using is not re-gated by the server every
-- time its token refreshes; a fresh sign-in (a new session) always is.
create function private.grant_unlock(me uuid, device text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.pin_unlock_grants (user_id, session_id, device_id, expires_at)
  values (me, private.current_session_id(), device, now() + interval '30 days')
  on conflict (user_id, session_id) do update
    set unlocked_at = now(),
        expires_at = now() + interval '30 days',
        device_id = excluded.device_id;
end;
$$;

-- Whether this sign-in session may read her history: always when she has
-- set no PIN, otherwise only with a live PIN unlock grant for the session.
create function private.can_access_history()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    return false;
  end if;
  if not exists (select 1 from private.app_lock_credentials where user_id = me) then
    return true;
  end if;
  return exists (
    select 1
    from private.pin_unlock_grants
    where user_id = me
      and session_id = private.current_session_id()
      and expires_at > now()
  );
end;
$$;

grant usage on schema private to authenticated;
grant execute on function private.can_access_history() to authenticated;

-- Checks a PIN against the stored slow hash, counting failures and locking
-- out after 5, and says what happened. The credential row is locked while
-- checking, so parallel guesses queue instead of racing the counter.
create function private.check_pin(me uuid, pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cred record;
  attempts integer;
  locked timestamptz;
begin
  select * into cred
  from private.app_lock_credentials
  where user_id = me
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'has_pin', false, 'locked', false,
      'attempts_remaining', 5, 'locked_until', null);
  end if;

  if cred.locked_until is not null and cred.locked_until > now() then
    return jsonb_build_object('ok', false, 'has_pin', true, 'locked', true,
      'attempts_remaining', 0, 'locked_until', cred.locked_until);
  end if;
  if cred.locked_until is not null then
    -- A lockout that has run out: she starts again with a clean count.
    update private.app_lock_credentials
    set failed_attempts = 0, locked_until = null, updated_at = now()
    where user_id = me;
    cred.failed_attempts := 0;
  end if;

  if extensions.crypt(pin, cred.pin_hash) = cred.pin_hash then
    update private.app_lock_credentials
    set failed_attempts = 0, locked_until = null, updated_at = now()
    where user_id = me;
    return jsonb_build_object('ok', true, 'has_pin', true, 'locked', false,
      'attempts_remaining', 5, 'locked_until', null);
  end if;

  attempts := cred.failed_attempts + 1;
  if attempts >= 5 then
    locked := now() + interval '15 minutes';
    update private.app_lock_credentials
    set failed_attempts = attempts, locked_until = locked, updated_at = now()
    where user_id = me;
    return jsonb_build_object('ok', false, 'has_pin', true, 'locked', true,
      'attempts_remaining', 0, 'locked_until', locked);
  end if;

  update private.app_lock_credentials
  set failed_attempts = attempts, updated_at = now()
  where user_id = me;
  return jsonb_build_object('ok', false, 'has_pin', true, 'locked', false,
    'attempts_remaining', 5 - attempts, 'locked_until', null);
end;
$$;

-- Who is calling, signed in and with a Profile, on a named device.
create function private.app_lock_caller(device text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if device is null or char_length(device) < 1 or char_length(device) > 200 then
    raise exception 'A device that ForHer has seen' using errcode = '22023', hint = 'invalid_device';
  end if;
  if not exists (select 1 from public.profiles where user_id = me) then
    raise exception 'Finish signing up first' using errcode = '42501', hint = 'no_profile';
  end if;
  return me;
end;
$$;

create function public.app_lock_status(p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  cred record;
  attempts_left integer;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  select * into cred from private.app_lock_credentials where user_id = me;
  if not found then
    return jsonb_build_object('has_pin', false, 'device_known', false, 'unlocked', true,
      'locked', false, 'attempts_remaining', 5, 'locked_until', null);
  end if;
  if cred.locked_until is not null and cred.locked_until <= now() then
    cred.locked_until := null;
    cred.failed_attempts := 0;
  end if;
  attempts_left := case when cred.locked_until is not null then 0 else 5 - cred.failed_attempts end;
  return jsonb_build_object(
    'has_pin', true,
    'device_known', exists (
      select 1 from private.trusted_devices
      where user_id = me and device_id = p_device_id
    ),
    'unlocked', private.can_access_history(),
    'locked', cred.locked_until is not null,
    'attempts_remaining', greatest(attempts_left, 0),
    'locked_until', cred.locked_until
  );
end;
$$;

create function public.set_app_lock_pin(p_pin text, p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.app_lock_caller(p_device_id);
begin
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' then
    raise exception 'A PIN is 4 to 6 digits' using errcode = '22023', hint = 'invalid_pin';
  end if;
  if exists (select 1 from private.app_lock_credentials where user_id = me) then
    raise exception 'A PIN is already set' using errcode = '22023', hint = 'pin_already_set';
  end if;
  insert into private.app_lock_credentials (user_id, pin_hash)
  values (me, extensions.crypt(p_pin, extensions.gen_salt('bf', 12)));
  perform private.register_device(me, p_device_id);
  perform private.grant_unlock(me, p_device_id);
  return jsonb_build_object('ok', true, 'has_pin', true);
end;
$$;

create function public.verify_app_lock_pin(p_pin text, p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.app_lock_caller(p_device_id);
  result jsonb := private.check_pin(me, p_pin);
begin
  if (result ->> 'ok')::boolean then
    perform private.register_device(me, p_device_id);
    perform private.grant_unlock(me, p_device_id);
  end if;
  return result;
end;
$$;

create function public.change_app_lock_pin(p_current_pin text, p_new_pin text, p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.app_lock_caller(p_device_id);
  result jsonb;
begin
  if p_new_pin is null or p_new_pin !~ '^[0-9]{4,6}$' then
    raise exception 'A PIN is 4 to 6 digits' using errcode = '22023', hint = 'invalid_pin';
  end if;
  result := private.check_pin(me, p_current_pin);
  if not (result ->> 'has_pin')::boolean then
    raise exception 'No PIN is set' using errcode = '22023', hint = 'no_pin_set';
  end if;
  if not (result ->> 'ok')::boolean then
    if (result ->> 'locked')::boolean then
      raise exception 'Too many wrong tries' using errcode = '22023', hint = 'pin_locked';
    end if;
    raise exception 'That PIN is not right' using errcode = '22023', hint = 'wrong_pin';
  end if;
  update private.app_lock_credentials
  set pin_hash = extensions.crypt(p_new_pin, extensions.gen_salt('bf', 12)),
      failed_attempts = 0, locked_until = null, updated_at = now()
  where user_id = me;
  perform private.register_device(me, p_device_id);
  perform private.grant_unlock(me, p_device_id);
  return jsonb_build_object('ok', true, 'has_pin', true);
end;
$$;

create function public.remove_app_lock_pin(p_current_pin text, p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.app_lock_caller(p_device_id);
  result jsonb := private.check_pin(me, p_current_pin);
begin
  if not (result ->> 'has_pin')::boolean then
    raise exception 'No PIN is set' using errcode = '22023', hint = 'no_pin_set';
  end if;
  if not (result ->> 'ok')::boolean then
    if (result ->> 'locked')::boolean then
      raise exception 'Too many wrong tries' using errcode = '22023', hint = 'pin_locked';
    end if;
    raise exception 'That PIN is not right' using errcode = '22023', hint = 'wrong_pin';
  end if;
  delete from private.app_lock_credentials where user_id = me;
  delete from private.pin_unlock_grants where user_id = me;
  delete from private.trusted_devices where user_id = me;
  return jsonb_build_object('ok', true, 'has_pin', false);
end;
$$;

revoke all on function public.app_lock_status(text) from public, anon;
revoke all on function public.set_app_lock_pin(text, text) from public, anon;
revoke all on function public.verify_app_lock_pin(text, text) from public, anon;
revoke all on function public.change_app_lock_pin(text, text, text) from public, anon;
revoke all on function public.remove_app_lock_pin(text, text) from public, anon;
grant execute on function public.app_lock_status(text) to authenticated;
grant execute on function public.set_app_lock_pin(text, text) to authenticated;
grant execute on function public.verify_app_lock_pin(text, text) to authenticated;
grant execute on function public.change_app_lock_pin(text, text, text) to authenticated;
grant execute on function public.remove_app_lock_pin(text, text) to authenticated;

-- Her history tables stay limited on a session that has not entered the
-- PIN once she has set one. No PIN set: untouched, as before.
alter policy "She reads only her own preferences"
  on public.preferences
  using ((select auth.uid()) = user_id and private.can_access_history());

alter policy "She adds only her own preferences"
  on public.preferences
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
  );

alter policy "She changes only her own preferences"
  on public.preferences
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
  );

alter policy "She reads only her own Circle Members"
  on public.circle_members
  using ((select auth.uid()) = user_id and private.can_access_history());

alter policy "She adds only her own Circle Members"
  on public.circle_members
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
  );

alter policy "She changes only her own Circle Members"
  on public.circle_members
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
  );

-- Logs (spec, data model): one per User per day. This ticket adds only the
-- row and its sync stamps, so App Lock has the history table its server
-- gate must protect; the logging ticket adds the rest of the fields and
-- the screens. The gate above is the point here.
create table public.logs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  logged_on date not null,
  flow text
    constraint known_flow check (flow in ('light', 'medium', 'heavy', 'very-heavy')),
  pain_score smallint
    constraint pain_score_is_0_to_10 check (pain_score between 0 and 10),
  symptoms text[] not null default '{}'
    constraint symptoms_are_ids check (
      cardinality(symptoms) <= 50
      and array_position(symptoms, null) is null
      and (cardinality(symptoms) = 0 or array_to_string(symptoms, ',') ~ '^[a-z0-9-]{1,40}(,[a-z0-9-]{1,40})*$')
    ),
  took_pain_relief boolean not null default false,
  notes text
    constraint notes_not_too_long check (char_length(notes) <= 500),
  updated_at timestamptz not null,
  synced_at timestamptz not null default now(),
  primary key (user_id, logged_on)
);

alter table public.logs enable row level security;

revoke all on table public.logs from anon, authenticated;
grant select on table public.logs to authenticated;
grant insert (logged_on, flow, pain_score, symptoms, took_pain_relief, notes, updated_at) on table public.logs to authenticated;
grant update (logged_on, flow, pain_score, symptoms, took_pain_relief, notes, updated_at) on table public.logs to authenticated;
grant delete on table public.logs to authenticated;

create policy "She reads only her own Logs"
  on public.logs for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
  );

create policy "She adds only her own Logs"
  on public.logs for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
  );

create policy "She changes only her own Logs"
  on public.logs for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
  )
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
  );

create policy "She removes only her own Logs"
  on public.logs for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
  );

create trigger logs_keep_most_recent
  before insert or update on public.logs
  for each row execute function private.keep_most_recent_edit();
