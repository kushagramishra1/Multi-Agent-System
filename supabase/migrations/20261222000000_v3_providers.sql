begin;
alter table public.v3_usage
 add column measured int not null default 0,
 add column failures int not null default 0,
 add column elapsed_ms bigint not null default 0,
 add column tokens bigint not null default 0,
 add column token_samples int not null default 0;

create table kryntel_private.v3_campaign_spend(
 workspace_id uuid not null, run_id uuid not null, calls int not null,
 primary key(workspace_id,run_id),
 foreign key(workspace_id,run_id) references public.v3_runs on delete cascade
);
create table kryntel_private.v3_mailbox_checks(
 workspace_id uuid references public.workspaces on delete cascade,
 fingerprint text, valid_until timestamptz not null, ticket uuid, result jsonb,
 primary key(workspace_id,fingerprint)
);
alter table kryntel_private.v3_campaign_spend enable row level security;
alter table kryntel_private.v3_mailbox_checks enable row level security;
revoke all on kryntel_private.v3_campaign_spend,kryntel_private.v3_mailbox_checks from public,anon,authenticated;

create function public.v3_provider_reserve(w uuid,r uuid,p text,daily int,monthly int,budget int)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if r is not null then
  perform pg_advisory_xact_lock(hashtext(w::text),hashtext(r::text));
  if budget<1 or not exists(select from public.v3_runs where workspace_id=w and id=r and state='active')
    or exists(select from kryntel_private.v3_campaign_spend where workspace_id=w and run_id=r and calls>=budget)
  then return false; end if;
 end if;
 if exists(select from public.v3_usage where workspace_id=w and provider=p and rate_limited and updated_at>now()-interval '1 minute')
 or not public.v3_reserve(w,p,daily,monthly) then return false;end if;
 if r is not null then
  insert into kryntel_private.v3_campaign_spend as s values(w,r,1)
  on conflict(workspace_id,run_id) do update set calls=s.calls+1;
 end if;
 return true;
end $$;

create function public.v3_provider_record(w uuid,p text,status int,ms int,consumed int)
returns void language sql security definer set search_path='' as $$
 update public.v3_usage set updated_at=now(),measured=measured+1,elapsed_ms=elapsed_ms+greatest(0,ms),
 failures=failures+(status<>200)::int,tokens=tokens+greatest(0,consumed),token_samples=token_samples+(consumed is not null)::int,
 last_success=case when status=200 then now() else last_success end,
 rate_limited=status in(402,429,432),
 last_error=case when status in(402,429,432) then 'Rate limited' when status<>200 then 'Request unavailable' end
 where workspace_id=w and provider=p and day=(now() at time zone 'utc')::date
$$;

-- Short single-flight claim. Reuse only a nonexpired result, never renew it on read.
create function public.v3_mailbox_cache(w uuid,k text,t uuid,value jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare entry kryntel_private.v3_mailbox_checks;
begin
 if k !~ '^[a-f0-9]{64}$' or t is null then raise exception 'Invalid key';end if;
 perform pg_advisory_xact_lock(hashtext(w::text),hashtext(k));
 if value is not null then
  update kryntel_private.v3_mailbox_checks set ticket=null,result=value-'email'-'source',
    valid_until=least((value->>'expires')::timestamptz,now()+interval '7 days')
  where workspace_id=w and fingerprint=k and ticket=t and valid_until>now();
  return null;
 end if;
 select * into entry from kryntel_private.v3_mailbox_checks where workspace_id=w and fingerprint=k;
 if entry.valid_until>now() then return coalesce(entry.result,'{"busy":true}'::jsonb);end if;
 insert into kryntel_private.v3_mailbox_checks values(w,k,now()+interval '90 seconds',t,null)
 on conflict(workspace_id,fingerprint) do update set ticket=t,result=null,valid_until=excluded.valid_until;
 return null;
end $$;
revoke all on function public.v3_provider_reserve(uuid,uuid,text,int,int,int), public.v3_provider_record(uuid,text,int,int,int),public.v3_mailbox_cache(uuid,text,uuid,jsonb) from public,anon,authenticated;
do $$begin
 if exists(select from pg_roles where rolname='service_role') then
 grant execute on function public.v3_provider_reserve(uuid,uuid,text,int,int,int), public.v3_provider_record(uuid,text,int,int,int),public.v3_mailbox_cache(uuid,text,uuid,jsonb) to service_role;
 end if;
end $$;
-- Recur semantic business searches using the same clock as map searches.
create function kryntel_private.v3_business_next() returns trigger language plpgsql set search_path='' as $$
begin
 insert into public.v3_jobs(workspace_id,run_id,kind,dedup,input,due)
 select new.workspace_id,new.run_id,new.kind,new.id::text,new.input,
 now()+case when plan->>'frequency'='daily' then interval '1 day' else interval '7 days' end
 from public.v3_runs where workspace_id=new.workspace_id and id=new.run_id and state='active'
 and plan->>'frequency' in ('daily','weekly') on conflict do nothing;
 return new;
end $$;
create trigger recur_v3_business after update of state on public.v3_jobs for each row
 when(old.state='working' and new.state='done' and new.kind='business') execute function kryntel_private.v3_business_next();
commit;
