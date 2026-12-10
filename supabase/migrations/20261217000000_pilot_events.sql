-- Pilot events and the saved pilot metrics (issue #20; ADR-0005: first-party
-- only, never health details; ADR-0004 has nothing to do with events).
--
-- `public.events` is deliberately tiny: an id made on her phone, her auth
-- user id (the pseudonymous User ID — the pilot queries below aggregate by
-- it and expose only counts), an event name from the closed list below, and
-- when it happened. There is no detail column and no free text anywhere:
-- "Support Request sent (kind only)" is carried inside the event name
-- itself (`support-request-sent:call-me`), the only payload-ish field, so
-- the schema provably cannot hold a health detail. The app side of the
-- enum is PILOT_EVENT_NAMES in src/events/events.ts (kept in step by
-- scripts/pilot-events-migration.test.ts).
--
-- Rows arrive through the app's own push-only sync (src/sync/eventSync.ts):
-- queued on her phone first, pushed when she is back online, never pulled
-- back. She may read her own rows and add her own; nobody updates or
-- deletes rows — Quick Wipe removes them with her account
-- (private.delete_user_data in …_quick_wipe.sql already enumerates
-- 'public.events', and user_id cascades from auth.users besides).

create table public.events (
  -- Made on the phone that recorded the event, so a retried push is one row.
  id uuid not null default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The closed pilot event list (issue #20). A Support Request's kind is in
  -- the value (`support-request-sent:<kind>`); nothing else is recorded.
  event_name text not null
    constraint known_pilot_event check (
      event_name in (
        'onboarding-completed',
        'circle-member-added',
        'circle-invite-sent',
        'support-request-sent:call-me',
        'support-request-sent:check-on-me',
        'support-request-sent:bring-food',
        'support-request-sent:bring-pads',
        'support-request-sent:medical-help',
        'acknowledgement-received',
        'comfort-mode-opened',
        'period-prep-opened',
        'doctor-report-generated',
        'quick-wipe',
        'plus-interest-tapped'
      )
    ),
  -- When it happened, by her phone's clock.
  occurred_at timestamptz not null,
  primary key (id)
);

-- Already on through the event trigger in the first migration; said again
-- here so the rule is visible next to the table.
alter table public.events enable row level security;

-- She reads and adds only her own events, and adding needs a Profile (like
-- everything else that syncs for her: nothing is stored before sign-up and
-- consent). `user_id` is not in the insert grant: it takes its default
-- (auth.uid()), so an event can only ever land on her own account. There is
-- deliberately no update or delete grant or policy: history she adds to,
-- removed only by Quick Wipe on the server.
revoke all on table public.events from anon, authenticated;
grant select on table public.events to authenticated;
grant insert (id, event_name, occurred_at) on table public.events to authenticated;

create policy "She reads only her own pilot events"
  on public.events for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "She adds only her own pilot events"
  on public.events for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
  );

