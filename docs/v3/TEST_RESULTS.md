# Verification record

Local Windows checkout on 19 December 2026. The starting point was 0354873, which includes unreleased work. Tests used disposable PGlite, synthetic accounts, mocked providers and Playwright network fixtures. No production Supabase commands, GitHub push, Vercel release or message submission.

| Check | Baseline | V3 branch |
|---|---|---|
| npm ls --depth=0 | Passed | Passed. npm reported peer range warnings in existing ESLint plugins during parser installation |
| npm test | 92 passed, 0 failed | 107 passed, 0 failed |
| npm run typecheck | Passed | Passed |
| npm run lint | Passed | Passed with no warnings on final run |
| npm run build | Passed | Passed with flags disabled and with enabled dry-run flags |
| Playwright | 5 passed, 0 failed on rerun | Flags off 6 passed, 0 failed. Enabled fixture run 8 passed, 0 failed |
| SQL migration tests | Original migration suite | Twenty migrations loaded into an isolated engine with synthetic auth roles |

The initial baseline Playwright wrapper hung during shutdown after printing five results and was terminated. A direct Playwright rerun against the fixture server passed. Subsequent runs controlled the temporary server separately. Checks were grouped across implementation phases. The entire suite was not repeated after every individual phase.

## Evidence and boundaries

- Database scenarios exercise previous workspace and versioning fixtures plus quota denial, founder and unrelated-user reads, restricted claim grants, duplicate claims, recovery after lease expiry, weekly recurrence, a paused run and a rejected dispatch. The local test calls claims sequentially. It does not simulate distributed races or hosted PostgREST grants.
- Unit fixtures cover strict plan validation, deduplication, robots restrictions, address filtering, MX versus provider verification, ineligible and expired leads, approval invalidation, dry runs, ambiguous provider failure, reply rules, CSV protection, revenue and rate handling, evaluation guards and stage corrections. The runtime test uses a synthetic OSM input and fake CRM writes.
- Browser fixtures cover signup, expired OTP, password recovery, login, responsive search, schedules and campaign editing. They simulate the campaign API. The anonymous route check hits the actual local handler. No live mailbox or external research provider has been validated.
- The authenticated API, credential grants, actual Gmail MIME submission, thread reconciliation, external scheduling, suppression against real provider events, restore from backup and RLS under actual hosted service credentials require isolated staging. Live outreach remains disabled.
- Precision, recall and ROI for real leads are unknown. A representative independently labeled sample is required. No paid API credits were requested for the tests.
