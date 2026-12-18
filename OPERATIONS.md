# Acquisition operations

## Run a campaign

In **Lead discovery**, enter a public search, market and service. **Search & qualify** runs an interactive search. For daily research, a workspace owner selects at least one search provider and one model, then chooses **Schedule this search**. Confirm provider permissions before sharing public evidence. Search snippets may contain professional contact information.

The Vercel schedule targets the 03:00 UTC hour (08:30?09:29 IST). Resuming a campaign queues it for the next eligible run. Check attempts, last start, last success and activity for execution evidence. Pausing prevents further worker writes. It cannot recall an in-flight provider request. See [automation and recovery](docs/CONTROLLED_AUTOMATION.md) for claims, retry limits, source checks and follow-up controls.

Both paths process up to three new buyers per search, subject to time and quotas. The worker claims up to 15 campaigns per invocation. Each buyer needs a name and demand signal in the same result. Review source links, extracted facts, hypotheses and contact suggestions separately. See [provider limits](docs/OPERATING_COST_BREAKDOWN.md).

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
