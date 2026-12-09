-- Every User-owned table is protected by row-level security (spec, data model).
-- Turn it on the moment any table is created in `public`, so a table can never
-- be reachable through the API before its policies are written. A table with
-- RLS on and no policies returns nothing to `anon` and `authenticated`.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.enable_rls_on_new_public_tables()
returns event_trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  created record;
begin
  for created in
    select object_identity
    from pg_event_trigger_ddl_commands()
    where object_type = 'table' and schema_name = 'public'
  loop
    execute format('alter table %s enable row level security', created.object_identity);
  end loop;
end;
$$;

create event trigger enable_rls_on_new_public_tables
  on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function private.enable_rls_on_new_public_tables();
