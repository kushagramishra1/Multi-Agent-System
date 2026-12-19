-- Separate approval required. Enroll a specific active run only after reviewing existing LIVE approvals.
do $$
declare
 approved boolean:=false;
 w uuid:='00000000-0000-0000-0000-000000000000';
 r uuid:='00000000-0000-0000-0000-000000000000';
begin
 if not approved then raise exception 'Live follow-up approval required';end if;
 update kryntel_private.v3_automation set followups=true
 where workspace_id=w and run_id=r and enabled and inbox;
 if not found then raise exception 'Enable and validate inbox sync first';end if;
end $$;
