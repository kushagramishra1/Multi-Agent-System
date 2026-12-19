begin;
-- One campaign row per reviewed run. Existing campaigns has one row per workspace.
create table public.v3_runs(
 workspace_id uuid not null, id uuid not null default gen_random_uuid(), actor uuid not null,
 plan jsonb not null check(jsonb_typeof(plan)='object' and length(plan::text)<20000),
 state text not null default 'active' check(state in ('active','paused','cancelled','complete')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 primary key(workspace_id,id), foreign key(workspace_id,actor) references public.workspace_members
);
create table public.v3_jobs(
 workspace_id uuid not null, run_id uuid not null, id uuid not null default gen_random_uuid(),
 lead_id uuid, kind text not null, dedup text not null, input jsonb not null default '{}',
 result jsonb not null default '{}', state text not null default 'pending'
 check(state in ('pending','working','done','dead','skipped')),
 attempts integer not null default 0, max_attempts integer not null default 3 check(max_attempts between 1 and 5),
 due timestamptz not null default now(), lease_until timestamptz, lease uuid, last_error text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 primary key(workspace_id,id), unique(workspace_id,run_id,dedup),
 foreign key(workspace_id,run_id) references public.v3_runs,
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id)
);
create index v3_due on public.v3_jobs(workspace_id,run_id,state,due);
create table public.v3_usage(
 workspace_id uuid not null references public.workspaces, provider text not null,
 day date not null default (now() at time zone 'utc')::date, calls integer not null default 0,
 last_success timestamptz,last_error text,rate_limited boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 primary key(workspace_id,provider,day)
);
create function public.v3_reserve(w uuid,p text,daily int,monthly int) returns boolean
language plpgsql set search_path='' as $$
declare today date:=(now() at time zone 'utc')::date;
begin
 perform pg_advisory_xact_lock(hashtext(w::text),hashtext(p));
 if (select coalesce(sum(calls),0) from public.v3_usage where workspace_id=w and provider=p
   and day>=date_trunc('month',today)::date)>=monthly or daily<1 then return false; end if;
 insert into public.v3_usage(workspace_id,provider,calls) values(w,p,1)
 on conflict(workspace_id,provider,day) do update set calls=public.v3_usage.calls+1,updated_at=now()
 where public.v3_usage.calls<daily;
 return found;
end $$;
create function public.v3_claim(w uuid,r uuid) returns setof public.v3_jobs language plpgsql set search_path='' as $$
begin
 perform 1 from public.v3_runs where workspace_id=w and id=r and state='active' for update;
 if not found then return; end if;
 update public.v3_jobs set state='dead',last_error='Lease expired',updated_at=now()
 where workspace_id=w and run_id=r and state='working' and lease_until<=now() and attempts>=max_attempts;
 if exists(select from public.v3_jobs where workspace_id=w and run_id=r and state='working' and lease_until>now()) then return; end if;
 return query update public.v3_jobs set state='working',attempts=attempts+1,lease=gen_random_uuid(),
 lease_until=now()+interval '4 minutes',updated_at=now()
 where workspace_id=w and id=(select id from public.v3_jobs where workspace_id=w and run_id=r
 and attempts<max_attempts and ((state='pending' and due<=now()) or (state='working' and lease_until<=now()))
 order by due,id limit 1 for update skip locked) returning *;
end $$;
revoke all on function public.v3_claim(uuid,uuid), public.v3_reserve(uuid,text,int,int) from public,anon,authenticated;
do $$
declare t text;
begin
 foreach t in array array['v3_runs','v3_jobs','v3_usage'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public,anon,authenticated',t);
   execute format('grant select on public.%I to authenticated',t);
   execute format('create policy founder_read on public.%I for select to authenticated using(public.is_founder(workspace_id))',t);
   if exists(select from pg_roles where rolname='service_role') then
     execute format('grant select,insert,update on public.%I to service_role',t);
   end if;
 end loop;
 if exists(select from pg_roles where rolname='service_role') then
   grant execute on function public.v3_claim(uuid,uuid),public.v3_reserve(uuid,text,int,int) to service_role;
 end if;
end $$;
commit;
