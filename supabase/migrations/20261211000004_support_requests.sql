-- Her Support Requests (spec, data model; issue #11): one record per request
-- she sends from Comfort Mode — its kind, who it went to, whether her
-- location was attached, and whether she made it offline. An online request
-- is registered through `create_support_request` below, which returns an
-- unguessable "On it" token for the message (issue #12's Acknowledgement
-- page) and stores only the token's SHA-256 hash here; the link expires 24
-- hours after the server accepts it. An offline request carries no token
-- and reaches the server later through the app's own sync (ADR-0005;
-- src/sync/supportRequestSync.ts), like Circle Members. Nothing here is
-- ever shown to anyone but her.
--
-- Acknowledgement itself is a later ticket (#12): it will add its own table
-- against these rows, looked up by `token_hash`.

create table public.support_requests (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Made on the phone that sent it, so the same request is the same row everywhere.
  id uuid not null,
  -- The everyday kinds she can choose for Comfort Mode (src/support-requests/composer.ts).
  -- The Medical Help Request (issue #13) widens this list when it lands.
  kind text not null
    constraint known_kind check (kind in ('call-me', 'check-on-me', 'bring-food', 'bring-pads')),
  -- The Circle Members it went to, by their ids in `circle_members`.
  recipient_member_ids uuid[] not null
    constraint recipients_are_members check (
      cardinality(recipient_member_ids) between 1 and 100
      and array_position(recipient_member_ids, null) is null
    ),
  -- Whether the message carried a map link to her location.
  location_attached boolean not null default false,
  -- Made without a server record (and so without an "On it" link), then
  -- queued for sync; her other phones learn of it when the push lands.
  created_offline boolean not null default false,
  -- SHA-256 of the "On it" token, hex-encoded. The token itself is never stored.
  token_hash text
    constraint token_hash_is_sha256 check (token_hash is null or token_hash ~ '^[0-9a-f]{64}$'),
  -- When the "On it" link stops working: 24 hours after an online request.
  expires_at timestamptz,
  -- When she sent it, by her phone's clock.
  created_at timestamptz not null,
  -- When the server accepted it: the cursor the app pulls by.
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint token_matches_how_it_was_made check (
    case when created_offline
      then token_hash is null and expires_at is null
      else token_hash is not null and expires_at is not null
    end
  )
);

-- A token belongs to one request, whoever's it is.
create unique index support_requests_token_hash on public.support_requests (token_hash)
  where token_hash is not null;

-- Already on through the event trigger in the first migration; said again
-- here so the rule is visible next to the table.
alter table public.support_requests enable row level security;

-- A signed-in User reads her own Support Requests and pushes the ones she
-- made offline. Nothing for anyone signed out. Records are history she adds
-- to, never edits: she can't change or delete rows (the offline push ignores
-- a record the server already has), and Quick Wipe will delete them on the
-- server. `id` is in the insert grant because the app's upsert sets every
-- column it sends, the conflict columns included.
revoke all on table public.support_requests from anon, authenticated;
grant select on table public.support_requests to authenticated;
grant insert (id, kind, recipient_member_ids, location_attached, created_offline, token_hash, expires_at, created_at)
  on table public.support_requests to authenticated;

create policy "She reads only her own Support Requests"
  on public.support_requests for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "She adds only her own Support Requests"
  on public.support_requests for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- Registers an online Support Request and returns its "On it" token: the
-- message she sends carries the link it builds, and only the token's hash is
-- stored here. Calling it needs a Profile, like everything else that syncs
-- for her: nothing is stored for an account that hasn't finished sign-up
-- and agreed to the consent wording.
create function public.create_support_request(
  request_id uuid,
  kind text,
  recipients uuid[],
  location_attached boolean,
  sent_at timestamptz
)
returns table (token text, expires_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  new_token text;
  link_expires_at timestamptz := now() + interval '24 hours';
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where user_id = me) then
    raise exception 'Finish setting up your account first' using errcode = '42501';
  end if;

  -- Unguessable, and returned exactly once, here: it never reaches a table.
  new_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  -- user_id takes its default (auth.uid()): the insert grant above, like every
  -- table's, does not name that column.
  insert into public.support_requests (
    id, kind, recipient_member_ids, location_attached,
    created_offline, token_hash, expires_at, created_at
  )
  values (
    request_id, kind, recipients, location_attached,
    false, encode(sha256(convert_to(new_token, 'UTF8')), 'hex'), link_expires_at, sent_at
  );

  token := new_token;
  expires_at := link_expires_at;
  return next;
end;
$$;

revoke all on function public.create_support_request(uuid, text, uuid[], boolean, timestamptz) from public, anon;
grant execute on function public.create_support_request(uuid, text, uuid[], boolean, timestamptz) to authenticated;
