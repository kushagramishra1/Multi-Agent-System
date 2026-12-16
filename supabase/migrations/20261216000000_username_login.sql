-- Only the app server can resolve a username. Never return a list of addresses.
create schema if not exists login_private;
revoke all on schema login_private from public, anon, authenticated;
create table if not exists login_private.lookup_key (
  singleton boolean primary key default true check (singleton),
  digest bytea not null
);
revoke all on login_private.lookup_key from public, anon, authenticated;

create or replace function public.resolve_login_name(login_name text, lookup_key text)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from login_private.lookup_key k
    where k.digest = sha256(convert_to(lookup_key, 'UTF8'))
  ) then
    raise insufficient_privilege;
  end if;
  return (
    select min(email) from auth.users
    where deleted_at is null and email_confirmed_at is not null
      and lower(split_part(email, '@', 1)) = lower(login_name)
    having count(*) = 1
  );
end;
$$;
revoke all on function public.resolve_login_name(text,text) from public, authenticated;
grant execute on function public.resolve_login_name(text,text) to anon;
