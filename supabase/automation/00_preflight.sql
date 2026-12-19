-- Read-only. Confirm the dashboard project before applying SQL.
select current_database(), current_user, now();
select name,installed_version from pg_available_extensions
 where name in ('pg_cron','pg_net','supabase_vault') order by name;
select to_regclass('cron.job') as cron_jobs,to_regclass('vault.decrypted_secrets') as vault,
 to_regnamespace('net') as net_schema,to_regclass('public.v3_runs') as runs,
 to_regclass('public.v3_jobs') as jobs,to_regclass('public.v3_outbox') as outbox,
 to_regclass('public.v3_deal_events') as deals,to_regprocedure('public.v3_due()') as earlier_scheduler,
 to_regprocedure('kryntel_private.v3_tick()') as new_tick;
select jobid,jobname,schedule,active from cron.job where jobname like 'kryntel%';
select name,updated_at from vault.secrets where name in ('kryntel_v3_worker_secret','kryntel_v3_worker_url');
-- Review any true effective_read before adding secrets. No secret data is returned.
select r.rolname,n.nspname,c.relname,
 has_schema_privilege(r.oid,n.oid,'USAGE') and has_table_privilege(r.oid,c.oid,'SELECT') as effective_read
 from pg_roles r cross join pg_class c join pg_namespace n on n.oid=c.relnamespace
 where r.rolname in ('anon','authenticated')
 and (n.nspname,c.relname) in (('net','http_request_queue'),('vault','decrypted_secrets'),
 ('kryntel_private','v3_automation'),('kryntel_private','v3_attempt'))
 order by 1,2,3;
