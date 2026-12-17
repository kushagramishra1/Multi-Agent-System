# Campaign release architecture

Five workstreams share one workspace and one evidence history. The technical lead owns auth, jobs, deployment and reviews. Discovery owns source quality. Research owns scoring and references. CRM owns pipeline and reporting. Outreach owns permission checks, drafts and QA.

```mermaid
flowchart TD
  subgraph Application
    Browser --> Next[Next.js routes] --> DB[(Supabase PostgreSQL)]
  end
  subgraph Authentication
    Browser --> Auth[Supabase Auth] --> Session[Session and membership] --> RLS[Workspace policies] --> DB
  end
  subgraph Campaigns
    Cron[Daily scheduler] --> Secret[Secret hash] --> Claim[Locked daily claim] --> Consent[Provider consent]
    Consent --> Discovery
    Claim --> Checkpoint[Progress and retry state]
  end
  subgraph Agents
    Discovery --> Research --> Qualification --> Drafting
  end
  subgraph Providers
    Reservation[Quota and cache] --> Tavily -->|permitted fallback| Exa
    Reservation --> Gemini -->|permitted fallback| Groq
    Discovery --> Reservation
    Research --> Reservation
  end
  subgraph Evidence
    Research --> Excerpts --> Rubric[Seven ratings] --> Revision[SQL checks and history] --> Owner[Owner checks freshness and eligibility] --> Drafting
  end
  subgraph Storage
    DB --> Workspaces --> Members
    Workspaces --> Leads --> Claims
    Leads --> Drafts
    Leads --> Activity
    Workspaces --> Schedules
  end
  subgraph Approval
    Drafting --> Drafts --> Contact[Verified channel and permission] --> Founder[Designated founder] --> Manual[Human decision outside app]
  end
  subgraph CRM
    Manual --> Sent[Recorded send] --> Reply --> Meeting --> Proposal --> Negotiation --> Outcome[Won or lost]
    Outcome --> Ledger[Separate receipts and expenses]
    Activity --> Reports
  end
```

Interactive and scheduled searches both run searchAndQualify for up to three buyers. The daily worker starts at most 15 campaigns within a 30-second claim window. The route limit is 240 seconds, the provider session uses a 190-second soft budget. A slow first campaign may defer others to the next invocation. Checkpoints record progress and saved leads, not full provider payload replay. A retry restarts discovery. Review events require the correct workspace role. Approval binds an immutable version to a verified channel. New claims and eligibility must be checked on each review. Production defaults to V2. Provider attempts are not invoices.

## Historical baseline prior to campaign release

# Architecture

API handlers use caller-scoped Supabase clients. Schedules use the existing secret-bound RPC. Browser components receive configured provider names and rubric version. Filters are a separate authenticated POST. The API maps AI development to the existing AI and machine learning service. Users can edit the fields and search without invoking the parser. Source limits apply to the candidate pool. Each interactive request processes up to three buyers, cron one.

1. Discovery adds intent terms to market and service queries, requires the buyer and signal on the same page, ranks demand and government or recent sources, normalizes company suffixes and rejects detected expiry, vendors and obvious mismatches. The existing one-buyer rule can hide distinct later work. Reference deduplication is per result set.
2. Research uses up to five search excerpts, exact fields, public contact candidates, date metadata where available and simple cross-domain corroboration. A closure flag requires review. Summaries and hypotheses remain suggestions. Domain agreement is heuristic and may reflect syndication.
3. Production scoring accepts only integer excerpt IDs on positive model ratings. A legacy adapter retains direct quote support for prior non-versioned library callers. Missing criteria score zero. V1 rounds total times 100/28. V2 rounds the sum of ratings times weights divided by four. Weights are 20,25,20,10,10,10,5 in UI order. Bands start at 0,40,60,80. Source quality states distinguish unverified, quoted and owner reviewed evidence. They are qualitative. The database independently checks arithmetic, source text and authorization and records revisions.
4. New discovery stops for owner verification. Confirm a current requirement and all sources with a dated review in Qualification. Use a fresh reason for changes. After gates pass, generate a format in Outreach. The model selects a reviewed excerpt, value proposition and CTA by index. The server renders copy. A new saved version retires earlier ones for that lead, including other formats. Review and approve each new version. Sending is manual.

Feature flag QUALIFICATION_VERSION defaults to v1. Both versions share safety gates. Research and verification updates can invalidate drafts. Activity logs record searches, pipeline and approvals. Provider usage is daily attempt counts, not invoice or latency telemetry. Held-out metrics require a privileged evaluation import.
