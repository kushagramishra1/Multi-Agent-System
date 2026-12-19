-- Disposable PGlite only. Stub HTTP and Vault, never use a hosted project.
begin;
create schema vault;
create schema net;
create table vault.decrypted_secrets(name text,decrypted_secret text);
insert into vault.decrypted_secrets values
 ('kryntel_v3_worker_url','https://fixture.invalid/api/v3/worker'),
 ('kryntel_v3_worker_secret',repeat('x',48));
create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds integer)
returns bigint language plpgsql as $$
begin
 if url<>'https://fixture.invalid/api/v3/worker' or headers->>'Authorization'<>'Bearer '||repeat('x',48)
 or body<>'{}' or timeout_milliseconds<>245000 then raise exception 'Invalid request';end if;
 return 77;
end $$;
insert into auth.users values(gen_random_uuid(),'background@example.invalid',now());
do $$
declare w uuid; u uuid; r uuid; j uuid; token uuid; item jsonb; l uuid;
begin
 select workspace_id,user_id into w,u from public.workspace_members limit 1;
 insert into kryntel_private.founders values(w,u);
 r:=public.v3_start(w,u,'{"frequency":"daily"}','[{"kind":"intent","dedup":"intent","input":{"count":2}}]');
 select id into j from public.v3_jobs where workspace_id=w and run_id=r;
 insert into kryntel_private.v3_automation(workspace_id,run_id,discovery,analytics) values(w,r,true,true);
 if kryntel_private.v3_tick() is not null then raise exception 'Unexpected disabled tick';end if;
 update kryntel_private.v3_automation set enabled=true where run_id=r;
 if kryntel_private.v3_tick() is distinct from 77 then raise exception 'No scheduled request';end if;
 if not exists(select from public.v3_run_metrics where run_id=r and counts->>'pending'='1') then raise exception 'Metrics';end if;
 if public.v3_background_claim(array['sync']) is not null then raise exception 'Unexpected lane';end if;
 item:=public.v3_background_claim(array['queue']);
 token:=(item->>'lease')::uuid;
 if token is null or not public.v3_background_current(token,w,j,u,0) then raise exception 'Invalid lease';end if;
 if public.v3_background_current(token,gen_random_uuid(),j,u,0) or public.v3_background_dispatch(token,w,j,u,0,5)
 or public.v3_background_claim(array['queue']) is not null or kryntel_private.v3_tick() is not null then raise exception 'Isolation or duplicate';end if;
 if not public.v3_background_finish(token,'done') or public.v3_background_finish(token,'done') then raise exception 'Stale token';end if;
 update public.v3_jobs set state='working',lease_until=now()-interval '1 second',attempts=1 where id=j;
 perform kryntel_private.v3_maintain();
 if not exists(select from public.v3_jobs where id=j and state='pending' and due>now()) then raise exception 'Recovery';end if;
 update public.v3_jobs set state='working',lease_until=now()-interval '1 second',attempts=max_attempts where id=j;
 perform kryntel_private.v3_maintain();
 if not exists(select from public.v3_jobs where id=j and state='dead') then raise exception 'Dead letter';end if;
 insert into public.leads(workspace_id,company_name,service,description,source_url,source_title,source_snippet,discovered_at)
 values(w,'Test Ltd','Software development','test','https://fixture.invalid/','Title','Test Ltd seeks a software vendor',now()) returning id into l;
 insert into public.mail_connections(workspace_id,user_id,lead_id,sealed) values(w,u,l,'fixture');
 insert into public.v3_jobs(workspace_id,run_id,lead_id,kind,state,dedup,result)
 values(w,r,l,'research','done','sample','{"contacts":[{"email":"team@fixture.invalid"}]}') returning id into j;
 update kryntel_private.v3_automation set inbox=true,verification=true,followups=true where run_id=r;
 if public.v3_background_claim(array['verify','followup']) is not null then raise exception 'Unverified contact/unauthorized follow-up';end if;
 item:=public.v3_background_claim(array['sync']);
 if item->>'kind' is distinct from 'sync' then raise exception 'Inbox claim';end if;
 update public.v3_runs set state='paused' where id=r;
 if public.v3_background_current((item->>'lease')::uuid,w,j,u,0) then raise exception 'Paused run';end if;
 update kryntel_private.v3_attempt set until_at=now()-interval '1 minute' where target=j;
 perform kryntel_private.v3_maintain();
 if not exists(select from kryntel_private.v3_attempt where target=j and failures=1 and lease is null) then raise exception 'Expired worker';end if;
end $$;
set local role authenticated;
do $$begin
 if has_function_privilege('public.v3_background_claim(text[])','execute') or
 has_function_privilege('public.v3_background_dispatch(uuid,uuid,uuid,uuid,int,int)','execute')
 or exists(select from public.v3_run_metrics) then raise exception 'Unauthorized client';end if;
end $$;
rollback;
