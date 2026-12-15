create table public.bookmarks (
 workspace_id uuid not null,
 user_id uuid not null default auth.uid(),
 lead_id uuid not null,
 created_at timestamptz not null default now(),
 primary key(user_id,lead_id),
 foreign key(workspace_id,user_id) references public.workspace_members(workspace_id,user_id) on delete cascade,
 foreign key(workspace_id,lead_id) references public.leads(workspace_id,id) on delete cascade
);
alter table public.bookmarks enable row level security;
revoke all on public.bookmarks from public,anon,authenticated;
grant select,insert(workspace_id,lead_id),delete on public.bookmarks to authenticated;
create policy own_bookmarks on public.bookmarks for all to authenticated
 using(user_id=(select auth.uid()) and public.is_workspace_member(workspace_id))
 with check(user_id=(select auth.uid()) and public.is_workspace_member(workspace_id));
