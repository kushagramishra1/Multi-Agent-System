> **December release candidate.** Start with [Release readiness](docs/FINAL_RELEASE_READINESS.md), [manual setup and founder assignment](docs/MANUAL_ACTIONS.md), [deployment order](docs/PRODUCTION_DEPLOYMENT_GUIDE.md) and [acceptance matrix](docs/REQUIREMENT_TRACEABILITY_MATRIX.md). The new migration pauses prior schedules and requires a designated founder before outreach. Historical notes below describe earlier milestones.

# Kryntel Growth Desk 2.0

Release candidate. Weighted V2 is the default. See the [buyer verification report](docs/BUYER_VERIFICATION.md) for limits. See [architecture](docs/ARCHITECTURE.md), [setup](docs/MANUAL_SETUP.md), [migration](docs/DATABASE_MIGRATION_GUIDE.md), [evaluation](docs/ACCURACY_REPORT.md), [security](docs/SECURITY_REPORT.md), [testing](docs/SANITY_TEST_REPORT.md), [audit](docs/BASELINE_AUDIT.md) and [deployment](docs/DEPLOYMENT_GUIDE.md).

Kryntel.ai searches public sources, researches prospective buyers, scores opportunities and prepares outreach for founder approval.

## Automated acquisition and CRM

1. Open **Lead discovery**. Enter a request, optionally preview and edit AI filters, choose a market and service, and optionally narrow the search by industry and company type. Select **Search & qualify**. Owners can schedule a daily run.
2. The agents check buyer names and demand signals against the same public result. They skip unsupported names and duplicate buyers, then research and score up to three new buyers per interactive run. Review the source links and outcomes in the results. A search market does not establish a company address.
3. Review the summary and hypotheses in **Company research** and the evidence in **Lead qualification & opportunity**. V2 weights seven evidence-backed ratings from 0 to 4. The form compares the weighted percentage with the V1 equal-weight score.
4. Owners verify the buyer, active demand and dates, then save an evidenced qualification with a reason. Drafting requires 60+ overall and at least 2 each for fit, requirement, buying signals and delivery. Each new draft supersedes previous versions. Only the designated founder approves the exact revision and verified channel. Sending remains manual.
5. Use **Activity & history** on a company for follow-ups, meetings, proposals and outcomes. See [Operations](OPERATIONS.md) for scheduling, limits, approval and reporting.

See [milestone review](MILESTONE.md) for scope, costs, verification and remaining acceptance work.

## Local setup

Requirements: Node.js 24 or 26 (including TypeScript test support) and npm.

```powershell
if (!(Test-Path -LiteralPath .env.local)) { Copy-Item .env.example .env.local }
npm ci
```

Keep development credentials in `.env.local` only. Never commit keys or give provider keys a NEXT_PUBLIC_ prefix. Production uses Vercel project variables. Never upload a database password to the client or to this app's hosting environment.

Tavily and Gemini are primary. Exa and Groq are optional fallbacks for availability and provider limits. Only use free accounts. Search terms and public evidence can reach configured providers. See the setup guide before adding keys.


| Variable | Required for | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Sign-in and CRM persistence | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sign-in and CRM persistence | Supabase publishable/anon key; never put a service-role key here |
| TAVILY_API_KEY | Search | Server only, basic search with up to ten results |
| GEMINI_API_KEY | Research, scoring suggestions and drafts | Server only |
| GEMINI_MODEL | Optional model override | Defaults to gemini-3.1-flash-lite |
| EXA_API_KEY | Optional search | Server only. Requires EXA_FREE_ONLY_CONFIRMED=true after checking billing. See [setup](docs/MANUAL_SETUP.md). |
| GROQ_API_KEY | Optional generation | Server only |
| `NEXT_PUBLIC_APP_URL` | Auth redirects / deployment | Optional override for signup redirects. Defaults to the current browser origin |

Supabase setup:

