-- Human research stays separate from the original public search result.
alter table public.leads
  add column research_facts text check (length(research_facts) <= 2000),
  add column research_hypothesis text check (length(research_hypothesis) <= 1000);
grant update (research_facts, research_hypothesis) on public.leads to authenticated;

-- A review applies to one immutable saved version. There is no send operation.
alter table public.outreach_drafts
  add column approved_by uuid,
  add column approved_at timestamptz;

create function public.approve_draft(draft_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.outreach_drafts d
  set status = 'approved', approved_by = auth.uid(), approved_at = now()
  where d.id = draft_id and d.status = 'draft'
    and exists (
      select 1 from public.workspace_members m
      where m.workspace_id = d.workspace_id and m.user_id = auth.uid() and m.role = 'owner'
    );
  return found;
end;
$$;
revoke all on function public.approve_draft(uuid) from public, anon;
grant execute on function public.approve_draft(uuid) to authenticated;
