begin;
insert into kryntel_private.worker values(sha256(convert_to('check-fixture','UTF8')));
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000000001','owner@example.invalid',now()),
 ('00000000-0000-4000-8000-000000000002','other@example.invalid',now());

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000001';
do $$
declare w uuid;l uuid;d uuid;r jsonb; info jsonb; q text:='Test Ltd requests a software development partner';
begin
 select workspace_id into strict w from public.workspace_members;
 insert into public.seller_profiles values(w,'{"Years":"3"}');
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
 begin
 update public.leads set verified_until=current_date,review_reason='Missing claim review' where id=l;
 raise exception 'Unreviewed claims accepted';
 exception when check_violation then null;end;
 info:=info||jsonb_build_object('eligibilityReview','Eligible','decisions',
   (select jsonb_object_agg(value->>'criterion',jsonb_build_object('decision','Approve','reason','Reviewed test excerpt'))::text from jsonb_array_elements(r)));
 update public.leads set intelligence=info,score_reasons=jsonb_set(r,'{2,rating}','1'),lead_score=80,
   verified_until=current_date,review_reason='Testing weak buying intent' where id=l;
 perform public.link_company(l,null,'https://example.invalid/');
 if not exists(select from public.company_links where lead_id=l) then raise exception 'Company link missing';end if;
 begin
 insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(w,l,'Weak intent','test');
 raise exception 'Weak buying intent passed';
 exception when raise_exception then if sqlerrm not like 'Outreach requires%' then raise;end if;end;
 update public.leads set score_reasons=r,lead_score=95,verified_until=null,review_reason='Restore strong intent' where id=l;
 begin
 insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(w,l,'Unverified','test');
 raise exception 'Unverified buyer passed';
 exception when raise_exception then if sqlerrm not like 'Outreach requires%' then raise;end if;end;
 perform public.record_check('check-fixture',l,(select revision from public.leads where id=l),'Current excerpt','{}');
 update public.leads set status='qualified',verified_until=current_date,review_reason='Checked buyer and scope' where id=l;
 select id into strict d from public.outreach_drafts where lead_id=l and status='draft' and strpos(body,q)>0;
 begin
 perform public.approve_draft(d);
 raise exception 'Unverified recipient accepted';
 exception when raise_exception then if sqlerrm<>'Verify the recipient and channel permission first' then raise;end if;end;
 perform public.record_event(w,l,'Contact verified','Source - https://example.invalid/ | Business contact - https://example.invalid/contact | Permission - confirmed | Checked permission');
 begin
 perform public.approve_draft(d);
 raise exception 'Undesignated owner approved';
 exception when insufficient_privilege then null;end;
 reset role;
 insert into kryntel_private.founders values(w,auth.uid());
 set local role authenticated;
 if not public.approve_draft(d) then raise exception 'Founder approval failed';end if;
 if (select count(*) from public.claim_evidence where verification_status='verified' and revision=(select revision from public.leads where id=l))<>6 then raise exception 'Evidence';end if;
 insert into public.lead_feedback(workspace_id,lead_id,category) values(w,l,'Relevant lead');
 insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(w,l,'Review','test') returning id into d;
 if not public.approve_draft(d) then raise exception 'Approval';end if;
 insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(w,l,'Edited','test');
 begin
 perform public.record_event(w,l,'Sent','test',null,null,d);
 raise exception 'Stale version accepted';
 exception when raise_exception then if sqlerrm<>'Choose an approved version' then raise;end if;end;
 select id into strict d from public.outreach_drafts where lead_id=l and not superseded;
 reset role;
 insert into public.workspace_members(workspace_id,user_id,role)
 values(w,'00000000-0000-4000-8000-000000000002','member');
 set local role authenticated;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 if exists(select from public.seller_profiles where workspace_id=w) then raise exception 'Private profile leaked';end if;
 if not exists(select from public.leads where id=l) then raise exception 'Shared lead unavailable';end if;
 if public.is_founder(w) or public.approve_draft(d) then raise exception 'Member approved';end if;
 perform public.record_event(w,l,'Note','Team member reviewed source');
 reset role;
 delete from public.workspace_members where workspace_id=w and user_id='00000000-0000-4000-8000-000000000002';
 set local role authenticated;
 if exists(select from public.leads where id=l) then raise exception 'Revocation failed';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
 if not public.approve_draft(d) then raise exception 'Edited draft approval failed';end if;
 if exists(select from public.activity where lead_id=l and kind='Sent') then raise exception 'Approval recorded delivery';end if;
 if not public.can_open_draft(d,(select approved_contact from public.outreach_drafts where id=d)) then raise exception 'Missing permission';end if;
 perform public.record_event(w,l,'Sent','Manual send after approval',null,null,d);
 if public.can_open_draft(d,(select approved_contact from public.outreach_drafts where id=d)) then raise exception 'Repeat delivery allowed';end if;
 if not exists(select from public.activity where lead_id=l and kind='Follow-up' and due=current_date+5)
 or public.prepare_due(w,l)<>0 then raise exception 'Reminder scheduling failed';end if;
 begin
  reset role;
  update public.activity set due=current_date where lead_id=l and kind='Follow-up';
  set local role authenticated;
  if public.prepare_due(w,l)<>1 or public.prepare_due(w,l)<>0 then raise exception 'Follow-up not idempotent';end if;
  if not exists(select from public.outreach_drafts where lead_id=l and status='draft' and not superseded and subject like 'Following up%')
   then raise exception 'Missing follow-up';end if;
  raise sqlstate 'P0101';
 exception when sqlstate 'P0101' then null;end;
 insert into public.mail_connections(workspace_id,lead_id,sealed) values(w,l,'ciphertext fixture');
 insert into public.mail_events(workspace_id,lead_id,message_id,thread_id,happened_at,suggestion)
 values(w,l,'m','t',now(),'Do not contact');
 if public.communication_clear(l,false) then raise exception 'Mailbox hold ignored';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 if exists(select from public.mail_connections) or exists(select from public.mail_events) then raise exception 'Mailbox leaked';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
 perform public.record_event(w,l,'Follow-up','Review reply',current_date+3);
 perform public.record_event(w,l,'Completed','Checked follow-up');
 perform public.record_event(w,l,'Positive reply','Test reply');
 perform public.record_event(w,l,'Meeting','Test meeting',current_date+5);
 perform public.record_event(w,l,'Proposal','Reviewed scope');
 perform public.record_event(w,l,'Negotiation','Review terms');
 perform public.record_event(w,l,'Won','Fixture only');
 perform public.record_event(w,l,'Revenue','Fixture receipt',null,100);
 if (select status from public.leads where id=l)<>'won' or
   (select sum(amount) from public.activity where lead_id=l and kind='Revenue') is distinct from 100::numeric
 then raise exception 'CRM reconciliation failed';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 if exists(select from public.claim_evidence) or exists(select from public.lead_feedback) or exists(select from public.qualification_history) then raise exception 'Isolation';end if;
