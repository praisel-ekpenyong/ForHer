-- Her period day Logs, and what onboarding asked about her cycle (issue #5):
-- when her last period started and how long her cycle usually is, each of
-- which she may not know. A Log is one day's flow (light, medium, heavy or
-- very heavy) and nothing else yet; later tickets add pain and symptoms to
-- the same day's Log. There are deliberately no columns for sexual activity,
-- pregnancy tests or contraception (ADR-0007).
--
-- Rows arrive through the app's own sync (ADR-0005; src/sync/logSync.ts),
-- like Circle Members: the phone pushes each change with the time she made
-- it (`updated_at`) and pulls by the time the server accepted it
-- (`synced_at`). The most recent edit wins. Each Log's id is made on the
-- phone that first logged that day, and there is one row per day, so the
-- same day logged on two phones offline still becomes one Log (the upsert
-- conflicts on the day and takes the newer row's id).

-- What she told onboarding about her cycle, kept on her Profile so later
-- cycle rules can start from it. Both may be null: she may not know.
alter table public.profiles
  add column last_period_start date
    constraint last_period_start_is_plausible check (last_period_start >= date '1900-01-01'),
  add column typical_cycle_length smallint
    -- TYPICAL_CYCLE_MIN_DAYS / _MAX_DAYS in src/account/cycleInfo.ts.
    constraint typical_cycle_length_is_plausible check (typical_cycle_length between 15 and 90);

-- `complete_signup` takes her cycle answers now, and checks them itself, as
-- it checks her age: a last period start she remembers is a real day, not
-- in the future (Nigeria) and not before 1900, and a typical cycle length
-- she remembers is a plausible whole number of days. The three-argument
-- form goes away; existing callers use the defaults.
drop function public.complete_signup(text, date, text);

create function public.complete_signup(
  name text,
  born_on date,
  consent text,
  last_period_start date default null,
  typical_cycle_length smallint default null
)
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
  if last_period_start is not null and (last_period_start > today or last_period_start < date '1900-01-01') then
    raise exception 'Not a last period start' using errcode = '22023', hint = 'invalid_last_period_start';
  end if;
  if typical_cycle_length is not null and typical_cycle_length not between 15 and 90 then
    raise exception 'Not a typical cycle length' using errcode = '22023', hint = 'invalid_typical_cycle_length';
  end if;

  insert into public.profiles (user_id, display_name, year_of_birth, adult_confirmed, consent_version, last_period_start, typical_cycle_length)
  values (me, name, extract(year from born_on)::smallint, true, consent, last_period_start, typical_cycle_length)
  on conflict (user_id) do nothing;
  get diagnostics created = row_count;
  return created = 1;
end;
$$;

revoke all on function public.complete_signup(text, date, text, date, smallint) from public, anon;
grant execute on function public.complete_signup(text, date, text, date, smallint) to authenticated;

create table public.logs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id uuid not null,
  -- The day logged. A day that has not happened yet is refused by the
  -- trigger below; the app refuses it too.
  date date not null
    constraint date_is_plausible check (date >= date '1900-01-01'),
  flow text
    constraint known_flow check (flow in ('light', 'medium', 'heavy', 'very-heavy')),
  removed boolean not null default false,
  -- When she made this edit, by her phone's clock (never later than the server's).
  updated_at timestamptz not null,
  -- When the server accepted it: the cursor the app pulls by.
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  -- One Log per User per day (spec, data model).
  unique (user_id, date),
  constraint removed_keeps_no_flow check (
    case when removed then flow is null else flow is not null end
  )
);

-- Already on through the event trigger in the first migration; said again
-- here so the rule is visible next to the table.
alter table public.logs enable row level security;

-- A signed-in User reads her own Logs, adds them and changes them (removing
-- a day's flow is a change). Nothing for anyone signed out. She can't move a
-- row to another User or delete rows; Quick Wipe will delete them on the
-- server. `id` and `date` are in the update grant because the app's upsert
-- sets every column it sends, the conflict columns included.
--
-- Reconciled with App Lock (…_app_lock.sql, issue #14, which runs before
-- this migration): that migration no longer creates its own minimal logs
-- table, and its gate lives here instead -- every policy below also
-- requires a Profile and private.can_access_history(), so once she has set
-- a PIN a session that has not entered it can neither read nor write Logs.
-- With no PIN set can_access_history() is true and this is her own-rows
-- rule alone. There is deliberately no delete grant or policy.
revoke all on table public.logs from anon, authenticated;
grant select on table public.logs to authenticated;
grant insert (id, date, flow, removed, updated_at) on table public.logs to authenticated;
grant update (id, date, flow, removed, updated_at) on table public.logs to authenticated;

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

-- The most recent edit wins, as for preferences and Circle Members: a phone
-- whose clock runs ahead can't claim the future, and an edit no newer than
-- the stored one is skipped without an error.
create trigger logs_keep_most_recent
  before insert or update on public.logs
  for each row execute function private.keep_most_recent_edit();

-- Only today or earlier (Nigeria) can be logged, whoever is writing.
create function private.log_day_must_have_happened()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.date > (now() at time zone 'Africa/Lagos')::date then
    raise exception 'That day has not happened yet' using errcode = '22023', hint = 'future_log_date';
  end if;
  return new;
end;
$$;

create trigger logs_day_must_have_happened
  before insert or update on public.logs
  for each row execute function private.log_day_must_have_happened();
