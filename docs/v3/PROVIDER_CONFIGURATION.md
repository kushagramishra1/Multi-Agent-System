# V3 provider setup and integration report

## Staging prerequisites

1. Retain existing Supabase Auth, public URL, anon key and workspace roles. Set SUPABASE_SERVICE_ROLE_KEY only in server secrets. V3 requires a workspace founder who also owns the workspace. Never put private provider or service keys in NEXT_PUBLIC variables.
2. Compare migration history and schema with [Database schema](DATABASE_SCHEMA.md). Rehearse pending migrations on a backed-up staging project. Apply [20261222000000_v3_providers.sql](../../supabase/migrations/20261222000000_v3_providers.sql) after the prior V3 files. It extends v3_usage, adds private campaign counts and verification cache, restricted RPCs and a recurrence trigger for semantic business searches. It schedules nothing. Preserve existing data and never replay applied migrations.
3. Keep existing keys, model overrides and V2 settings. The following example assumes free allowances and disabled paid overages for Gemini, Groq, Exa and Tavily. Leave individual confirmations false wherever this cannot be established. Enable only in an approved staging environment. Rebuild after changing server settings.

```dotenv
ENABLE_V3=true
ENABLE_CAMPAIGN_PLANNER=true
ENABLE_PRIVATE_DISCOVERY=true
ENABLE_WEBSITE_RESEARCH=true
ENABLE_BUYING_SIGNALS=true
ENABLE_CONTACT_ENRICHMENT=true
ENABLE_EMAIL_VERIFICATION=true
ENABLE_V3_QUALIFICATION=true
ENABLE_V3_OUTREACH=true
FREE_TIER_ONLY=true
V3_FREE_ONLY=true
V3_GEMINI_FREE_CONFIRMED=true
V3_GROQ_FREE_CONFIRMED=true
V3_TAVILY_FREE_CONFIRMED=true
EXA_FREE_ONLY_CONFIRMED=true
V3_OLLAMA_FREE_CONFIRMED=false
V3_REOON_FREE_CONFIRMED=false
V3_AI_REPLY_CLASSIFICATION=false
V3_DAILY_LIMIT=30
V3_MONTHLY_LIMIT=300
V3_CAMPAIGN_LIMIT=100
V3_REQUEST_LIMIT=16
V3_CONCURRENCY=2
ENABLE_V3_WORKER=false
ENABLE_INBOX_SYNC=false
ENABLE_EMAIL_SENDING=false
ENABLE_FOLLOWUPS=false
V3_BACKGROUND_FOLLOWUPS=false
V3_DRY_RUN=true
V3_LIVE_SENDING=false
```

4. Open Settings → Provider management. Expand a provider to check its status and run a test. Each manual test uses the selected integration only. AI probes use synthetic JSON. Search probes request one public result. Tavily also checks plan usage. Reoon uses a mock. Gmail requires an existing authorized connection and tests a read-only profile. No message is sent. The Supabase test needs the usage RPCs and reads a campaign ID. Missing schema or a missing service key can prevent the tests.
5. Run npm test with synthetic credentials. For explicitly authorized live tests run `node scripts/v3-smoke.mjs` in a private terminal. It reads the app environment and skips unconfirmed providers. The CLI bypasses the database and does not contribute to dashboard counters. Do not schedule smoke tests.

## Integration checks on 19 December 2026