end $$;
reset role;
insert into kryntel_private.worker values(sha256(convert_to('test-fixture','UTF8')));
set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000001';
insert into public.campaigns(workspace_id,query,market,service,enabled,providers)
 select workspace_id,'Recent procurement',market,'Software development',true,array['Tavily','Gemini']
 from public.workspace_members cross join unnest(array['India','Canada']) market;
set local role anon;
do $$
declare j jsonb;cid uuid;t timestamptz;payload jsonb;
begin
 begin
 perform public.campaign_worker('bad-secret','claim');
 raise exception 'Missing authorization';
 exception when insufficient_privilege then null;end;
 j:=public.campaign_worker('test-fixture','claim');
 if j->'seller'->>'Years' is distinct from '3' then raise exception 'Scheduled seller missing';end if;
 cid:=(j->>'id')::uuid;t:=(j->>'last_run')::timestamptz;
 if cid is null or public.campaign_worker('test-fixture','claim') is null
  or public.campaign_worker('test-fixture','claim') is not null then raise exception 'Daily claims failed';end if;
 if public.campaign_worker('test-fixture','quota',cid,t,'{"provider":"Tavily"}')<>'true' then raise exception 'Reservation';end if;
 begin
 perform public.campaign_worker('test-fixture','quota',cid,t,'{"provider":"Exa"}');
 raise exception 'Unapproved provider';
 exception when insufficient_privilege then null;end;
 payload:=jsonb_build_object('company','Automated fixture','service','Software development','description','Test',
   'url','https://example.invalid/new','title','Buyer','snippet','New quotation','summary','Review',
   'hypothesis','Unverified','nextAction','Verify scope','score',0,'intel','{"version":"v2","pages":[]}'::jsonb,
   'reasons',(select jsonb_agg(jsonb_build_object('criterion',c,'rating',0,'evidence',''))
     from unnest(array['service_fit','requirement_evidence','buying_signals','company_suitability','decision_maker_access','delivery_feasibility','repeat_business']) c));
 if public.campaign_worker('test-fixture','save',cid,t,payload)<>'true'
 or public.campaign_worker('test-fixture','save',cid,t,payload)<>'false' then raise exception 'Duplicate';end if;
 begin
 perform public.campaign_worker('test-fixture','save',cid,t,payload||'{"body":"Unverified"}'::jsonb);
 raise exception 'Unverified draft';
 exception when insufficient_privilege then null;end;
 set local role authenticated;
 if not exists(select from public.activity where campaign_id=cid and kind='Campaign lead') then raise exception 'Attribution';end if;
 set local role anon;
 perform public.campaign_worker('test-fixture','finish',cid,t,'{"ok":false}');
 set local role authenticated;
 perform public.retry_campaign(cid);
 set local role anon;
 j:=public.campaign_worker('test-fixture','claim');
 if (j->>'attempts')::int is distinct from 2 then raise exception 'Lost retry state';end if;
 t:=(j->>'last_run')::timestamptz;
 set local role authenticated;
 update public.campaigns set enabled=false where id=cid;
 set local role anon;
 begin
 perform public.campaign_worker('test-fixture','quota',cid,t,'{"provider":"Tavily"}');
 raise exception 'Paused campaign accepted';
 exception when insufficient_privilege then null;end;
 set local role authenticated;
 update public.campaigns set enabled=true where id=cid;
 if not exists(select from public.campaigns where id=cid and enabled and state='queued'
   and checkpoint is null and attempts=2 and last_run=t)
 then raise exception 'Resume must clear pause text and preserve run history';end if;
