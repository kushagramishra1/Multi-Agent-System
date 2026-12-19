begin;
-- Retain legacy campaigns while enabling named schedules with independent clocks.
drop index public.campaign_scope;
alter table public.campaigns
 add column name text check(length(trim(name)) between 1 and 100),
 add column local_time time default '03:00',
 add column zone text not null default 'UTC',
 add column frequency text not null default 'daily' check(frequency in ('daily','once')),
 add column settings jsonb not null default '{}' check(jsonb_typeof(settings)='object' and length(settings::text)<4000),
 add column next_run timestamptz,
 add column immediate boolean not null default false,
 add column created_at timestamptz not null default now(),
 add column updated_at timestamptz not null default now();
create unique index campaign_scope on public.campaigns(workspace_id,lower(trim(market)),lower(trim(service)),lower(trim(query))) where name is null;
grant insert(name,local_time,zone,settings,frequency),update(name,local_time,zone,settings,growth,query,market,service),delete on public.campaigns to authenticated;

create function public.next_search(zone_name text,wall time,base timestamptz) returns timestamptz
language sql stable set search_path='' as $$
 select ((base at time zone zone_name)::date+
  case when (((base at time zone zone_name)::date+wall) at time zone zone_name)<=base then 1 else 0 end+wall)
  at time zone zone_name
$$;
create table public.scheduled_search_runs(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces on delete cascade,
 schedule_id uuid not null, actor uuid not null, started timestamptz not null,
 finished timestamptz, state text not null, stage text, config jsonb not null,
 summary jsonb not null default '{}', unique(schedule_id,started)
);
alter table public.scheduled_search_runs enable row level security;
revoke all on public.scheduled_search_runs from public,anon,authenticated;
grant select on public.scheduled_search_runs to authenticated;
create policy view_runs on public.scheduled_search_runs for select to authenticated using(public.is_workspace_member(workspace_id));
alter table public.activity add column run_id uuid references public.scheduled_search_runs;
create index run_events on public.activity(run_id);
create function public.tag_run() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.campaign_id is not null then
 select r.id into new.run_id from public.scheduled_search_runs r where r.schedule_id=new.campaign_id and r.workspace_id=new.workspace_id
 and r.finished is null order by r.started desc limit 1;
 end if;
 return new;
end $$;
create trigger tag_run before insert on public.activity for each row execute function public.tag_run();

create function public.schedule_clock() returns trigger language plpgsql set search_path='' as $$
begin
 new.updated_at:=clock_timestamp();
 if new.local_time is null or new.local_time>='24:00'::time or not exists(select from pg_timezone_names where name=new.zone)
 then raise exception 'Choose an IANA time zone and execution time';end if;
 if tg_op='UPDATE' and old.state='running' and new.enabled then raise exception 'Pause the running search before editing';end if;
 new.immediate:=false;
 new.next_run:=case when not new.enabled then null when new.frequency='once' then now()
 else public.next_search(new.zone,new.local_time,now()) end;
 return new;
end $$;
create trigger schedule_clock before insert or update of enabled,name,zone,local_time,settings,query,market,service,growth,providers
 on public.campaigns for each row execute function public.schedule_clock();
