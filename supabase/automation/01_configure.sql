-- After the migration. This script never enables scheduling or email.
-- Use the Vault dashboard for the secret value. Do not paste the token into SQL history.
select r.workspace_id,r.id as run_id,r.plan->>'name' as campaign,r.state,r.plan->>'frequency' as frequency
 from public.v3_runs r join kryntel_private.founders f on f.workspace_id=r.workspace_id and f.user_id=r.actor
 join public.workspace_members m on m.workspace_id=r.workspace_id and m.user_id=r.actor and m.role='owner'
 where r.state='active' order by r.created_at desc;
-- Replace both placeholder UUIDs with one pair from the preceding query.
insert into kryntel_private.v3_automation(workspace_id,run_id,discovery,verification,inbox,analytics)
 select workspace_id,id,true,false,false,true from public.v3_runs
 where workspace_id='00000000-0000-0000-0000-000000000000'
 and id='00000000-0000-0000-0000-000000000000' and state='active'
 on conflict(workspace_id,run_id) do nothing;
select * from kryntel_private.v3_automation;
