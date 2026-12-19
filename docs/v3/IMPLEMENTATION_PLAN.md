# Local implementation sequence

1. Add disabled flags, provider budgets and a leased Postgres queue under src/lib/v3 and supabase/migrations.
2. Extend the seller profile and discovery dashboard with a validated plan editor.
3. Reuse company and lead records for bounded map, tender and intent searches. Add public website observations and explicit contact provenance.
4. Add independent mailbox verification and seven-part scoring. Keep V2 checks intact. Prepare sequences for human review.
5. Extend mail authorization, apply suppression and idempotency before dispatch, then classify replies locally.
6. Expose CRM and reporting actions, evaluate fixtures, run regression checks and document remaining release gates.

Preserve unrelated changes. Use isolated PGlite for SQL and mocked providers for tests. Never apply SQL or release from this branch automatically. Prioritize cached and operator-provided data, require provider configuration and explicit free-tier confirmation. Disable flags and revert application artifacts before considering database recovery.
