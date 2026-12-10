-- Her Circle Members (spec, data model; issue #10): name, phone, channel,
-- her own wording per message kind, and the Circle Heads-up opt-in. Circle
-- Members never use ForHer (ADR-0001); this table only lets her Support
-- Circle follow her to a new phone. Nothing here is ever shown to anyone else.
--
-- Rows arrive through the app's own sync (ADR-0005; src/sync/circleSync.ts),
-- like preferences: the phone pushes each change with the time she made it
-- (`updated_at`) and pulls by the time the server accepted it (`synced_at`).
-- The most recent edit wins. Each Circle Member's id is made on the phone.
--
-- Removing a Circle Member keeps the row, so her other phones learn of the
-- removal, but wipes everything about the person: a removed row holds no
-- name, number, channel or wording.

-- The most-recent-edit trigger function from …_preferences.sql now serves
-- Circle Members too, so its name says what it does for both. Triggers refer
-- to it by identity, so the preferences trigger keeps working.
alter function private.keep_most_recent_preference() rename to keep_most_recent_edit;

-- Her own wording: an object from message kind (src/circle/wording.ts) to text.
create function private.is_wording(wording jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(wording) = 'object'
    and not exists (
      select 1
      from jsonb_each(wording) as entry
      where entry.key not in ('circle-invite', 'call-me', 'check-on-me', 'bring-food', 'bring-pads', 'medical-help')
        or jsonb_typeof(entry.value) <> 'string'
        -- WORDING_MAX in src/circle/wording.ts.
        or char_length(entry.value #>> '{}') > 500
    );
$$;

create table public.circle_members (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id uuid not null,
  -- One trimmed line of 1–60 characters.
  name text
    constraint name_is_one_trimmed_line check (
      char_length(name) between 1 and 60
      and name = btrim(name)
      and name !~ '[[:cntrl:]]'
    ),
  -- A Nigerian mobile number in international form (src/circle/phone.ts).
  phone text
    constraint phone_is_nigerian_mobile check (phone ~ '^\+234(?![78]00)[789][01][0-9]{8}$'),
  channel text
    constraint known_channel check (channel in ('whatsapp', 'sms')),
  wording jsonb not null default '{}'
    constraint wording_is_wording check (private.is_wording(wording)),
  heads_up boolean not null default false,
  removed boolean not null default false,
  -- When she made this edit, by her phone's clock (never later than the server's).
  updated_at timestamptz not null,
  -- When the server accepted it: the cursor the app pulls by.
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint removed_keeps_nothing check (
    case when removed
      then name is null and phone is null and channel is null and wording = '{}' and not heads_up
      else name is not null and phone is not null and channel is not null
    end
  )
);

-- Already on through the event trigger in the first migration; said again
-- here so the rule is visible next to the table.
alter table public.circle_members enable row level security;

-- A signed-in User reads her own Circle Members, adds them and changes them
-- (removing one is a change). Nothing for anyone signed out. She can't move a
-- row to another User or delete rows; Quick Wipe will delete them on the server.
-- `id` is in the update grant because the app's upsert sets every column it
-- sends, the conflict columns included.
revoke all on table public.circle_members from anon, authenticated;
grant select on table public.circle_members to authenticated;
grant insert (id, name, phone, channel, wording, heads_up, removed, updated_at) on table public.circle_members to authenticated;
grant update (id, name, phone, channel, wording, heads_up, removed, updated_at) on table public.circle_members to authenticated;

create policy "She reads only her own Circle Members"
  on public.circle_members for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "She adds only her own Circle Members"
  on public.circle_members for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "She changes only her own Circle Members"
  on public.circle_members for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- The most recent edit wins, as for preferences: a phone whose clock runs
-- ahead can't claim the future, and an edit no newer than the stored one is
-- skipped without an error.
create trigger circle_members_keep_most_recent
  before insert or update on public.circle_members
  for each row execute function private.keep_most_recent_edit();
