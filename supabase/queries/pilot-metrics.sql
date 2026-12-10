-- Saved pilot queries (issue #20): the four pilot targets, as views created
-- by supabase/migrations/20261217000000_pilot_events.sql. Run this in the
-- Supabase SQL editor (or with a service-role connection): the views are
-- granted to service_role only, never to anon/authenticated, because they
-- aggregate across Users. Each returns (metric, numerator, denominator,
-- percent); percent is null while the denominator is 0.
--
-- Definitions (kept here and in the migration, so the numbers are never read
-- as more than they are):
--
-- * denominator for the three User rates = Users who finished onboarding
--   (have a Profile). Numerators count distinct Users, ever.
-- * circle_member_added — target >= 60%: at least one `circle-member-added`
--   event (adding then removing still counts as having added).
-- * support_request_sent — target >= 40%: at least one
--   `support-request-sent:<kind>` event, any kind including Medical Help.
-- * acknowledged — target >= 70% of requests to smartphone members: no
--   table records whether a Circle Member has a smartphone, so the proxy is
--   the link. An online request carries the "On it" link
--   (created_offline = false, token_hash set) and is the only kind that can
--   be tapped; offline SMS requests (no link) are excluded rather than
--   counted as unacknowledged. Counted per request over support_requests /
--   acknowledgements, not over events.
-- * logging_cycle_3 — target >= 50% of Users: logged a flow day starting
--   their third period. Period starts follow src/cycle/rules.ts (a flow day
--   after more than 10 flow-free days starts a new period). Recent joiners
--   have not had time to reach a third period yet, so early in the pilot
--   this understates retention for the founding cohort.

select * from public.pilot_metric_circle_member_added
union all
select * from public.pilot_metric_support_request_sent
union all
select * from public.pilot_metric_acknowledged
union all
select * from public.pilot_metric_logging_cycle_3;
