begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000000001','owner@example.invalid',now()),
 ('00000000-0000-4000-8000-000000000002','other@example.invalid',now());
set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000001';
do $$
declare w uuid;l uuid;d uuid;r jsonb; info jsonb; q text:='Test Ltd requests a software development partner';
begin
 select workspace_id into strict w from public.workspace_members;
 if not public.reserve_provider_call('Groq') or not public.reserve_provider_call('Exa') then raise exception 'quota';end if;
 insert into public.leads(workspace_id,company_name,service,description,source_url,source_title,source_snippet,discovered_at)
 values(w,'Test Ltd','Software development','test','https://example.invalid/','Title',q,now()) returning id into l;
 select jsonb_agg(jsonb_build_object('criterion',c,'rating',case when c='repeat_business' then 0 else 4 end,'source','https://example.invalid/','evidence',q))
 into r from unnest(array['service_fit','requirement_evidence','buying_signals','company_suitability','decision_maker_access','delivery_feasibility','repeat_business']) c;
 info:=jsonb_build_object('version','v2','pages',jsonb_build_array(jsonb_build_object('url','https://example.invalid/','title','Title','snippet',q)));
 begin
 update public.leads set intelligence=info,score_reasons=r,lead_score=100,next_action='test' where id=l;
 raise exception 'Arbitrary score';
 exception when check_violation then null; end;
 begin
 update public.leads set intelligence=info,score_reasons=jsonb_set(r,'{0,evidence}','"invented text"'),lead_score=95,next_action='test' where id=l;
 raise exception 'Unsupported quote';
 exception when check_violation then null; end;
 update public.leads set intelligence=info,score_reasons=r,lead_score=95,next_action='test',research_facts=q where id=l;
 update public.leads set score_reasons=jsonb_set(r,'{2,rating}','1'),lead_score=80,
   verified_until=current_date,review_reason='Testing weak buying intent' where id=l;
 begin
 insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(w,l,'Weak intent','test');
 raise exception 'Weak buying intent passed';
 exception when raise_exception then if sqlerrm not like 'Outreach requires%' then raise;end if;end;
 update public.leads set score_reasons=r,lead_score=95,verified_until=null,review_reason='Restore strong intent' where id=l;
 begin
 insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(w,l,'Unverified','test');
 raise exception 'Unverified buyer passed';
 exception when raise_exception then if sqlerrm not like 'Outreach requires%' then raise;end if;end;
 update public.leads set verified_until=current_date,review_reason='Checked buyer and scope' where id=l;
 if (select count(*) from public.claim_evidence where verification_status='verified' and revision=(select revision from public.leads where id=l))<>6 then raise exception 'Evidence';end if;
 insert into public.lead_feedback(workspace_id,lead_id,category) values(w,l,'Relevant lead');
 insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(w,l,'Review','test') returning id into d;
 if not public.approve_draft(d) then raise exception 'Approval';end if;
 insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(w,l,'Edited','test');
 begin
 perform public.record_event(w,l,'Sent','test',null,null,d);
 raise exception 'Stale version accepted';
 exception when raise_exception then if sqlerrm<>'Choose an approved version' then raise;end if;end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 if exists(select from public.claim_evidence) or exists(select from public.lead_feedback) or exists(select from public.qualification_history) then raise exception 'Isolation';end if;
end $$;
rollback;
