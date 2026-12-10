-- The Medical Help Request (spec, story 67; issue #13): the most serious
-- kind of Support Request (GLOSSARY). It is recorded in the same
-- `support_requests` table as the everyday kinds (…_support_requests.sql),
-- to every Circle Member at once, and takes the same paths: registered on
-- the server when she is online (which returns the "On it" token, stored
-- only as its hash), or made offline and queued in the app's outbox to sync
-- when she is back online. This migration only widens which kinds the
-- table accepts; nothing else about the records changes.
--
-- Timestamp: after every migration merged so far (…_support_requests.sql)
-- and after issue #12's acknowledgements migration
-- (20261212000000_acknowledgements.sql), whose slot was already taken when
-- this was written, so the two never share a prefix.

alter table public.support_requests drop constraint known_kind;

alter table public.support_requests
  add constraint known_kind check (kind in ('call-me', 'check-on-me', 'bring-food', 'bring-pads', 'medical-help'));
