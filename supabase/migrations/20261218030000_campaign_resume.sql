-- Resume restores eligibility for the next scheduled run. Preserve run history and retry limits.
create or replace function public.cancel_run() returns trigger language plpgsql set search_path='' as $$
begin
 if not new.enabled then
   new.state:='paused';
   new.checkpoint:='Paused by owner';
 elsif not old.enabled then
   new.state:='queued';
   new.checkpoint:=null;
 end if;
 return new;
end $$;

update public.campaigns set checkpoint=null
 where enabled and state='queued' and checkpoint='Paused by owner';
