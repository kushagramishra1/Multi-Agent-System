-- Run only in a disposable local database with the migrations installed.
begin;
insert into auth.users(id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-000000000001', 'first@example.invalid', now()),
  ('00000000-0000-4000-8000-000000000002', 'second@example.invalid', now());
set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000001';
do $$
declare
  workspace uuid;
  prospect uuid;
  draft uuid;
  reasons jsonb;
begin
  select workspace_id into strict workspace from public.workspace_members;
  insert into public.leads(workspace_id, company_name, service, description, source_url,
    source_title, source_snippet, discovered_at)
  values (workspace, 'Test', 'Software development', 'query', 'https://example.invalid/a',
    'Title', 'Source', now()) returning id into prospect;
  begin
    insert into public.leads(workspace_id, company_name, service, description, source_url,
      source_title, source_snippet, discovered_at)
    values (workspace, 'Test', 'Software development', 'query', 'https://Example.invalid/a#top',
      'Title', 'Source', now());
    raise exception 'Duplicate accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.leads(workspace_id, company_name, service, description, source_url,
      source_title, source_snippet, discovered_at)
    values (workspace, 'Test', 'Software development', 'query', 'https://example.invalid/a?utm_source=test&gclid=a',
      'Title', 'Source', now());
    raise exception 'Tracking duplicate accepted';
  exception when unique_violation then null;
  end;
  begin
    update public.leads set status='qualified' where id=prospect;
    raise exception 'Unscored qualification accepted';
  exception when check_violation then null;
  end;
  for i in 1..15 loop
    if not public.reserve_provider_call('Gemini') then raise exception 'Quota failed'; end if;
  end loop;
  if public.reserve_provider_call('Gemini') then raise exception 'Quota exceeded'; end if;
  if not public.reserve_provider_call('Tavily') then raise exception 'Quotas mixed'; end if;
  select jsonb_agg(jsonb_build_object('criterion', name, 'rating', 3, 'evidence', 'note'))
    into reasons from unnest(array['service_fit','requirement_evidence','buying_signals',
      'company_suitability','decision_maker_access','delivery_feasibility','repeat_business']) as name;
  begin
    insert into public.outreach_drafts(workspace_id,lead_id,subject,body) values(workspace,prospect,'Draft','Too early');
    raise exception 'Unresearched lead reached drafting';
  exception when raise_exception then
    if sqlerrm not like 'Outreach requires%' then raise; end if;
  end;
  update public.leads set research_facts='Source',lead_score=75, score_reasons=reasons, next_action='Review' where id=prospect;
  if not found then raise exception 'Scoring failed'; end if;
  begin
    update public.leads set lead_score=100 where id=prospect;
    raise exception 'Inconsistent score accepted';
  exception when check_violation then null;
  end;
  begin
    update public.leads set score_reasons=jsonb_set(reasons,'{0,evidence}','""') where id=prospect;
    raise exception 'Missing evidence accepted';
  exception when check_violation then null;
  end;
  insert into public.outreach_drafts(workspace_id,lead_id,subject,body)
    values(workspace,prospect,'Test','Review only') returning id into draft;
  begin
    update public.outreach_drafts set status='approved' where lead_id=prospect;
    raise exception 'Approval accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
  if exists(select from public.provider_usage) then raise exception 'Usage leaked'; end if;
  if public.approve_draft(draft) then raise exception 'Foreign approval'; end if;
  if exists(select from public.leads where id=prospect)
    or exists(select from public.outreach_drafts where lead_id=prospect)
    or exists(select from public.workspaces where id=workspace) then
    raise exception 'Cross-workspace read';
  end if;
  update public.leads set status='won' where id=prospect;
  if found then raise exception 'Cross-workspace update'; end if;
  begin
    insert into public.outreach_drafts(workspace_id,lead_id,subject,body)
      select workspace_id,prospect,'Test','Review only' from public.workspace_members;
    raise exception 'Cross-workspace draft';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  if not public.approve_draft(draft) then raise exception 'Owner approval failed'; end if;
  if public.approve_draft(draft) then raise exception 'Repeated approval'; end if;
  if not exists(select from public.outreach_drafts where id=draft and status='approved'
                and approved_by=auth.uid() and approved_at is not null) then
    raise exception 'Missing approval record';
  end if;
end;
$$;
rollback;