1. On a new project, apply all migration files in `supabase/migrations/` in filename order, ending with `20261218000000_campaign_automation.sql`. Configure the worker as described in OPERATIONS.md. On an existing project, apply only pending migrations.
2. Configure Supabase Auth's site URL and redirect allowlist for `http://localhost:3000` and the deployed app URL.
3. Run `npm run dev` after saving the credentials. Restart an existing server after changing environment variables. Create an account in the app. A database trigger creates a private workspace for each confirmed new user. Invite/team membership administration is not included in this MVP.
4. Confirm the account and sign in. Workspace tables use row-level security; never disable RLS or add a service-role credential to the browser.

Live discovery, CRM persistence, and AI drafts require an authenticated Supabase workspace. Search and AI provider failures are shown explicitly; no local/demo results are substituted.

## Account email and password recovery

Sign in with a password using the full email or its unique prefix before @. Password login never requests an email code. Signup and recovery use six-digit codes. Only recovery opens the password editor. Sign-in never creates a new account.

Username login requires the username_login migration and a random 32-byte hex LOGIN_LOOKUP_KEY in the server environment. Store only the SHA-256 digest of its UTF-8 text in login_private.lookup_key.digest. Never prefix this variable with NEXT_PUBLIC_.

1. Keep the existing Gmail SMTP configuration in Supabase. Check Supabase Auth logs and the sender mailbox if delivery fails.
2. Under Authentication > URL Configuration, keep the deployed domain and required local development origin allowed.
3. Under Authentication > Emails, copy the HTML in supabase/templates/confirmation.html, recovery.html, magic_link.html and reauthentication.html into Confirm signup, Reset password, Magic Link and Reauthentication respectively. Keep email confirmation enabled and set email OTP length to 6. The one-time code requires the {{ .Token }} template variable. Deploying application code alone does not change Supabase templates.
4. Alternatively, use the local utility below after connecting SMTP. It checks configuration without printing credentials. The apply command sets six-digit codes, updates all four template bodies and subjects and leaves SMTP and redirects unchanged with --otp-only. Use a temporary Supabase personal access token in the ignored .env file only. Remove and revoke it afterwards. Never put it in Vercel or a public client variable.

```powershell
node --env-file=.env --env-file=.env.local scripts/configure-auth-email.mjs --otp-only
node --env-file=.env --env-file=.env.local scripts/configure-auth-email.mjs --apply --otp-only
```

Avoid the --resend flag because it replaces Gmail SMTP. Supabase issues and verifies the user codes. The application does not need the SMTP password or a management token at runtime. Remove the temporary management token and revoke it after use.

If you close the dialog after requesting a code, select the same action again, enter the recipient address and choose **I already have a code**. The resend button requests a new email after the cooldown.

Test with an approved inbox. Confirm signup, try username and email password sign-in, request a reset, verify the latest code, update the password and sign in again. Check that expired codes fail. A successful email request alone does not confirm inbox delivery.

## Quality checks

```powershell
npm run lint
npm run typecheck
npm run test
npm run build
```

## Deployment

### Why the GitHub Pages URL returns 404

`https://kushagramishra1.github.io/Multi-Agent-System/` is a GitHub Pages URL, but this repository does not currently have a Pages site configured or published. More importantly, this app uses the server route handlers `/api/discover` and `/api/outreach`. GitHub Pages only serves static files, so it cannot run those routes or host this app as a working production service. Do not enable a static export as a workaround; it would remove core functionality.

### Deploy on Vercel

Vercel runs the app and the server routes.

1. Import `kushagramishra1/Multi-Agent-System` into Vercel and keep the detected Next.js framework and repository-root settings.
2. Add the environment variables listed above in the Vercel project settings. Do not upload `.env.local`. Leave `NEXT_PUBLIC_APP_URL` unset to use the browser origin, or set it to the final production URL.
3. Review [release checks](MILESTONE.md) and apply pending migrations to the production Supabase project before releasing the routes. Set Supabase Auth's site URL and redirect allowlist to include the Vercel production URL.
4. Deploy and verify sign-in, tenant isolation, source links, record writes, API error paths, and that outreach remains draft-only. Redeploy after changing environment variables.

After deployment, use the Vercel URL as the live app URL; the GitHub Pages URL will remain unavailable unless a separate static site is intentionally configured.

Use only permitted public sources, review all evidence and drafts, and obtain company approval before any real outreach or paid services.
