# Release checklist

Status is local pilot. No production release is authorized. The base is 0354873 on feature/pitch-controls. Compare production eed5d91 and reconcile the five earlier development migrations before considering V3. Disabled flags only restore behavior at the development base.

## Supabase staging

1. Create an isolated staging project with no production data or credentials. In an existing project, take a restorable backup, inspect Supabase migration history and compare actual tables, grants, policies and triggers against the repository. Stop if they diverge. Never replay an applied migration.
2. For a disposable fresh installation apply all twenty-one files in supabase/migrations in lexical order. For an existing installation review only pending files. The five V3 transactions and object list are in [Database schema](DATABASE_SCHEMA.md). Verify pgcrypto and the existing Auth helpers. The older campaign migrations can change running schedules. Rehearse that upgrade separately.
3. Create synthetic accounts, confirm emails, configure the founder mapping per [existing manual actions](../MANUAL_ACTIONS.md), and confirm the founder is also an owner. Test a different tenant, revoked membership and anonymous requests. Confirm each v3 table has RLS and no authenticated write grant. Confirm only the server credential can claim jobs or authorize dispatch. Keep the service credential out of public variables.
4. Supply the staging URL, publishable key and matching service credential to the server. Set the app URL and allowed redirect origins in Auth. Use distinct staging OAuth and worker secrets. Keep real customer data out of tests. Run the local PGlite checks with npm test. Do not run the fixtures against hosted production.
5. Rehearse one small imported campaign in dry-run mode. Review eligibility, contacts, approval and a blocked send. Verify pause, lease recovery, cost counters and historical V2 record accessibility. Review user deletion and retention behavior before tenant onboarding.

## Vercel staging

1. Use a separate staging project or protected preview branch with no production overrides. Retain the existing Next.js framework, npm lockfile, build command and root directory. Confirm a Node version compatible with the repository and a function duration supporting the 240-second request.
2. Preserve all V2 environment names. Copy only needed placeholders from [.env.example](../../.env.example) into the intended environment. For local fixture work use [development.env.example](development.env.example). Never commit real keys. Redeploy after changing build-time controls.
3. Set ENABLE_V3 and individual capabilities only in staging. Keep V3_DRY_RUN true and V3_LIVE_SENDING false. Enable external providers separately after free-tier and data-handling review. See [Provider configuration](PROVIDER_CONFIGURATION.md) and [Gmail setup](EMAIL_SETUP.md).
4. Run npm ci, npm ls --depth=0, npm run typecheck, npm run lint, npm test, npm run build and npm run e2e. Use the CI fixture environment for Playwright. Test enabled and disabled builds. Verify rendered content at 390px and 1440px.
5. No changes to vercel.json are required for manual processing. The existing daily cron still targets /api/agents. Use the [central Supabase worker setup](AUTOMATION_SETUP.md) only after approval. Avoid duplicate schedules for /api/v3. Preview worker requests intentionally fail.
6. Before any live promotion, obtain release authorization, hosted tenant isolation evidence, quota controls, OAuth verification, opt-out and bounce coverage, legal review, account acceptance and a rollback rehearsal. Keep sending disabled until approved separately. No automatic promotion from this branch.
