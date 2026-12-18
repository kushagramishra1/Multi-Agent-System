> Production received migration 20261218000000 by direct SQL on December 17, 2026. Founder designation is complete. Do not replay this migration. See [the release record](FINAL_RELEASE_READINESS.md).

# Release and recovery

## Deployment order

Repository kushagramishra1/Multi-Agent-System, production branch master, existing Vercel project kushagra14/multi-agent-system. Use Hobby only for a personal non-commercial demonstration. Do not activate billing or send real campaigns.

GitHub CLI authentication uses `gh auth login --web`, then `gh auth status` and `gh auth setup-git`. Vercel uses `npx vercel login`, `npx vercel whoami`, then `npx vercel project inspect multi-agent-system`. If linking a fresh checkout select the existing project with `npx vercel link`. Do not create another project. Check the exact Preview commit with `npx vercel inspect <url> --logs` and review runtime logs. Require independent evaluation, staging acceptance and separate authorization for production SQL and release of the named commit.

1. Verify branch, exact SHA, passing Quality workflow, protected settings and host suitability. Never upload local credential files or private benchmark work. Use the clean Git source. Preview fails closed for Supabase when PREVIEW_SUPABASE_REF is absent, matches the known live project or disagrees with the configured public URL. Preview cron is disabled.
2. Confirm actual database state and a restorable backup before changes. Use PostgreSQL 17 client tools and TLS verification. Keep a custom-format dump encrypted outside Git. Check pg_restore can extract the archive including auth.users, public.leads and public.outreach_drafts. Verify decryption and rehearse restore only in isolation. Archive extraction alone does not prove disaster recovery.
3. Fresh database installs take all migrations in filename order. For existing installations follow the [migration guide](DATABASE_MIGRATION_GUIDE.md) with lock and statement timeouts. Campaign automation pauses prior schedules and requires provider consent and a designated founder. Never rerun earlier scripts. Mark any direct SQL deployment separately in the release log and reconcile CLI migration history before a future db push.
4. Verify counts, RLS, grants, buyer-intent triggers, campaign_worker, is_founder and review triggers. Designate the approved owner per MANUAL_ACTIONS.md. Existing records require a fresh evidence review and old drafts require fresh contact approval. Do not run SQL fixtures on Production.
5. Verify environment names against .env.example. QUALIFICATION_VERSION should be set to v2 or left at the code default. Confirm provider models, free-only safeguards, auth redirects and login/worker bindings. Never put server keys in browser variables.
6. Check Vercel project multi-agent-system and master target. Review the PR before merge. Master can deploy automatically. Confirm commit, Vercel Ready, canonical domain, homepage 200, protected routes and cron rejecting anonymous requests, and runtime logs. Use synthetic data only in an isolated database. Never initiate a campaign, OTP, third-party delivery or paid action as a deployment check.

## Rollback

Pause campaigns first. Retain the previous working deployment ID and logs. Inspect the exact previous deployment in Vercel and promote only a compatible version. The former worker is revoked, old scheduling upserts and approval screens are incompatible with the new database. Leave automation off until fixed. Never loosen approval gates to make a rollback pass. For database corruption restore to a separate instance, reconcile subsequent writes and obtain cutover approval. No production restore drill or guaranteed RTO is claimed.

## Operations

Use Discovery for campaign state, attempts, last success and last checkpoint. Use Reports for provider response times, retries, failures and quotas. A running claim older than five minutes can be requeued by its owner. Retry starts discovery again but skips saved opportunities. A pause prevents new reservations and saves, not a provider request already in flight. Check 401 session/cron authentication, 403 membership, 409 review, 429 limits and 503 configuration before retrying. Never log payloads or credentials.
