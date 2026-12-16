> Historical V1 operating notes. V2 setup, limits, approval gates and deployment instructions in [docs](docs/ARCHITECTURE.md) supersede these notes.

# Acquisition operations

## Run a campaign

Sign in, enter the public search, market and service, then choose **Search & qualify**. A workspace owner can schedule that query daily during the 03 UTC hour. Pause to replace the saved query. Schedules start disabled.

1. Discovery searches the web and ranks buyers. A buyer name and demand signal must appear in the same result. An existing company name or source is skipped. An interactive run processes up to three new buyers in order, subject to time and provider limits. A daily run targets one new buyer. Search results include source links even when no new buyer qualifies for research.
2. Research searches for public business information and includes up to four related excerpts with the original. The research call returns a factual summary for review, a separate hypothesis, and source excerpts for products, business model, technology, hiring, and announcements. Review snippets, links, role and contact candidates against permitted sources. A matching quotation does not establish that a claim is true or current.
3. A separate qualification call takes the research output and validates quotes, calculates the seven-factor score, and compares the approved capabilities. The selected service drives scoring. Review the alternative recommendation before changing the pitch.
4. Outreach prepares a draft when score is at least 60, service fit is at least 2 and requirement evidence is positive. If drafting fails the research stays available. Inspect **Agent run history** and rerun a failed search manually. Daily runs share existing quota limits. A daily run uses up to three searches and four model calls. A three-buyer search uses up to seven searches and ten model calls. The scheduler claims one workspace at a time within a bounded window, up to 15 runs per invocation. Unprocessed campaigns wait for the next invocation.

Use **Activity & opportunities** to record verified or rejected contacts, project details, published deadlines, follow-ups, meetings and outcomes. Confirm company and role independently. Avoid private data. Public search and model providers receive snippets that may contain professional contact information. Review provider permissions before enabling daily search.

Owners approve a saved version. Open approved emails in a mail client, verify recipients and send manually. Record **Sent** against the approved version once. This records a user attestation. There is no automatic delivery, inbox sync or mailbox verification. Record a positive reply separately from a neutral reply. Completing a follow-up clears earlier reminders for that company. Later pipeline stages require an activity entry.

**Daily report & validation log** exports UTC activity on demand. Current scores update as research changes. Log actual provider, database and hosting invoices as Expense entries in INR. Record payments as Revenue. Daily cash totals reflect entry dates. Provider attempts are counted separately. For conversion analysis compare recorded activity by source with the targets in section 15 of the brief.

## Workspace

Opportunities shows open leads. Use the bookmark icon for a private Saved list across devices. Country filters also include the search market when the address is unknown. These results are labelled in the table. Click a company name for evidence, history and follow-up actions. Export downloads the filtered records as CSV. Contacts shows verification activity and public contact candidates. Follow-ups lists open reminders. A completion entry clears prior reminders for that company.

## Reaching a buyer

Company research searches public business channels for every buyer. The lead stores the contact evidence and source alongside its score. **Contacts** also lists scored buyers with missing details. Use **Find contact** there to check an older record or retry a missing channel without rescoring. A lookup uses up to one web search and one AI call. A missing channel does not disqualify an opportunity.

Open the contact and check the public source, buyer identity, role and any tender submission rules. Use **Record verification** to confirm a business channel or reject an incorrect suggestion. A suggested role is a recommendation. Contact verification and founder approval are separate steps. Approved drafts prefill a recipient only from a verified business email. Contact pages and office numbers remain available for manual follow-up.

## Reviewing saved leads

Discovery automatically researches and scores new prospects. To revisit an existing prospect in **Company research**, choose a prospect and use **Research company**. Save the reviewed facts and hypotheses to open **Lead qualification & opportunity**. Choose **Score** and **Qualify opportunity** to score the saved evidence without another search. Compare each quoted rating and hypothesis with the original pages. Apply the suggestions to the editable form and save. Review a generated draft in **Outreach drafts** or use the envelope to request another format. The drafting agent receives the reviewed summary, hypothesis, criterion evidence, contact role, next action and communication milestones. Positive ratings suggested by AI must match a single source. Human reviewers may also enter source notes manually.

The dashboard, API and database require a nonempty summary, a score of at least 60, service fit of at least 2, and positive requirement evidence before drafting. Closed leads are excluded. Low scores remain available for further research. A saved opportunity can still require founder verification even when its score is high.

## Deployment

Apply all seven migrations in order, ending with 20261215030000_bookmarks.sql. Interactive runs use the authenticated Supabase session. Daily runs require the worker credential. Provision a random 32-byte hex value as the server-only CRON_SECRET in Vercel production and local development as appropriate. Bind that same value through a privileged database connection using a parameterized query. Never commit it or expose it in a public variable.

```sql
insert into kryntel_private.worker(hash) values (sha256(convert_to($1,'UTF8')));
```

Deploy vercel.json with the application. Test the anonymous GET and POST rejection on /api/agents, then run a signed-in search. If rotating the key, remove the old hash after deploying the replacement. To stop automation pause campaigns. A rollback to older code will still require Activity for later stages under the new database rules.

## Validation record, 15 December 2026

Controlled tests covered unsupported claims, quote validation, scoring, draft fallback, report totals and reminders. The linked database passed a transaction with synthetic records covering rejected unapproved outreach, approval, recorded delivery, meeting, win and revenue. All fixture data was rolled back. The SQL fixture requires an existing owner and must run in a rollback-only transaction.

Local live India and UK discovery attempts returned HTTP 403 from Tavily before producing evidence. No genuine buyer, contact, conversion or revenue is claimed. The previous direct provider smoke tests are recorded in MILESTONE.md. Signed-in founder validation, actual provider bills, source relevance, verified conversations and the thirty-day outcomes remain open. Export the daily reports privately and record sample size, verified buyers, false positives, meetings, proposals, payments and changes to targeting.
