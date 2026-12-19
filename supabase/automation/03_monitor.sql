-- Read-only. Never select HTTP headers, decrypted values, or message content.
select jobid,jobname,schedule,active from cron.job where jobname='kryntel-v3-central';
select d.start_time,d.end_time,d.status from cron.job_run_details d join cron.job j using(jobid)
 where j.jobname='kryntel-v3-central' order by d.start_time desc limit 20;
select workspace_id,run_id,kind,target,step,last_status,failures,next_at,until_at
 from kryntel_private.v3_attempt order by updated_at desc limit 50;
select workspace_id,run_id,kind,state,count(*),min(due) from public.v3_jobs group by 1,2,3,4;
select * from public.v3_run_metrics order by updated_at desc limit 50;
select workspace_id,lead_id,step,state,updated_at from public.v3_outbox where state='uncertain';
