begin;
-- Inert until an operator enrolls specific runs and installs the separate cron script.
create table kryntel_private.v3_automation (
 workspace_id uuid not null, run_id uuid not null, enabled boolean not null default false,
 discovery boolean not null default false, verification boolean not null default false,
 inbox boolean not null default false, followups boolean not null default false,
 analytics boolean not null default false, check(not followups or inbox),
 primary key(workspace_id,run_id),
 foreign key(workspace_id,run_id) references public.v3_runs(workspace_id,id) on delete cascade
);
create table kryntel_private.v3_attempt (
 workspace_id uuid not null, run_id uuid not null, kind text not null,
 target uuid not null, step integer not null, lease uuid, until_at timestamptz,
 failures int not null default 0, next_at timestamptz not null default now(),
 last_status text, updated_at timestamptz not null default now(),
 primary key(workspace_id,run_id,kind,target,step),
 foreign key(workspace_id,run_id) references kryntel_private.v3_automation on delete cascade
);
create table public.v3_run_metrics (
 workspace_id uuid not null, run_id uuid not null, counts jsonb not null,
 updated_at timestamptz not null default now(),primary key(workspace_id,run_id),
 foreign key(workspace_id,run_id) references public.v3_runs(workspace_id,id) on delete cascade
);
alter table public.v3_run_metrics enable row level security;
alter table kryntel_private.v3_automation enable row level security;
alter table kryntel_private.v3_attempt enable row level security;
revoke all on kryntel_private.v3_automation,kryntel_private.v3_attempt,public.v3_run_metrics from public,anon,authenticated;
grant select on public.v3_run_metrics to authenticated;
create policy v3_metrics_founder on public.v3_run_metrics for select to authenticated using(public.is_founder(workspace_id));
create index v3_background_research on public.v3_jobs(workspace_id,run_id,lead_id)
 where state='done' and kind='research';
create index v3_background_due on public.v3_outbox(workspace_id,job_id,due)
 where state='approved' and step>0;

create view kryntel_private.v3_enrolled as
 select a.*,r.actor from kryntel_private.v3_automation a
 join public.v3_runs r on r.workspace_id=a.workspace_id and r.id=a.run_id
 join kryntel_private.founders f on f.workspace_id=r.workspace_id and f.user_id=r.actor
 join public.workspace_members m on m.workspace_id=r.workspace_id and m.user_id=r.actor and m.role='owner'
 where a.enabled and r.state='active';

