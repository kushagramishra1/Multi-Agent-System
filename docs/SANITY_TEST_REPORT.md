# Local verification, 16 December 2026

| Scope | Baseline | Release candidate |
| --- | --- | --- |
| Node suite | PASSED 42/42 | PASSED 52/52 |
| Lint, no-emit type check, Next production build | PASSED | PASSED |
| Clean install | NOT TESTED | PASSED npm ci with ESLint peer warnings |
| Playwright Chromium | NOT TESTED | PASSED 5/5 |
| Disposable SQL | NOT TESTED | PASSED in Node suite |
| Production dependency audit | NOT TESTED | PASSED 0 reported |
| Independent labels and provider benchmark | NOT TESTED | BLOCKED |

Ran next dev on loopback. Inspected screenshots at 390 and 1440 px. Both search tests checked page exceptions, console errors, HTTP failures and overflow. Tests cover unauthenticated route denial, mocked sign-in, preview and editing, search, logout, signup, rejection of an incorrect code with an expired-code response and recovery with password change. No inbox mail sent. Initial signup run timed out during active edits. Repeated stable runs passed. Node covers provider errors, contact handling, ranking, weighted score boundaries, grounded copy, same-quote ID attribution, evaluation arithmetic and split integrity. PGlite exercises historical fixtures before migrating, then RLS, wrong score, missing quotes, verification, feedback, approval and obsolete draft rejection.

Initial SQL delimiter, underlength email, type errors, lint and prerender date failures were fixed and rerun. Primary live smoke checks passed for Tavily (10 sources, 2.584 s) and Gemini (valid JSON in 5.383 s on retry after a timeout). These are single checks. Supabase health and existing live homepage returned HTTP 200. No authenticated production writes. Optional providers tested with mocks only for search fallback. Live Exa and Groq, real OTP delivery, signed hosted CRM and full hosted agent execution remain NOT TESTED. See the PR checks for current CI and Preview status.

A clean GitHub runner exposed a missing LayoutProps declaration masked by existing local Next output. The typecheck script now runs next typegen first.
