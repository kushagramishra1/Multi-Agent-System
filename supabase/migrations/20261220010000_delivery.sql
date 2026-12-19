begin;
create function public.v3_start(w uuid,actor_id uuid,settings jsonb,initial jsonb) returns uuid language plpgsql set search_path='' as $$
declare r uuid;
begin
 if not exists(select from public.workspace_members where workspace_id=w and user_id=actor_id and role='owner')
 or jsonb_array_length(initial) not between 1 and 3 then raise exception 'Invalid campaign';end if;
 insert into public.v3_runs(workspace_id,actor,plan) values(w,actor_id,settings) returning id into r;
 insert into public.v3_jobs(workspace_id,run_id,kind,dedup,input)
 select w,r,i->>'kind',i->>'dedup',i->'input' from jsonb_array_elements(initial) i;
 return r;
end $$;
create table public.v3_suppression(
 workspace_id uuid not null references public.workspaces, recipient text not null, reason text not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(workspace_id,recipient)
);
create table public.v3_replies(
 workspace_id uuid not null, user_id uuid not null, lead_id uuid not null,
 message_id text not null, thread_id text not null, classification jsonb not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(workspace_id,user_id,lead_id,message_id),
 foreign key(workspace_id,user_id) references public.workspace_members,
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id)
);
create unique index v3_draft_scope on public.outreach_drafts(workspace_id,lead_id,id);
create unique index v3_job_scope on public.v3_jobs(workspace_id,lead_id,id);
create table public.v3_outbox(
 workspace_id uuid not null, job_id uuid not null, draft_id uuid not null,
 lead_id uuid not null, actor uuid not null, recipient text not null, sender text not null,
 step int not null check(step between 0 and 3), content jsonb not null, due timestamptz not null,
 state text not null default 'approved' check(state in ('approved','uncertain','accepted','stopped')),
 provider_id text, thread_id text, created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(workspace_id,lead_id,step), foreign key(workspace_id,actor) references public.workspace_members,
 foreign key(workspace_id,lead_id,draft_id) references public.outreach_drafts(workspace_id,lead_id,id),
 foreign key(workspace_id,lead_id,job_id) references public.v3_jobs(workspace_id,lead_id,id),foreign key(workspace_id,lead_id) references public.leads(workspace_id,id)
);
create function public.v3_dispatch(w uuid,l uuid,step_no integer,cap integer) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtext(w::text));
 if (select count(*) from public.v3_outbox where workspace_id=w and state in ('accepted','uncertain')
   and updated_at>=now()-interval '24 hours')>=cap then return false;end if;
 update public.v3_outbox o set state='uncertain',updated_at=now()
 where o.workspace_id=w and o.lead_id=l and o.step=step_no and o.state='approved' and o.due<=now()
 and o.content->>'live'='true'
 and exists(select from kryntel_private.founders f join public.workspace_members m using(workspace_id,user_id)
   where f.workspace_id=w and f.user_id=o.actor and m.role='owner')
 and not exists(select from public.v3_outbox other where other.workspace_id=w and other.lead_id<>l
   and other.recipient=o.recipient and other.state in ('accepted','uncertain'))
 and exists(select from public.outreach_drafts d join public.leads p on p.id=d.lead_id and p.workspace_id=d.workspace_id
   where p.revision=d.revision and p.status not in ('won','lost','meeting_scheduled','reply_received')
   and p.verified_until>=current_date and p.verified_by is not null and cardinality(p.gate_reasons)=0
   and d.approved_contact=(select id from public.activity where workspace_id=w and lead_id=l and kind in ('Contact verified','Contact rejected')
     order by created_at desc,id limit 1)
   and d.id=o.draft_id and d.workspace_id=w and d.lead_id=l
   and d.status='approved' and not d.superseded)
 and exists(select from public.v3_jobs j join public.v3_runs r on r.workspace_id=w and r.id=j.run_id
   where j.workspace_id=w and j.id=o.job_id and j.lead_id=l and r.state='active')
 and not exists(select from public.v3_suppression where workspace_id=w and recipient in (o.recipient,'*',split_part(o.recipient,'@',2)))
 and exists(select from public.mail_connections c where c.workspace_id=w and c.lead_id=l and c.user_id=o.actor
  and not c.paused and c.synced_at>=now()-interval '5 minutes')
 and not exists(select from public.v3_replies where workspace_id=w and lead_id=l)
 and not exists(select from public.activity where workspace_id=w and lead_id=l and kind in
  ('Meeting','Reply','Mailbox hold','Positive reply','Negative reply','Contact rejected','Lost','Won','Sent','Proposal','Negotiation'))
 and (step_no=0 or exists(select from public.v3_outbox where workspace_id=w and lead_id=l and step=step_no-1 and state='accepted'));
 return found;
end $$;
revoke all on function public.v3_start(uuid,uuid,jsonb,jsonb),public.v3_dispatch(uuid,uuid,int,int) from public,anon,authenticated;
do $$
declare t text;
begin
 foreach t in array array['v3_outbox','v3_suppression','v3_replies'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public,anon,authenticated',t);
   execute format('grant select on public.%I to authenticated',t);
   execute format('create policy founder_read on public.%I for select to authenticated using(public.is_founder(workspace_id))',t);
   if exists(select from pg_roles where rolname='service_role') then
     execute format('grant select,insert,update on public.%I to service_role',t);
   end if;
 end loop;
 if exists(select from pg_roles where rolname='service_role') then
 grant execute on function public.v3_start(uuid,uuid,jsonb,jsonb),public.v3_dispatch(uuid,uuid,int,int) to service_role;
 end if;
end $$;
commit;
