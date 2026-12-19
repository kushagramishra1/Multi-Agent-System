-- Stop only the new V3 automation. Existing V2 jobs and data are preserved.
begin;
update kryntel_private.v3_automation set enabled=false,followups=false where enabled or followups;
select cron.unschedule(jobid) from cron.job
 where jobname='kryntel-v3-central' and username=current_user and command='select kryntel_private.v3_tick();';
commit;
