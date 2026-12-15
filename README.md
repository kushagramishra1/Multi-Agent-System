# Kryntel Growth Desk

Evidence-first business development workspace for Kryntel.ai. It searches public web results, lets a person review and save a source-backed prospect, tracks it through a private CRM pipeline, and can prepare an editable outreach draft for human review.

## Automated acquisition and CRM

See [Operations](OPERATIONS.md) for the integrated agents, daily schedules, activity, approval, cost and reporting workflows. The manual search path below remains available.

## Manual search and review

- Searches public web pages through Tavily or Brave Search. It does not scrape LinkedIn, bypass access controls, or gather private contact details.
- Displays the original source URL, title, snippet, and search date for every result. Search results are leads to review, **not verified buying intent**.
- Requires a person to confirm the company name before saving a result. It does not seed demo companies, pipeline rows, scores, or KPI values.
- Starts saved records as unscored and `Discovered`. Qualification scores must be based on reviewed evidence; the app does not infer a budget, intent, contact, or requirement.
- Can generate an editable outreach draft using Gemini or OpenAI. Drafting is never sending: no email sender or automated external messaging is implemented.
- Uses only the capabilities listed in the supplied Kryntel project brief: AI/ML, software development, IT consulting/digital transformation, business automation, and outsourcing/partnerships.

## Review workflow

1. Search by market and service. Include the industry or company type in the query. Open the public source before saving. The market filter does not establish a company address.
2. In the pipeline choose **Research** or **Score**. Save a company summary grounded in the linked source, separate tentative opportunities, and add a next action. Seven equally weighted ratings from 0 to 4 produce a rounded percentage. Positive ratings require evidence. A total of 23 out of 28 first crosses the high-priority threshold of 80. Stage changes are manual. Score before advancing beyond research. Use Run research and qualification for optional AI assistance. Check every quote, summary and hypothesis before applying or saving. A service fit rating of at least 2/4 suggests the selected service for review. Use the saved lead search and score band filter to narrow the pipeline. Overview shows your daily provider attempts, including failures after quota reservation.
3. Use the envelope on the lead to write or generate a draft. Check the source and claims. Save the draft, then open **Outreach drafts**. Editing a copy creates a separate unapproved version. Research and a score of at least 60 with service fit and requirement evidence are required to draft. Only a workspace owner can approve a saved version. The database records the reviewer and time. Approval never sends anything. Open an approved version in your mail app and record the result in Activity.

See [milestone review](MILESTONE.md) for scope, costs, verification and remaining acceptance work.

## Local setup

Requirements: Node.js 22.14+ (including TypeScript test support) and npm.

```powershell
if (!(Test-Path -LiteralPath .env.local)) { Copy-Item .env.example .env.local }
npm install
```

Keep development credentials in `.env.local` only. Never commit keys or give provider keys a NEXT_PUBLIC_ prefix. Production uses Vercel project variables. Never upload a database password to the client or to this app's hosting environment.

Tavily and Gemini take precedence when configured. Missing keys select the corresponding alternative if configured. Failed requests never switch providers. Search queries go to the search provider. AI suggestions and drafts send the saved company, title, source URL, snippet and service scope to the model. Use only public information approved for that provider. Free tiers can have data-use and billing restrictions.


| Variable | Required for | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Sign-in and CRM persistence | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sign-in and CRM persistence | Supabase publishable/anon key; never put a service-role key here |
| TAVILY_API_KEY | Search | Server only, basic search with up to ten results |
| GEMINI_API_KEY | Research, scoring suggestions and drafts | Server only |
| GEMINI_MODEL | Optional model override | Defaults to gemini-3.1-flash-lite |
| BRAVE_SEARCH_API_KEY | Optional alternative search | Only when Tavily is absent |
| `OPENAI_API_KEY` | Optional alternative AI | Kept server-side; the saved company name, source title, URL, snippet and service are sent for draft generation |
| `OPENAI_MODEL` | AI outreach drafts | Optional; defaults to `gpt-4o-mini` |
| `NEXT_PUBLIC_APP_URL` | Auth redirects / deployment | Optional override for signup redirects. Defaults to the current browser origin |

Supabase setup:

1. On a new project, apply all six files in `supabase/migrations/` in filename order, ending with `20261215020000_agent_handoffs.sql`. Configure the worker as described in OPERATIONS.md. On an existing project, apply only pending migrations.
2. Configure Supabase Auth's site URL and redirect allowlist for `http://localhost:3000` and the deployed app URL.
3. Run `npm run dev` after saving the credentials. Restart an existing server after changing environment variables. Create an account in the app. A database trigger creates a private workspace for each confirmed new user. Invite/team membership administration is not included in this MVP.
4. Confirm the account and sign in. Workspace tables use row-level security; never disable RLS or add a service-role credential to the browser.

Live discovery, CRM persistence, and AI drafts require an authenticated Supabase workspace. Search and AI provider failures are shown explicitly; no local/demo results are substituted.

## Account email and password recovery

Password sign-in checks the supplied password and sends no email. Existing users can choose email sign-in, request a password reset, or resend a pending signup confirmation. A confirmed account will not receive another signup confirmation. The form accepts the newest code or the email link. Only the recovery flow opens the password editor.

1. Connect [Resend through Supabase Marketplace](https://supabase.com/partners/catalog/resend?tab=resend) or use an existing custom SMTP provider with a verified sending domain. Default Supabase delivery is restricted to team addresses. Check provider delivery logs, bounce suppression and Supabase Auth logs if mail does not arrive.
2. Under Authentication > URL Configuration allow https://multi-agent-system-olive.vercel.app and the required local development origin. Set the production site URL to the deployed domain.
3. Under Authentication > Emails, copy the HTML in supabase/templates/confirmation.html, recovery.html and magic_link.html into Confirm signup, Reset password and Magic Link respectively. Keep email confirmation enabled. The one-time code requires the {{ .Token }} template variable. Deploying application code alone does not change Supabase templates.
4. Alternatively, use the local utility below after connecting SMTP. It checks configuration without printing credentials. The apply command replaces the three template bodies and adds the production origin while preserving other allowed redirects. Use a temporary Supabase personal access token in the ignored .env file only. Remove and revoke it afterwards. Never put it in Vercel or a public client variable.

```powershell
node --env-file=.env --env-file=.env.local scripts/configure-auth-email.mjs
node --env-file=.env --env-file=.env.local scripts/configure-auth-email.mjs --apply
```

To configure Resend directly instead of using Marketplace, set SUPABASE_OTP to your sending-only Resend API key and RESEND_FROM_EMAIL to an address on the verified domain. Supply these alongside the temporary SUPABASE_ACCESS_TOKEN in the local ignored environment. The following command updates the linked project's SMTP settings, three templates and redirect allowlist. It keeps the current Resend sender if RESEND_FROM_EMAIL is omitted. Run only for the intended project.

```powershell
node --env-file=.env --env-file=.env.local scripts/configure-auth-email.mjs --apply --resend
```

SUPABASE_OTP is the Resend SMTP password for this setup utility. Supabase issues and verifies the user codes. The application does not need the SMTP password or a management token at runtime. Remove the temporary management token and revoke it after use.

If you close the dialog after requesting a code, select the same action again, enter the recipient address and choose **I already have a code**. The resend button requests a new email after the cooldown.

Test with an approved inbox. Confirm signup, try password and email sign-in separately, request a reset, verify the latest code, update the password and sign in again. Check that expired codes fail. A successful email request alone does not confirm inbox delivery.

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
