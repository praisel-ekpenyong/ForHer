-- Her Profile (spec, data model; issue #3): display name, year of birth, the
-- adult flag and her consent. Later tickets add the rest of the Profile's
-- columns (cycle length, Period Prep, saved clinic, PIN hash).
--
-- Only the year of birth is stored. Her full date of birth reaches the
-- database once, as an argument to `complete_signup`, so the server can check
-- she is 18 or over itself; it is never written anywhere.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Shown to Circle Members in her messages. Always one trimmed line of 1–40
  -- characters (src/account/displayName.ts makes it so before it gets here).
  display_name text not null
    constraint display_name_is_one_trimmed_line check (
      char_length(display_name) between 1 and 40
      and display_name = btrim(display_name)
      and display_name !~ '[[:cntrl:]]'
    ),
  year_of_birth smallint not null
    constraint year_of_birth_is_plausible check (year_of_birth between 1900 and 2100),
  -- A Profile exists only for someone the server confirmed is 18 or over.
  adult_confirmed boolean not null
    constraint only_adults check (adult_confirmed),
  -- Which version of the consent wording she agreed to, and when (server time).
  consent_version text not null
    constraint consent_version_given check (consent_version <> ''),
  consent_given_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Already on through the event trigger in the first migration; said again
-- here so the rule is visible next to the table.
alter table public.profiles enable row level security;

-- Supabase grants every table to `anon` and `authenticated` by default. Take
-- that back and give a signed-in User only what she needs: read her Profile
-- and change her display name. She can't write her year of birth, adult flag
-- or consent directly; only `complete_signup` creates a Profile, after it has
-- checked her age.
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (display_name) on table public.profiles to authenticated;

create policy "She reads only her own profile"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "She changes only her own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function private.touch_updated_at();

-- Creates the signed-in User's Profile once she has passed the age check,
-- agreed to the consent wording and chosen a display name.
--
-- The age rule matches src/account/age.ts: 18 or over on today's date in
-- Nigeria, with a 29 February birthday falling on 1 March in other years.
-- Someone under 18 gets an error and nothing about them is stored.
--
-- Calling it again once her Profile exists changes nothing, so a retry after
-- a dropped connection is safe. It returns whether this call created the
-- Profile: false means she already had one (and it was left as it was), so
-- the app can tell her instead of claiming her new details were saved.
create function public.complete_signup(name text, born_on date, consent text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  today date := (now() at time zone 'Africa/Lagos')::date;
  created integer;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if born_on is null or born_on > today or born_on < date '1900-01-01' then
    raise exception 'Not a date of birth' using errcode = '22023', hint = 'invalid_date_of_birth';
  end if;
  if born_on > (today - interval '18 years')::date then
    raise exception 'ForHer is for adults' using errcode = '22023', hint = 'under_18';
  end if;

  insert into public.profiles (user_id, display_name, year_of_birth, adult_confirmed, consent_version)
  values (me, name, extract(year from born_on)::smallint, true, consent)
  on conflict (user_id) do nothing;
  get diagnostics created = row_count;
  return created = 1;
end;
$$;

revoke all on function public.complete_signup(text, date, text) from public, anon;
grant execute on function public.complete_signup(text, date, text) to authenticated;
