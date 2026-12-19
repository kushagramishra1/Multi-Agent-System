begin;
insert into auth.users values(gen_random_uuid(),'queue@example.invalid',now());
do $$
declare w uuid; u uuid; r uuid; job record;
begin
 select workspace_id,user_id into w,u from public.workspace_members limit 1;
 insert into public.v3_runs(workspace_id,actor,plan) values(w,u,'{}') returning id into r;
 insert into public.v3_jobs(workspace_id,run_id,kind,dedup) values(w,r,'search','one');
 select * into strict job from public.v3_claim(w,r);
 if exists(select from public.v3_claim(w,r)) then raise exception 'duplicate claim'; end if;
 update public.v3_jobs set lease_until=now()-interval '1 second' where id=job.id;
 if not exists(select from public.v3_claim(w,r) where attempts=2 and lease<>job.lease) then raise exception 'stale lease';end if;
 if not public.v3_reserve(w,'test',1,2) or public.v3_reserve(w,'test',1,2) then raise exception 'quota'; end if;
 update public.v3_runs set state='paused' where id=r;
 update public.v3_jobs set lease_until=now()-interval '1 second' where id=job.id;
 if exists(select from public.v3_claim(w,r)) then raise exception 'pause'; end if;
end $$;
set local role authenticated;
do $$begin
 if exists(select from public.v3_jobs) then raise exception 'unrelated workspace'; end if;
 if has_function_privilege('public.v3_claim(uuid,uuid)','execute') then raise exception 'client claim'; end if;
end $$;
rollback;
