# Acquisition operations

## Run a campaign

In **Search by prompt**, try “Find 5 private hospitals in Canada seeking software development partners. Check 50 sources.” Choose **Review plan** to check the country, service, sector and limits. An explicit source count overrides the dropdown for that plan. You can edit the plan before running it. **Source limit** ranges from 10 to 100 in steps of 10. **Target buyers** controls how many buyers to save. Discovery may finish early when it reaches that target or runs out of quota. Scheduled searches also respect the separate query limit.

Open **Discover** and enter a request in **AI Command Centre**. Select **Review plan**, verify the interpreted action, selected CRM records, search terms and limits, then approve the run. Discovery requires a supported service. A general CRM request is read-only. Open a previous task to reuse its results, then enter a follow-up. Contact and outreach commands write only through the existing permission checks. Research and qualification commands return suggestions for review. Keep the page open for interactive work. Reopen an interrupted task and retry unfinished work. Successful per-record steps are retained. A partially researched buyer can require a new provider call.

To schedule a discovery plan, select **Schedule daily**. In **Scheduled Searches**, check the prefilled filters, local time, IANA zone, candidate limit and research limit. Authorize at least one configured search provider and one model, then select **Schedule this search**. Each owner manages their own schedules. **Run now** queues a worker claim. Pause to stop subsequent writes. Duplicates require fresh provider consent. Deleting a schedule keeps the execution history. Search terms are preferences unless enforced by a dedicated filter. The deadline offset requires a parsed deadline. Costs depend on actual provider subscriptions and quota.

### Enable the minute worker

1. Back up the database and apply all migrations in timestamp order through 20261219010000_command.sql. Deploy the matching application. Retain the existing worker secret hash, server CRON_SECRET and provider configuration.
2. Enable Supabase Cron, pg_net and Vault. Store the full trusted production HTTPS URL ending in /api/agents as kryntel_worker_url in Vault and the matching CRON_SECRET as kryntel_cron_secret. Keep both outside version control. Run supabase/enable_minute_scheduler.sql as administrator. The Vercel daily invocation alone cannot provide arbitrary local execution times.
3. Check a test schedule in an isolated environment. Verify a single claim, stage activity, terminal state and in-app notification. The worker checks due rows each minute and uses PostgreSQL time-zone conversion. Local clock gaps roll forward and repeated times use the standard-time occurrence. Dispatch depends on availability, network latency and quotas. A failed worker lease becomes retryable after five minutes. The worker enforces campaign consent on each call. Disable the schedule to cancel further activity.
4. To roll back, pause schedules and run SELECT cron.unschedule('kryntel-minute'); in the SQL editor. Restore the previous app deployment. Preserve the new tables for history. The migration modifies worker functions and grants, so restoring the previous database behavior requires the pre-upgrade backup or a reviewed reverse migration. Reconcile any intervening records before restoring.


Both paths use batches of up to three new buyers. Interactive runs request additional batches while deferred candidates remain. Scheduled runs process one bounded batch per claim. The target is a ceiling. Each query returns at most ten sources. A daily schedule allows up to four queries and three deep reviews under the existing execution limits. Rerun interrupted searches to skip saved URLs and opportunity references. Check workspace activity for progress and provider errors.

Apply 20261219000000_growth.sql after the campaign migrations before enabling this version. Set the workspace seller profile under Settings. Only owners can read or change detailed profile values. Members running discovery without access will get unresolved checks. Missing capacity, unsupported restrictions and incomplete procurement notices require review. Open official portals to inspect full documents and submit manually. Never email portal-only buyers.

The expandable V3 score is an automated assessment at discovery time. Existing V1/V2 owner review, source rechecks and founder approval remain required. Review Inbox previews are saved with lead intelligence. Approval applies to a versioned draft after owner review. Use the CRM to record actual outcomes, including rejected proposals and negative replies.

