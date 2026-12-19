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
 insert into kryntel_private.founders values(w,u);
 r:=public.v3_start(w,u,'{"frequency":"weekly"}','[{"kind":"intent","dedup":"intent","input":{"count":2}}]');
 if not exists(select from public.v3_due() where workspace_id=w and id=r) then raise exception 'due run';end if;
 select * into strict job from public.v3_claim(w,r);
 update public.v3_jobs set state='done' where id=job.id;
 if not exists(select from public.v3_jobs where run_id=r and due=now()+interval '7 days' and state='pending') then raise exception 'recurrence';end if;
 if public.v3_dispatch(w,gen_random_uuid(),0,2) then raise exception 'unapproved dispatch';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
end $$;
set local role authenticated;
do $$begin
 if not exists(select from public.v3_jobs) then raise exception 'missing founder access';end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
end $$;
do $$begin
 if exists(select from public.v3_jobs) then raise exception 'unrelated workspace'; end if;
 if has_function_privilege('public.v3_claim(uuid,uuid)','execute') then raise exception 'client claim'; end if;
end $$;
rollback;
