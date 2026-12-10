-- Unfinished accounts (issue #4): signed in, but no Profile yet, so no age
-- check or consent on record.

-- Nothing of hers is stored before she has a Profile.
alter policy "She adds only her own preferences"
  on public.preferences
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
  );

alter policy "She changes only her own preferences"
  on public.preferences
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
  );

alter policy "She adds only her own Circle Members"
  on public.circle_members
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
  );

alter policy "She changes only her own Circle Members"
  on public.circle_members
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
  );

-- ForHer never uses the name or picture Google shares, so they are dropped
-- before they are stored. Supabase writes them again on each Google sign-in,
-- hence triggers rather than a one-off clean-up.
create function private.drop_provider_details_from_user()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.raw_user_meta_data :=
    new.raw_user_meta_data - array['name', 'full_name', 'given_name', 'family_name', 'avatar_url', 'picture', 'custom_claims'];
  return new;
end;
$$;

create trigger drop_provider_details
  before insert or update on auth.users
  for each row execute function private.drop_provider_details_from_user();

create function private.drop_provider_details_from_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.identity_data :=
    new.identity_data - array['name', 'full_name', 'given_name', 'family_name', 'avatar_url', 'picture', 'custom_claims'];
  return new;
end;
$$;

create trigger drop_provider_details
  before insert or update on auth.identities
  for each row execute function private.drop_provider_details_from_identity();

-- Someone who leaves before finishing (including someone under 18 who closes
-- the app at the age question) is deleted a day after she last signed in.
-- Any account without a Profile counts, so one made by hand in the dashboard
-- goes too.
create function private.delete_abandoned_accounts()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users
  where coalesce(last_sign_in_at, created_at) < now() - interval '24 hours'
    and not exists (select 1 from public.profiles where profiles.user_id = users.id);
$$;

create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('delete-abandoned-accounts', '17 * * * *', 'select private.delete_abandoned_accounts()');
