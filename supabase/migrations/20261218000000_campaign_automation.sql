begin;
-- Previously one search per workspace. Require fresh provider consent on old schedules.
alter table public.campaigns drop constraint campaigns_pkey,
  add column id uuid primary key default gen_random_uuid(),
  add column state text not null default 'queued',
  add column checkpoint text, add column last_success timestamptz,
  add column attempts integer not null default 0,
  add column providers text[] not null default '{}';
update public.campaigns set enabled=false where enabled;
alter table public.campaigns add constraint permitted_providers check (
  providers <@ array['Tavily','Exa','Gemini','Groq'] and
  (not enabled or (providers && array['Tavily','Exa'] and providers && array['Gemini','Groq']))
);
create unique index campaign_scope on public.campaigns
 (workspace_id,lower(trim(market)),lower(trim(service)),lower(trim(query)));
revoke update(workspace_id,user_id,query,market,service) on public.campaigns from authenticated;
grant insert(providers),update(providers) on public.campaigns to authenticated;
alter table public.activity add column campaign_id uuid references public.campaigns(id) on delete set null;

create or replace function public.save_agent_result(w uuid,p jsonb) returns boolean
language plpgsql security invoker set search_path='' as $$
declare lid uuid; ref text:=nullif(trim(p->'intel'->>'reference'),'');
begin
 perform pg_advisory_xact_lock(hashtext(w::text));
 if exists(select from public.leads where workspace_id=w and
   (source_url=p->>'url' or (ref is not null and intelligence->>'reference'=ref) or
   (ref is null and lower(trim(company_name))=lower(trim(p->>'company'))))) then return false;end if;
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

