-- Apply after username_login. No historical data rewrite.
begin;
alter table public.provider_usage drop constraint provider_usage_provider_check,
 add constraint provider_usage_provider_check check(provider in ('Tavily','Exa','Gemini','Groq','OpenAI','Brave'));
create or replace function public.reserve_provider_call(provider_name text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  today date := (now() at time zone 'UTC')::date;
  cap integer := case when provider_name in ('Tavily','Exa') then 30 else 50 end;
begin
  if provider_name is null or provider_name not in ('Tavily','Exa','Gemini','Groq')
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

alter table public.leads
 add column verified_by uuid,
 add column verified_until date,
 add column review_reason text,
 add column revision int not null default 0,
 add column gate_reasons text[] not null default array['Verification required'],
 add column confidence text not null default 'Unverified';
grant update(verified_until,review_reason) on public.leads to authenticated;

create table public.qualification_history(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null,lead_id uuid not null,
 actor uuid default auth.uid(),created_at timestamptz not null default now(),revision int not null,
 version text not null check(version in ('v1','v2')),score int, v1 int,v2 int,reasons jsonb not null,
 gates text[] not null,confidence text not null,review_reason text,verified_until date,
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id) on delete cascade,
 unique(lead_id,revision)
);
create table public.claim_evidence(
 workspace_id uuid not null,lead_id uuid not null,revision int not null,
 claim text not null,source_url text not null,source_type text not null,published_at text,
 evidence_text text not null,verification_status text not null check(verification_status in
 ('verified','partially_verified','unverified','contradicted','expired')),
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id) on delete cascade,
 primary key(lead_id,revision,claim)
);
create table public.lead_feedback(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null,lead_id uuid not null,
 actor uuid not null default auth.uid(),created_at timestamptz not null default now(),
 category text not null check(category in ('Relevant lead','Irrelevant lead','Incorrect company information',
 'Incorrect buying signal','Weak evidence','Expired opportunity','Incorrect outreach')),
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id) on delete cascade
);
create table public.evaluation_runs(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces on delete cascade,
 created_at timestamptz not null default now(),experiment text not null check(experiment in ('A','B','C','D')),
 split text not null check(split in ('development','validation','test')), sample_size int not null check(sample_size>0),
 metrics jsonb not null check(jsonb_typeof(metrics)='object')
);
do $$
declare t text;
begin
 foreach t in array array['qualification_history','claim_evidence','lead_feedback','evaluation_runs'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public,anon,authenticated',t);
   execute format('grant select on public.%I to authenticated',t);
   execute format('create policy member_read on public.%I for select to authenticated using(public.is_workspace_member(workspace_id))',t);
   execute format('create index on public.%I(workspace_id)',t);
 end loop;
end $$;
grant insert(workspace_id,lead_id,category) on public.lead_feedback to authenticated;
create policy member_feedback on public.lead_feedback for insert to authenticated
 with check(actor=auth.uid() and public.is_workspace_member(workspace_id));
create index agent_runs on public.activity(workspace_id,created_at desc) where kind='Agents';
create view public.search_runs with(security_invoker=true) as
 select workspace_id,actor,created_at,detail from public.activity where kind='Agents';
grant select on public.search_runs to authenticated;

create function public.rubric_score(r jsonb,v text) returns int language sql immutable set search_path='' as $$
 select round(sum((x->>'rating')::int * case when v='v1' then 100 else
  case x->>'criterion' when 'service_fit' then 20 when 'requirement_evidence' then 25
  when 'buying_signals' then 20 when 'repeat_business' then 5 else 10 end end)::numeric /
  case when v='v1' then 28 else 4 end)::int from jsonb_array_elements(r) x
$$;
alter table public.leads drop constraint leads_valid_score,
 add constraint leads_valid_score check(
   coalesce(intelligence->>'version','v1') in ('v1','v2') and
   public.valid_qualification(case when lead_score is null then null else public.rubric_score(score_reasons,'v1') end,score_reasons,next_action)
   and (lead_score is null or (jsonb_array_length(score_reasons)=7 and
   lead_score=public.rubric_score(score_reasons,coalesce(intelligence->>'version','v1'))))
 ) not valid;

create function public.review_guard() returns trigger language plpgsql set search_path='' as $$
declare r jsonb; pages jsonb; checked boolean; k text; blocked boolean; limit_date date;
begin
 if tg_op='UPDATE' and (new.lead_score,new.score_reasons,new.research_facts,new.intelligence-'person'-'role'-'email'-'phone'-'contactSource'-'contactPage'-'contactSearch'-'contactEvidence',new.review_reason,new.verified_until)
 is not distinct from (old.lead_score,old.score_reasons,old.research_facts,old.intelligence-'person'-'role'-'email'-'phone'-'contactSource'-'contactPage'-'contactSearch'-'contactEvidence',old.review_reason,old.verified_until)
 then return new; end if;
 new.revision:=coalesce(old.revision,0)+1;
 new.verified_by:=null;
 new.gate_reasons:='{}';
 new.confidence:='Unverified';
 if tg_op='UPDATE' and old.lead_score is not null and not exists(select from public.workspace_members where user_id=auth.uid() and workspace_id=new.workspace_id and role='owner') then raise insufficient_privilege;end if;
 if new.lead_score is null then
   new.verified_until:=null; new.review_reason:=null;
   new.gate_reasons:=array['Research required'];return new;
 end if;
 checked:=new.review_reason is not null and length(trim(new.review_reason)) between 8 and 500;
 if (tg_op='UPDATE' and old.lead_score is not null or new.verified_until is not null)
 and (not checked or new.review_reason is not distinct from old.review_reason or
   not exists(select from public.workspace_members where user_id=auth.uid() and workspace_id=new.workspace_id and role='owner'))
 then raise insufficient_privilege using message='Owner review with a new reason required'; end if;
 pages:=coalesce(new.intelligence->'pages','[]');
 for r in select value from jsonb_array_elements(new.score_reasons) loop
   if (r->>'rating')::int>0 and (length(trim(r->>'evidence')) not between 8 and 500 or
     not exists(select from jsonb_array_elements(pages) p where p->>'url'=r->>'source'
      and strpos((p->>'title')||E'\n'||(p->>'snippet'),r->>'evidence')>0))
   then raise check_violation using message='Missing quotation';end if;
 end loop;
 foreach k in array array['service_fit','requirement_evidence','delivery_feasibility'] loop
   if not exists(select from jsonb_array_elements(new.score_reasons) r1 where r1->>'criterion'=k and (r1->>'rating')::int>=2)
   then new.gate_reasons:=array_append(new.gate_reasons,k);end if;
 end loop;
 if new.lead_score<60 then new.gate_reasons:=array_append(new.gate_reasons,'Score below 60');end if;
 if coalesce(new.intelligence->>'deadline','') ~ '^\d{4}-\d\d-\d\d' then
   limit_date:=left(new.intelligence->>'deadline',10)::date;
 end if;
 blocked:=(new.source_title||' '||new.source_snippet) ~* '\m(expired|closed for bids|contract awarded|cancelled|no longer accepting|submissions closed)\M'
   or limit_date<current_date or new.verified_until<current_date;
 if coalesce(new.intelligence->>'contradiction','')<>'' then new.gate_reasons:=array_append(new.gate_reasons,'Contradicted'); end if;
 if blocked then new.gate_reasons:=array_append(new.gate_reasons,'Expired or closed');end if;
 if new.verified_until is not null then
   if new.verified_until>current_date+30 or new.verified_until>limit_date
     or strpos(lower(new.source_title||' '||new.source_snippet),lower(new.company_name))=0
     or not exists(select from jsonb_array_elements(pages) p where p->>'url'=new.source_url
       and p->>'title'=new.source_title and p->>'snippet'=new.source_snippet)
   then raise check_violation using message='Confirm current source and deadline';end if;
   new.verified_by:=auth.uid();
   new.confidence:='Owner reviewed';
 else
   new.gate_reasons:=array_append(new.gate_reasons,'Verification required');
   if new.lead_score>0 then new.confidence:='Quoted';end if;
 end if;
 if cardinality(new.gate_reasons)>0 and new.status in ('qualified','awaiting_approval') then new.status:='under_research'; end if;
 return new;
end $$;
create trigger guard_review before insert or update on public.leads for each row execute function public.review_guard();

create function public.capture_review() returns trigger language plpgsql security definer set search_path='' as $$
declare r jsonb; page jsonb;
begin
 if new.revision is not distinct from old.revision then return new;end if;
 insert into public.qualification_history(workspace_id,lead_id,revision,version,score,v1,v2,reasons,gates,confidence,review_reason,verified_until)
 values(new.workspace_id,new.id,new.revision,coalesce(new.intelligence->>'version','v1'),new.lead_score,
 public.rubric_score(new.score_reasons,'v1'),public.rubric_score(new.score_reasons,'v2'),new.score_reasons,
 new.gate_reasons,new.confidence,new.review_reason,new.verified_until);
 for r in select value from jsonb_array_elements(new.score_reasons) where (value->>'rating')::int>0 loop
   select value into page from jsonb_array_elements(new.intelligence->'pages') where value->>'url'=r->>'source' limit 1;
   insert into public.claim_evidence values(new.workspace_id,new.id,new.revision,r->>'criterion',r->>'source',
    case when r->>'source' ~* '^https://[^/]+\.(gov|gov\.uk|gov\.in|nic\.in)/' then 'government' else 'web' end,
    page->>'published_at',r->>'evidence',case when 'Contradicted'=any(new.gate_reasons) then 'contradicted' when 'Expired or closed'=any(new.gate_reasons) then 'expired'
    when new.verified_by is not null then 'verified' else 'partially_verified' end);
 end loop;
 return new;
end $$;
create trigger capture_review after insert or update on public.leads for each row execute function public.capture_review();

alter table public.outreach_drafts add column revision int not null default 0,
 add column superseded boolean not null default false;
create or replace function public.check_outreach_stage() returns trigger
language plpgsql set search_path='' as $$
declare prospect public.leads;
begin
 select * into prospect from public.leads where id=new.lead_id and workspace_id=new.workspace_id for update;
 if not found then raise insufficient_privilege; end if;
 if prospect.status in ('won','lost') or coalesce(trim(prospect.research_facts),'')=''
    or coalesce(prospect.lead_score,0)<60 or cardinality(prospect.gate_reasons)>0
    or prospect.verified_by is null or prospect.verified_until is null or prospect.verified_until<current_date
 then raise exception 'Outreach requires verified research and open qualification'; end if;
 if tg_table_name='activity' then
   if not exists(select from public.outreach_drafts where id=new.draft_id and lead_id=new.lead_id
    and status='approved' and not superseded and revision=prospect.revision)
   then raise exception 'Choose an approved version'; end if;
 elsif tg_op='INSERT' then
   new.revision:=prospect.revision;
 elsif new.superseded or new.revision<>prospect.revision then raise exception 'Outdated draft';
 end if;
 return new;
end $$;
create function public.retire_versions() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.outreach_drafts set superseded=true where lead_id=new.lead_id and id<>new.id and not superseded;
 return new;
end $$;
create trigger retire_versions after insert on public.outreach_drafts for each row execute function public.retire_versions();

create function public.check_contact() returns trigger language plpgsql set search_path='' as $$
declare channel text;
begin
 if regexp_count(new.detail,'Business contact - ')<>1 then raise exception 'Choose one contact';end if;
 channel:=split_part(split_part(new.detail,'Business contact - ',2),' | ',1);
 if not exists(select from public.workspace_members where workspace_id=new.workspace_id and user_id=auth.uid() and role='owner') or new.detail not like 'Source - https% | %' or channel='' or
   (channel like '%@%' and not exists(select from public.leads where id=new.lead_id and workspace_id=new.workspace_id
    and intelligence->>'email'=channel and intelligence->>'contactSource'=split_part(substr(new.detail,10),' | ',1)
    and strpos(intelligence->>'contactEvidence',channel)>0))
 then raise exception 'Confirm a published business channel and its source'; end if;
 return new;
end $$;
create trigger published_contact before insert on public.activity for each row when(new.kind='Contact verified') execute function public.check_contact();
commit;
