> Historical baseline before the operations release. See [Operations](OPERATIONS.md) for current coverage and validation.

# Kryntel release review ? 15 December 2026

Scope follows sections 6, 13, 14, 16 and 17 of the revised client acquisition brief. Phase 1 has passed direct provider smoke tests. Signed-in production acceptance remains open.

| Deliverable | Current evidence | Outstanding work |
| --- | --- | --- |
| Deployed workspace | Next.js, Supabase Auth, workspace RLS and a linked Vercel project | Release the reviewed build, verify redirects and complete a signed-in round trip |
| Four specialised agents | Interactive search, source analysis, qualification suggestions and drafting share saved leads | Independent orchestration, scheduling, handoff history and retry controls |
| India and international discovery | Six countries plus any market, service selection, free text for industry, city and business type. Tavily basic or Brave | Validate genuine results, source permissions and relevance in both market groups |
| Research and qualification | One saved source per lead. Editable summary, hypothesis, selected service recommendation when service fit is rated at least 2/4, next action and seven ratings. Positive AI ratings require exact snippet quotes. SQL validates the persisted rubric | Review AI accuracy and source provenance. Multi-source verification and automatic comparison across services remain open |
| Contacts | Manual assessment of decision-maker access | Permitted contact discovery and verification |
| Active projects | User can search for postings and RFPs | Dedicated project records, buying-signal classification and expiry checks |
| Outreach | Gemini or OpenAI drafts, manual editing, owner approval of an immutable version with timestamp | Verify live generation and approval. No sender, automated follow-up or proposal workflow |
| CRM and reporting | Pipeline through won/lost, stage and priority filters, saved lead search, counts and URL deduplication including common tracking tags | Same-company detection across distinct pages, richer profile filters, pagination, activity history, daily reports and revenue |
| Source and documentation | README, migration scripts, tests and this checklist | Deployment evidence and recovery drill |
| Costs | Daily provider attempt counters on Overview and limits in migration 4 | Reconcile credits, tokens, plan charges and actual spend |
| Real-world demonstration | Acceptance steps below | Founder trial, outcomes and validation report |

## Verification record

On 15 December 2026, direct Tavily basic searches for software development tenders returned 10 results for India and 10 for the UK. Results included tender directories and guides. These counts represent search results only. No buyer or current opportunity was verified. Gemini passed review validation using one public result and produced a 101-word unsent draft from public API documentation. These tests used local server credentials outside the signed-in application.

Migration 4 was applied to the linked project with zero leads present. The scored pipeline constraint was validated. The usage table has RLS enabled, authenticated callers can execute the quota function and anonymous callers cannot. The full SQL fixture suite passed in a separate disposable database.

## Release checks

1. Back up the database. Verify the target project and already applied migrations. Apply only pending files from supabase/migrations in order. Test supabase/tests/workspace.sql only on a disposable migrated database. It creates temporary test identities and rolls back.
2. Migration 20261215000000_provider_controls.sql is required before provider calls. Its unique index will reject existing tracking-link duplicates. If it fails, roll back, review affected rows with the owner and preserve evidence and linked drafts before retrying. Never automatically delete records. Review historical unscored leads beyond research, then validate the scored_pipeline constraint when corrected.
3. Restrict Supabase enrollment to intended users before public release. Every confirmed signup gets a workspace. Any authenticated member can consume their own quota, including through the reservation RPC. Configure email confirmation, site URL and allowed redirects for each environment.
4. Set production variables in Vercel per README. Keep provider keys server-only. Set NEXT_PUBLIC_APP_URL to the final HTTPS origin. Use separate preview credentials and a disposable database for tests. Redeploy after changing keys because the dashboard provider labels are built into the page.
5. Run lint, typecheck, test and build. Verify a preview using two accounts in separate workspaces. Confirm an account, sign in, check isolation, sign out and switch accounts. Test quota exhaustion and invalid sessions. No provider secrets should appear in HTML, client assets or logs.
6. Run one Indian and one international search. Open the original pages, confirm names and save relevant prospects. Retry duplicate URLs and tracking variants. Compare suggested ratings, facts and hypotheses against evidence, edit, score and advance a stage. Generate a draft, review claims and approve as owner. Reload, check persistence and verify an edited copy requires fresh approval. No messages are sent.
7. Record the deployed URL, build revision, dates, approved aggregate results, provider usage, errors and founder feedback. Keep prospect data private. If release checks fail, restore the prior deployment, disable provider keys if necessary and review database compatibility before any rollback.

## Operating costs

The default application caps are 15 attempts per user per provider per UTC day, with shared daily ceilings of 30 per search provider and 50 per model provider. Failed calls count. These limits are deployment choices, not provider plan guarantees. No paid plan is required by the code. Disable automatic billing where available and confirm allowances before activation.

Run this in a privileged SQL console for aggregate usage after migration 4.

```sql
select usage_day, provider, sum(attempts) as attempts
from public.provider_usage group by usage_day, provider order by usage_day desc, provider;
```

| Component | Monthly cost calculation |
| --- | --- |
| Tavily or Brave | Billable credits or searches after allowances times provider rate |
| Gemini or OpenAI | Billable input and output tokens at the selected model rates |
| Supabase | Plan plus database, storage, authentication and transfer overages |
| Vercel | Plan plus billable requests, compute and transfer overages |

Use each provider's billing dashboard as the source of actual costs. Attempts cannot establish token usage, spend, conversions or the brief's 30-day targets. No genuine prospect trial or outreach delivery is claimed.
