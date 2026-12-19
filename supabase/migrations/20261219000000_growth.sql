begin;
create table public.seller_profiles(
 workspace_id uuid primary key references public.workspaces on delete cascade,
 profile jsonb not null check(jsonb_typeof(profile)='object' and length(profile::text)<=20000)
);
alter table public.seller_profiles enable row level security;
revoke all on public.seller_profiles from public,anon,authenticated;
grant select,insert,update on public.seller_profiles to authenticated;
create policy owner_profile on public.seller_profiles for all to authenticated using(
 exists(select from public.workspace_members m where m.workspace_id=seller_profiles.workspace_id
 and m.user_id=auth.uid() and m.role='owner'));
alter table public.campaigns add column growth jsonb not null default '{}' check(jsonb_typeof(growth)='object' and length(growth::text)<500);
grant insert(growth) on public.campaigns to authenticated;

alter function public.campaign_worker rename to campaign_worker_v2;
revoke all on function public.campaign_worker_v2 from public,anon,authenticated;
create function public.campaign_worker(secret text,op text,campaign uuid default null,
 claimed timestamptz default null,p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 result:=public.campaign_worker_v2(secret,op,campaign,claimed,p);
 if op='claim' and result is not null then
   result:=result||jsonb_build_object('seller',(select profile from public.seller_profiles where workspace_id=(result->>'workspace_id')::uuid));
 end if;
 return result;
end $$;
revoke all on function public.campaign_worker from public,authenticated;
grant execute on function public.campaign_worker to anon;

-- Preserve automated evidence when the owner revises V2 ratings.
create function public.guard_growth() returns trigger language plpgsql set search_path='' as $$
declare g jsonb;
begin
 if old.intelligence ? 'growth' then
   new.intelligence:=jsonb_set(new.intelligence-'preview','{growth}',old.intelligence->'growth');
   if old.intelligence ? 'preview' then
    new.intelligence:=jsonb_set(new.intelligence,'{preview}',old.intelligence->'preview');
   end if;
 end if;
 g:=new.intelligence->'growth';
 if g is null then return new;end if;
 if g->>'sector'='government' or coalesce(g->>'status','') in ('INELIGIBLE','EXPIRED') or coalesce((g->>'score')::int,0)<70
 or (g->>'status' is distinct from 'ELIGIBLE' and
   (new.verified_until is null or new.intelligence->>'eligibilityReview' is distinct from 'Eligible'
    or g->>'sector'='government' or g::text like '%Formal procurement%')) then
   new.gate_reasons:=array_append(array_remove(new.gate_reasons,'Seller eligibility review'),'Seller eligibility review');
   if new.status in ('qualified','awaiting_approval') then new.status:='under_research';end if;
 end if;
 return new;
end $$;
create trigger zz_growth before update on public.leads for each row execute function public.guard_growth();

create function public.record_outcome(w uuid,l uuid,k text,note text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_workspace_member(w) or k not in ('Negative reply','Meeting completed','Proposal accepted','Rejection reason','Preview rejected')
 or l is null then raise insufficient_privilege; end if;
 insert into public.activity(workspace_id,lead_id,kind,detail) values(w,l,k,trim(note));
end $$;
revoke all on function public.record_outcome from public,anon;
grant execute on function public.record_outcome to authenticated;
create or replace function public.prepare_verified_draft() returns trigger language plpgsql set search_path='' as $$
declare excerpt text;
begin
 if new.revision=old.revision or new.status<>'qualified' or new.verified_by is null
  or new.verified_until is null or new.verified_until<current_date or cardinality(new.gate_reasons)>0
  or coalesce(trim(new.research_facts),'')='' or not public.has_buyer_intent(new.score_reasons)
  or exists(select from public.activity where lead_id=new.id and kind='Sent')
 then return new;end if;
 select r->>'evidence' into excerpt from jsonb_array_elements(new.score_reasons) r
  where r->>'criterion'='buying_signals' and (r->>'rating')::int>=2
    and length(r->>'evidence') between 8 and 350
    and r->>'evidence' !~* '(@|https?:|ignore previous|system prompt)' limit 1;
 if new.intelligence ? 'growth' then
   if excerpt is null or new.intelligence#>>'{growth,status}' is distinct from 'ELIGIBLE'
    or new.intelligence#>>'{growth,sector}' is distinct from 'private'
    or coalesce(length(trim(new.intelligence#>>'{preview,body}')),0) not between 1 and 5000
    or coalesce(length(trim(new.intelligence#>>'{preview,subject}')),0) not between 1 and 250
    or exists(select from public.activity where lead_id=new.id and kind in
     ('Preview rejected','Mailbox hold','Negative reply','Contact rejected','Lost','Won'))
   then return new;end if;
   insert into public.outreach_drafts(workspace_id,lead_id,subject,body)
    values(new.workspace_id,new.id,new.intelligence#>>'{preview,subject}',new.intelligence#>>'{preview,body}');
   return new;
 end if;
 if excerpt is not null then
  insert into public.outreach_drafts(workspace_id,lead_id,subject,body)
   values(new.workspace_id,new.id,left(new.service||' enquiry',150),
    format(E'Hello,\n\nI saw this public reference\n“%s”\n\nIs this still a priority for your team? Would it be useful to discuss whether our %s experience fits the scope?\n\nBest,\nKryntel',excerpt,new.service));
 end if;
 return new;
end $$;
commit;