-- The saved pilot queries (issue #20): one view per pilot target, each
-- returning (metric, numerator, denominator, percent). Definitions, stated
-- plainly so the numbers are never read as more than they are:
--
-- - Denominators are Users who finished onboarding (have a Profile), except
--   the Acknowledgement rate, whose denominator is requests (below).
-- - circle_member_added: Users with at least one `circle-member-added`
--   event, ever (adding then removing still counts as having added).
-- - support_request_sent: Users with at least one
--   `support-request-sent:<kind>` event, ever (any kind, Medical Help too).
-- - acknowledged: requests acknowledged, over requests that could be
--   acknowledged. No table records whether a Circle Member has a smartphone,
--   so the proxy is the request itself: an online request carries the
--   "On it" link (created_offline = false, token_hash set) and is the only
--   kind a Circle Member can tap; an offline SMS request carries no link and
--   is excluded rather than counted as unacknowledged. Counted over the
--   request/acknowledgement tables, not the events, because the rate is per
--   request. Target: >= 70%.
-- - logging_cycle_3: Users who logged a flow day starting their third
--   period, over all onboarded Users. Period starts follow the app's cycle
--   rules (src/cycle/rules.ts): a flow day after more than 10 flow-free days
--   starts a new period; the third such start is cycle 3's first day, and
--   logging it is logging in cycle 3. Recent joiners have not had time to
--   reach a third period yet, so early in the pilot this understates
--   retention for the founding cohort — it is the literal "% of Users"
--   reading of the target, kept honest rather than quietly re-based.
--   Targets: circle >= 60%, support request >= 40%, logging cycle 3 >= 50%.
--
-- These views aggregate across Users, so they are analyst queries, not app
-- surfaces: granted to service_role only (the dashboard SQL editor / a
-- service-role caller), revoked from anon and authenticated. Never widen
-- those grants without reopening what they reveal.

create view public.pilot_metric_circle_member_added as
with denominator as (
  select count(*)::bigint as users_total from public.profiles
),
numerator as (
  select count(distinct user_id)::bigint as users_with_event
  from public.events
  where event_name = 'circle-member-added'
)
select
  'circle_member_added'::text as metric,
  numerator.users_with_event as numerator,
  denominator.users_total as denominator,
  case when denominator.users_total = 0 then null
       else round(100.0 * numerator.users_with_event / denominator.users_total, 1) end as percent
from denominator, numerator;

create view public.pilot_metric_support_request_sent as
with denominator as (
  select count(*)::bigint as users_total from public.profiles
),
numerator as (
  select count(distinct user_id)::bigint as users_with_event
  from public.events
  where event_name like 'support-request-sent:%'
)
select
  'support_request_sent'::text as metric,
  numerator.users_with_event as numerator,
  denominator.users_total as denominator,
  case when denominator.users_total = 0 then null
       else round(100.0 * numerator.users_with_event / denominator.users_total, 1) end as percent
from denominator, numerator;

create view public.pilot_metric_acknowledged as
with link_requests as (
  select id, user_id
  from public.support_requests
  where not created_offline and token_hash is not null
),
acknowledged_requests as (
  select lr.id as request_id
  from link_requests as lr
  where exists (
    select 1 from public.acknowledgements as a
    where a.user_id = lr.user_id and a.request_id = lr.id
  )
)
select
  'acknowledged'::text as metric,
  (select count(*)::bigint from acknowledged_requests) as numerator,
  (select count(*)::bigint from link_requests) as denominator,
  case when (select count(*) from link_requests) = 0 then null
       else round(
         100.0 * (select count(*) from acknowledged_requests)
         / (select count(*) from link_requests),
         1
       ) end as percent;

create view public.pilot_metric_logging_cycle_3 as
with denominator as (
  select count(*)::bigint as users_total from public.profiles
),
flow_days as (
  select user_id, date
  from public.logs
  where not removed and flow is not null
),
marked as (
  select
    user_id,
    date,
    case
      when lag(date) over (partition by user_id order by date) is null then 1
      when date - lag(date) over (partition by user_id order by date) > 10 then 1
      else 0
    end as is_period_start
  from flow_days
),
starts as (
  select
    user_id,
    row_number() over (partition by user_id order by date) as start_number
  from marked
  where is_period_start = 1
),
numerator as (
  select count(distinct user_id)::bigint as users_with_event
  from starts
  where start_number = 3
)
select
  'logging_cycle_3'::text as metric,
  numerator.users_with_event as numerator,
  denominator.users_total as denominator,
  case when denominator.users_total = 0 then null
       else round(100.0 * numerator.users_with_event / denominator.users_total, 1) end as percent
from denominator, numerator;

revoke all on table public.pilot_metric_circle_member_added from public, anon, authenticated;
revoke all on table public.pilot_metric_support_request_sent from public, anon, authenticated;
revoke all on table public.pilot_metric_acknowledged from public, anon, authenticated;
revoke all on table public.pilot_metric_logging_cycle_3 from public, anon, authenticated;

grant select on table public.pilot_metric_circle_member_added to service_role;
grant select on table public.pilot_metric_support_request_sent to service_role;
grant select on table public.pilot_metric_acknowledged to service_role;
grant select on table public.pilot_metric_logging_cycle_3 to service_role;