end $$;

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000001';
do $$
declare w uuid; cid uuid; j jsonb; aid uuid;
begin
 select workspace_id into strict w from public.workspace_members;
 if public.next_search('Asia/Kolkata','09:00','2026-02-01 00:00Z')<>'2026-02-01 03:30Z'::timestamptz
 or public.next_search('America/New_York','09:00','2026-03-07 15:00Z')<>'2026-03-08 13:00Z'::timestamptz
 or public.next_search('America/New_York','09:00','2026-10-31 15:00Z')<>'2026-11-01 14:00Z'::timestamptz
 then raise exception 'Wrong local time';end if;
 update public.campaigns set enabled=false where workspace_id=w;
 insert into public.campaigns(workspace_id,name,query,market,service,enabled,providers,local_time,zone)
 values(w,'Morning','Commercial buyers','India','Software development',true,array['Tavily','Gemini'],'09:00','Asia/Kolkata') returning id into cid;
 insert into public.ai_tasks(workspace_id,prompt,plan,status) values(w,'Review examples','{}','awaiting approval') returning id into aid;
 if not exists(select from public.task_events where task_id=aid) then raise exception 'Task audit failed';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 if exists(select from public.task_events where task_id=aid) or exists(select from public.ai_tasks where id=aid) then raise exception 'Task leaked';end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
 perform public.queue_search(cid);
 set local role anon;
 j:=public.campaign_worker('test-fixture','claim');
 if (j->>'id')::uuid is distinct from cid or public.campaign_worker('test-fixture','claim') is not null then raise exception 'Claim collision';end if;
 set local role authenticated;
 update public.campaigns set enabled=false where id=cid;
 delete from public.campaigns where id=cid;
 if not exists(select from public.scheduled_search_runs where schedule_id=cid and state='cancelled') then raise exception 'History lost';end if;
end $$;
rollback;