-- Non-discovery work stays outside v3_jobs so existing manual clients cannot mistake it for search.
create view kryntel_private.v3_ready as
 with candidates as (
 select a.workspace_id,a.run_id,a.actor,'queue' kind,j.id target,0 step,j.due
 from kryntel_private.v3_enrolled a join public.v3_jobs j using(workspace_id,run_id)
 where a.discovery and j.state='pending' and j.due<=now() and j.attempts<j.max_attempts
 and not exists(select from public.v3_jobs b where b.workspace_id=a.workspace_id and b.run_id=a.run_id and b.state='working')
 union all
 select a.workspace_id,a.run_id,a.actor,'verify',j.id,0,j.updated_at
 from kryntel_private.v3_enrolled a join public.v3_jobs j using(workspace_id,run_id)
 where a.verification and j.kind='research' and j.state='done' and j.lead_id is not null
 and j.result#>>'{contacts,0,email}' is not null
 and (j.result#>>'{verification,status}'='UNKNOWN' or coalesce(j.result#>>'{verification,provider}','')<>'Reoon'
      or j.result#>>'{verification,expires}' <= to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
 and (select k.kind from public.activity k where k.workspace_id=j.workspace_id and k.lead_id=j.lead_id
      and k.kind in ('Contact verified','Contact rejected') order by k.created_at desc,k.id limit 1)='Contact verified'
 union all
 select a.workspace_id,a.run_id,a.actor,'sync',j.id,0,coalesce(c.synced_at,curr.created_at)
 from kryntel_private.v3_enrolled a join public.v3_jobs j using(workspace_id,run_id)
 join public.mail_connections c on c.workspace_id=a.workspace_id and c.lead_id=j.lead_id and c.user_id=a.actor
 join public.v3_runs curr on curr.id=a.run_id and curr.workspace_id=a.workspace_id
 where a.inbox and j.state='done' and j.kind='research' and not c.paused
 and (c.synced_at is null or c.synced_at<=now()-interval '30 minutes')
 union all
 select a.workspace_id,a.run_id,a.actor,'followup',j.id,o.step,o.due
 from kryntel_private.v3_enrolled a join public.v3_jobs j using(workspace_id,run_id)
 join public.v3_outbox o on o.workspace_id=a.workspace_id and o.job_id=j.id and o.actor=a.actor
 join public.mail_connections c on c.workspace_id=a.workspace_id and c.lead_id=o.lead_id and c.user_id=a.actor
 where a.followups and not c.paused and j.state='done' and o.state='approved' and o.step in (1,2)
 and o.content->>'live'='true' and o.due<=now()
 and exists(select from public.v3_outbox prev where prev.workspace_id=o.workspace_id and prev.lead_id=o.lead_id
  and prev.step=o.step-1 and prev.state='accepted')
 and not exists(select from public.v3_suppression s where s.workspace_id=o.workspace_id
    and s.recipient in ('*',o.recipient,split_part(o.recipient,'@',2)))
 and not exists(select from public.v3_replies b where b.workspace_id=o.workspace_id and b.lead_id=o.lead_id)
 )
 select c.* from candidates c left join kryntel_private.v3_attempt t using(workspace_id,run_id,kind,target,step)
 where coalesce(t.failures,0)<3 and (t.next_at is null or t.next_at<=now())
 and not exists(select from kryntel_private.v3_attempt where until_at>now());
revoke all on kryntel_private.v3_ready,kryntel_private.v3_enrolled from public,anon,authenticated;

create function public.v3_background_claim(allowed text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare candidate record; token uuid:=gen_random_uuid();
begin
 if not pg_try_advisory_xact_lock(781035103) then return null; end if;
 select * into candidate from kryntel_private.v3_ready where kind=any(allowed)
 order by due,run_id,target,kind limit 1;
 if not found then return null;end if;
 insert into kryntel_private.v3_attempt(workspace_id,run_id,kind,target,step,lease,until_at,last_status)
 values(candidate.workspace_id,candidate.run_id,candidate.kind,candidate.target,candidate.step,
  token,now()+interval '4 minutes','working')
 on conflict(workspace_id,run_id,kind,target,step) do update set
 lease=excluded.lease,until_at=excluded.until_at,last_status='working',updated_at=now();
 return to_jsonb(candidate)||jsonb_build_object('lease',token);
end $$;
create function public.v3_background_finish(token uuid,outcome text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if outcome not in ('done','blocked','failed') then raise exception 'Invalid result'; end if;
 update kryntel_private.v3_attempt set lease=null,until_at=null,updated_at=now(),last_status=outcome,
  next_at=now()+case when outcome='failed' then interval '5 minutes'*(1<<failures)
    when outcome='blocked' then interval '1 hour'
    when kind='verify' then interval '1 day' else interval '5 minutes' end,
  failures=case when outcome='failed' then failures+1 else 0 end
 where lease=token and until_at>now();
 return found;
end $$;
-- The service role has no browser auth.uid(). Check the actual founder and exact version here.
create function public.v3_background_current(token uuid,w uuid,j uuid,actor_id uuid,step_no int)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from kryntel_private.v3_attempt t
 join kryntel_private.v3_enrolled a using(workspace_id,run_id)
 join public.v3_jobs b on b.workspace_id=w and b.run_id=t.run_id and b.id=j
 where t.workspace_id=w and t.target=j and a.actor=actor_id and t.lease=token and t.until_at>now()
 and t.step=step_no and case when step_no=0 then
  (t.kind='verify' and a.verification or t.kind='sync' and a.inbox or t.kind='queue' and a.discovery)
 else t.kind='followup' and a.followups and exists(
  select from public.v3_outbox o join public.outreach_drafts d on d.id=o.draft_id and d.workspace_id=w
  join public.leads l on l.id=o.lead_id and l.workspace_id=w
  where o.workspace_id=w and o.job_id=j and o.actor=actor_id and o.step=step_no and o.state='approved'
  and d.approved_by=actor_id and d.status='approved' and not d.superseded and d.revision=l.revision
  and l.verified_by is not null and l.verified_until>=current_date and l.last_verified_at>=now()-interval '30 days'
  and cardinality(l.gate_reasons)=0 and l.intelligence->>'eligibilityReview'='Eligible'
  and public.fresh_check(l.id,l.revision)
  and (coalesce(l.intelligence->>'deadline','')='' or
    (l.intelligence->>'deadline' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' and left(l.intelligence->>'deadline',10)>current_date::text))
  and d.approved_contact=(select id from public.activity where workspace_id=w and lead_id=l.id
    and kind in ('Contact verified','Contact rejected') order by created_at desc,id limit 1)
  and not exists(select from public.activity where workspace_id=w and draft_id=d.id and kind='Sent')
 ) end)
$$;
revoke all on function public.v3_background_claim(text[]),public.v3_background_finish(uuid,text),
 public.v3_background_current(uuid,uuid,uuid,uuid,int) from public,anon,authenticated;
do $$begin
 if exists(select from pg_roles where rolname='service_role') then
  grant execute on function public.v3_background_claim(text[]),public.v3_background_finish(uuid,text),
   public.v3_background_current(uuid,uuid,uuid,uuid,int) to service_role;
 end if;
end $$;
-- One scheduler job. Housekeeping works without external calls or stored OAuth credentials.
create function kryntel_private.v3_maintain() returns void language plpgsql set search_path='' as $$
declare scope record;
begin
 update kryntel_private.v3_attempt set lease=null,until_at=null,failures=least(3,failures+1),
 last_status='expired',next_at=now()+interval '5 minutes',updated_at=now() where until_at<=now();
 update public.v3_jobs j set lease=null,lease_until=null,updated_at=now(),
 state=case when attempts>=max_attempts then 'dead' else 'pending' end,
 due=now()+interval '1 minute'*(1<<least(5,attempts)),last_error='Worker lease expired'
 from kryntel_private.v3_enrolled a where j.workspace_id=a.workspace_id and j.run_id=a.run_id
 and a.discovery and j.state='working' and j.lease_until<=now();
 for scope in select a.workspace_id w,a.run_id r from kryntel_private.v3_enrolled a
 left join public.v3_run_metrics m using(workspace_id,run_id)
 where a.analytics and (m.updated_at is null or m.updated_at<=now()-interval '1 hour')
 order by m.updated_at nulls first limit 5 loop
  insert into public.v3_run_metrics(workspace_id,run_id,counts)
  select scope.w,scope.r,jsonb_build_object(
   'completed',count(*) filter(where state='done'),'failed',count(*) filter(where state='dead'),
   'pending',count(*) filter(where state in ('pending','working')),
   'researched',count(distinct lead_id) filter(where kind='research' and state='done'),
   'qualified',count(distinct lead_id) filter(where result#>>'{review,qualified}'='true'),
   'verified',count(distinct result#>>'{verification,email}') filter(where result#>>'{verification,status}'='VERIFIED'
     and result#>>'{verification,expires}'>to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
   'accepted',(select count(*) from public.v3_outbox o join public.v3_jobs b on b.workspace_id=o.workspace_id and b.id=o.job_id
     where b.workspace_id=scope.w and b.run_id=scope.r and o.state='accepted'))
   from public.v3_jobs where workspace_id=scope.w and run_id=scope.r
   on conflict(workspace_id,run_id) do update set counts=excluded.counts,updated_at=now();
 end loop;
end $$;
create function kryntel_private.v3_tick() returns bigint language plpgsql set search_path='' as $$
declare endpoint text; credential text; request_id bigint;
begin
 if not pg_try_advisory_xact_lock(781035104) then return null;end if;
 perform kryntel_private.v3_maintain();
 if not exists(select from kryntel_private.v3_ready) then return null;end if;
 select decrypted_secret into strict endpoint from vault.decrypted_secrets where name='kryntel_v3_worker_url';
 select decrypted_secret into strict credential from vault.decrypted_secrets where name='kryntel_v3_worker_secret';
 if endpoint is null or endpoint !~ '^https://[A-Za-z0-9.-]+/api/v3/worker$'
  or credential is null or credential !~ '^[A-Za-z0-9_-]{43,128}$' then raise exception 'Invalid V3 Vault configuration';end if;
 select net.http_post(url:=endpoint,body:='{}'::jsonb,
    headers:=jsonb_build_object('Authorization','Bearer '||credential,'Content-Type','application/json'),
    timeout_milliseconds:=245000) into request_id;
 return request_id;
end $$;
revoke all on function kryntel_private.v3_tick(),kryntel_private.v3_maintain() from public,anon,authenticated;
create function public.v3_background_dispatch(token uuid,w uuid,j uuid,actor_id uuid,step_no int,cap int)
returns boolean language plpgsql security definer set search_path='' as $$
declare lead uuid;
begin
 if step_no not in (1,2) or cap not between 1 and 50 then return false;end if;
 perform pg_advisory_xact_lock(hashtext(w::text));
 if not public.v3_background_current(token,w,j,actor_id,step_no) then return false;end if;
 select o.lead_id into lead from public.v3_outbox o join public.v3_jobs b on b.workspace_id=w and b.id=j
 where o.workspace_id=w and o.job_id=j and o.step=step_no and o.actor=actor_id and o.state='approved'
   and b.result#>>'{verification,status}'='VERIFIED' and b.result#>>'{verification,email}'=o.recipient
   and b.result#>>'{verification,expires}'>to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
   and b.result#>>'{review,eligibility}'='ELIGIBLE'
   and o.content->>'job'=j::text and o.content->>'draft'=o.draft_id::text
   and lower(o.content->>'to')=o.recipient and o.content->>'sender'=o.sender
   and o.content->>'step'=step_no::text for update of o;
 if lead is null then return false;end if;
 return public.v3_dispatch(w,lead,step_no,cap);
end $$;
revoke all on function public.v3_background_dispatch(uuid,uuid,uuid,uuid,int,int) from public,anon,authenticated;
do $$begin
 if exists(select from pg_roles where rolname='service_role') then
  grant execute on function public.v3_background_dispatch(uuid,uuid,uuid,uuid,int,int) to service_role;
 end if;
end $$;
commit;
