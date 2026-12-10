-- Her synced Preferences (spec, data model; issue #15): the meals she likes
-- and the essentials she uses. One row per User per list, each a list of ids
-- from the app's bundled content, so nothing here is free text.
--
-- Rows arrive through the app's own sync (ADR-0005; src/sync): the phone
-- pushes each changed list with the time she changed it (`updated_at`), and
-- pulls rows by the time the server accepted them (`synced_at`). The most
-- recent edit wins: an older one never overwrites a newer one.

create table public.preferences (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null
    constraint known_list check (key in ('liked-meals', 'essentials')),
  -- Ids only: lowercase letters, digits and dashes, and not too many of them.
  ids text[] not null default '{}'
    constraint ids_are_ids check (
      cardinality(ids) <= 100
      and array_position(ids, null) is null
      and (cardinality(ids) = 0 or array_to_string(ids, ',') ~ '^[a-z0-9-]{1,40}(,[a-z0-9-]{1,40})*$')
    ),
  -- When she made this edit, by her phone's clock (never later than the server's).
  updated_at timestamptz not null,
  -- When the server accepted it: the cursor the app pulls by.
  synced_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- Already on through the event trigger in the first migration; said again
-- here so the rule is visible next to the table.
alter table public.preferences enable row level security;

-- A signed-in User reads her own lists, adds them and changes them. Nothing
-- for anyone signed out. She can't move a row to another User or delete
-- rows; Quick Wipe will delete them on the server.
revoke all on table public.preferences from anon, authenticated;
grant select on table public.preferences to authenticated;
grant insert (key, ids, updated_at) on table public.preferences to authenticated;
grant update (key, ids, updated_at) on table public.preferences to authenticated;

create policy "She reads only her own preferences"
  on public.preferences for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "She adds only her own preferences"
  on public.preferences for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "She changes only her own preferences"
  on public.preferences for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- The most recent edit wins. A phone whose clock runs ahead can't claim the
-- future: its edit counts as made now. An edit no newer than the stored one
-- is skipped without an error; the phone then pulls the newer one, which it
-- hadn't seen (each phone dates a change after the version it holds).
create function private.keep_most_recent_preference()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := least(new.updated_at, now());
  if tg_op = 'UPDATE' and new.updated_at <= old.updated_at then
    return null;
  end if;
  new.synced_at := now();
  return new;
end;
$$;

create trigger preferences_keep_most_recent
  before insert or update on public.preferences
  for each row execute function private.keep_most_recent_preference();
