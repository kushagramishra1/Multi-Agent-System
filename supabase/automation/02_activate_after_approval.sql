-- DO NOT RUN without scheduling approval. Run as the project postgres administrator.
-- Replace the two IDs and the approval marker only after review.
begin;
do $$
declare
 approved boolean:=false;
 w uuid:='00000000-0000-0000-0000-000000000000';
 r uuid:='00000000-0000-0000-0000-000000000000';
begin
 if not approved then raise exception 'Scheduling approval required';end if;
 if not exists(select from pg_extension where extname='pg_net') then raise exception 'Enable pg_net first';end if;
 if not exists(select from vault.decrypted_secrets where name='kryntel_v3_worker_url'
  and decrypted_secret ~ '^https://[A-Za-z0-9.-]+/api/v3/worker$')
 or not exists(select from vault.decrypted_secrets where name='kryntel_v3_worker_secret'
  and decrypted_secret ~ '^[A-Za-z0-9_-]{43,128}$') then raise exception 'Missing or invalid Vault configuration';end if;
 if exists(select from cron.job where jobname='kryntel-v3-central' and
    (username<>current_user or command<>'select kryntel_private.v3_tick();'))
 then raise exception 'Cron job name conflict';end if;
 update kryntel_private.v3_automation set enabled=true
 where workspace_id=w and run_id=r and not followups;
 if not found or not exists(select from kryntel_private.v3_enrolled where workspace_id=w and run_id=r)
 then raise exception 'Choose an active founder-owned run with follow-ups disabled'; end if;
 perform cron.schedule('kryntel-v3-central','*/5 * * * *','select kryntel_private.v3_tick();');
end $$;
commit;
