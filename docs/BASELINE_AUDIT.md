# Baseline audit

Inspected master bf04c94, project instructions, Next 16.5.1 local route guide, README, Operations, milestone, TS modules, eight migrations, templates, fixtures and deployment configuration. Node 26.7.0. Original suite passed 42/42. Lint, typecheck and build passed. No pre-existing benchmark labels or valid performance estimate.

The Next server verifies Supabase access tokens and workspace membership. Browser writes use RLS. A hash-bound worker runs daily campaigns. Agent 1 selects buyers, Agent 2 researches snippets and public business routes, Agent 3 scores and Agent 4 drafts. The model never needs database credentials.

The suspected review bug was absent in the active path. agents.mts resolved IDs before validateReview. Existing tests cover index zero. Actual risks included remapping repeated quotes to the first page, permitting unsupported manual notes, static V1 SQL arithmetic, stale approved copies, no delivery or identity gate, possible guessed contacts recorded manually and missing controlled comparisons. Prior deployment health does not establish feature correctness.