| Provider | Actual result | Required configuration and limitations |
|---|---|---|
| Gemini | Catalog HTTP 200. gemini-3.1-flash-lite generated valid JSON, 37 reported tokens. | GEMINI_API_KEY and optional GEMINI_MODEL. Set free confirmation. |
| Groq | Catalog HTTP 200. openai/gpt-oss-20b generated valid JSON, 164 reported tokens. | GROQ_API_KEY and optional GROQ_MODEL. A model override is shared with V2. |
| Ollama | Cloud tag listing HTTP 200. gpt-oss:20b generation returned HTTP 402. No paid retry. | Check account/model eligibility before enabling OLLAMA_API_KEY and V3_OLLAMA_FREE_CONFIRMED. Cloud lacks [native structured outputs](https://docs.ollama.com/capabilities/structured-outputs). JSON probes and local validation gate every task. For operator-hosted inference use trusted OLLAMA_BASE_URL plus OLLAMA_MODEL. The cloud key is never forwarded to the custom host. |
| Tavily | One usable result. Usage endpoint reported 117 of 1,000 plan credits used before the search. | TAVILY_API_KEY. Dashboard plan credits are a snapshot on a successful test. No automatic overage approval. |
| Exa | One usable semantic search result with highlights. | EXA_API_KEY and EXA_FREE_ONLY_CONFIRMED. [Search API](https://exa.ai/docs/reference/search) uses bounded auto search with an objective. Similarities use query text. |
| Reoon | Mock tests only. No live address submitted. | REOON_API_KEY detected. Confirm a free allowance before setting V3_REOON_FREE_CONFIRMED. Human contact review precedes background Power checks. Syntax, provenance, disposable domain and MX checks run first. A valid MX alone cannot clear an address. |
| OpenStreetMap | Local fixtures passed. No authorized Overpass endpoint configured locally. | Configure V3_REGIONS with reviewed bounding boxes and either a permitted extract or OVERPASS_API_URL and V3_OVERPASS_FREE_CONFIRMED. Use a permitted private instance for repeated searches. Retain OSM attribution. |
| Supabase | Auth health HTTP 200. Zero-row Data API request for v3_usage.measured returned 404. Local PGlite migrations passed. | Check schema exposure and pending migrations. Local SUPABASE_SERVICE_ROLE_KEY missing. Hosted Cron, Vault and privileged RPCs untested. |
| Gmail | Mock safeguards only. Local OAuth settings missing. | See [Gmail setup](EMAIL_SETUP.md). No real inbox or delivery tested. |

The CLI used temporary confirmation flags for the authorized provider tests. Local environment files and Vercel settings were left intact. These measurements do not validate production credentials or guarantee future free capacity.

## Routing and evidence

Gemini leads campaign interpretation, eligibility and commercial reasoning, and personalization of the introductory question. Groq leads candidate selection, company and website analysis, industry and contact role extraction, follow-up wording and optional reply classification. Related fields share one structured request. Gemini tasks fall back to Groq then Ollama. Groq tasks fall back to Ollama then Gemini. Models must first return a valid JSON probe. Planning can fall back to local rules and qualified sequences retain safe templates. No model controls sending. Unknown replies remain on hold. V3_AI_REPLY_CLASSIFICATION is separately opt-in because a shortened, partially redacted message excerpt may contain private information.

Tavily leads procurement and source confirmation. Exa leads commercial intent, profile discovery and decision-maker research. The second search provider runs only on an empty result or failure. Business profiles use bounded map data when available and semantic search otherwise. Primary pages, related sources and observation dates are retained. Domain, organization, reference, normalized URL and location are deduplication signals. Matching snippets and high overlap of five-word sequences collapse syndicated evidence. Source matching is heuristic. A human must review conflicting evidence and verify the original publisher. No points are added for the number of providers. Lightweight checks precede deeper research and an unqualified company cannot receive a V3 sequence.

## Budgets and monitoring

V3 enforces daily and monthly reservations per workspace and provider in UTC. Override with names such as V3_GROQ_DAILY_LIMIT and V3_GROQ_MONTHLY_LIMIT. V3_CAMPAIGN_LIMIT is a lifetime ceiling per run across routed providers, including recurring runs. Raise it deliberately or start a newly reviewed run. V3_REQUEST_LIMIT bounds each router instance. V3_CONCURRENCY limits simultaneous routed operations per server process. These are request limits, not currency or token caps. Shared provider accounts can also be consumed by V2, other workspaces or external applications. Disable paid overages in each provider console.

Successful identical calls coalesce for five minutes per warm process and workspace. Capability checks and map results last up to one hour. Rate limits impose a one-minute cooldown. Verification claims coordinate across instances. Results expire after seven days for verified addresses and one day for other conclusive results. Review retention of expired cache rows under workspace policy. Required provider exhaustion pauses the run and retains completed work. Review the failed job and provider limits before resuming. Optional enrichment can return partial results.

Settings displays app reservations, measured latency, error rate, last success and provider-reported tokens for the current UTC month. Missing token data and balances stay unavailable. Multi-page website inspections count as one routed operation. Supabase and Gmail counters cover explicit tests, excluding ordinary database traffic and pre-existing mail operations. These counters are separate from provider billing, and a successful cached test is not a new network measurement. Production rollout and [scheduling](AUTOMATION_SETUP.md) require separate approval.
