-- Select only reviewed private data processing for one enrolled run.
-- Change the IDs and desired booleans before running. Defaults keep both lanes off.
-- This also disarms follow-ups. Use 06 only after separate authorization.
update kryntel_private.v3_automation
 set verification=false,inbox=false,followups=false
 where workspace_id='00000000-0000-0000-0000-000000000000'
 and run_id='00000000-0000-0000-0000-000000000000'
 returning workspace_id,run_id,enabled,verification,inbox,followups;
