# V3 database

Apply only after the sixteen existing migrations. The previous growth and command migrations already provide seller_profiles, ai_tasks, scheduled_search_runs, activity tags, campaign clocks and related grants. Existing campaigns were originally limited to one per workspace. Current named schedules support multiple searches. V3 runs store the reviewed plan and per-run work separately so changing a named V2 schedule cannot change approved V3 content.

| Migration | Objects and ownership |
|---|---|
| 20261220000000_acquisition.sql | v3_runs, v3_jobs, v3_usage. v3_claim locks one active run. v3_reserve serializes a workspace and provider by UTC day and month. |
| 20261220010000_delivery.sql | v3_start inserts a run and initial jobs in one transaction. v3_outbox binds a job, approved draft and lead to a workspace. v3_dispatch changes the step to uncertain before network I/O. v3_replies stores classifications and thread IDs. v3_suppression holds an address, domain or workspace stop. |
| 20261220020000_v3_scheduler.sql | v3_due selects a recurring run for a current founder and owner. A trigger creates the next search when the preceding search completes. |
| 20261220030000_v3_deals.sql | Append-only v3_deal_events includes owner, assignee, sales stage, amounts and corrections. Certain stages stop pending approvals. |
| 20261221000000_v3_background.sql | Private v3_automation and v3_attempt tables, v3_enrolled and v3_ready views, v3_maintain and v3_tick functions, four service-only background RPCs and founder-readable public.v3_run_metrics. [Setup and approval scripts](AUTOMATION_SETUP.md) are separate. |
| 20261222000000_v3_providers.sql | Extend v3_usage with measurement counts and tokens, add private v3_campaign_spend and v3_mailbox_checks, service-only budget and cache functions and recurrence for business discovery. See [Provider configuration](PROVIDER_CONFIGURATION.md). |

All added tables enable RLS. Public V3 tables allow founder reads. The private automation and attempt tables have no client grants. Server operations use a separate service credential. Composite foreign keys constrain workspace references. Run inputs and results contain public excerpts, contact provenance, verification and draft sequences. Restrict backups accordingly. No backfill. Deletion and retention require an operator review because historical references can prevent deleting leads or memberships.

```mermaid
erDiagram
 WORKSPACES ||--o{ V3_RUNS : owns
 WORKSPACES ||--o{ V3_USAGE : budgets
 WORKSPACES ||--o{ V3_SUPPRESSION : blocks
 V3_RUNS ||--o{ V3_JOBS : queues
 LEADS ||--o{ V3_JOBS : assessed
 LEADS ||--o{ V3_REPLIES : receives
 LEADS ||--o{ V3_DEAL_EVENTS : tracks
 V3_JOBS ||--o{ V3_OUTBOX : prepares
 OUTREACH_DRAFTS ||--o{ V3_OUTBOX : approves
```
