-- Run inside a rollback-only transaction after installing the migration.
do $$
declare payload jsonb; w uuid; u uuid; l uuid; d uuid; token text:=gen_random_uuid()::text;
begin
 select workspace_id,user_id into strict w,u from public.workspace_members where role='owner' limit 1;
 insert into kryntel_private.worker values(sha256(convert_to(token,'UTF8')));
 payload:=jsonb_build_object(
 'company','Fixture '||gen_random_uuid(),'service','Software development','description','Test','url','https://example.invalid/'||gen_random_uuid(),
 'title','Test','snippet','Fixture evidence','summary','Fixture','hypothesis','Check','nextAction','Review',
 'reasons',(select jsonb_agg(jsonb_build_object('criterion',c,'rating',3,'evidence','Fixture evidence')) from unnest(array['service_fit','requirement_evidence','buying_signals','company_suitability','decision_maker_access','delivery_feasibility','repeat_business']) c),
 'score',75,'intel','{}'::jsonb,'body','Test only','subject','Test '||token,'message','Test');
 perform public.agent_worker(token,'save',w,u,payload);
 select id,lead_id into strict d,l from public.outreach_drafts where subject='Test '||token;
 set local role authenticated;
 payload:=payload||jsonb_build_object('company','Manual '||token,'url','https://example.invalid/'||token,'subject','Interactive '||token);
 perform public.agent_progress(w,'Research');
 if not public.save_agent_result(w,payload) then raise exception 'Interactive save failed'; end if;
 if public.save_agent_result(w,payload) then raise exception 'Duplicate accepted'; end if;
 begin
 update public.leads set research_facts=null where id=l;
 insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(w,l,'Blocked','Early');
 raise exception 'Unresearched lead accepted';
 exception when raise_exception then if sqlerrm not like 'Outreach requires%' then raise; end if; end;
 begin
 perform public.record_event(w,l,'Sent','Test',null,null,d);
 raise exception 'Unapproved draft accepted';
 exception when others then if sqlerrm<>'Choose an approved version' then raise; end if; end;
 if not public.approve_draft(d) then raise exception 'Approval failed'; end if;
 perform public.record_event(w,l,'Sent','Test',null,null,d);
 perform public.record_event(w,l,'Meeting','Demo',current_date);
 perform public.record_event(w,l,'Won','Test');
 perform public.record_event(w,l,'Revenue','Invoice',null,100);
 if not exists(select from public.leads where id=l and status='won') then raise exception 'Pipeline failed'; end if;
 insert into public.campaigns(workspace_id,user_id,query,market,service) values(w,u,'Test','India','Software development') on conflict(workspace_id) do nothing;
 reset role;
end $$;
