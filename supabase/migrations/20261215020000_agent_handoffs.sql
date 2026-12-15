-- Store reviewed research pages with the manual qualification in one RLS-scoped update.
create function public.valid_intelligence(i jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare page jsonb;
begin
 if jsonb_typeof(i)<>'object' or octet_length(i::text)>120000 then return false; end if;
 if exists(select from jsonb_each(i) where key<>'pages' and jsonb_typeof(value)<>'string') then return false; end if;
 if not (i ? 'pages') then return true; end if;
 if jsonb_typeof(i->'pages')<>'array' or jsonb_array_length(i->'pages')>5 then return false; end if;
 for page in select value from jsonb_array_elements(i->'pages') loop
   if jsonb_typeof(page->'url') is distinct from 'string'
     or (page->>'url') !~* '^https?://[^/@[:space:]]+'
     or jsonb_typeof(page->'snippet') is distinct from 'string'
     or jsonb_typeof(page->'title') is distinct from 'string'
     then return false; end if;
 end loop;
 return true;
end $$;
alter table public.leads add constraint structured_research check(public.valid_intelligence(intelligence)) not valid;
grant update(intelligence) on public.leads to authenticated;

create function public.check_outreach_stage() returns trigger
language plpgsql set search_path='' as $$
declare prospect public.leads;
begin
 select * into prospect from public.leads where id=new.lead_id and workspace_id=new.workspace_id for share;
 if not found then raise insufficient_privilege; end if;
 if prospect.status in ('won','lost') or coalesce(prospect.research_facts,'') !~ '[^[:space:]]'
    or coalesce(prospect.lead_score,0)<60
    or not exists(select from jsonb_array_elements(prospect.score_reasons) r
                  where r->>'criterion'='service_fit' and (r->>'rating')::int>=2)
    or not exists(select from jsonb_array_elements(prospect.score_reasons) r
                  where r->>'criterion'='requirement_evidence' and (r->>'rating')::int>=1)
 then raise exception 'Outreach requires a researched open lead with a score of 60+, service fit of 2+ and requirement evidence'; end if;
 return new;
end $$;
create trigger require_qualification before insert or update of status on public.outreach_drafts
for each row execute function public.check_outreach_stage();
create trigger require_qualification_for_send before insert on public.activity
for each row when (new.kind='Sent') execute function public.check_outreach_stage();

-- Interactive runs use the caller's RLS session. Cron credentials remain server-only.
create function public.save_agent_result(w uuid,p jsonb) returns boolean
language plpgsql security invoker set search_path='' as $$
declare lid uuid;
begin
 perform pg_advisory_xact_lock(hashtext(w::text));
 if exists(select from public.leads where workspace_id=w and lower(trim(company_name))=lower(trim(p->>'company'))) then return false; end if;
 insert into public.leads(workspace_id,company_name,service,description,source_url,source_title,source_snippet,discovered_at)
 values(w,p->>'company',p->>'service',p->>'description',p->>'url',p->>'title',p->>'snippet',now())
 on conflict do nothing returning id into lid;
 if lid is null then return false; end if;
 update public.leads set research_facts=p->>'summary',research_hypothesis=p->>'hypothesis',
 next_action=p->>'nextAction',score_reasons=p->'reasons',lead_score=(p->>'score')::int,
 status=case when p->>'body' is not null then 'awaiting_approval' else 'under_research' end,
 intelligence=p->'intel' where id=lid;
 if not found then raise insufficient_privilege; end if;
 if p->>'body' is not null then
 insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(w,lid,p->>'subject',p->>'body'); end if;
 return true;
end $$;
revoke all on function public.save_agent_result from public,anon;
grant execute on function public.save_agent_result to authenticated;

create function public.agent_progress(w uuid,message text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_workspace_member(w) then raise insufficient_privilege; end if;
 insert into public.activity(workspace_id,kind,detail) values(w,'Agents',message);
end $$;
revoke all on function public.agent_progress from public,anon;
grant execute on function public.agent_progress to authenticated;
