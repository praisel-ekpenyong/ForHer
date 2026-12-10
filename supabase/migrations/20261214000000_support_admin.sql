-- Support admin (issue #19): pilot staff, who handle the WhatsApp support
-- line, sign in with a dedicated staff account and can look up an account by
-- email, reset a User's App Lock PIN after identity checks, list her Circle
-- Members (names only, never numbers) and remove a Circle Member's phone
-- number when that person asks. Staff cannot read any Logs: there is no
-- grant or RPC here that returns Logs, and the Logs policies below refuse
-- staff accounts outright. Every action a staff account takes is written to
-- `staff_audit` (who, what, when, which account) by the functions below.
--
-- The staff role is a row in `support_staff`, checked on the server inside
-- each SECURITY DEFINER function — never by the UI alone. Normal Users and
-- signed-out visitors get 42501 from every function here. Granting the role
-- is a deliberate, dashboard-side act: create the staff member's dedicated
-- account (she signs up through the app like any User), then run
--   insert into public.support_staff (user_id) values ('<her account id>');
-- in the Supabase SQL editor. The table sits in `public` only so that act
-- (and local test seeding) can write it; it has no grants and no policies
-- for `anon`/`authenticated`, so the API can neither read nor write it —
-- only these definer functions, running as the owner, ever see it.
--
-- PIN reset is the mechanism App Lock (#14) deferred to this ticket: her
-- forgotten PIN is cleared on the server — credentials, failed tries and
-- lockout together, plus every live unlock grant and trusted device — so
-- she signs in and sets a new PIN herself. No new PIN is chosen for her,
-- and none is ever shown to staff (only its slow hash is stored, in
-- `private`, and these functions never return it).

create table public.support_staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Already on through the event trigger in the first migration; said again
-- here so the rule is visible next to the table. No policies, no grants:
-- deny-all for `anon` and `authenticated` (they get 42501 if they ask).
alter table public.support_staff enable row level security;
revoke all on table public.support_staff from public, anon, authenticated;

-- One row per staff action. Plain uuids, deliberately without foreign keys:
-- the record of who acted on which account survives either account
-- being deleted by an auth-user delete alone. Quick Wipe is the
-- exception: private.delete_user_data (…_quick_wipe.sql) deletes rows
-- referencing the wiped User by target_user_id/staff_user_id (#61).
-- Insert-only through the API — the definer functions below are the only
-- writers; staff may read back only their own rows, and nobody may change
-- or delete a row through the API.
create table public.staff_audit (
  id uuid primary key default gen_random_uuid(),
  staff_user_id uuid not null,
  action text not null
    constraint known_staff_action check (
      action in ('lookup', 'pin_reset', 'circle_members_list', 'circle_member_remove')
    ),
  -- The account acted on; null when a lookup found no account by that email.
  target_user_id uuid,
  circle_member_id uuid,
  created_at timestamptz not null default now()
);

alter table public.staff_audit enable row level security;

revoke all on table public.staff_audit from public, anon, authenticated;
grant select on table public.staff_audit to authenticated;

create index staff_audit_staff_created_idx
  on public.staff_audit (staff_user_id, created_at desc);
create index staff_audit_target_created_idx
  on public.staff_audit (target_user_id, created_at desc);

-- Whether an account holds the staff role. SECURITY DEFINER so a signed-in
-- caller can be checked without ever being able to read the table itself;
-- used by the functions below and by the row-level policies.
create function private.is_support_staff(me uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select me is not null
    and exists (select 1 from public.support_staff where user_id = me);
$$;

-- Staff read back only their own audit records (the policy is written here,
-- after the check it asks exists).
create policy "Staff read only their own audit records"
  on public.staff_audit for select
  to authenticated
  using (
    staff_user_id = (select auth.uid())
    and private.is_support_staff((select auth.uid()))
  );

-- The calling staff member's id, or an error a normal User cannot pass:
-- signed out, and signed in without the staff role, are both 42501.
create function private.support_staff_caller()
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
  if not private.is_support_staff(me) then
    raise exception 'Support staff only' using errcode = '42501', hint = 'not_support_staff';
  end if;
  return me;
end;
$$;

create function private.record_staff_action(
  staff uuid,
  action text,
  target uuid,
  member uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.staff_audit (staff_user_id, action, target_user_id, circle_member_id)
  values (staff, action, target, member);
end;
$$;

-- For the support screens (src/admin): is this signed-in account staff?
-- Says only that — the functions below are the enforcement.
create function public.admin_is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_support_staff(auth.uid());
$$;

-- Finds an account by its email, for staff only. Answers the minimum a
-- support conversation needs: which account it is, the name she picked,
-- whether she finished signing up, and whether an App Lock PIN is set.
-- Never a Log, a phone number, or anything else. A lookup that finds
-- nothing is still audited (with no target), so probing leaves a record.
create function public.admin_lookup_account(p_email text)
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
      select 1 from private.app_lock_credentials where user_id = account_row.account_id
    )
  );
end;
$$;

-- Her Circle Members as staff may see them: names and channels, never the
-- phone numbers themselves — staff need to know which person asked, and
-- nothing more. Removed members are included (with no name) so staff can
-- see a number is already gone. Listing is audited like every other action.
create function public.admin_circle_members(p_target_user_id uuid)
returns table (
  circle_member_id uuid,
  member_name text,
  member_channel text,
  member_removed boolean,
  has_phone boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  staff uuid := private.support_staff_caller();
begin
  if p_target_user_id is null
    or not exists (
      select 1 from auth.users
      where id = p_target_user_id and deleted_at is null
    ) then
    raise exception 'No such account' using errcode = '22023', hint = 'account_not_found';
  end if;
  perform private.record_staff_action(staff, 'circle_members_list', p_target_user_id, null);
  return query
    select cm.id, cm.name, cm.channel, cm.removed, cm.phone is not null
    from public.circle_members as cm
    where cm.user_id = p_target_user_id
    order by cm.removed, cm.name;
end;
$$;

-- Resets a User's App Lock PIN after staff have checked her identity on the
-- support line (the check itself happens there; the support screen requires
-- staff to confirm it before this can be called, and the audit row records
-- that the reset happened). Clears the stored PIN together with her failed
-- tries and any lockout, and every unlock grant and trusted device, exactly
-- as removing the PIN herself does (…_app_lock.sql). With no PIN set, every
-- session can reach her Logs again; she sets a new PIN when she signs in.
create function public.admin_reset_pin(p_target_user_id uuid)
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
    select 1 from private.app_lock_credentials where user_id = p_target_user_id
  );
  delete from private.app_lock_credentials where user_id = p_target_user_id;
  delete from private.pin_unlock_grants where user_id = p_target_user_id;
  delete from private.trusted_devices where user_id = p_target_user_id;
  perform private.record_staff_action(staff, 'pin_reset', p_target_user_id, null);
  return jsonb_build_object('ok', true, 'had_pin', had_pin);
end;
$$;

-- Removes a Circle Member's phone number when that person asks staff to.
-- Removal is a tombstone, as when the User removes them herself (issue
-- #10): the row keeps nothing — no name, number, channel or wording — and
-- the change syncs to her phones like any other edit, dating it after the
-- version on file so the most-recent-edit trigger accepts it. Audited with
-- the Circle Member's id, including when the number was already gone.
create function public.admin_remove_circle_member(
  p_target_user_id uuid,
  p_circle_member_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  staff uuid := private.support_staff_caller();
  member_row public.circle_members%rowtype;
  already_removed boolean;
begin
  if p_target_user_id is null or p_circle_member_id is null then
    raise exception 'No such Circle Member' using errcode = '22023', hint = 'circle_member_not_found';
  end if;
  select * into member_row
  from public.circle_members
  where user_id = p_target_user_id and id = p_circle_member_id
  for update;
  if not found then
    raise exception 'No such Circle Member' using errcode = '22023', hint = 'circle_member_not_found';
  end if;
  already_removed := member_row.removed;
  if not already_removed then
    update public.circle_members
    set name = null,
        phone = null,
        channel = null,
        wording = '{}'::jsonb,
        heads_up = false,
        removed = true,
        updated_at = greatest(clock_timestamp(), member_row.updated_at + interval '1 millisecond')
    where user_id = p_target_user_id and id = p_circle_member_id;
  end if;
  perform private.record_staff_action(
    staff, 'circle_member_remove', p_target_user_id, p_circle_member_id
  );
  return jsonb_build_object('ok', true, 'removed', true, 'already_removed', already_removed);
end;
$$;

revoke all on function public.admin_is_staff() from public, anon;
revoke all on function public.admin_lookup_account(text) from public, anon;
revoke all on function public.admin_circle_members(uuid) from public, anon;
revoke all on function public.admin_reset_pin(uuid) from public, anon;
revoke all on function public.admin_remove_circle_member(uuid, uuid) from public, anon;
grant execute on function public.admin_is_staff() to authenticated;
grant execute on function public.admin_lookup_account(text) to authenticated;
grant execute on function public.admin_circle_members(uuid) to authenticated;
grant execute on function public.admin_reset_pin(uuid) to authenticated;
grant execute on function public.admin_remove_circle_member(uuid, uuid) to authenticated;

-- Helpers: only `is_support_staff` may be called by a signed-in caller (the
-- Logs policies and the audit policy below ask it while running as her);
-- the other two run only inside the definer functions above.
revoke all on function private.is_support_staff(uuid) from public, anon;
revoke all on function private.support_staff_caller() from public, anon, authenticated;
revoke all on function private.record_staff_action(uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function private.is_support_staff(uuid) to authenticated;

-- Staff cannot read Logs — enforced here, not by the UI. The three Logs
-- policies gain one more condition each: the caller must not hold the
-- staff role. A dedicated staff account therefore reads no Logs at all,
-- not even any of its own, and no staff function above returns any.
alter policy "She reads only her own Logs"
  on public.logs
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
    and not private.is_support_staff((select auth.uid()))
  );

alter policy "She adds only her own Logs"
  on public.logs
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
    and not private.is_support_staff((select auth.uid()))
  );

alter policy "She changes only her own Logs"
  on public.logs
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
    and not private.is_support_staff((select auth.uid()))
  )
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
    and not private.is_support_staff((select auth.uid()))
  );
