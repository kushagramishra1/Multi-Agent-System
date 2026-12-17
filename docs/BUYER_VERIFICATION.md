# Buyer verification review · 17 December 2026

This review covers the ten requested phases using the repository, deployment checks and current instructions. A separate earlier master prompt was unavailable.

| Requirement | Status | Evidence or remaining work |
| --- | --- | --- |
| Repository and deployment baseline | Completed | Started from master 3ba5787. Production home returned 200 and anonymous POST requests to filters, agents, outreach and discover returned 401. |
| Four provider connections | Completed | All four returned live data. Tavily then Exa, Gemini then Groq. Only free accounts authorized. Credentials remain server-side. |
| Fallback, quota, timeouts and caching | Completed | Provider reservations, 12 s searches, 40 s generation, two-minute scoped cache. Directory-only discovery can fall back. Billing settings remain an operator responsibility. |
| Buyer identity, intent and source checks | Partially completed | Quoted name and signal, named request filters, deadline checks and cross-domain indications. An owner must still check source authenticity, eligibility, conflicting amendments and time of closing. |
| Seven live searches | Partially completed | Used application filter instructions and discovery functions directly with real providers and local reservations. No signed-in hosted CRM writes. See outcomes below. |
| Strong buyer evidence on searches 1–4 | Failed | No acceptable buyer. Revised query and fallback logic require a fresh live trial after quota reset. |
| Scoring, confidence and readiness | Completed | V2 default, V1 comparison. Weights 20/25/20/10/10/10/5. Require 60 overall, 2 each on fit, requirement, buying signal and feasibility, current owner verification and open status. Approval remains separate. |
| Relevant evidence for every rating | Partially completed | Exact source quotation, criterion filters and owner review. Keyword checks cannot prove semantic relevance. |
| Independent dataset | Partially completed | 100 UK notices, disjoint 60/20/20 splits. 45 recorded deadlines before December 17. Active, ambiguous and irrelevant cohorts need independent review. |
| Accuracy, precision, recall, F1, confusion matrix, evidence validity, hallucinations and 70% target | Blocked | No independent judgments. See [review instructions](ACCURACY_REPORT.md). The register passed duplicate identity checks. Prediction duplicate rate remains unknown. |
| Outreach and CRM | Completed | Tested controlled wording on a fixture, exact approved versions, superseded drafts, isolation and feedback locally. No automatic sending. Held-out metrics display only when imported. |
| Sanity tests | Partially completed | 59 Node tests including PGlite, lint, typecheck, production build, five Playwright cases at desktop/mobile with mocked auth and search. Real OTP delivery, hosted signed-in persistence and two-account acceptance remain untested. |
| Release | Blocked | Production SQL and merge need release authorization. Follow [migration guide](DATABASE_MIGRATION_GUIDE.md). Preview and CI status belong to the PR. |

## Live search sample

Three sources per prompt before tuning. Tavily handled the first four and Exa handled the remaining three after the local Tavily cap. Gemini handled odd numbers, Groq even numbers. All returned valid filters. Times include filter extraction, search and candidate selection. This sample cannot compare provider accuracy.

| Request | Extracted market, sector, type, service and intent | Time | Review |
| --- | --- | --- | --- |
| Indian AI startups | India, technology, startup, AI, partner | 9.29 s | Vendor rankings, no buyer |
| Healthcare automation | India, healthcare, unspecified, automation, any | 4.95 s | Three directories, no buyer |
| UK outsourced teams | UK, SaaS, unspecified, software, outsourcing | 8.83 s | Outsourcing lists, no buyer |
| UAE manufacturing | UAE, manufacturing, unspecified, transformation, any | 3.96 s | Articles and consultancies, no buyer |
| White-label partnerships | Any, unspecified, unspecified, partnerships, partner | 3.32 s | Agency type missed. Three candidates. Only one mentioned white-label work, in a September 29 classified listing returning 200. Buyer type and open status unresolved. |
| Educational tenders | Any, education, institution, AI, tender | 3.61 s | One university buyer. The AI service selection narrows the alternative software scope. See below. |
| Web/mobile RFPs | Any, software, unspecified, software, tender | 9.38 s | A December 12 aggregator listing indicated January 1, 2027 but returned 403. A second document returned 404 and had closed November 13. Reject it. |

No repeated buyer across six original candidates. Replaying the saved evidence through revised rules retained three for further research. None had verified outreach eligibility. The separate Indian AI automation flow used a fixture through discovery, research, weighted qualification, duplicate suppression and controlled drafting. No customer received an email.

The [UWI Mona bid invitation](https://www.mona.uwi.edu/procurement/invitation-bid-ai-application-student-experience) confirmed a procurement for a student interview application and a January 7, 2027 cutoff at 2 pm local time. The search metadata indicated December 3. One company lookup failed to connect. The follow-up run allowed cached evidence, omitted contact search and retained one source. Verify eligible countries, delivery and the submission rules before contact.

| Same university evidence | Original V1 / V2 | Replayed V1 / V2 |
| --- | --- | --- |
| Gemini | 71 / 85 | 54 / 73 |
| Groq | 46 / 64 | 46 / 64 |

The replay removed unsupported access and feasibility points. Both fail delivery eligibility. A separate synthetic college example took 11.39 s for Gemini and 5.67 s for Groq including qualification and drafting. Each generated 93 words with the same verified fixture quotation. This measures execution only.

Run `node --env-file=.env.local scripts/buyer-smoke.mjs` once per UTC day with other local benchmarks stopped. Results stay under ignored .benchmark. The December 17 local ledger across all experiments recorded 15 Tavily, 15 Exa, 12 Gemini and 9 Groq reservations, including failed attempts. These are neither invoices nor counts of successful requests. For matched retrieval see [the ten-notice comparison](ACCURACY_REPORT.md).
