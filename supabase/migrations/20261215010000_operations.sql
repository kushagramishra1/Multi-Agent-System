alter table public.leads add column intelligence jsonb not null default '{}';
create table public.campaigns (
 workspace_id uuid primary key references public.workspaces on delete cascade,
 user_id uuid not null default auth.uid(), query text not null check(length(trim(query)) between 1 and 240),
 market text not null, service text not null, enabled boolean not null default false,
 last_run timestamptz, foreign key(workspace_id,user_id) references public.workspace_members on delete cascade
);
create table public.activity (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces on delete cascade,
 lead_id uuid, actor uuid default auth.uid(), created_at timestamptz not null default now(),
 kind text not null, detail text not null check(length(detail) between 1 and 3000),
 due date, amount numeric(14,2) check(amount>0), draft_id uuid references public.outreach_drafts,
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id) on delete cascade
);
create index activity_recent on public.activity(workspace_id,created_at desc);
create unique index one_send on public.activity(draft_id) where kind='Sent';
alter table public.activity enable row level security;
alter table public.campaigns enable row level security;
revoke all on public.activity, public.campaigns from public,anon,authenticated;
grant select on public.activity, public.campaigns to authenticated;
grant insert(workspace_id,user_id,query,market,service,enabled), update(workspace_id,user_id,query,market,service,enabled) on public.campaigns to authenticated;
create policy read_activity on public.activity for select to authenticated using(public.is_workspace_member(workspace_id));
create policy owner_schedule on public.campaigns for all to authenticated
using(user_id=auth.uid() and exists(select from public.workspace_members m where m.workspace_id=campaigns.workspace_id and m.user_id=auth.uid() and role='owner'));

create function public.record_event(w uuid,l uuid,k text,note text,d date default null,money_inr numeric default null,draft uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare target text;
begin
 if not public.is_workspace_member(w) or k not in ('Contact verified','Contact rejected','Project','Sent','Reply','Positive reply','Follow-up','Completed','Meeting','Proposal','Negotiation','Won','Lost','Revenue','Expense','Note')
 or (l is null and k<>'Expense') or (k in ('Follow-up','Meeting') and d is null)
 or (k in ('Revenue','Expense') and money_inr is null) then raise exception 'Invalid activity'; end if;
 if k='Sent' and not exists(select from public.outreach_drafts where id=draft and workspace_id=w and lead_id=l and status='approved')
 then raise exception 'Choose an approved version'; end if;
 insert into public.activity(workspace_id,lead_id,kind,detail,due,amount,draft_id)
 values(w,l,k,trim(note),d,case when k in ('Revenue','Expense') then money_inr end,case when k='Sent' then draft end);
 target:=case k when 'Sent' then 'contacted' when 'Reply' then 'reply_received' when 'Positive reply' then 'reply_received'
 when 'Meeting' then 'meeting_scheduled' when 'Proposal' then 'proposal_submitted' when 'Negotiation' then 'negotiation'
 when 'Won' then 'won' when 'Lost' then 'lost' end;
 if target is not null then
 update public.leads set status=target,updated_at=now() where id=l and workspace_id=w and status not in ('won','lost')
 and (k not in ('Sent','Reply','Positive reply') or status in ('discovered','under_research','qualified','awaiting_approval','contacted'));
 end if;
end $$;
revoke all on function public.record_event from public,anon;
grant execute on function public.record_event to authenticated;

create function public.log_pipeline() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='leads' then
 if tg_op='UPDATE' and new.status is distinct from old.status and new.status in ('contacted','reply_received','meeting_scheduled','proposal_submitted','negotiation','won','lost')
 and not exists(select from public.activity where lead_id=new.id and created_at=now() and
 case kind when 'Sent' then 'contacted' when 'Reply' then 'reply_received' when 'Positive reply' then 'reply_received'
 when 'Meeting' then 'meeting_scheduled' when 'Proposal' then 'proposal_submitted' when 'Negotiation' then 'negotiation'
 when 'Won' then 'won' when 'Lost' then 'lost' end=new.status)
 then raise exception 'Use Activity to record the outcome and update this stage'; end if;
 if tg_op='INSERT' or new.status is distinct from old.status or new.lead_score is distinct from old.lead_score then
 insert into public.activity(workspace_id,lead_id,kind,detail) values(new.workspace_id,new.id,'Stage',new.status||coalesce(' · '||new.lead_score,''));
 end if;
 else
 insert into public.activity(workspace_id,lead_id,kind,detail,draft_id) values(new.workspace_id,new.lead_id,case when new.status='approved' then 'Approved' else 'Draft' end,new.subject,new.id);
 end if;
 return new;
end $$;
create trigger lead_history after insert or update on public.leads for each row execute function public.log_pipeline();
create trigger draft_history after insert or update on public.outreach_drafts for each row execute function public.log_pipeline();
revoke delete on public.leads,public.outreach_drafts from authenticated;

-- A dedicated capability for the background worker. No service-role key in the app.
create schema if not exists kryntel_private;
revoke all on schema kryntel_private from public,anon,authenticated;
create table kryntel_private.worker(hash bytea primary key);
create function public.agent_worker(secret text,op text,w uuid default null,u uuid default null,p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.campaigns; lid uuid; score int; result jsonb;
begin
 if not exists(select from kryntel_private.worker where hash=sha256(convert_to(secret,'UTF8'))) then raise exception 'Worker unavailable'; end if;
 if op='claim' then
 update public.campaigns c set last_run=now() where c.workspace_id=(
 select s.workspace_id from public.campaigns s join public.workspace_members m using(workspace_id,user_id)
 where s.enabled and m.role='owner' and (s.last_run is null or s.last_run < date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')
 order by s.last_run nulls first limit 1 for update of s skip locked) returning * into job;
 if not found then return null; end if;
 return to_jsonb(job);
 end if;
 if not exists(select from public.workspace_members where workspace_id=w and user_id=u) then raise exception 'Workspace unavailable'; end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if op='quota' then return to_jsonb(public.reserve_provider_call(p->>'provider')); end if;
 if op='existing' then
 select jsonb_agg(company_name) into result from public.leads where workspace_id=w;
 return coalesce(result,'[]');
 end if;
 if op='save' then
 perform pg_advisory_xact_lock(hashtext(w::text));
 if exists(select from public.leads where workspace_id=w and lower(trim(company_name))=lower(trim(p->>'company'))) then return 'false'; end if;
 score:=(p->>'score')::int;
 insert into public.leads(workspace_id,company_name,service,description,source_url,source_title,source_snippet,discovered_at,
 research_facts,research_hypothesis,next_action,score_reasons,lead_score,status,intelligence)
 values(w,p->>'company',p->>'service',p->>'description',p->>'url',p->>'title',p->>'snippet',now(),
 p->>'summary',p->>'hypothesis',p->>'nextAction',p->'reasons',score,case when p->>'body' is not null then 'awaiting_approval' else 'under_research' end,p->'intel')
 on conflict do nothing returning id into lid;
 if lid is null then return 'false'; end if;
 if p->>'body' is not null then
 insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(w,lid,p->>'subject',p->>'body'); end if;
 elsif op<>'log' then raise exception 'Invalid operation'; end if;
 insert into public.activity(workspace_id,lead_id,kind,detail) values(w,lid,'Agents',p->>'message');
 return 'true';
end $$;
revoke all on function public.agent_worker from public,authenticated;
grant execute on function public.agent_worker to anon;
