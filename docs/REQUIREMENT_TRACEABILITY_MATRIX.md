# Release checklist and requirement traceability

Source: all nine pages of the revised project brief, sections 1–18, plus the December release request. Original PDF stays outside Git. The user supplied the progress assessment summary during review. This matrix is for the release candidate. Release 519be6c passed deployment smoke and one signup verification. H07–H12 in SANITY_TEST_REPORT.md cover hosted results.

P0 protects access, records, release and core flow. P1 covers functional completeness. P2 covers presentation. Backend paths start in src/lib unless prefixed api/ (src/app). UI files live in src/components. DB names identify Supabase relations or routines. Test names refer to tests/*.test.mjs, browser to e2e/workspace.spec.ts. A test citation describes coverage of part of a row. It never stands for signed-in acceptance.

Statuses: I = IMPLEMENTED BUT UNVERIFIED, P = PARTIALLY IMPLEMENTED, B = BLOCKED BY EXTERNAL REQUIREMENT, X = INTENTIONALLY EXCLUDED BY PROJECT SCOPE, N = NOT IMPLEMENTED, V = COMPLETE AND VERIFIED. H = hosted signed-in acceptance pending. No signed-in release candidate workflow is certified.

|ID / priority|Brief requirement and implementation|Backend|Frontend|Database|Automated test|Live validation|Status|Gap and acceptance criterion|
|---|---|---|---|---|---|---|---|---|
|1–2 P1|Five-person acquisition assistant|agents.mts|crm.tsx|workspaces|agents|H|P|Run one real buyer through founder review with the team|
|3a P1|India and overseas active and potential demand|signals.mts|dashboard.tsx|leads|buyer|H|P|Review both direct and indirect signals in each region|
|3b P1|Match business need, executive, offer and conversation|agents.mts|crm.tsx|leads, activity|contacts|H|P|Founder confirms role, offer and relevance|
|4a P1|Seven Indian cities, sectors, SMEs and startups|filters.mts|dashboard.tsx|campaigns|discovery-query|H|P|Verify Mumbai, Pune, Bengaluru, Hyderabad, Delhi NCR, Ahmedabad and Chennai results with sector filters|
|4b P1|US, UK, UAE, Canada, Australia and configurable expansion|services.ts|dashboard.tsx|leads|discovery-query|H|P|Check relevance and extension to a new country|
|5 P1|AI, software, consulting, automation, outsourcing and approved capabilities|services.ts, signals.mts|dashboard.tsx|leads.service|buyer|H|P|Verify all fifteen example services with real evidence, no unsupported promises|
|6.1 P0|User and scheduled discovery, lawful sources, demand and dated links|api/agents, providers.mts|operations.tsx|campaigns, leads|automation, database|H|P|Observe an authorized cron claim and dated buyer result|
|6.2 P0|Products, model, technology, hiring, news, facts and hypotheses|agents.mts|crm.tsx|claim_evidence|agents|H|P|Review each cited claim against original publisher|
|6.3 P0|Seven evidence ratings, bands, reasons, contact and action|qualification.mts|dashboard.tsx|rubric_score, qualification_history|qualification, v2|H|I|Compare both score versions and revision history with hosted values|
|6.4 P0|Email, LinkedIn, follow-up, proposal and talking points|grounded.mts|dashboard.tsx|outreach_drafts|buyer|H|P|Inspect all five outputs, founder approval and manual delivery|
|7.1–4 P0|Structured discovery, research, qualification and CRM handoffs|api/agents|discovery-results.tsx|save_agent_result|agents, database|H|P|Resume an interrupted hosted job without duplicating a lead|
|7.5–8 P0|Draft, approve or edit, follow up and convert|api/outreach|operations.tsx|record_event, approve_draft|database|H|I|Verify stale version denial, outcomes and no automatic sends|
|7d P0|Deduplication, evidence retention, audit history|evidence.mts|crm.tsx|activity, claim_evidence|evidence, database|H|P|Check reposts across domains and distinct tenders from one buyer|
|8a P0|Permitted role, identity, professional contact, source and permission|contacts.mts|operations.tsx|published_contact|contacts, database|H|P|Verify official channel and reject stale contact before approval|
|8b P0|Restricted platform access and bulk sending excluded|providers.mts|dashboard.tsx|none|manual inspection|No outreach|X|No private scraping, autonomous delivery or mailbox ownership claim|
|9a P1|Project, prospect and partnership classification with skills, client, budget, links, dates|agents.mts|crm.tsx|leads.intelligence|buyer|H|P|Confirm each field or unknown against issuer|
|9b P0|Suitability, eligibility, expiry and proposal approach|signals.mts|dashboard.tsx|guard_review|database, buyer|H|P|Verify original amendments, restrictions and eligibility before use|
|10a P1|Overview, profile, search by location, industry, score, source, status and service|report.mts|crm.tsx|leads, activity|browser|H|P|Reconcile CSV and filters with two accounts|
|10b P0|Discovered through research, qualified, awaiting approval, contacted and reply|api/agents|dashboard.tsx|log_pipeline|database|H|P|Confirm all early transitions with revision evidence|
|10c P0|Meeting, proposal, negotiation, won, lost and revenue|report.mts|operations.tsx|record_event|database|H|I|Verify supporting records and terminal states in isolation|
|11a P1|Daily prospects, project signals, reasons, contacts, next actions, reviews|report.mts|operations.tsx|activity|agents, automation|H|P|Reconcile a UTC day with original evidence|
|11b P1|Sent, positive replies, reminders, meetings, proposals, outcomes, costs and source performance|report.mts|operations.tsx|activity|automation|H|P|Compare totals with manual ledger and receipts|
|12 P2|Five integrated responsibilities|docs/ARCHITECTURE.md|CRM|workspace_members|manual|Team pending|B|Confirm leads for platform, discovery, qualification, CRM and outreach QA|
|13.1 P0|Days 1–10 founder MVP demonstration|api/agents|dashboard.tsx|leads|browser|H|B|Rehearse real founder journey twice|
|13.2 P1|Days 11–20 projects, contacts, signals, reminders and reports|agents.mts|operations.tsx|activity|automation|H|P|Run with a genuine verified channel|
|13.3 P1|Days 21–30 prospect validation and feedback|evaluation.mts|dashboard.tsx|lead_feedback|v2|No labels|B|Reviewer labels, founder-approved engagement and outcomes|
|14a P0|Modular open stack, free limits, no paid services without approval|providers.mts|dashboard.tsx|provider_usage|providers, exa|Read-only probes|P|Reconcile actual invoices, quotas and hosting terms|
|14b P0|Privacy, isolation, permitted sources, human outreach|server-auth.ts|operations.tsx|RLS, is_founder|server-auth, database|OTP, RLS reads|B|Verify two hosted workspaces and founder designation|
|15 P1|Nine 30-day targets|report.mts|operations.tsx|activity|automation|No attributed outcomes claimed|B|Compare the nine metrics in REAL_WORLD_VALIDATION_REPORT.md to genuine records|
|16.1–8 P0|Deployed four agents, markets, evidence, contacts, projects, approvals, CRM and daily reports|api/agents|dashboard.tsx|all migrations|browser, database|519be6c smoke|B|Hosted acceptance of rows 6–11|
|16.9–11 P1|Source, technical and deployment docs, costs and real demo|docs/|runbook|migration guide|CI|H|P|Peer review runbook, confirm costs and rehearse twice|
|17.1 P0|Find by country, industry, company type or service|filters.mts|dashboard.tsx|campaigns|browser|H|I|Show editable fields persist in requests|
|17.2 P0|Relevant companies and projects with URLs and dates|agents.mts|crm.tsx|leads|buyer|H|B|Independent human validation|
|17.3 P0|Concise profile with facts separate from hypotheses|agents.mts|crm.tsx|leads|agents|H|P|Inspect evidence and owner decisions|
|17.4 P0|Explainable score linked to evidence|qualification.mts|dashboard.tsx|claim_evidence|v2|H|I|Trace seven contributions to quotes|
|17.5 P0|Service recommendation and practical action|agents.mts|dashboard.tsx|leads|agents|H|I|Verify a relevant recommendation on a real opportunity|
|17.6 P0|Edit and approve personalized draft|grounded.mts|dashboard.tsx|approve_draft|database|H|I|Only designated founder approves exact revision and contact|
|17.7 P0|Full lifecycle through won or lost|report.mts|operations.tsx|activity|database|H|P|Verify both terminal paths|
|17.8 P1|Detect duplicates and monitor API and model costs|providers.mts|operations.tsx|provider_usage|automation|H|P|Compare reservations and real receipts|
|17.9 P0|Demonstrate and record genuine results|agents.mts|dashboard.tsx|leads|manual|Pending|B|Two recorded rehearsals and real reviewed buyers|
|18 P1|Repeatable revenue-focused process and milestone review|docs/PITCH_DEMO_RUNBOOK.md|CRM|activity|manual|Pending|B|Founder reviews results without claiming unearned revenue|
