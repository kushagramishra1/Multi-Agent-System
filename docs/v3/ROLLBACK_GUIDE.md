# Rollback

1. Use Emergency stop for the affected workspace while the dashboard is available. Pause active runs, stop the separate scheduler and set V3_LIVE_SENDING=false and V3_DRY_RUN=true. Confirm no other deployment can dispatch. Already accepted mail cannot be recalled.
2. Record job IDs, pending steps, provider IDs and uncertain responses. Reconcile uncertain entries manually with Gmail before any further dispatch. Preserve reply, suppression and approval history. Disconnect and revoke Google grants explicitly if needed.
3. Disable ENABLE_V3 and all individual flags in the target environment, rebuild and redeploy after approval. Keep the additive schema. Check /api/v3 returns 404 when disabled, V2 login and recovery work, historical leads and drafts remain visible, and V2 scheduled work has not silently changed.
4. If a code rollback is needed, restore the last known compatible artifact after comparing its migration expectations. Rehearse in staging. Do not drop tables, reset Supabase or remove suppressions to roll back. Use a reviewed forward repair for schema problems. A full backup restore requires a separate operator decision and reconciliation of intervening writes.
5. Confirm unrelated workspaces remain isolated and audit all mail holds before re-enabling any capability. Local flags-off checks do not prove hosted rollback readiness.
