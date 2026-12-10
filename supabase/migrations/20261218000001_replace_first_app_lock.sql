-- Replaces the first App Lock (…_app_lock.sql from 2026-12-11) with the one
-- in 20261218000000_app_lock.sql (issue #14, ADR-0009). The first one is
-- already on the hosted database, so it is taken apart here, not edited.
--
-- What changes for her:
-- - Trust belongs to a live auth session, checked against auth.sessions, not
--   to a 30-day grant. Signing out ends it; changing her PIN ends it for
--   every other session.
-- - A 6-digit PIN with escalating cooldowns instead of 4–6 digits and a flat
--   15 minutes.
-- - Logs, custom symptoms and Circle Members stay behind the PIN, through
--   private.may_read_history(). Circle Members are other people's names and
--   phone numbers: a new sign-in with only her email code must not get
--   them. A phone she has already unlocked keeps its copy, so Comfort Mode
--   still shows them there without the PIN (ADR-0009).
-- - Meal preferences (liked meals and essentials) are not her history and
--   no longer need the PIN.
-- - Signed-in Users lose USAGE on `private` again. Row-level security still
--   calls the private functions granted to them
--   (supabase/tests/app_lock_prerequisites.test.sql).
--
-- PINs set under the first App Lock are not carried over: they may be 4 or
-- 5 digits, and no real pilot User has one yet (#60). She sets a new one.

-- History gates: Logs, custom symptoms and Circle Members ask the new gate;
-- preferences keep only their own-rows and Profile checks.
alter policy "She reads only her own Logs"
  on public.logs
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and (select private.may_read_history())
    and not private.is_support_staff((select auth.uid()))
  );

alter policy "She adds only her own Logs"
  on public.logs
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and (select private.may_read_history())
    and not private.is_support_staff((select auth.uid()))
  );

alter policy "She changes only her own Logs"
  on public.logs
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and (select private.may_read_history())
    and not private.is_support_staff((select auth.uid()))
  )
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and (select private.may_read_history())
    and not private.is_support_staff((select auth.uid()))
  );

alter policy "She reads only her own custom symptoms"
  on public.custom_symptoms
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and (select private.may_read_history())
  );

alter policy "She adds only her own custom symptoms"
  on public.custom_symptoms
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and (select private.may_read_history())
  );

alter policy "She changes only her own custom symptoms"
  on public.custom_symptoms
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and (select private.may_read_history())
  )
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and (select private.may_read_history())
  );

alter policy "She reads only her own preferences"
  on public.preferences
  using ((select auth.uid()) = user_id);

alter policy "She adds only her own preferences"
  on public.preferences
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
  );

alter policy "She changes only her own preferences"
  on public.preferences
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
  );

alter policy "She reads only her own Circle Members"
  on public.circle_members
  using (
    (select auth.uid()) = user_id
    and (select private.may_read_history())
  );

alter policy "She adds only her own Circle Members"
  on public.circle_members
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and (select private.may_read_history())
  );

alter policy "She changes only her own Circle Members"
  on public.circle_members
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and (select private.may_read_history())
  );

-- Support admin (#19): the lookup and the reset use the new tables. The
-- reset is private.reset_pin, which clears her PIN, its attempt count and
-- cooldown, and every trusted session.
create or replace function public.admin_lookup_account(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  staff uuid := private.support_staff_caller();
  wanted text := lower(btrim(coalesce(p_email, '')));
  account_row record;
begin
  if wanted = '' or position('@' in wanted) = 0 then
    raise exception 'An email address' using errcode = '22023', hint = 'invalid_email';
  end if;
  select u.id as account_id, u.email as account_email, p.display_name as picked_name,
         p.user_id is not null as has_profile
  into account_row
  from auth.users as u
  left join public.profiles as p on p.user_id = u.id
  where lower(u.email) = wanted and u.deleted_at is null;
  if not found then
    perform private.record_staff_action(staff, 'lookup', null, null);
    return null;
  end if;
  perform private.record_staff_action(staff, 'lookup', account_row.account_id, null);
  return jsonb_build_object(
    'user_id', account_row.account_id,
    'email', account_row.account_email,
    'display_name', account_row.picked_name,
    'has_profile', account_row.has_profile,
    'has_app_lock_pin', exists (
      select 1 from private.app_lock where user_id = account_row.account_id
    )
  );
end;
$$;

create or replace function public.admin_reset_pin(p_target_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  staff uuid := private.support_staff_caller();
  had_pin boolean;
begin
  if p_target_user_id is null
    or not exists (
      select 1 from auth.users
      where id = p_target_user_id and deleted_at is null
    ) then
    raise exception 'No such account' using errcode = '22023', hint = 'account_not_found';
  end if;
  had_pin := exists (
    select 1 from private.app_lock where user_id = p_target_user_id
  );
  perform private.reset_pin(p_target_user_id);
  perform private.record_staff_action(staff, 'pin_reset', p_target_user_id, null);
  return jsonb_build_object('ok', true, 'had_pin', had_pin);
end;
$$;

-- Quick Wipe (#18): the list of everything that references her.
create or replace function private.delete_user_data(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table_name text;
  v_schema text;
  v_bare_name text;
begin
  foreach v_table_name in array array[
    'public.profiles',
    'public.preferences',
    'public.circle_members',
    'public.logs',
    'public.custom_symptoms',
    'public.acknowledgements',
    'public.support_requests',
    'public.push_subscriptions',
    -- App Lock's private tables (issue #14, ADR-0009): her PIN hash and
    -- attempt count, and the sessions she has unlocked.
    'private.app_lock',
    'private.trusted_sessions',
    'public.pending_account_deletions',
    -- Support admin (issue #19): her staff role row goes with her account.
    'public.support_staff',
    'public.staff_audit',
    -- #20 extension point: pilot events, when that table lands.
    'public.events'
  ]
  loop
    if to_regclass(v_table_name) is not null then
      v_schema := split_part(v_table_name, '.', 1);
      v_bare_name := split_part(v_table_name, '.', 2);
      if exists (
        select 1 from information_schema.columns
        where table_schema = v_schema and table_name = v_bare_name and column_name = 'user_id'
      ) then
        execute format('delete from %s where user_id = $1', v_table_name)
          using p_user_id;
      elsif v_table_name = 'public.staff_audit' then
        delete from public.staff_audit
        where target_user_id = p_user_id or staff_user_id = p_user_id;
      end if;
    end if;
  end loop;
end;
$$;

-- The first App Lock, now unused. The policies above no longer call
-- can_access_history(), so it can go; dropping it would fail otherwise.
drop function public.app_lock_status(text);
drop function public.set_app_lock_pin(text, text);
drop function public.verify_app_lock_pin(text, text);
drop function public.change_app_lock_pin(text, text, text);
drop function public.remove_app_lock_pin(text, text);
drop function private.can_access_history();
drop function private.check_pin(uuid, text);
drop function private.app_lock_caller(text);
drop function private.grant_unlock(uuid, text);
drop function private.register_device(uuid, text);
drop table private.pin_unlock_grants;
drop table private.trusted_devices;
drop table private.app_lock_credentials;

revoke usage on schema private from authenticated;
