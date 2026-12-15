-- Count attempts before dispatch, including provider errors. UTC daily caps
-- cover all accounts together, including newly registered personal workspaces.
create table public.provider_usage (
  usage_day date not null,
  provider text not null check (provider in ('Tavily','Brave','Gemini','OpenAI')),
  user_id uuid not null,
  attempts integer not null check (attempts > 0),
  primary key (usage_day, provider, user_id)
);
alter table public.provider_usage enable row level security;
revoke all on public.provider_usage from public, anon, authenticated;
grant select on public.provider_usage to authenticated;
create policy "Read own provider usage" on public.provider_usage for select to authenticated
  using (user_id = (select auth.uid()));

create function public.reserve_provider_call(provider_name text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  today date := (now() at time zone 'UTC')::date;
  cap integer := case when provider_name in ('Tavily','Brave') then 30 else 50 end;
begin
  if provider_name is null or provider_name not in ('Tavily','Brave','Gemini','OpenAI')
    or not exists (select 1 from public.workspace_members where user_id = caller)
    then return false;
  end if;
  perform pg_advisory_xact_lock(hashtext('kryntel:' || provider_name));
  if (select coalesce(sum(attempts),0) from public.provider_usage
      where usage_day = today and provider = provider_name) >= cap then return false; end if;
  insert into public.provider_usage (usage_day, provider, user_id, attempts)
    values (today, provider_name, caller, 1)
    on conflict (usage_day, provider, user_id) do update
      set attempts = public.provider_usage.attempts + 1
      where public.provider_usage.attempts < 15;
  return found;
end;
$$;
revoke all on function public.reserve_provider_call(text) from public, anon;
grant execute on function public.reserve_provider_call(text) to authenticated;

-- Preserve historical rows while enforcing evidence on future stage changes.
alter table public.leads add constraint scored_pipeline check (
  status in ('discovered','under_research','lost') or lead_score is not null
) not valid;

create function public.source_identity(link text) returns text
language sql immutable strict set search_path = '' as $$
  with parts as (select split_part(link,'#',1) as url),
  parsed as (select split_part(url,'?',1) as base, substring(url from '[?](.*)$') as params from parts)
  select lower(substring(base from '^[^:]+://[^/]+')) ||
    coalesce(nullif(regexp_replace(base, '^[^:]+://[^/]+',''),''),'/') ||
    coalesce((select '?' || string_agg(param,'&' order by ord)
      from unnest(string_to_array(params,'&')) with ordinality as t(param,ord)
      where param <> '' and split_part(param,'=',1) !~* '^(utm_.+|gclid|fbclid|msclkid)$'), '')
    from parsed;
$$;
create unique index leads_source_identity on public.leads(workspace_id, public.source_identity(source_url));
