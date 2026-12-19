# Feature preservation matrix

Every page uses /. Routes below identify service dependencies. DB means existing Supabase client calls protected by current policies. Access descriptions summarize the current UI. Server checks remain authoritative. Source review means inspected, without an end-to-end claim.

| Existing feature and page | Action | Route | Access | Destination and interaction | Verification scope |
|---|---|---|---|---|---|
| Account | Login by username or email, signup, resend, verify, recover, reset, cancel, logout | Auth and /api/auth/username | Session or challenge | Header account and auth dialogs | Mock login, signup, recovery, expired code and logout |
| Workspace | Load first membership, retry and refresh | DB | Member | Header refresh and alerts | Fixture login |
| Appearance | Accent, density, table or cards, reset | Local storage | All | Settings preferences | Source review |
| Company profile | Edit seller capabilities and eligibility inputs | DB | Existing seller controls | Settings profile | Source review |
| Providers | Inspect usage, test service or Reoon mock | /api/v3 | V3 founder and owner | Settings provider management | Mock settings, provider details and test control. No live requests |
| Opportunities, companies, contacts, saved, sources, research, qualification, development and reminders | Search, country, service, stage, more, sort, list, cards, clear, show more, CSV | Local and DB | Workspace | Corresponding sidebar list and toolbar | Opened all views. Tested search, sort, retained filter and CSV download on Opportunities |
| Company and saved | Add company, bookmark, remove bookmark, open source and details | DB | Member under policies | Add, row star and detail drawer | Drawer and focus return tested. Save operations reviewed in source |
| Company and contacts | Find channel, inspect evidence, verify or reject, record change | /api/agents and DB | Authenticated with existing checks | Contacts and profile actions | Tested evidence and contact display. No live verification |
| Discovery | Prompt, examples, preview filters, adjust limits and split, advanced fields | /api/filters | Signed-in access | Discover search form | Mock filters, plan edits and payload assertions |
| Commands | Review, adjust, run, restore, inspect, schedule, retry or stop where supported | /api/filters, /api/agents, DB | Existing owner and task gates | Discover plan and progress | Mock run and paged results. Other controls reviewed in source |
| Daily searches | Create, select providers, pause, resume and inspect checkpoints | DB | Owner | Discover schedules | Mock creation, pause and resume |
| Search results | Sources, outcomes, retries, contacts and next steps | /api/agents | Member | Results and Sources | Source review |
| Campaigns | Plan, edit, import OSM, start, switch, process, pause, resume, cancel and retry | /api/v3 | Founder with planner flags | Discover campaign panel | Mock preview, edits, start and shortfall. Other lifecycle operations reviewed in source |
| Campaign results | Select, filter, order, verify, inspect, bulk operations, export | /api/v3 | Founder and capability flags | Campaign results | Source review |
| Research and qualification | Suggest, edit, save, rate seven criteria, feedback, recheck evidence and eligibility | /api/agents, /api/recheck, DB | Existing review and owner gates | Review and drawer | Tested seven criteria, research and contact details. Write actions reviewed in source |
| Outreach | Preview, reject suggestion, generate, edit, save new copy, review, approve exact version | /api/outreach, /api/recheck, DB | Eligibility, founder approval | Outreach and editor | Tested saved draft selection, search and empty state. Approval safeguards covered in unit tests |
| Delivery | Open client, record manual send, approve step, dry run, dispatch, stop | DB, /api/mail, /api/v3 | Exact content, consent, flags and verification | Draft and sequence controls | Reviewed in source and tested approval invalidation in isolation. No mail sent |
| Inbox | Connect, callback, consent window, sync, pause, disconnect, reply category, suggested text | /api/mail, /api/v3 | Founder and connection rules | Lead activity and Outreach inbox | Mock inbox opened with classified reply and unsent suggestion. No live mailbox |
| Follow-ups and activity | Record note, reminder, complete, reply, meeting, proposal, expense, won, lost and history | DB | Existing activity checks | Follow-ups and activity dialog | Source review |
| Pipeline | Board, stages, assignment, values and corrections | /api/v3 | Sales pipeline flag and founder | Opportunities campaign records | Mock campaign, board view and stage grouping. No live updates |
| Reports | Metrics, groups, usage, evaluation, UTC report, validation log and download | DB, /api/v3 | Member with gated V3 panels | Reports | Fixture navigation |
| Sources | Review links, timestamps and run history | DB | Member | Sources and processing details | Fixture navigation |

No new workspace selection, mail thread API, authorization path or automatic transition is introduced. For current test coverage see the [results document](RESULTS.md).
