# 18 December usage snapshot

Production SQL counters across stored days totaled 50 Tavily attempts and 51 Gemini attempts. Separate local trials made 12 Tavily calls, 8 Gemini calls and 4 Groq calls. The search trials returned 23 successful provider responses and one Groq 429. Seven more Gemini calls yielded frozen development ratings. Local total attempts were 31. No local Exa or mailbox call was recorded in this run. Do not combine independent counters as a provider invoice.

No provider dashboard, token, credit, SMTP, storage, egress or invoice reconciliation was completed. Amount billed and estimated total are Not evaluated. Do not present zero as actual spend. Record provider, UTC window, requests, successes, failures, credits, input and output tokens, plan, currency, taxes and invoice reference separately. Check [Vercel Hobby restrictions](https://vercel.com/docs/plans/hobby) before any commercial acquisition.

# Resource and cost ledger · December 2026

|Resource|What the team can measure|Cost evidence and control|
|---|---|---|
|[Vercel](https://vercel.com/legal/terms)|Hobby confirmed via team API. Track build and function usage.|[Hobby cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) permits one run per day per schedule, within the hour. Hobby is for personal or non-commercial use. Commercial acquisition requires a suitable plan or host. Obtain approval before changing it.|
|[Supabase](https://supabase.com/pricing)|Database, auth users, egress and storage|Check organization plan, usage and backup policy. No invoice access assumed.|
|[Tavily](https://www.tavily.com/pricing) and [Exa](https://exa.ai/pricing)|Basic search requests and Exa highlights|Exa opt-in only after confirming no recharge or paid billing. Local smoke allowance reached 15/15 each. No authenticated Exa search in this run.|
|[Gemini](https://ai.google.dev/gemini-api/docs/pricing) and [Groq](https://console.groq.com/docs/rate-limits)|Requests, model identifiers and token limits|One filter call each returned valid data. No token bill was provided. Check console limits and data terms before entering sensitive material.|
|[Gmail SMTP](https://support.google.com/mail/answer/3726730) via Supabase|Auth mail deliveries, rejections and errors|OTP only. Verify account type, sender restrictions and actual receipts. No mail sent in this review.|
|Local inference|Optional and not integrated|No hardware purchase or subscription authorized.|

No subscriptions enabled or charges verified. Actual total and estimated monetary total are unknown. A key, response or application counter cannot prove zero billing. The application reserves attempts before calls, caps a user at 15 attempts per provider per UTC day and shared totals at 30 per search provider and 50 per model provider. Per-run default is 17 attempts. Limits apply independently to offline scripts. A cache hit does not consume a new reservation. Failed calls may still consume credits.

Reconcile the UTC day, account, model, tokens and search tier with the console. Record provider, receipt and INR charge in Activity → Expense. Record other infrastructure separately. Convert any foreign invoice outside the application and retain rate, currency and date in the note. Do not sum estimated and billed costs. No provider dashboard reconciliation, token spend estimate or billing guarantee has been established.


For a privileged, read-only daily reconciliation, aggregate the internal attempt counters.

```sql
select usage_day, provider, sum(attempts) as attempts
from public.provider_usage
group by usage_day, provider
order by usage_day desc, provider;
```
