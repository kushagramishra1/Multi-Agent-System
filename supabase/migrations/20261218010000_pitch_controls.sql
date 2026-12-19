-- OAuth credentials are encrypted and authenticated in the server route.
create table public.mail_connections(
 workspace_id uuid not null, user_id uuid not null default auth.uid(), lead_id uuid not null,
 sealed text not null, paused boolean not null default false, synced_at timestamptz,
 primary key(workspace_id,user_id,lead_id),
 foreign key(workspace_id,user_id) references public.workspace_members on delete cascade,
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id) on delete cascade
);
alter table public.mail_connections enable row level security;
revoke all on public.mail_connections from public,anon,authenticated;
grant select,insert,update,delete on public.mail_connections to authenticated;
create policy own_connection on public.mail_connections for all to authenticated
 using(user_id=auth.uid() and public.is_founder(workspace_id))
 with check(user_id=auth.uid() and public.is_founder(workspace_id));

create table public.mail_events(
 workspace_id uuid not null, user_id uuid not null default auth.uid(), lead_id uuid not null,
 message_id text not null, thread_id text not null, happened_at timestamptz not null,
 suggestion text not null check(suggestion in ('Outbound','Review reply','Positive','Negative','Out of office','Do not contact','Sync')),
 created_at timestamptz not null default now(),
 primary key(workspace_id,user_id,lead_id,message_id),
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id) on delete cascade
);
alter table public.mail_events enable row level security;
revoke all on public.mail_events from public,anon,authenticated;
grant select,insert on public.mail_events to authenticated;
create policy own_messages on public.mail_events for select to authenticated
 using(user_id=auth.uid() and public.is_founder(workspace_id));
create policy import_messages on public.mail_events for insert to authenticated
 with check(user_id=auth.uid() and public.is_founder(workspace_id) and exists(
 select from public.mail_connections c where c.workspace_id=mail_events.workspace_id
 and c.lead_id=mail_events.lead_id and c.user_id=auth.uid() and not c.paused));

create function public.hold_reply() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.activity(workspace_id,lead_id,kind,detail)
 values(new.workspace_id,new.lead_id,'Mailbox hold','Incoming message requires founder review');
 return new;
end $$;
create trigger hold_reply after insert on public.mail_events for each row
 when(new.suggestion not in ('Outbound','Sync')) execute function public.hold_reply();

create function public.schedule_review() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.activity where lead_id=new.lead_id and
   (kind in ('Follow-up','Reply','Positive reply','Meeting','Mailbox hold','Lost','Won','Contact rejected'))) then
   insert into public.activity(workspace_id,lead_id,kind,detail,due) values
   (new.workspace_id,new.lead_id,'Follow-up','Review first outreach and check for replies',current_date+5);
 end if;
 return new;
end $$;
create trigger schedule_review after insert on public.activity for each row when(new.kind='Sent') execute function public.schedule_review();

create table public.source_checks(
 id bigint generated always as identity primary key,
 workspace_id uuid not null,lead_id uuid not null,revision int not null,
 checked_at timestamptz not null default clock_timestamp(),outcome text not null,evidence jsonb not null,
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id) on delete cascade
);
alter table public.source_checks enable row level security;
revoke all on public.source_checks from public,anon,authenticated;
grant select on public.source_checks to authenticated;
create policy read_checks on public.source_checks for select to authenticated using(public.is_workspace_member(workspace_id));
create function public.record_check(secret text,l uuid,rev int,outcome text,evidence jsonb)
 returns void language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
 if not exists(select from kryntel_private.worker where hash=sha256(convert_to(secret,'UTF8'))) then raise insufficient_privilege;end if;
 select workspace_id into strict w from public.leads where id=l and revision=rev for update;
 if not public.is_workspace_member(w) then raise insufficient_privilege;end if;
 insert into public.source_checks(workspace_id,lead_id,revision,outcome,evidence) values(w,l,rev,outcome,evidence);
end $$;
revoke all on function public.record_check from public,anon;
grant execute on function public.record_check to authenticated;

create function public.fresh_check(l uuid,rev int) returns boolean language sql stable set search_path='' as $$
 select coalesce((select outcome='Current excerpt' and revision between rev-1 and rev and checked_at>now()-interval '15 minutes'
 from public.source_checks where lead_id=l order by id desc limit 1),false)
