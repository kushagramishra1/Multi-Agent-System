-- A company may hold multiple opportunities. An alias never transfers an approval.
create table public.company_identities(
 workspace_id uuid not null references public.workspaces on delete cascade,
 id uuid not null default gen_random_uuid(), legal_name text not null,
 primary key(workspace_id,id)
);
create table public.company_links(
 workspace_id uuid not null, company_id uuid not null, lead_id uuid not null,
 observed_name text not null, domain text not null, source_url text not null,
 confirmed_by uuid not null, confirmed_at timestamptz not null default now(),
 primary key(workspace_id,lead_id),
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id) on delete cascade,
 foreign key(workspace_id,company_id) references public.company_identities(workspace_id,id)
);
alter table public.company_identities enable row level security;
alter table public.company_links enable row level security;
revoke all on public.company_identities,public.company_links from public,anon,authenticated;
grant select on public.company_identities,public.company_links to authenticated;
create policy read_companies on public.company_identities for select to authenticated using(public.is_workspace_member(workspace_id));
create policy read_aliases on public.company_links for select to authenticated using(public.is_workspace_member(workspace_id));

create function public.link_company(l uuid,existing_lead uuid,source text) returns uuid
language plpgsql security definer set search_path='' as $$
declare p public.leads; canonical uuid; host text;
begin
 select * into strict p from public.leads where id=l for update;
 if not exists(select from public.workspace_members where workspace_id=p.workspace_id and user_id=auth.uid() and role='owner')
 then raise insufficient_privilege;end if;
 host:=lower(substring(source from '^https://([a-zA-Z0-9.-]+)(?:/|$)'));
 if host is null or host not like '%.%' or not exists(
  select from jsonb_array_elements(p.intelligence->'pages') page
  where page->>'url'=source and strpos(lower((page->>'title')||' '||(page->>'snippet')),lower(p.company_name))>0)
 then raise exception 'Choose a saved official page naming this company';end if;
 perform pg_advisory_xact_lock(hashtext(p.workspace_id::text));
 if existing_lead is not null then
  select company_id into strict canonical from public.company_links where workspace_id=p.workspace_id and lead_id=existing_lead;
 else
  select company_id into canonical from public.company_links where workspace_id=p.workspace_id
    and domain=host and lower(observed_name)=lower(p.company_name) group by company_id
    having (select count(distinct company_id) from public.company_links where workspace_id=p.workspace_id
     and domain=host and lower(observed_name)=lower(p.company_name))=1;
  if canonical is null then
    insert into public.company_identities(workspace_id,legal_name) values(p.workspace_id,p.company_name) returning id into canonical;
  end if;
 end if;
 insert into public.company_links(workspace_id,company_id,lead_id,observed_name,domain,source_url,confirmed_by)
 values(p.workspace_id,canonical,l,p.company_name,host,source,auth.uid());
 insert into public.activity(workspace_id,lead_id,kind,detail) values(p.workspace_id,l,'Company identity','Confirmed group '||canonical::text||' via '||host);
 return canonical;
end $$;
revoke all on function public.link_company from public,anon;
grant execute on function public.link_company to authenticated;