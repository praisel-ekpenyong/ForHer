-- Period Prep (issue #16): her setting, her push subscriptions, and the
-- daily job that runs the shared cycle rules over her synced Logs.
--
-- Period Prep is free (ADR-0004) and the notification is discreet: the
-- server job (supabase/functions/period-prep) sends "Your Comfort Mode is
-- ready" and nothing about periods; the wording is checked in
-- src/cycle/periodPrep.test.ts. Because a PWA cannot schedule local
-- notifications, the push comes from the server, so the server must know
-- her Period Window (ADR-0003) — it reads her synced Logs and her Profile
-- cycle answers with the service role, bypassing row-level security. Row-
-- level security here protects the rows from every other client.
--
-- Nothing is sent to a User whose period_prep_on is false, who has no
-- subscription, or whose cycle is Irregular (the rules then give no Period
-- Prep date; see src/cycle/periodPrep.ts).

-- Her Period Prep setting, on her Profile like her cycle answers (#5).
-- Off until she turns it on in Account Settings, which also stores her
-- push subscription (src/push/pushSubscription.ts).
alter table public.profiles
  add column period_prep_on boolean not null default false;

grant update (period_prep_on) on table public.profiles to authenticated;

-- Circle Heads-up wording (issue #16) joins the kinds she may word per
-- Circle Member; the database check learns the new kind with the app. The
-- constraint comes off and goes back on around the function replacement,
-- so existing rows are re-checked against the wider wording.
alter table public.circle_members drop constraint wording_is_wording;

create or replace function private.is_wording(wording jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(wording) = 'object'
    and not exists (
      select 1
      from jsonb_each(wording) as entry
      where entry.key not in ('circle-invite', 'call-me', 'check-on-me', 'bring-food', 'bring-pads', 'medical-help', 'circle-heads-up')
        or jsonb_typeof(entry.value) <> 'string'
        -- WORDING_MAX in src/circle/wording.ts.
        or char_length(entry.value #>> '{}') > 500
    );
$$;

alter table public.circle_members
  add constraint wording_is_wording check (private.is_wording(wording));

-- Her Web Push subscriptions, one row per browser/phone she enabled
-- Period Prep on. The endpoint is the push service's URL for that browser;
-- p256dh/auth are its subscription keys (never secrets of hers, but they
-- can reach her lock screen, so only she may read them). Deleting her
-- account deletes them with everything else (Quick Wipe, issue #18).
create table public.push_subscriptions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null
    constraint endpoint_is_https_url check (
      char_length(endpoint) between 10 and 2000 and endpoint like 'https://%'
    ),
  p256dh text not null
    constraint p256dh_is_a_key check (
      char_length(p256dh) between 20 and 500 and p256dh ~ '^[A-Za-z0-9_-]+$'
    ),
  auth text not null
    constraint auth_is_a_key check (
      char_length(auth) between 10 and 200 and auth ~ '^[A-Za-z0-9_-]+$'
    ),
  created_at timestamptz not null default now(),
  primary key (user_id, endpoint)
);

-- Already on through the event trigger in the first migration; said again
-- here so the rule is visible next to the table.
alter table public.push_subscriptions enable row level security;

-- A signed-in User stores, reads, changes and removes only her own push
-- subscriptions, and only once she has a Profile (the unfinished-account
-- rule from …_unfinished_accounts.sql). Nothing for anyone signed out.
-- `endpoint` is in the update grant because the app's upsert sets every
-- column it sends, the conflict columns included.
revoke all on table public.push_subscriptions from anon, authenticated;
grant select on table public.push_subscriptions to authenticated;
grant insert (endpoint, p256dh, auth) on table public.push_subscriptions to authenticated;
grant update (endpoint, p256dh, auth) on table public.push_subscriptions to authenticated;
grant delete on table public.push_subscriptions to authenticated;

create policy "She reads only her own push subscriptions"
  on public.push_subscriptions for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "She stores only her own push subscriptions"
  on public.push_subscriptions for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
  );

create policy "She changes only her own push subscriptions"
  on public.push_subscriptions for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
  )
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
  );

create policy "She removes only her own push subscriptions"
  on public.push_subscriptions for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles where profiles.user_id = (select auth.uid()))
  );

-- The daily scheduled run (issue #16). pg_cron calls the Period Prep Edge
-- Function once a day (06:00 UTC, 07:00 in Nigeria) through pg_net. The
-- function's URL and the shared secret it requires are deployment config,
-- never committed values: set them on the hosted project (for example with
-- `alter database postgres set app.period_prep_job_url = ...` and the
-- matching `app.period_prep_cron_secret`, the secret also set as the
-- function's PERIOD_PREP_CRON_SECRET). Until both are set the scheduled
-- call does nothing, so applying this migration alone sends nothing.
-- pg_net is not present in every environment; its absence is noticed and
-- the rest of the migration still applies.
create extension if not exists pg_cron with schema pg_catalog;

do $$
begin
  create extension if not exists pg_net;
exception
  when others then
    raise notice 'pg_net unavailable: the daily Period Prep schedule is installed but its calls will fail until pg_net exists';
end;
$$;

create function private.invoke_period_prep_job()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  job_url text := current_setting('app.period_prep_job_url', true);
  job_secret text := current_setting('app.period_prep_cron_secret', true);
begin
  if job_url is null or job_url = '' or job_secret is null or job_secret = '' then
    raise notice 'Period Prep job not configured: set app.period_prep_job_url and app.period_prep_cron_secret';
    return;
  end if;
  perform net.http_post(
    url := job_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-period-prep-secret', job_secret
    ),
    body := jsonb_build_object('now', now()::text)
  );
end;
$$;

revoke all on function private.invoke_period_prep_job() from public, anon, authenticated;

select cron.schedule('period-prep-daily', '0 6 * * *', 'select private.invoke_period_prep_job()');
