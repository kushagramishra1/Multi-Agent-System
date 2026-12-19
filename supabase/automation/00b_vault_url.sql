-- Optional URL setup. Replace the example with the canonical app host, without redirects.
-- Create kryntel_v3_worker_secret in Dashboard > Vault. Never paste that value here.
do $$
declare endpoint text:='https://replace-me.invalid/api/v3/worker';
begin
 if endpoint like '%replace-me.invalid%' or endpoint !~ '^https://[A-Za-z0-9.-]+/api/v3/worker$'
 then raise exception 'Choose the exact trusted endpoint';end if;
 if exists(select from vault.secrets where name='kryntel_v3_worker_url')
 then raise exception 'Worker URL already exists. Review it in Vault.';end if;
 perform vault.create_secret(endpoint,'kryntel_v3_worker_url','Kryntel V3 worker endpoint');
end $$;
