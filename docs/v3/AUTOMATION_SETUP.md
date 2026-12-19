# Automation

```mermaid
flowchart TD
 Browser --> Claim
 Scheduler --> FounderCheck --> Claim
 Claim --> Lease --> SearchOrResearch --> Checkpoint
 SearchOrResearch --> Failure --> Backoff --> Claim
 Failure --> DeadLetter --> ManualRetry
 Checkpoint --> NextSearch
```

Process pending handles a bounded series of one-job requests. A lease lasts four minutes. Only one active lease per run is allowed. Wait for stale leases to expire. Three attempts use exponential deferral. Inspect failed jobs and retry only after correcting the cause. Pause prevents new claims. Cancellation is terminal for that run.

Existing /api/agents automation remains independent. For V3 recurring runs enable ENABLE_AUTOMATED_DISCOVERY plus the planner and required providers. In isolated infrastructure configure an authenticated GET /api/v3 tick with Authorization Bearer CRON_SECRET using a protected scheduler and a secret store. Run one tick per minute only if the plan allows. Do not put the secret in query parameters. Preview domains refuse worker ticks. No production schedule has been installed. Daily and weekly searches recur relative to successful search completion. Each tick processes one due job. Configure a permitted self-hosted map service before recurring map discovery. Custom calendars, background mailbox polling and unattended dispatch are outside this pilot.
