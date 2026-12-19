begin;
-- Append-only revisions keep corrections attributable without overwriting V2 stages.
create table public.v3_deal_events(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null,lead_id uuid not null,
 actor uuid not null, assignee uuid,stage text not null,detail jsonb not null check(length(detail::text)<=6000),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 foreign key(workspace_id,actor) references public.workspace_members,
 foreign key(workspace_id,assignee) references public.workspace_members,
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id)
);
create index v3_history on public.v3_deal_events(workspace_id,lead_id,created_at desc);
alter table public.v3_deal_events enable row level security;
revoke all on public.v3_deal_events from public,anon,authenticated;
grant select on public.v3_deal_events to authenticated;
create policy founder_read on public.v3_deal_events for select to authenticated using(public.is_founder(workspace_id));
do $$begin
 if exists(select from pg_roles where rolname='service_role') then
  grant select,insert on public.v3_deal_events to service_role;
 end if;
end $$;
create function public.v3_deal_hold() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.stage in ('Unsubscribed','Disqualified','Won','Lost','Meeting scheduled','Replied','Interested','Negotiation','Proposal sent') then
   update public.v3_outbox set state='stopped',updated_at=now() where workspace_id=new.workspace_id and lead_id=new.lead_id and state='approved';
 end if;
 return new;
end $$;
create trigger stop_reviewed_deal after insert on public.v3_deal_events for each row execute function public.v3_deal_hold();
commit;
