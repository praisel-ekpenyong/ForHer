-- The full daily Log (issue #7), extending the Logs table from issue #5
-- (…_logs_and_cycle_info.sql) rather than replacing it: pain, where it
-- hurts, symptoms, mood, whether she took pain relief, and notes now sit on
-- the same day's Log as flow. Her own custom symptoms get their own table,
-- synced like Circle Members.
--
-- Pain relief is a yes/no only (`pain_relief_taken`): there is deliberately
-- no column for a medication name or a dose anywhere (ADR-0002). And there
-- are still no columns for sexual activity, pregnancy tests or
-- contraception (ADR-0007): a Log holds only what this migration adds.
--
-- A Log may now hold these fields with no flow at all -- a day she records
-- pain on is a Log. A row holding nothing she recorded is a removal
-- (`removed`), as before, so her other phones remove that day too.
--
-- Rows arrive through the app's own sync (ADR-0005; src/sync/logSync.ts and
-- src/sync/customSymptomSync.ts), like Circle Members: the phone pushes each
-- change with the time she made it (`updated_at`) and pulls by the time the
-- server accepted it (`synced_at`). The most recent edit wins.

-- What else she can record about a day. Each is nullable (or an empty list)
-- when she recorded nothing of that kind; the constraint further down says
-- a present Log holds at least one of them (flow included).
alter table public.logs
  -- 0–10, as she rated her pain (PAIN_SCORE_MIN/_MAX in src/logs/logs.ts).
  add column pain_score smallint
    constraint pain_score_is_0_to_10 check (pain_score between 0 and 10),
  -- Where it hurts, from the preset list (PAIN_LOCATIONS in src/logs/logs.ts).
  add column pain_locations text[] not null default '{}'
    constraint pain_locations_are_known check (
      pain_locations <@ array['lower-abdomen', 'lower-back', 'head', 'breasts', 'legs', 'elsewhere']::text[]
      and array_position(pain_locations, null) is null
    ),
  -- Preset symptom ids and her custom symptom ids (uuids): lowercase ids
  -- only, and not too many of them, as for preferences.
  add column symptom_ids text[] not null default '{}'
    constraint symptom_ids_are_ids check (
      cardinality(symptom_ids) <= 100
      and array_position(symptom_ids, null) is null
      and (cardinality(symptom_ids) = 0 or array_to_string(symptom_ids, ',') ~ '^[a-z0-9-]{1,40}(,[a-z0-9-]{1,40})*$')
    ),
  -- Her mood for the day, from the preset list (MOODS in src/logs/logs.ts).
  add column mood text
    constraint known_mood check (mood in ('low', 'okay', 'good')),
  -- Whether she took pain relief: yes/no only, never which drug or dose.
  add column pain_relief_taken boolean,
  -- Free-text notes, trimmed, at most NOTES_MAX characters (src/logs/logs.ts).
  add column notes text
    constraint notes_are_short_trimmed_text check (
      char_length(notes) between 1 and 1000 and notes = btrim(notes)
    );

-- A removed Log holds nothing she recorded; a present one holds at least
-- one thing (flow alone, as in issue #5, still counts).
alter table public.logs drop constraint removed_keeps_no_flow;

alter table public.logs
  add constraint removed_keeps_nothing_recorded check (
    case when removed
      then flow is null
        and pain_score is null
        and cardinality(pain_locations) = 0
        and cardinality(symptom_ids) = 0
        and mood is null
        and pain_relief_taken is null
        and notes is null
      else flow is not null
        or pain_score is not null
        or cardinality(pain_locations) > 0
        or cardinality(symptom_ids) > 0
        or mood is not null
        or pain_relief_taken is not null
        or notes is not null
    end
  );

-- The new columns join the insert/update grants; the policies from issue #5
-- are unchanged and already carry the Profile and App Lock gate
-- (private.can_access_history()) on reads and writes alike.
grant insert (pain_score, pain_locations, symptom_ids, mood, pain_relief_taken, notes) on table public.logs to authenticated;
grant update (pain_score, pain_locations, symptom_ids, mood, pain_relief_taken, notes) on table public.logs to authenticated;

-- Her custom symptoms: a name she chooses, beyond the preset list. Removing
-- one keeps the row, so her other phones learn of the removal, but wipes
-- its name.
create table public.custom_symptoms (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id uuid not null,
  -- One trimmed line of 1–60 characters (CUSTOM_SYMPTOM_NAME_MAX in
  -- src/logs/customSymptoms.ts).
  name text
    constraint name_is_one_trimmed_line check (
      char_length(name) between 1 and 60
      and name = btrim(name)
      and name !~ '[[:cntrl:]]'
    ),
  removed boolean not null default false,
  -- When she made this edit, by her phone's clock (never later than the server's).
  updated_at timestamptz not null,
  -- When the server accepted it: the cursor the app pulls by.
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint removed_keeps_no_name check (
    case when removed then name is null else name is not null end
  )
);

-- Already on through the event trigger in the first migration; said again
-- here so the rule is visible next to the table.
alter table public.custom_symptoms enable row level security;

-- A signed-in User reads her own custom symptoms, adds them and changes
-- them (removing one is a change). Nothing for anyone signed out. She
-- can't move a row to another User or delete rows; Quick Wipe will delete
-- them on the server. `id` is in the update grant because the app's upsert
-- sets every column it sends, the conflict columns included. Every policy
-- carries the same Profile and App Lock gate as Logs (issue #14, reconciled
-- in …_logs_and_cycle_info.sql).
revoke all on table public.custom_symptoms from anon, authenticated;
grant select on table public.custom_symptoms to authenticated;
grant insert (id, name, removed, updated_at) on table public.custom_symptoms to authenticated;
grant update (id, name, removed, updated_at) on table public.custom_symptoms to authenticated;

create policy "She reads only her own custom symptoms"
  on public.custom_symptoms for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
  );

create policy "She adds only her own custom symptoms"
  on public.custom_symptoms for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
    and private.can_access_history()
  );

create policy "She changes only her own custom symptoms"
  on public.custom_symptoms for update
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

-- The most recent edit wins, as for preferences, Circle Members and Logs.
create trigger custom_symptoms_keep_most_recent
  before insert or update on public.custom_symptoms
  for each row execute function private.keep_most_recent_edit();