update public.campaigns set next_run=public.next_search(zone,local_time,now()) where enabled;
create function public.queue_search(target uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.campaigns c set immediate=true,state='queued',checkpoint='Queued by owner'
 where c.id=target and c.user_id=auth.uid() and c.enabled and c.state<>'running' and not c.immediate
 and exists(select from public.workspace_members m where m.workspace_id=c.workspace_id and m.user_id=auth.uid() and m.role='owner');
 if not found then raise exception 'Schedule unavailable, paused or already queued';end if;
end $$;
revoke all on function public.queue_search from public,anon;
grant execute on function public.queue_search to authenticated;

create function public.close_search() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.state='running' and (tg_op='DELETE' or new.state in ('paused','retry')) then
   update public.scheduled_search_runs set finished=now(),state=case when tg_op='DELETE' or new.state='paused' then 'cancelled' else 'failed' end,
    stage='Cancelled or interrupted' where schedule_id=old.id and finished is null;
 end if;
 return null;
end $$;
create trigger close_search after update or delete on public.campaigns for each row execute function public.close_search();

create table public.ai_tasks(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null,user_id uuid not null default auth.uid(),
 prompt text not null check(length(prompt) between 1 and 1000), plan jsonb not null,
 parent uuid, status text not null check(status in ('draft','awaiting approval','queued','running','completed','partially completed','failed','cancelled')),
 saved boolean not null default false, approved_at timestamptz,started timestamptz,finished timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 stage text,results jsonb not null default '[]',error text,
 unique(workspace_id,user_id,id),foreign key(workspace_id,user_id) references public.workspace_members on delete cascade,
 foreign key(workspace_id,user_id,parent) references public.ai_tasks(workspace_id,user_id,id)
);
alter table public.ai_tasks enable row level security;
revoke all on public.ai_tasks from public,anon,authenticated;
grant select,insert,update(plan,status,saved,approved_at,started,finished,stage,results,error) on public.ai_tasks to authenticated;
create policy own_task on public.ai_tasks for all to authenticated using(user_id=auth.uid() and public.is_workspace_member(workspace_id));
create table public.task_events(
 id bigint generated always as identity primary key,workspace_id uuid not null,user_id uuid not null,task_id uuid not null,
 at timestamptz not null default clock_timestamp(),snapshot jsonb not null,
 foreign key(workspace_id,user_id,task_id) references public.ai_tasks(workspace_id,user_id,id) on delete cascade
);
alter table public.task_events enable row level security;
revoke all on public.task_events from public,anon,authenticated;
grant select on public.task_events to authenticated;
create policy own_history on public.task_events for select to authenticated using(user_id=auth.uid() and public.is_workspace_member(workspace_id));
create function public.task_timestamp() returns trigger language plpgsql set search_path='' as $$
begin
 new.updated_at:=clock_timestamp();
 if new.status='queued' and old.status<>'queued' then
   new.approved_at:=clock_timestamp();
   new.finished:=null;
 end if;
 return new;
end $$;
create trigger task_timestamp before update on public.ai_tasks for each row execute function public.task_timestamp();

create function public.task_audit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.task_events(workspace_id,user_id,task_id,snapshot) values(new.workspace_id,new.user_id,new.id,to_jsonb(new));
 return null;
end $$;
create trigger task_audit after insert or update on public.ai_tasks for each row execute function public.task_audit();


create or replace function public.campaign_worker_v2(secret text,op text,campaign uuid default null,
 claimed timestamptz default null,p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.campaigns; result jsonb; lid uuid; w uuid;
begin
 if not exists(select from kryntel_private.worker where hash=sha256(convert_to(secret,'UTF8')))
 then raise insufficient_privilege; end if;
 if op='claim' then
  perform pg_advisory_xact_lock(hashtext('kryntel.schedule.claim'));
  update public.campaigns set state=case when attempts<3 then 'retry' else 'failed' end,checkpoint='Worker interrupted'
   where enabled and state='running' and last_run<now()-interval '5 minutes';
  update public.scheduled_search_runs set state='failed',finished=now(),stage='Worker interrupted'
   where finished is null and started<now()-interval '5 minutes';
  update public.campaigns set state='running',checkpoint='Claimed',
   attempts=case when state='retry' then attempts+1 else 1 end,
   immediate=false,
   next_run=case when frequency='once' then null when next_run<=now() then public.next_search(zone,local_time,now()) else next_run end,
   last_run=clock_timestamp() where id=(
   select c.id from public.campaigns c join public.workspace_members m using(workspace_id,user_id)
   where c.enabled and m.role='owner' and c.state<>'running'
    and (c.state='retry' or c.immediate or (c.name is not null and c.next_run<=now()) or
     (c.name is null and (c.last_run is null or (c.next_run<=now() and c.last_run<date_trunc('day',now(),'UTC')))))
    and not exists(select from public.campaigns x where x.workspace_id=c.workspace_id and x.state='running' and (c.name is not null or x.name is not null))
   order by c.last_run nulls first,c.id limit 1 for update of c skip locked
  ) returning * into job;
  if not found then return null;end if;
  insert into public.scheduled_search_runs(workspace_id,schedule_id,actor,started,state,config,stage)
    values(job.workspace_id,job.id,job.user_id,job.last_run,'running',to_jsonb(job),'Claimed');
  insert into public.activity(workspace_id,actor,campaign_id,kind,detail)
   values(job.workspace_id,job.user_id,job.id,'Campaign run',concat_ws(' / ',job.market,job.service,job.query));
  return to_jsonb(job);
 end if;
 select c.* into job from public.campaigns c join public.workspace_members m using(workspace_id,user_id)
 where c.id=campaign and c.enabled and m.role='owner' and c.last_run=claimed and c.state='running'
   and c.last_run>=now()-interval '5 minutes' for update of c for share of m;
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
 elsif op='evidence' then
  select id into lid from public.leads where workspace_id=w and source_url=p->>'url';
  if lid is not null and not exists(select from public.activity a where a.lead_id=lid and a.kind='Search evidence' and a.detail=left(p::text,3000)) then
    insert into public.activity(workspace_id,lead_id,actor,campaign_id,kind,detail)
     values(w,lid,job.user_id,job.id,'Search evidence',left(p::text,3000));
  end if;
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
  if coalesce(job.settings->>'notify','true')='true' then
   insert into public.activity(workspace_id,actor,campaign_id,kind,detail)
   values(w,job.user_id,job.id,'Search notification',left(coalesce(job.name,job.query)||' / '||coalesce(p->>'message',case when p->>'ok'='true' then 'Completed' else 'Failed' end),3000));
  end if;
  update public.scheduled_search_runs set finished=now(),summary=p,state=case when p->>'partial'='true' then 'partially completed' when p->>'ok'='true' then 'completed' else 'failed' end
   where schedule_id=campaign and started=claimed;
  update public.campaigns set state=case when p->>'ok'='true' then 'completed' else 'failed' end,
   last_success=case when p->>'ok'='true' then now() else last_success end where id=campaign;
 elsif op='log' then
  update public.scheduled_search_runs set stage=left(p->>'message',300) where schedule_id=campaign and started=claimed;
  update public.campaigns set checkpoint=left(p->>'message',300) where id=campaign;
  insert into public.activity(workspace_id,actor,campaign_id,kind,detail)
   values(w,job.user_id,job.id,'Agents',p->>'message');
 else raise exception 'Invalid operation';end if;
 return 'true';
end $$;

commit;