$$;
revoke all on function public.fresh_check from public,anon;
grant execute on function public.fresh_check to authenticated;

create function public.communication_clear(l uuid,follow_up boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.leads p where p.id=l and public.is_workspace_member(p.workspace_id)
 and public.fresh_check(l,p.revision)
 and p.status not in ('won','lost') and p.verified_until>=current_date and p.verified_by is not null
 and p.last_verified_at>=now()-interval '30 days' and cardinality(p.gate_reasons)=0
 and p.intelligence->>'eligibilityReview'='Eligible'
 and (coalesce(p.intelligence->>'deadline','')='' or
  (p.intelligence->>'deadline' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' and left(p.intelligence->>'deadline',10)>current_date::text))
 and not exists(select from public.activity where lead_id=l and kind='Mailbox hold')
 and (not follow_up or (p.status='contacted' and exists(select from public.activity where lead_id=l and kind='Sent')
 and not exists(select from public.activity where lead_id=l and kind in
 ('Meeting','Reply','Positive reply','Contact rejected','Completed','Won','Lost','Proposal','Negotiation')))))
$$;
revoke all on function public.communication_clear from public,anon;
grant execute on function public.communication_clear to authenticated;

create function public.can_open_draft(target uuid,recipient uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.outreach_drafts d join public.leads p on p.id=d.lead_id and p.workspace_id=d.workspace_id
 join kryntel_private.founders f on f.workspace_id=d.workspace_id and f.user_id=d.approved_by
 join public.workspace_members m on m.workspace_id=f.workspace_id and m.user_id=f.user_id and m.role='owner'
 where d.id=target and d.status='approved' and d.approved_contact=recipient and not d.superseded
 and d.revision=p.revision and public.communication_clear(p.id,false)
 and recipient=(select id from public.activity where lead_id=p.id and kind in ('Contact verified','Contact rejected')
 order by created_at desc,id limit 1)
 and not exists(select from public.activity where draft_id=d.id and kind='Sent'))
$$;
revoke all on function public.can_open_draft from public,anon;
grant execute on function public.can_open_draft to authenticated;

create function public.guard_communication() returns trigger language plpgsql set search_path='' as $$
begin
 if not public.communication_clear(new.lead_id,false) then raise exception 'Outreach requires fresh evidence and cleared replies'; end if;
 return new;
end $$;
create trigger communication_check before insert or update of status on public.outreach_drafts
 for each row execute function public.guard_communication();
create trigger send_check before insert on public.activity for each row when(new.kind='Sent') execute function public.guard_communication();

create function public.prepare_due(w uuid,target uuid) returns int language plpgsql security definer set search_path='' as $$
declare p public.leads; n int:=0;
begin
 if not public.is_founder(w) then raise insufficient_privilege;end if;
 for p in select * from public.leads where workspace_id=w and id=target and status='contacted' order by id for update skip locked loop
  if public.communication_clear(p.id,true)
    and exists(select from public.activity where lead_id=p.id and kind='Follow-up' and due<=current_date)
    and exists(select from public.outreach_drafts d join public.activity a on a.draft_id=d.id and a.kind='Sent'
      join public.activity c on c.id=d.approved_contact where d.lead_id=p.id and not d.superseded
      and d.revision=p.revision and c.created_at>=now()-interval '30 days'
      and not exists(select from public.activity where lead_id=p.id and kind like 'Contact %' and created_at>c.created_at))
    and not exists(select from public.mail_connections where lead_id=p.id and (paused or synced_at is null or synced_at<now()-interval '1 hour'))
  then
   insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values
   (w,p.id,left('Following up on '||p.service,150),
   format(E'Hello,\n\nI am following up on my message about %s for %s. Is this still a priority for your team? If so, would a short conversation about scope and timing be useful?\n\nBest,\nKryntel',p.service,p.company_name));
   insert into public.activity(workspace_id,lead_id,kind,detail) values(w,p.id,'Completed','Follow-up draft prepared for founder review');
   n:=n+1;
  end if;
 end loop;
 return n;
end $$;
revoke all on function public.prepare_due from public,anon;
grant execute on function public.prepare_due to authenticated;