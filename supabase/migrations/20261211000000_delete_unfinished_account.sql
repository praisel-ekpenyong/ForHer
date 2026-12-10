-- Deletes the signed-in User's own account when she has no Profile yet
-- (issue #4).
--
-- Google sign-in creates an account on the server (her email, and the name
-- and picture Google shares) the moment she comes back from Google, before
-- ForHer can ask her age when she was signing in rather than signing up. If
-- she then turns out to be under 18, the app calls this so nothing about her
-- stays on the server: the promise sign-up makes (issue #3).
--
-- It only ever deletes an account without a Profile: someone who finished
-- signing up deletes her data through the data-deletion flow instead, never
-- by accident here. It returns whether an account was deleted.
create function public.delete_unfinished_account()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  deleted integer;
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;

  delete from auth.users
  where id = me
    and not exists (select 1 from public.profiles where user_id = me);
  get diagnostics deleted = row_count;
  return deleted = 1;
end;
$$;

revoke all on function public.delete_unfinished_account() from public, anon;
grant execute on function public.delete_unfinished_account() to authenticated;
