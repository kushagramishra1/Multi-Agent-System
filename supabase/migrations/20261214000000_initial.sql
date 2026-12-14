create extension if not exists pgcrypto;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  company_name text not null,
  country text,
  service text not null check (service in (
    'AI and machine learning',
    'Software development',
    'IT consulting and digital transformation',
    'Business automation',
    'Outsourcing and partnerships'
  )),
  description text not null,
  source_url text not null,
  source_title text not null,
  source_snippet text not null,
  discovered_at timestamptz not null,
  status text not null default 'discovered' check (status in (
    'discovered',
    'under_research',
    'qualified',
    'awaiting_approval',
    'contacted',
    'reply_received',
    'meeting_scheduled',
    'proposal_submitted',
    'negotiation',
    'won',
    'lost'
  )),
  lead_score integer check (lead_score between 0 and 100),
  score_reasons jsonb not null default '[]'::jsonb,
  next_action text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, source_url)
);

create table public.outreach_drafts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  subject text not null,
  body text not null,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  created_at timestamptz not null default now()
);

create index leads_workspace_created_idx on public.leads(workspace_id, created_at desc);
create index leads_workspace_status_idx on public.leads(workspace_id, status);
create index outreach_drafts_workspace_created_idx on public.outreach_drafts(workspace_id, created_at desc);

create function public.is_workspace_member(target_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = target_workspace
      and user_id = (select auth.uid())
  );
$$;

create function public.create_personal_workspace()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_workspace_id uuid;
  workspace_name text;
begin
  if new.email_confirmed_at is null then
    return new;
  end if;

  if exists (
    select 1 from public.workspace_members where user_id = new.id
  ) then
    return new;
  end if;

  workspace_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'workspace_name', ''),
    nullif(split_part(new.email, '@', 1), ''),
    'My workspace'
  );

  insert into public.workspaces (name)
  values (workspace_name)
  returning id into new_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (new_workspace_id, new.id, 'owner');

  return new;
end;
$$;

create trigger on_auth_user_created_create_workspace
  after insert on auth.users
  for each row execute procedure public.create_personal_workspace();

create trigger on_auth_user_confirmed_create_workspace
  after update of email_confirmed_at on auth.users
  for each row
  when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute procedure public.create_personal_workspace();

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.leads enable row level security;
alter table public.outreach_drafts enable row level security;

create policy "Members can view their workspaces"
  on public.workspaces for select
  using (public.is_workspace_member(id));

create policy "Users can view their memberships"
  on public.workspace_members for select
  using (user_id = (select auth.uid()));

create policy "Members can view workspace leads"
  on public.leads for select
  using (public.is_workspace_member(workspace_id));
create policy "Members can create workspace leads"
  on public.leads for insert
  with check (public.is_workspace_member(workspace_id));
create policy "Members can update workspace leads"
  on public.leads for update
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy "Members can delete workspace leads"
  on public.leads for delete
  using (public.is_workspace_member(workspace_id));

create policy "Members can view workspace drafts"
  on public.outreach_drafts for select
  using (public.is_workspace_member(workspace_id));
create policy "Members can create workspace drafts"
  on public.outreach_drafts for insert
  with check (
    public.is_workspace_member(workspace_id)
    and exists (
      select 1 from public.leads
      where id = lead_id and workspace_id = outreach_drafts.workspace_id
    )
  );
create policy "Members can update workspace drafts"
  on public.outreach_drafts for update
  using (public.is_workspace_member(workspace_id))
  with check (
    public.is_workspace_member(workspace_id)
    and exists (
      select 1 from public.leads
      where id = lead_id and workspace_id = outreach_drafts.workspace_id
    )
  );
create policy "Members can delete workspace drafts"
  on public.outreach_drafts for delete
  using (public.is_workspace_member(workspace_id));

grant select on public.workspaces, public.workspace_members to authenticated;
grant select, insert, update, delete on public.leads, public.outreach_drafts to authenticated;
