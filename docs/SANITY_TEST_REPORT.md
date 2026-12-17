# Release candidate checks · December 17, 2026

Node uses the repository tests and disposable PGlite with simulated Auth. Playwright starts Next dev and uses fixture accounts, mocked Supabase and stubbed search. No test represents a real sale.

|ID|Expected behavior|Actual result|Evidence and retest|
|---|---|---|---|
|C01|Install from lockfile|PASS, 366 packages|Registry access restored. ESLint peer warnings remain.|
|C02|Type generation and TypeScript|PASS|Fixed escaped newlines in signals and reran.|
|C03|ESLint|PASS|npm run lint|
|C04|Next production build|PASS, 9 generated pages|Old OneDrive cache unlink failed. Preserved cache and rebuilt.|
|B01|Anonymous requests rejected|PASS|e2e/workspace.spec.ts|
|B02|390px sign-in, filters, provider consent and pause|PASS|[Fixture](screenshots/fixture-mobile.png)|
|B03|1440px same flow|PASS|[Fixture](screenshots/fixture-desktop.png)|
|B04|Signup and expired OTP|PASS with mocks|Fixture only. See H07 for live delivery.|
|B05|Recovery and invalid OTP|PASS with mocks|No real account edited|
|H01|Production homepage and guards|PASS before release|200 home, four anonymous POSTs and cron GET 401|
|H02|Live pitch prompt extraction|PASS at filter layer|Gemini 1536 ms and Groq 1608 ms. Project vs Partnership disagreement.|
|H03|Real session expiry and two browser accounts|BLOCKED|Authorized inboxes and isolated users missing|
|H04|Scheduled execution|BLOCKED|No active campaigns, no permitted commercial scheduler test|
|H05|Fresh search and qualification|BLOCKED|Allowance 15/15 on both. Usage and OPTIONS are connectivity checks only.|
|H06|Independent evaluation|BLOCKED|No reviewed labels or complete prediction files|
|H07|Signup OTP, confirmation and session sign-out|PASS|One approved confirmation email, successful verifyOtp, one owner membership, local session sign-out|
|H08|Postgres rejects foreign reads and founder authority|PASS for read-only role simulation|Two live owner identities, one workspace each, zero foreign rows across leads, drafts, activity and schedules. No shared live workspace.|
|H09|Verified production domain|PASS|519be6c homepage 200, guards 401. [390px](screenshots/production-signin-390.png) and [1440px](screenshots/production-signin-1440.png), no page errors or horizontal overflow.|
|H10|Production migration|PASS|Rehearsed rollback, 8 triggers, 5 RLS tables, old worker denied, new worker granted. Preserved row counts.|
|H11|Runtime observability|BLOCKED|CLI returned zero log records. No inference about error rate.|
|H12|Offline script replay|PASS twice|Two review holds and expired Met Office. No live search or complete demo sign-off.|
|N65a|Extended database subcase, not an extra Node test|PASS|Member reads and notes, cannot approve, loses access on removal. Manual send, reminder, reply, meeting, proposal, negotiation, win and receipt in rollback-only PGlite.|
|N1|Reject unsupported buyers and evidence|PASS|(24.6034ms)|
|N2|Qualify a supported buyer and discard unsupported budget and contact|PASS|(3.2167ms)|
|N3|Low signals and model failure leave evidence available without a draft|PASS|(5.3346ms)|
|N4|Report separates expenses from revenue and respects follow-up dates|PASS|(61.6441ms)|
|N5|four separate agents hand validated facts, quotes and next actions downstream|PASS|(2.4373ms)|
|N6|outreach needs company research, fit, requirement evidence and a qualified score|PASS|(0.5017ms)|
|N7|invalid research prevents downstream model calls|PASS|(2.8157ms)|
|N8|resolve numbered evidence from original pages and reject nonexistent references|PASS|(5.244ms)|
|N9|Gemini numeric evidence references resolve even when the index is zero|PASS|(1.2774ms)|
|N10|automatic discovery deduplicates buyers, isolates failures and drafts only after qualification|PASS|(7.0587ms)|
|N11|a guide without a named buyer is retained as a source only|PASS|(0.8184ms)|
|N12|provider limits defer unstarted buyers and preserve earlier scores|PASS|(3.301ms)|
|N13|confirmation emails contain a one-time code and no verification link|PASS|(6.3289ms)|
|N14|magic_link emails contain a one-time code and no verification link|PASS|(5.014ms)|
|N15|recovery emails contain a one-time code and no verification link|PASS|(2.748ms)|
|N16|reauthentication emails contain a one-time code and no verification link|PASS|(3.3918ms)|
|N17|signup and recovery send only to the entered email|PASS|(3.1132ms)|
|N18|auth errors explain delivery, verification and credential failures without raw provider details|PASS|(0.532ms)|
|N19|code verification preserves leading zeros and separates signup and password recovery|PASS|(3.1707ms)|
|N20|duplicate registrations never prompt for an unsent signup code|PASS|(0.4859ms)|
|N21|password sign-in trims only the identifier and uses a single credentials error|PASS|(1.0759ms)|
|N22|username sign-in only installs a successful session|PASS|(201.2135ms)|
|N23|scheduled discovery requests recent results and never falls back without consent|PASS|(170.2275ms)|
|N24|daily reporting attributes later outcomes to the originating campaign and separates cost from attempts|PASS|(3.2024ms)|
|N25|proposal and call plan use a cited requirement, never the hypothesis|PASS|(7.1635ms)|
|N26|filter review supports Indian cities and bounded dates, rejects injected operations|PASS|(6.2512ms)|
|N27|30-day reporting uses activity, caps conversion by distinct sent buyers and excludes future events|PASS|(94.3177ms)|
|N28|buyer sourcing excludes stale, injected, directory and off-topic evidence|PASS|(16.9406ms)|
|N29|Indian AI automation runs discovery, research, weighted review and approved-input drafting|PASS|(299.8652ms)|
|N30|malformed Gemini JSON falls back to Groq without leaking the response|PASS|(45.764ms)|
|N31|shared business inbox and office number do not depend on knowing a staff member|PASS|(7.3463ms)|
|N32|reject guessed, truncated, personal and cross-page contact details|PASS|(2.4493ms)|
|N33|research includes the contact route in saved intelligence before qualification and drafting|PASS|(105.1782ms)|
|N34|contact lookup outage still saves research and qualification|PASS|(2.1336ms)|
|N35|human review supersedes suggestions, including a rejection|PASS|(1.6924ms)|
|N36|Supabase migrations, workspace isolation and versioned review|PASS|(16678.1326ms)|
|N37|builds a market-aware query from the selected Kryntel service|PASS|(2.3622ms)|
|N38|does not apply an arbitrary country when searching any market|PASS|(0.384ms)|
|N39|rejects unsupported markets, services, and blank searches|PASS|(0.3132ms)|
|N40|source keys preserve path and query but ignore fragments and host case|PASS|(8.7249ms)|
|N41|draft validator enforces the requested word count and a single-line subject|PASS|(0.8843ms)|
|N42|flag unrelated company evidence while accepting a matching domain|PASS|(2.5286ms)|
|N43|free-only gate and fresh company evidence|PASS|Repeated text counted once. Distinct source retest passed.|
|N44|different tender references and partial buyer names cannot corroborate a notice|PASS|(0.9464ms)|
|N45|Exa failures fall back once, quota service errors fail closed|PASS|(85.2171ms)|
|N46|same 100 public notices preserve evidence, dates and ranking across both wire formats|PASS|(299.1114ms)|
|N47|Tavily basic search keeps evidence and removes unsafe or tracking duplicates|PASS|(237.8298ms)|
|N48|Gemini uses a server key, rejects incomplete responses and never retries through OpenAI|PASS|(10.6849ms)|
|N49|review requires unique known criteria and exact snippet quotes|PASS|(0.7789ms)|
|N50|India IT support search works with only Tavily configured and never requests Brave|PASS|(1.8574ms)|
|N51|Gemini accepts fenced JSON, rejects invalid output and distinguishes network failures|PASS|(48.4053ms)|
|N52|unwrap one Gemini record and reject ambiguous or nested records|PASS|(10.9234ms)|
|N53|seven equal criteria round consistently across the entire rubric|PASS|(2.6459ms)|
|N54|workspace authorization checks Supabase identity and membership with the caller token|PASS|(209.4422ms)|
|N55|provider requests fail closed if quotas are exhausted or unavailable|PASS|(2.6308ms)|
|N56|V2 scores and band edges|PASS|(4.3796ms)|
|N57|every gate applies independently|PASS|(2.4901ms)|
|N58|reject unknown filters and unsafe sources|PASS|(3.7568ms)|
|N59|intent, expiry and company normalization|PASS|(7.4134ms)|
|N60|reserve fallback attempts, coalesce and scope caches|PASS|(174.891ms)|
|N61|grounded copy uses approved choices only|PASS|(2.7538ms)|
|N62|unlabeled candidates have disjoint identities and fixed splits|PASS|(12.8094ms)|
|N63|metrics include abstentions in accuracy and leave missing evidence audits null|PASS|(1.2231ms)|
|N64|strict live qualification keeps the selected page even with identical excerpts|PASS|(44.8731ms)|

## Prior baseline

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
