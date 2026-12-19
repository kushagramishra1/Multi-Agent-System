-- Run once after deploying the matching worker. Enable Supabase Cron, Vault and pg_net first.
-- Set Vault secrets kryntel_worker_url (full HTTPS /api/agents URL) and kryntel_cron_secret.
do $$
begin
 if not exists(select from vault.decrypted_secrets where name='kryntel_worker_url' and decrypted_secret ~ '^https://[a-zA-Z0-9.-]+/api/agents$')
 or not exists(select from vault.decrypted_secrets where name='kryntel_cron_secret' and length(decrypted_secret)>0)
 then raise exception 'Missing worker URL or secret';end if;
end $$;
select cron.schedule('kryntel-minute','* * * * *',$job$
 select net.http_get(
  url:=(select decrypted_secret from vault.decrypted_secrets where name='kryntel_worker_url'),
  headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='kryntel_cron_secret')),
  timeout_milliseconds:=245000
 ) where exists(select from public.campaigns where enabled and
   (immediate or state='retry' or next_run<=now() or (state='running' and last_run<now()-interval '5 minutes')));
$job$);
