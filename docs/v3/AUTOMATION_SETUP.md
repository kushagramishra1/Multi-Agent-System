# Kryntel V3 background automation

**Prepared for review. No production schedule or live sending is authorized.** The migration alone registers no Cron jobs. The operations scripts are outside the migrations folder. Run selected files individually in Supabase SQL Editor as the project postgres administrator. Never batch the folder.

## 1. Check the target and schema

Run [00_preflight.sql](../../supabase/automation/00_preflight.sql) read-only. Confirm the project reference in the Dashboard. Compare migration history and actual schema with [Database schema](DATABASE_SCHEMA.md). Take a restorable backup and rehearse on an isolated staging copy with synthetic data. A V2-only project needs a separate review of missing migrations including the four preceding V3 files through 20261220030000_v3_deals.sql. Do not replay existing files or reset the database.

Keep existing Cron, Vault and Data API settings. The outbound HTTPS call also requires [pg_net](https://supabase.com/docs/guides/functions/schedule-functions). If the installed version is null, enable it in Extensions after approval or run this once in the approved project.

```sql
create extension if not exists pg_net;
```

After schema review apply [20261221000000_v3_background.sql](../../supabase/migrations/20261221000000_v3_background.sql) once. Confirm new_tick resolves on the next preflight. Keep public available in the Data API and kryntel_private, vault, net and cron outside exposed schemas. Verify untrusted roles cannot read Vault, HTTP request headers or private tables. Restrict SQL Editor and logs to trusted operators. The service_role needs the migration's RPC grants and existing server access to the V3 and CRM tables. Never grant those powers to anon or authenticated.

## 2. Prepare the server and Vault

Use an approved isolated deployment of this branch with a 240-second function allowance. Vercel preview requests are disabled. Set NEXT_PUBLIC_APP_URL to the canonical application origin and retain matching NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and server-only SUPABASE_SERVICE_ROLE_KEY. Choose a dedicated staging origin reachable without redirects. Preserve V2 secrets and /api/agents schedules. Do not also schedule GET /api/v3 for these runs.

Generate a new random token privately for each environment.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

1. In Dashboard → Vault create **kryntel_v3_worker_secret** with that token. Set the identical value as server-only **V3_WORKER_SECRET**. Never use the service role key, CRON_SECRET or OAuth tokens here. Keep the value out of SQL history, Git, URLs and logs.
2. Create **kryntel_v3_worker_url** in Vault with the exact HTTPS origin plus /api/v3/worker, without query or trailing slash. Alternatively edit the host in [00b_vault_url.sql](../../supabase/automation/00b_vault_url.sql) and run it once. Verify domain ownership because this address receives the token.
3. Use the following staging settings after approval for staging processing. Leave ENABLE_V3_WORKER=false everywhere else. Redeploy the intended environment after changing settings.

```dotenv
ENABLE_V3=true
ENABLE_V3_WORKER=true
ENABLE_CAMPAIGN_PLANNER=true
ENABLE_AUTOMATED_DISCOVERY=true
ENABLE_V3_ANALYTICS=true
V3_FREE_ONLY=true
ENABLE_CONTACT_ENRICHMENT=false
ENABLE_EMAIL_VERIFICATION=false
ENABLE_INBOX_SYNC=false
ENABLE_EMAIL_SENDING=false
ENABLE_FOLLOWUPS=false
V3_BACKGROUND_FOLLOWUPS=false
V3_DRY_RUN=true
V3_LIVE_SENDING=false
```

Configure the [providers and limits](PROVIDER_CONFIGURATION.md) for the reviewed plan. Private campaigns require ENABLE_PRIVATE_DISCOVERY=true. Enable ENABLE_WEBSITE_RESEARCH for site research. Configure permitted search and model providers before enabling claims. Check provider quotas independently. A single job can make multiple provider requests.

## 3. Select work while disabled

Create a small active campaign in V3 as the designated founder who also owns the workspace. Run the first query in [01_configure.sql](../../supabase/automation/01_configure.sql), substitute one returned workspace and run UUID pair, then run the remaining statements. Verify enabled and followups are false. The default enrollment selects discovery, company research and analytics. Repeating the insert leaves existing settings intact.

For optional tasks edit the same IDs and only desired booleans in [01b_optional_checks.sql](../../supabase/automation/01b_optional_checks.sql). This script disables background follow-ups. Match database choices to server flags to avoid repeated idle requests.

| Task | Eligibility and behavior |
|---|---|
| Discovery and research | Each successful daily or weekly search schedules the next relative to completion. One-time plans drain once. Deduplicated company research uses subsequent ticks. Pause stops new claims. |
| Verification | Set verification=true, ENABLE_CONTACT_ENRICHMENT=true and ENABLE_EMAIL_VERIFICATION=true. Review the published address in Contacts. Only the latest verified contact matching non-inferred research evidence qualifies. DNS alone cannot verify a mailbox. For Power checks configure REOON_API_KEY and confirm V3_REOON_FREE_CONFIRMED=true only after checking quota. |
| Inbox | Set inbox=true and ENABLE_INBOX_SYNC=true. Follow [Gmail setup](EMAIL_SETUP.md) with read-only consent and an active founder connection for the lead. Confirm V3_GMAIL_FREE_CONFIRMED only after checking limits. Sync is eligible every 30 minutes per connection and reads at most 25 matching messages in the selected window. |
| Metrics | SQL refreshes up to five due runs per tick, at most hourly per run. Counts include pending, completed, failed, researched, qualified, verified and accepted. Acceptance does not establish delivery, a meeting or a sale. |

## 4. Activate only after scheduling approval

Stop here without approval for the target project. After approval replace both UUIDs and change approved to true in a private execution copy of [02_activate_after_approval.sql](../../supabase/automation/02_activate_after_approval.sql). Run it once per selected run. The same named job kryntel-v3-central runs every five minutes across runs. It calls kryntel_private.v3_tick(), recovers expired leases, refreshes metrics and queues one authenticated POST only when SQL finds due work. At most 288 scheduled ticks per day, with one four-minute worker lease across workspaces. Keep the cadence within provider and hosting quotas.

Run [03_monitor.sql](../../supabase/automation/03_monitor.sql). Confirm the schedule, advancing job states and metric timestamps. [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net) is asynchronous. Cron success alone cannot confirm HTTP success. Check restricted application logs for POST status. A 401 indicates a token mismatch, 404 can indicate disabled flags or preview, and 503 indicates an incomplete step. Never log headers. Test pause, resume and recovery on synthetic data.

## 5. Recovery and shutdown

The queue uses its own attempt limit and backoff. Other failed attempts wait five then ten minutes before the third failure stops automatic retries. Expired worker leases count as failures. Blocked checks wait an hour. After correcting the cause, use [05_retry_reviewed.sql](../../supabase/automation/05_retry_reviewed.sql) for one workspace, run, job UUID, task kind and step. Reconcile uncertain sends manually against Gmail first. The script never resets a delivery reservation.

For shutdown run [04_stop.sql](../../supabase/automation/04_stop.sql) as the scheduling role. It disables all V3 enrollments and removes only the matching central job. Disable ENABLE_V3_WORKER and V3_BACKGROUND_FOLLOWUPS on the server. Check already queued requests and in-flight operations. Stopping cannot recall a submitted message. Preserve the schema and data. Rotate the shared token in both places while stopped.

## 6. Live follow-ups require independent approval

Leave this off even when scheduling is approved. No initial outreach is sent by the central worker. Test the existing manual dry-run flow first. Review all existing approved live steps before enabling automation. After separate live authorization only, the production environment requires ENABLE_V3_OUTREACH, ENABLE_V3_QUALIFICATION, ENABLE_EMAIL_VERIFICATION, ENABLE_INBOX_SYNC, ENABLE_EMAIL_SENDING, ENABLE_FOLLOWUPS and V3_BACKGROUND_FOLLOWUPS set to true, V3_DRY_RUN=false, V3_LIVE_SENDING=true, production Vercel and a sending grant under [Gmail setup](EMAIL_SETUP.md). These settings can also affect manual dispatch. Confirm the intended account and limits.

Only then edit the UUIDs and approval marker in [06_followups_after_separate_approval.sql](../../supabase/automation/06_followups_after_separate_approval.sql) for one inbox-enabled run. Steps 1 and 2 each require an exact live approval, an accepted previous step, current verification, eligible draft and recent source check. Perform the existing source recheck within its 15-minute validity window before a due tick. Business hours, fresh inbox sync, replies, suppression and sending caps still apply. A stale check can delay a step until human review. Never auto-approve content or retry uncertain delivery.
