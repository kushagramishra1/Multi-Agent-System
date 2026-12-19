-- Review the cause first. Replace IDs. Never change an accepted or uncertain delivery to approved.
do $$
declare
 w uuid:='00000000-0000-0000-0000-000000000000';
 r uuid:='00000000-0000-0000-0000-000000000000';
 j uuid:='00000000-0000-0000-0000-000000000000';
 lane text:='queue'; -- queue, verify, sync, or followup
 n int:=0; -- approved follow-up step 1 or 2, otherwise 0
begin
 if lane='queue' then
  update public.v3_jobs set state='pending',attempts=0,lease=null,lease_until=null,due=now(),
   updated_at=now(),last_error=null where workspace_id=w and run_id=r and id=j and state='dead';
 end if;
 update kryntel_private.v3_attempt set failures=0,next_at=now(),updated_at=now(),last_status='reviewed'
 where workspace_id=w and run_id=r and target=j and kind=lane and step=n and lease is null and failures>=3;
end $$;
