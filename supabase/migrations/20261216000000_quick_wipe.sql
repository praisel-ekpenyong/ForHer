-- Quick Wipe (issue #18): one-step deletion of all her ForHer data, from
-- her phone and the server (GLOSSARY: Quick Wipe).
--
-- The phone side (src/account/quickWipe.ts) wipes immediately, even
-- offline, and keeps one small record so the server deletion can finish:
-- a random deletion token minted at sign-in and registered here by hash.
-- `redeem_account_deletion` (callable signed out) deletes exactly the
-- account the token was minted for. No other account can be touched by a
-- token: the target user_id comes from the stored hash, never from the
-- caller.
--
-- Deletion itself is `private.delete_user_data`: the one enumerated list
-- of every User-owned table. Every table below already cascades from
-- auth.users (verified migration by migration), so deleting her auth user
-- would remove her rows by itself; the explicit deletes are defence in
-- depth, so a future table that forgets `on delete cascade` still cannot
-- keep her data. The list is guarded by to_regclass, so naming a table
-- that does not exist yet is safe.
--
-- EXTENSION POINT (#20, pilot events): when the events table lands, add
-- its name to the array in delete_user_data ('public.events' is already
-- named there, guarded). #20's ticket requires Quick Wipe to remove
-- events too; if events.user_id cascades from auth.users the explicit
-- delete is redundant but harmless, and if it does not, this list is what
-- removes them. src/account/quickWipe.test.ts derives the table list from
-- every migration and fails until each one is named here.

create extension if not exists pgcrypto with schema extensions;

-- Her standing deletion tokens, one per sign-in/device that minted one
-- (src/account/quickWipe.ts). Only the SHA-256 hash is kept; the plain
-- token lives only on her phone. Rows are revoked at normal sign-out,
-- consumed when she redeems, and removed with her account by cascade.
-- No grants and no policies: only the SECURITY DEFINER functions below
-- touch this table.
create table public.pending_account_deletions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

alter table public.pending_account_deletions enable row level security;

revoke all on table public.pending_account_deletions from public, anon, authenticated;

-- Deletes every row that references one User, table by table, then (in the
-- callers) her auth user. Acknowledgements go before Support Requests
-- because of their composite foreign key. Tables without a user_id column
-- are skipped by the loop: public.staff_audit (issue #19) names that array
-- entry only to say so — its rows are the support record of staff actions,
-- deliberately foreign-key-free so they survive either account's deletion,
-- and carry no health data. If erasure is ever required to reach it, delete
-- there by staff_user_id/target_user_id in this function.
create function private.delete_user_data(p_user_id uuid)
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
    -- App Lock's private tables (issue #14): her PIN hash, her trusted
    -- devices and her per-session unlock grants.
    'private.app_lock_credentials',
    'private.trusted_devices',
    'private.pin_unlock_grants',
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
      end if;
    end if;
  end loop;
end;
$$;

revoke all on function private.delete_user_data(uuid) from public, anon, authenticated;

-- Her token hash, computed the same way in every function below.
create function private.deletion_token_hash(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(convert_to(p_token, 'utf8'), 'sha256'), 'hex');
$$;

revoke all on function private.deletion_token_hash(text) from public, anon, authenticated;

-- Registers a deletion token for the signed-in User (minted at sign-in by
-- the app; see src/account/quickWipe.ts). The app sends the plain token
-- and only its hash is stored.
create function public.register_account_deletion_token(p_token text)
returns boolean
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
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 200 then
    raise exception 'A deletion token is needed' using errcode = '22023', hint = 'invalid_token';
  end if;
  insert into public.pending_account_deletions (user_id, token_hash)
  values (me, private.deletion_token_hash(p_token))
  on conflict (token_hash) do nothing;
  return true;
end;
$$;

-- Removes one of her tokens (normal sign-out on that phone). Only ever
-- her own rows.
create function public.revoke_account_deletion_token(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  removed integer;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if p_token is null then
    return false;
  end if;
  delete from public.pending_account_deletions
  where user_id = me and token_hash = private.deletion_token_hash(p_token);
  get diagnostics removed = row_count;
  return removed = 1;
end;
$$;

-- Quick Wipe from a signed-in phone (the online path): deletes her data
-- and her auth user in one step. Mirrors delete_unfinished_account
-- (issue #4), without the no-Profile condition.
create function public.delete_my_account()
returns boolean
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
  perform private.delete_user_data(me);
  delete from auth.users where id = me;
  return true;
end;
$$;

-- Quick Wipe finishing from a signed-out phone (the offline path, run on
-- reconnect): the token names the account, whatever account, if any, is
-- signed in on this phone now. An unknown token deletes nothing.
create function public.redeem_account_deletion(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
begin
  if p_token is null or char_length(p_token) < 32 then
    return false;
  end if;
  select user_id into target
  from public.pending_account_deletions
  where token_hash = private.deletion_token_hash(p_token);
  if target is null then
    return false;
  end if;
  perform private.delete_user_data(target);
  delete from auth.users where id = target;
  return true;
end;
$$;

revoke all on function public.register_account_deletion_token(text) from public, anon;
revoke all on function public.revoke_account_deletion_token(text) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
revoke all on function public.redeem_account_deletion(text) from public;

grant execute on function public.register_account_deletion_token(text) to authenticated;
grant execute on function public.revoke_account_deletion_token(text) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
-- Redemption happens signed out, on reconnect, so it must be callable by
-- anon as well as by whoever is signed in on the phone by then.
grant execute on function public.redeem_account_deletion(text) to anon, authenticated;