CRM cohort v1 groups workspace opportunities by sector, service and opportunity type. Each outcome uses the first Sent event except proposal acceptance, which uses the first Proposal event. Windows are 30 days for positive replies, 60 for meetings and proposal acceptance, and 180 for wins. Missing outcomes in completed windows count as negatives. A minimum of 100 matured observations is required. The newest 20% validate the earlier rate. At least 60 training windows must close before validation begins and absolute calibration error must be at most ten percentage points. Intervals are Wilson 95% intervals. Missing or incomplete CRM records can bias estimates.

The worker claims up to 15 campaigns per invocation. Each buyer needs a name and demand signal in the same result. Review source links, extracted facts, hypotheses and contact suggestions separately. See [provider limits](docs/OPERATING_COST_BREAKDOWN.md).

## Activity and reporting

Use **Activity & opportunities** to record project deadlines, verified or rejected contacts, meetings and outcomes. The designated founder approves a specific saved draft and verified channel. Send manually only with permission. Record **Sent** once against that approved version. Distinguish a positive reply from a neutral one. [Optional Gmail sync](docs/MAILBOX_INTEGRATION.md) requires separate consent.

**Daily report & validation log** exports UTC activity on demand. Current scores update as research changes. Log actual provider, database and hosting invoices as Expense entries in INR. Record payments as Revenue. Daily cash totals reflect entry dates. Provider attempts are counted separately. For conversion analysis compare recorded activity by source with the targets in section 15 of the brief.

## Workspace

Opportunities shows open leads. Use the bookmark icon for a private Saved list across devices. Country filters also include the search market when the address is unknown. These results are labelled in the table. Click a company name for evidence, history and follow-up actions. Export downloads the filtered records as CSV. Contacts shows verification activity and public contact candidates. Follow-ups lists open reminders. A completion entry clears prior reminders for that company.

## Reaching a buyer

Company research searches public business channels for every buyer. The lead stores the contact evidence and source alongside its score. **Contacts** also lists scored buyers with missing details. Use **Find contact** there to check an older record or retry a missing channel and review the qualification again after a refresh. A lookup uses up to one web search and one AI call. A missing channel does not disqualify an opportunity.

Open the contact and check the public source, buyer identity, role and any tender submission rules. Use **Record verification** to confirm a business channel or reject an incorrect suggestion. A suggested role is a recommendation. Contact verification and founder approval are separate steps. Approved drafts prefill a recipient only from a verified business email. Contact pages and office numbers remain available for manual follow-up.

## Reviewing saved leads

Discovery automatically researches and scores new prospects. To revisit an existing prospect in **Company research**, choose a prospect and use **Research company**. Save the reviewed facts and hypotheses to open **Lead qualification & opportunity**. Choose **Score** and **Qualify opportunity** to score the saved evidence without another search. Compare each quoted rating and hypothesis with the original pages. Apply the suggestions to the editable form and save. Review a generated draft in **Outreach drafts** or use the envelope to request another format. The drafting agent receives the reviewed summary, hypothesis, criterion evidence, contact role, next action and communication milestones. Positive ratings suggested by AI must match a single source. Human reviewers may also enter source notes manually.

Check the [qualification and approval requirements](README.md#automated-acquisition-and-crm). A high commercial score alone does not authorize outreach. Low scores remain available for further research.

## Deployment

Follow the [database migration guide](docs/DATABASE_MIGRATION_GUIDE.md). Interactive runs use the authenticated Supabase session. Daily runs and evidence rechecks require the worker credential. Provision a random 32-byte hex value as the server-only CRON_SECRET in Vercel production and local development as appropriate. Bind that same value through a privileged database connection using a parameterized query. Never commit it or expose it in a public variable.

```sql
insert into kryntel_private.worker(hash) values (sha256(convert_to($1,'UTF8')));
```

Deploy vercel.json with the application. Test the anonymous GET and POST rejection on /api/agents, then run a signed-in search. If rotating the key, remove the old hash after deploying the replacement. To stop automation pause campaigns. A rollback to older code will still require Activity for later stages under the new database rules.
