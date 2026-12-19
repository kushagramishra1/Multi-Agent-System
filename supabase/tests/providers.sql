begin;
insert into auth.users values(gen_random_uuid(),'provider-test@example.invalid',now());
do $$
declare w uuid;u uuid;r uuid;t uuid:=gen_random_uuid();k text:=repeat('a',64);
begin
 select workspace_id,user_id into w,u from public.workspace_members limit 1;
 r:=public.v3_start(w,u,'{"frequency":"daily"}','[{"kind":"business","dedup":"business","input":{"count":1}}]');
 if not public.v3_provider_reserve(w,r,'Groq',1,3,2) or public.v3_provider_reserve(w,r,'Groq',1,3,2) then raise exception 'daily cap';end if;
 if not public.v3_provider_reserve(w,r,'Exa',2,1,2) or public.v3_provider_reserve(w,null,'Exa',2,1,2) then raise exception 'monthly cap';end if;
 if public.v3_provider_reserve(w,r,'Tavily',2,2,2) then raise exception 'campaign cap';end if;
 perform public.v3_provider_record(w,'Groq',200,12,15);
 perform public.v3_provider_record(w,'Exa',429,20,null);
 if public.v3_provider_reserve(w,null,'Exa',10,10,10) then raise exception 'cooldown';end if;
 if not exists(select from public.v3_usage where workspace_id=w and provider='Groq' and measured=1 and tokens=15 and elapsed_ms=12) then raise exception 'metric';end if;
 if public.v3_mailbox_cache(w,k,t,null) is not null then raise exception 'cold';end if;
 if public.v3_mailbox_cache(w,k,gen_random_uuid(),null)->>'busy' is distinct from 'true' then raise exception 'concurrent';end if;
 perform public.v3_mailbox_cache(w,k,t,jsonb_build_object('status','INVALID','expires',now()+interval '1 day'));
 if public.v3_mailbox_cache(w,k,gen_random_uuid(),null)->>'status' is distinct from 'INVALID' then raise exception 'cache';end if;
 update kryntel_private.v3_mailbox_checks set valid_until=now()-interval '1 second' where fingerprint=k;
 if public.v3_mailbox_cache(w,k,gen_random_uuid(),null) is not null then raise exception 'expired';end if;
 perform public.v3_claim(w,r);
 update public.v3_jobs set state='done' where run_id=r;
 if (select count(*) from public.v3_jobs where run_id=r)<>2 then raise exception 'recurrence';end if;
 if has_function_privilege('authenticated','public.v3_mailbox_cache(uuid,text,uuid,jsonb)','execute')
 or has_function_privilege('anon','public.v3_provider_reserve(uuid,uuid,text,int,int,int)','execute') then raise exception 'private';end if;
end $$;
rollback;
