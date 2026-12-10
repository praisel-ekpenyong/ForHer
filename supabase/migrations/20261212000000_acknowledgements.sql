-- Acknowledgements (spec, module 5; issue #12): a Circle Member's "On it"
-- tap on the public page behind a Support Request's link. The link carries
-- an unguessable token (issue #11, /on-it/<token>); only its SHA-256 hash is
-- stored on the request, and the link stops working 24 hours after the
-- server accepted the request. Tapping records a row here, against the
-- request, which she reads in her own sync like everything else
-- (src/sync/acknowledgementSync.ts) to refresh Sent to On it (and by whom).
--
-- The page is public — a Circle Member has no ForHer account (ADR-0001) —
-- so it is served by the two SECURITY DEFINER functions at the end, keyed
-- solely by the token's hash. They return the User's display name and the
-- discreet request text, and nothing else; an unknown or expired token
-- returns no rows at all, exactly like any other guess, so the functions
-- cannot be used to enumerate or read other people's requests. The tables
-- themselves stay closed: nothing for anyone signed out, her own
-- Acknowledgements only for her.

-- The request text as sent (without its link/location lines), so the page
-- can show the Circle Member the discreet text she was asked with. Kept by
-- `create_support_request` below; rows made offline (or before this) hold
-- none, and the page falls back to the usual wording for the kind.
alter table public.support_requests
  add column request_text text
    constraint request_text_is_sent_wording check (
      request_text is null or char_length(request_text) between 1 and 500
    );

-- `create_support_request` inserts it (it is SECURITY INVOKER, like every
-- table's grants). Direct inserts may name it too, on her own rows only.
grant insert (request_text) on table public.support_requests to authenticated;

-- Registration now also keeps the sent text, for the Acknowledgement page.
-- Same function as …_support_requests.sql, with the extra argument; the old
-- signature goes so there is exactly one way to register a request.
drop function public.create_support_request(uuid, text, uuid[], boolean, timestamptz);

create function public.create_support_request(
  request_id uuid,
  kind text,
  recipients uuid[],
  location_attached boolean,
  sent_at timestamptz,
  message_text text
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
    created_offline, token_hash, expires_at, created_at, request_text
  )
  values (
    request_id, kind, recipients, location_attached,
    false, encode(sha256(convert_to(new_token, 'UTF8')), 'hex'), link_expires_at, sent_at, message_text
  );

  token := new_token;
  expires_at := link_expires_at;
  return next;
end;
$$;

revoke all on function public.create_support_request(uuid, text, uuid[], boolean, timestamptz, text) from public, anon;
grant execute on function public.create_support_request(uuid, text, uuid[], boolean, timestamptz, text) to authenticated;

-- Her Acknowledgements: one per Circle Member who tapped for a request.
-- `member_id`/`member_name` say who, when the request went to one Circle
-- Member (the way Comfort Mode sends): the server takes the name from her
-- Support Circle at tap time, so who it was survives her later renaming or
-- removing that Circle Member. A request sent to several people under one
-- link holds no member — the server cannot tell who tapped — and she sees
-- a plain "On it". Nothing here can be written from a phone: only the
-- "On it" functions below insert, and she only ever reads her own.
create table public.acknowledgements (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  request_id uuid not null,
  member_id uuid,
  -- The Circle Member's name at tap time, 1–60 characters like her own
  -- records of a name (src/circle/name.ts). Null with no member, or when
  -- she had already removed that Circle Member.
  member_name text
    constraint member_name_is_one_line check (
      member_name is null or char_length(member_name) between 1 and 60
    ),
  acknowledged_at timestamptz not null default now(),
  -- When the server accepted it: the cursor her app pulls by.
  synced_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint acknowledgement_answers_her_request
    foreign key (user_id, request_id)
    references public.support_requests (user_id, id) on delete cascade,
  constraint a_name_needs_a_member check (member_name is null or member_id is not null)
);

-- One tap per Circle Member per request, and one anonymous tap per request:
-- tapping "On it" twice records it once.
create unique index acknowledgements_one_tap_per_member
  on public.acknowledgements (user_id, request_id, member_id)
  where member_id is not null;
create unique index acknowledgements_one_anonymous_tap
  on public.acknowledgements (user_id, request_id)
  where member_id is null;

alter table public.acknowledgements enable row level security;

revoke all on table public.acknowledgements from anon, authenticated;
grant select on table public.acknowledgements to authenticated;

create policy "She reads only her own Acknowledgements"
  on public.acknowledgements for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- What the Acknowledgement page may see for a token: her display name, the
-- discreet request text, the kind (for the page's fallback wording) and
-- whether anyone has tapped yet. Nothing else about her — no user id, no
-- recipients, no location, nothing from her history. An unknown, malformed
-- or expired token returns no rows, so every dead link looks the same.
create function public.get_acknowledgement_request(token text)
returns table (display_name text, request_text text, kind text, acknowledged boolean)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if token is null or token !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  return query
    select p.display_name, sr.request_text, sr.kind,
           exists (
             select 1 from public.acknowledgements as a
             where a.user_id = sr.user_id and a.request_id = sr.id
           )
    from public.support_requests as sr
    join public.profiles as p on p.user_id = sr.user_id
    where sr.token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex')
      and sr.expires_at > now();
  return;
end;
$$;

-- Recording the tap: the same lookup, then one row in `acknowledgements`.
-- Who tapped is the request's only recipient, when there is one — the
-- link itself says no more than that, and the functions accept no request
-- or member to guess at. Tapping again changes nothing and answers the
-- same, and a dead token is answered with no rows, like the lookup.
create function public.record_acknowledgement(token text)
returns table (display_name text, request_text text, kind text, acknowledged boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  req record;
  sole_member uuid;
  sole_name text;
begin
  if token is null or token !~ '^[0-9a-f]{64}$' then
    return;
  end if;

  select sr.user_id as owner_id, sr.id as request_pk, sr.kind as request_kind,
         sr.request_text as sent_text, sr.recipient_member_ids as recipients,
         p.display_name as owner_name
  into req
  from public.support_requests as sr
  join public.profiles as p on p.user_id = sr.user_id
  where sr.token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex')
    and sr.expires_at > now();
  if not found then
    return;
  end if;

  if cardinality(req.recipients) = 1 then
    sole_member := req.recipients[1];
    select cm.name into sole_name
    from public.circle_members as cm
    where cm.user_id = req.owner_id and cm.id = sole_member and not cm.removed;
  end if;

  insert into public.acknowledgements (user_id, request_id, member_id, member_name)
  values (req.owner_id, req.request_pk, sole_member, sole_name)
  on conflict do nothing;

  display_name := req.owner_name;
  request_text := req.sent_text;
  kind := req.request_kind;
  acknowledged := true;
  return next;
end;
$$;

-- The page is public: anyone holding a token may call these, signed in or
-- not. Holding the token is the whole credential — both functions take
-- nothing else to guess with.
revoke all on function public.get_acknowledgement_request(text) from public, anon;
grant execute on function public.get_acknowledgement_request(text) to anon, authenticated;
revoke all on function public.record_acknowledgement(text) from public, anon;
grant execute on function public.record_acknowledgement(text) to anon, authenticated;
