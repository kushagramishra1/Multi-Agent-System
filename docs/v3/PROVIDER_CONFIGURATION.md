# Provider controls

The planner and storage require a Supabase founder, the migration set, a publishable client and server-only SUPABASE_SERVICE_ROLE_KEY. The isolated local planner uses rules if AI fails. Existing search and model preferences remain in force. V3 allows Tavily and Gemini with explicit free-tier confirmation. Existing Exa and Groq paths remain available to the baseline. Ollama requires OLLAMA_BASE_URL and OLLAMA_MODEL pointing to an operator-controlled endpoint reachable from the server. Do not provide arbitrary user URLs. Do not expose Ollama publicly.

| Provider | Enablement | Missing configuration |
|---|---|---|
| Map import | ENABLE_PRIVATE_DISCOVERY and V3_REGIONS | Other available search lanes |
| Overpass | OVERPASS_API_URL and V3_OVERPASS_FREE_CONFIRMED | Local import only |
| Public web | ENABLE_WEBSITE_RESEARCH and reviewed site permissions | Use search excerpts |
| Tavily | TAVILY_API_KEY and V3_TAVILY_FREE_CONFIRMED | No V3 external search |
| Gemini | GEMINI_API_KEY and V3_GEMINI_FREE_CONFIRMED | Ollama or local planning |
| DNS | ENABLE_EMAIL_VERIFICATION | Email eligibility unavailable |
| Reoon Power | REOON_API_KEY and V3_REOON_FREE_CONFIRMED | No mailbox clearance |
| Gmail | Existing OAuth configuration and V3_GMAIL_FREE_CONFIRMED | No V3 Gmail delivery |

Usage reservations are local controls, not vendor credit balances. V3_DAILY_LIMIT and V3_MONTHLY_LIMIT are per workspace per metered provider. V3_REQUEST_LIMIT limits reservations in one processing request. Warm-process reads can coalesce. Repeated failures trip a temporary circuit on map, website or verification reads. Existing provider timeout and retry paths still apply. Quota exhaustion may defer a job. Preserve it and retry later. V3 discovery remains free-only even if the general switch is relaxed. There is no automatic paid fallback.
