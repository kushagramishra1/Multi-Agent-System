-- Runs after guard_review. Keep low-intent research visible but block outreach.
begin;
create function public.has_buyer_intent(reasons jsonb) returns boolean
language sql immutable set search_path='' as $$
 select exists(select from jsonb_array_elements(reasons) r
   where r->>'criterion'='buying_signals' and (r->>'rating')::int>=2
   and length(trim(r->>'evidence'))>=8 and r->>'source' ~* '^https?://');
$$;
create function public.guard_signal() returns trigger language plpgsql set search_path='' as $$
begin
 if new.lead_score is not null and not public.has_buyer_intent(new.score_reasons) then
   if not ('Insufficient buying intent'=any(new.gate_reasons)) then
     new.gate_reasons:=array_append(new.gate_reasons,'Insufficient buying intent');
   end if;
   if new.status in ('qualified','awaiting_approval') then new.status:='under_research';end if;
 end if;
 if cardinality(new.gate_reasons)>0 and new.status in ('qualified','awaiting_approval')
 then new.status:='under_research';end if;
 return new;
end $$;
create trigger guard_signal before insert or update on public.leads
for each row execute function public.guard_signal();

-- Also protect approvals and recorded sends for rows predating this migration.
create function public.require_buyer_intent() returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select from public.leads where id=new.lead_id and workspace_id=new.workspace_id
   and public.has_buyer_intent(score_reasons)) then
   raise exception 'Outreach requires evidence of buying intent';
 end if;
 return new;
end $$;
create trigger verify_intent before insert or update of status on public.outreach_drafts
for each row execute function public.require_buyer_intent();
create trigger verify_intent before insert on public.activity
for each row when (new.kind='Sent') execute function public.require_buyer_intent();
commit;