create function public.retry_campaign(target uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.campaigns c set state='retry' where c.id=target and enabled and user_id=auth.uid()
  and exists(select from public.workspace_members m where m.workspace_id=c.workspace_id and m.user_id=auth.uid() and role='owner')
  and attempts<3 and (state='failed' or (state='running' and last_run<now()-interval '5 minutes'));
 if not found then raise exception 'Run unavailable or retry cap reached';end if;
end $$;
revoke all on function public.retry_campaign from public,anon;
grant execute on function public.retry_campaign to authenticated;

create function public.cancel_run() returns trigger language plpgsql set search_path='' as $$
begin
 if not new.enabled then new.state:='paused';new.checkpoint:='Paused by owner';
 elsif not old.enabled then new.state:='queued';end if;
 return new;
end $$;
create trigger cancel_run before update of enabled on public.campaigns for each row execute function public.cancel_run();

-- A claim is valid only for this campaign, owner and UTC day. Recheck consent
-- on every reservation and save so pausing also stops work already in progress.
revoke execute on function public.agent_worker from anon;
create function public.campaign_worker(secret text,op text,campaign uuid default null,
 claimed timestamptz default null,p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.campaigns; result jsonb; lid uuid; w uuid;
begin
 if not exists(select from kryntel_private.worker where hash=sha256(convert_to(secret,'UTF8')))
 then raise insufficient_privilege; end if;
 if op='claim' then
  update public.campaigns set state='running',checkpoint='Claimed',
   attempts=case when last_run>=date_trunc('day',now(),'UTC') then attempts+1 else 1 end,
   last_run=clock_timestamp() where id=(
   select c.id from public.campaigns c join public.workspace_members m using(workspace_id,user_id)
   where c.enabled and m.role='owner' and (c.state='retry' or c.last_run is null or c.last_run < date_trunc('day',now(),'UTC'))
   order by c.last_run nulls first,c.id limit 1 for update of c skip locked
  ) returning * into job;
  if not found then return null;end if;
  insert into public.activity(workspace_id,actor,campaign_id,kind,detail)
   values(job.workspace_id,job.user_id,job.id,'Campaign run',concat_ws(' / ',job.market,job.service,job.query));
  return to_jsonb(job);
 end if;
 select c.* into job from public.campaigns c join public.workspace_members m using(workspace_id,user_id)
 where c.id=campaign and c.enabled and m.role='owner' and c.last_run=claimed and c.state='running'
   and c.last_run>=date_trunc('day',now(),'UTC') for update of c for share of m;
 if not found then raise insufficient_privilege;end if;
 w:=job.workspace_id;
 perform set_config('request.jwt.claim.sub',job.user_id::text,true);
 if op='quota' then
  if not coalesce((p->>'provider')=any(job.providers),false) then raise insufficient_privilege;end if;
  if not public.reserve_provider_call(p->>'provider') then return 'false';end if;
  insert into public.activity(workspace_id,actor,campaign_id,kind,detail)
   values(w,job.user_id,job.id,'Provider attempt',p->>'provider');
 elsif op='existing' then
  select jsonb_agg(jsonb_build_object('company_name',company_name,'source_url',source_url,'intelligence',jsonb_build_object('reference',intelligence->>'reference')))
    into result from public.leads where workspace_id=w;
  return coalesce(result,'[]');
 elsif op='save' then
  if p ?| array['body','subject'] or p->>'service' is distinct from job.service
   then raise insufficient_privilege;end if;
  perform pg_advisory_xact_lock(hashtext(w::text));
  if exists(select from public.leads where workspace_id=w and source_url=p->>'url')
   or not public.save_agent_result(w,p) then return 'false';end if;
  select id into strict lid from public.leads where workspace_id=w and source_url=p->>'url';
  insert into public.activity(workspace_id,lead_id,actor,campaign_id,kind,detail)
   values(w,lid,job.user_id,job.id,'Campaign lead',p->>'company');
 elsif op='finish' then
  update public.campaigns set state=case when p->>'ok'='true' then 'completed' else 'failed' end,
   last_success=case when p->>'ok'='true' then now() else last_success end where id=campaign;
 elsif op='log' then
  update public.campaigns set checkpoint=left(p->>'message',300) where id=campaign;
  insert into public.activity(workspace_id,actor,campaign_id,kind,detail)
   values(w,job.user_id,job.id,'Agents',p->>'message');
 else raise exception 'Invalid operation';end if;
 return 'true';
end $$;
revoke all on function public.campaign_worker from public,authenticated;
grant execute on function public.campaign_worker to anon;

-- Store review decisions alongside the exact qualification revision.
alter table public.qualification_history add column decisions jsonb, add column eligibility text;
alter table public.leads add column last_verified_at timestamptz;
create function public.review_claims() returns trigger language plpgsql set search_path='' as $$
declare decisions jsonb; r jsonb; review jsonb; confirmed boolean;
begin
 if tg_op='UPDATE' and old.revision=new.revision then return new;end if;
 confirmed:=new.verified_by is not null;
 new.last_verified_at:=case when confirmed then now() end;
 if new.lead_score is null then return new;end if;
 decisions:=coalesce((new.intelligence->>'decisions')::jsonb,'{}'::jsonb);
 if jsonb_typeof(decisions)<>'object' then raise check_violation;end if;
 for r in select value from jsonb_array_elements(new.score_reasons) loop
  review:=decisions->(r->>'criterion');
  if review is not null and (not coalesce((review->>'decision') in ('Approve','Correct','Reject'),false)
    or length(trim(coalesce(review->>'reason',''))) not between 8 and 500
    or (review->>'decision'='Reject' and (r->>'rating')::int>0)) then
    raise check_violation using message='Invalid claim review';end if;
  if confirmed and (r->>'rating')::int>0 and review is null
   then raise check_violation using message='Review every positive claim';end if;
 end loop;
 if confirmed and (new.intelligence->>'eligibilityReview' is distinct from 'Eligible'
   or (new.source_title||' '||new.source_snippet) ~* '\m(canceled|bidding closed|withdrawn|award notice)\M')
 then raise check_violation using message='Verify eligibility and open status';end if;
 return new;
end $$;
create trigger review_claims before insert or update on public.leads for each row execute function public.review_claims();
create function public.review_snapshot() returns trigger language plpgsql security definer set search_path='' as $$
begin
 select (intelligence->>'decisions')::jsonb,intelligence->>'eligibilityReview'
 into new.decisions,new.eligibility from public.leads where id=new.lead_id;
 return new;
end $$;
create trigger review_snapshot before insert on public.qualification_history for each row execute function public.review_snapshot();
create function public.require_eligibility() returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select from public.leads where id=new.lead_id and workspace_id=new.workspace_id
   and last_verified_at is not null and intelligence->>'eligibilityReview'='Eligible')
 then raise exception 'Outreach requires a current eligibility review';end if;
 return new;
end $$;
create trigger require_eligibility before insert or update of status on public.outreach_drafts
 for each row execute function public.require_eligibility();
create trigger require_eligibility before insert on public.activity for each row when(new.kind='Sent')
 execute function public.require_eligibility();

-- Prepare only a first-contact draft after the owner has verified the evidence.
-- No model call, external channel, inferred requirement or commercial commitment.
create function public.prepare_verified_draft() returns trigger language plpgsql set search_path='' as $$
declare excerpt text;
begin
 if new.revision=old.revision or new.status<>'qualified' or new.verified_by is null
  or new.verified_until is null or new.verified_until<current_date or cardinality(new.gate_reasons)>0
  or coalesce(trim(new.research_facts),'')='' or not public.has_buyer_intent(new.score_reasons)
  or exists(select from public.activity where lead_id=new.id and kind='Sent')
 then return new;end if;
 select r->>'evidence' into excerpt from jsonb_array_elements(new.score_reasons) r
  where r->>'criterion'='buying_signals' and (r->>'rating')::int>=2
    and length(r->>'evidence') between 8 and 350
    and r->>'evidence' !~* '(@|https?:|ignore previous|system prompt)' limit 1;
 if excerpt is not null then
  insert into public.outreach_drafts(workspace_id,lead_id,subject,body)
   values(new.workspace_id,new.id,left(new.service||' enquiry',150),
    format(E'Hello,\n\nI saw this public reference\n“%s”\n\nIs this still a priority for your team? Would it be useful to discuss whether our %s experience fits the scope?\n\nBest,\nKryntel',excerpt,new.service));
 end if;
 return new;
end $$;
create trigger prepare_verified_draft after update on public.leads for each row
 execute function public.prepare_verified_draft();

-- An administrator designates the actual founder. A personal workspace or a new
-- owner account must never confer authority to approve buyer communication.
create table kryntel_private.founders (
 workspace_id uuid primary key,
 user_id uuid not null,
 foreign key(workspace_id,user_id) references public.workspace_members on delete cascade
);
revoke all on kryntel_private.founders from public,anon,authenticated;
create function public.is_founder(w uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from kryntel_private.founders f join public.workspace_members m using(workspace_id,user_id)
   where f.workspace_id=w and f.user_id=auth.uid() and m.role='owner')
$$;
revoke all on function public.is_founder from public,anon;
grant execute on function public.is_founder to authenticated;

alter table public.outreach_drafts add column approved_contact uuid references public.activity(id) on delete set null;
create function public.require_verified_recipient() returns trigger language plpgsql security definer set search_path='' as $$
declare contact public.activity;
begin
 select * into contact from public.activity where workspace_id=new.workspace_id and lead_id=new.lead_id
   and kind in ('Contact verified','Contact rejected') order by created_at desc,id limit 1;
 if contact.kind is distinct from 'Contact verified' or strpos(contact.detail,' | Permission - confirmed | ')=0
 then raise exception 'Verify the recipient and channel permission first';end if;
 if tg_table_name='outreach_drafts' then
   if not public.is_founder(new.workspace_id) or new.approved_by is distinct from auth.uid()
    then raise insufficient_privilege;end if;
   new.approved_contact:=contact.id;
 elsif not exists(select from public.outreach_drafts d
    join kryntel_private.founders f on f.workspace_id=d.workspace_id and f.user_id=d.approved_by
    join public.workspace_members m on m.workspace_id=f.workspace_id and m.user_id=f.user_id and m.role='owner'
    where d.id=new.draft_id and d.workspace_id=new.workspace_id and d.lead_id=new.lead_id
    and d.approved_contact=contact.id and d.status='approved' and not d.superseded)
 then raise exception 'Founder approval required for this recipient';end if;
 return new;
end $$;
create trigger approve_recipient before update of status on public.outreach_drafts for each row
 when(new.status='approved') execute function public.require_verified_recipient();
create trigger verify_recipient before insert on public.activity for each row when(new.kind='Sent')
 execute function public.require_verified_recipient();
commit;
