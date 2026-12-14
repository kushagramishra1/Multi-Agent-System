-- Limit browser writes to the fields edited by the MVP. Preserve original evidence.
revoke all on public.workspaces, public.workspace_members, public.leads, public.outreach_drafts
  from public, anon, authenticated;
grant select on public.workspaces, public.workspace_members, public.leads, public.outreach_drafts to authenticated;
grant insert (workspace_id, company_name, country, service, description, source_url,
              source_title, source_snippet, discovered_at),
      update (status, updated_at, lead_score, score_reasons, next_action), delete
  on public.leads to authenticated;
grant insert (workspace_id, lead_id, subject, body), delete on public.outreach_drafts to authenticated;
revoke execute on function public.is_workspace_member(uuid) from public, anon;
grant execute on function public.is_workspace_member(uuid) to authenticated;

-- All seven criteria must appear exactly once. Zero ratings require no note.
create function public.valid_qualification(score integer, reasons jsonb, action text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  remaining text[] := array['service_fit','requirement_evidence','buying_signals',
    'company_suitability','decision_maker_access','delivery_feasibility','repeat_business'];
  item jsonb;
  total integer := 0;
begin
  if score is null then return reasons = '[]'::jsonb; end if;
  if jsonb_typeof(reasons) <> 'array' or coalesce(action, '') !~ '[^[:space:]]' then
    return false;
  end if;
  for item in select value from jsonb_array_elements(reasons) loop
    if (item->>'criterion' = any(remaining)) is not true
       or jsonb_typeof(item->'rating') is distinct from 'number'
       or item->>'rating' !~ '^[0-4]$'
       or jsonb_typeof(item->'evidence') is distinct from 'string'
       or (item->>'rating' <> '0' and item->>'evidence' !~ '[^[:space:]]') then
      return false;
    end if;
    remaining := array_remove(remaining, item->>'criterion');
    total := total + (item->>'rating')::integer;
  end loop;
  return cardinality(remaining) = 0 and score = round(total * 100.0 / 28);
end;
$$;

alter table public.leads
  add constraint leads_valid_score check (public.valid_qualification(lead_score, score_reasons, next_action)),
  add constraint leads_evidence check (
    company_name ~ '[^[:space:]]' and length(company_name) <= 160
    and source_title ~ '[^[:space:]]' and length(source_title) <= 500
    and source_snippet ~ '[^[:space:]]' and length(source_snippet) <= 4000
    and source_url ~* '^https?://[^/?#@[:space:]]+([/?#][^[:space:]]*)?$'
    and length(source_url) <= 2048
  ),
  add constraint leads_workspace_id_pair unique (workspace_id, id);

-- Preserve the exact source link while deduplicating host case and fragments.
create unique index leads_source_without_fragment on public.leads (
  workspace_id, lower(substring(source_url from '^[^:]+://[^/?#]+')),
  (coalesce(nullif(regexp_replace(split_part(source_url, '#', 1), '^[^:]+://[^/?#]+', ''), ''), '/'))
);

alter table public.outreach_drafts
  add constraint drafts_workspace_lead foreign key (workspace_id, lead_id)
    references public.leads(workspace_id, id) on delete cascade,
  add constraint drafts_content check (
    subject ~ '[^[:space:]]' and length(subject) <= 250 and subject !~ E'[\r\n]'
    and body ~ '[^[:space:]]' and length(body) <= 5000
  );
