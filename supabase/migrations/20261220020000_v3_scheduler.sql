begin;
-- Workers receive a single eligible workspace and recheck ownership at each tick.
create function public.v3_due() returns table(workspace_id uuid,id uuid,actor uuid)
language sql stable security definer set search_path='' as $$
 select r.workspace_id,r.id,r.actor from public.v3_runs r
 join kryntel_private.founders f on f.workspace_id=r.workspace_id and f.user_id=r.actor
 join public.workspace_members m on m.workspace_id=r.workspace_id and m.user_id=r.actor and m.role='owner'
 join public.v3_jobs j on j.workspace_id=r.workspace_id and j.run_id=r.id
 where r.state='active' and r.plan->>'frequency' in ('daily','weekly')
 and ((j.state='pending' and j.due<=now()) or (j.state='working' and j.lease_until<=now()))
 and not exists(select from public.v3_jobs other where other.workspace_id=r.workspace_id and other.run_id=r.id
   and other.state='working' and other.lease_until>now())
 order by j.due,j.id limit 1
$$;
revoke all on function public.v3_due() from public,anon,authenticated;
do $$begin
 if exists(select from pg_roles where rolname='service_role') then
  grant execute on function public.v3_due(),public.save_agent_result(uuid,jsonb) to service_role;
 end if;
end $$;
create function public.v3_next_search() returns trigger language plpgsql security definer set search_path='' as $$
declare freq text;
begin
 select plan->>'frequency' into freq from public.v3_runs where workspace_id=new.workspace_id and id=new.run_id and state='active';
 if freq in ('daily','weekly') and new.kind in ('map','government','intent') then
  insert into public.v3_jobs(workspace_id,run_id,kind,dedup,input,due)
  values(new.workspace_id,new.run_id,new.kind,new.id::text,new.input,
   now()+case when freq='daily' then interval '1 day' else interval '7 days' end)
  on conflict do nothing;
 end if;
 return new;
end $$;
create trigger recur_v3 after update of state on public.v3_jobs for each row
 when(old.state='working' and new.state='done') execute function public.v3_next_search();
commit;
