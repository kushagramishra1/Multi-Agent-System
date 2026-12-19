import { validSourceLimit, defaultSources, sourcePageCount } from "@/lib/source-budget.mts";
import { settings, type Settings } from "@/lib/command.mts";
import { options, type Options, type Seller } from "@/lib/growth.mts";
import { contactInstructions, contactPages, rankedContacts, hasRoute } from "@/lib/contacts.mts";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkDomain } from "@/lib/domain-check.mts";
import { verifyBearerUser, reserveCall } from "@/lib/server-auth";
import {
  type Source,
  searchAndQualify,
  researchCompany,
  qualifyOpportunity,
  type Tools,
} from "@/lib/agents.mts";
import { providerFailure, ProviderError, providers, sessionProviders } from "@/lib/providers.mts";

import { buildDiscoverySearch } from "@/lib/discovery-query.mts";
export const maxDuration = 240;
const version = process.env.QUALIFICATION_VERSION === "v1" ? "v1" : "v2";
type Job = {
  settings?: Settings;
  growth?: Options;
  seller?: Seller;
  remaining?: number;
  id?: string;
  last_run?: string;
  providers?: string[];
  workspace_id: string;
  user_id: string;
  maxResults?: number;
  sourcePage?: number;
  query: string;
  market: string;
  service: string;
};
async function worker(op: string, job?: Job, p: object = {}) {
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await db.rpc("campaign_worker", {
    secret: process.env.CRON_SECRET,
    op,
    campaign: job?.id ?? null,
    claimed: job?.last_run ?? null,
    p,
  });
  if (error) {
    console.warn("campaign_rpc", op, error.code);
    throw Error("Worker unavailable");
  }
  return data;
}
async function run(job: Job, db?: SupabaseClient) {
  const w = job.workspace_id;
  async function dispatch(op: "quota" | "save" | "log", p: Record<string, unknown> = {}) {
    if (!db) return worker(op, job, p);
    const { data, error } = await (op === "quota"
      ? db.rpc("reserve_provider_call", { provider_name: p.provider })
      : op === "log"
        ? db.rpc("agent_progress", { w, message: p.message })
        : db.rpc("save_agent_result", { w, p }));
    if (error) throw error;
    return data;
  }
  const log = async (message: string) => {
    await dispatch("log", { message });
  };
  async function existingBuyers() {
    if (!db) return worker("existing", job);
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await db
        .from("leads")
        .select("company_name,source_url,intelligence")
        .eq("workspace_id", w)
        .order("id")
        .range(offset, offset + 499);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  }
  let stage = "Discovery";
  const started = Date.now();
  const reserve = async (provider: string | null) => {
    if (!provider || !(await dispatch("quota", { provider })))
      throw new ProviderError(429, "Provider quota reached.");
  };
  try {
    const growth = options(job.growth ?? {});
    const config = job.settings ? settings(job.settings) : undefined;
    if (Number.isInteger(job.remaining) && job.remaining! > 0)
      growth.target = Math.min(growth.target, job.remaining!);
    const profile = db
      ? await db.from("seller_profiles").select("profile").eq("workspace_id", w).maybeSingle()
      : null;
    if (profile?.error) throw Error("Profile unavailable");
    await log("Understanding requirements / " + growth.sector + " / target " + growth.target);
    const tools: Tools = {
      settings: config,
      observe: db
        ? undefined
        : async (page) => {
            await worker("evidence", job, page);
          },
      growth,
      sourcePage: db ? (job.sourcePage ?? 0) : undefined,
      seller: db ? (profile?.data?.profile ?? {}) : (job.seller ?? {}),
      checkDomain,
      version,
      log: async (message) => {
        stage = message.split(" ")[0];
        await log(message);
      },
      ...sessionProviders(
        job.user_id + ":" + w,
        reserve,
        db ? undefined : (job.providers ?? []),
        (metric) => log("Provider " + JSON.stringify(metric)),
      ),
    };
    await log("Search started | " + job.market + " | " + job.service + " | " + job.query);
    const report = await searchAndQualify(
      { ...job, maxResults: job.maxResults ?? config?.maxResults ?? defaultSources },
      await existingBuyers(),
      tools,
      (result) => dispatch("save", result),
    );
    await log("Search finished in " + (Date.now() - started) + " ms").catch(() => {});
    if (
      report.outcomes.some((row) => row.status === "failed") &&
      !report.outcomes.some((row) => row.status === "scored") &&
      !db
    )
      return {
        error: report.outcomes.find((row) => row.status === "failed")?.message ?? report.message,
      };
    return report;
  } catch (error) {
    const message =
      error instanceof ProviderError && error.status === 429
        ? "Provider unavailable or daily quota reached."
        : stage + " failed. Check provider availability and retry.";
    await log(message);
    return { error: message };
  }
}
export async function POST(request: Request) {
  const auth = await verifyBearerUser(request);
  if (!("db" in auth)) return Response.json({ error: auth.error }, { status: auth.status });
  const body = await request.json().catch(() => null);
  if (typeof body?.leadId === "string") {
    const { data: lead, error } = await auth.db
      .from("leads")
      .select(
        "company_name,source_url,source_title,source_snippet,service,description,status,research_facts,research_hypothesis,intelligence,updated_at,workspace_id",
      )
      .eq("id", body.leadId)
      .maybeSingle();
    if (error || !lead) return Response.json({ error: "Saved lead unavailable." }, { status: 404 });
    const db = auth.db;
    async function quota(provider: string | null) {
      if (!provider) throw new ProviderError(503, "Provider unavailable.");
      const limit = await reserveCall(db, provider);
      if (limit) throw new ProviderError(limit.status, (await limit.json()).error);
    }
    const tools: Tools = {
      checkDomain,
      version,
      log: async () => {},
      ...sessionProviders(auth.userId + ":" + lead.workspace_id, quota),
    };
    try {
      const company = lead.company_name;
      if (body.task === "contact") {
        if (!providers().search)
          return Response.json({ error: "Contact search is unavailable." }, { status: 503 });
        const found = await contactPages(company, "Any market", tools);
        const previous = lead.intelligence ?? {};
        const savedPages: Source[] = previous.pages?.length
          ? previous.pages
          : [
              {
                title: lead.source_title,
                url: lead.source_url,
                snippet: lead.source_snippet,
              },
            ];
        const pages = [...found.slice(0, 5), ...savedPages].map(({ title, url, snippet }) => ({
          title,
          url,
          snippet: snippet.slice(0, 1800),
        }));
        const response = await tools.model("Return a JSON object. " + contactInstructions, {
          company,
          pages,
        });
        const info = await rankedContacts(
          company,
          pages,
          (response ?? {}) as Record<string, unknown>,
          checkDomain,
        );
        if (!hasRoute(info))
          return Response.json({
            message:
              "No public business email, office phone or contact page found. Existing details were kept.",
          });
        const intelligence = {
          ...previous,
          ...info,
          contactSearch: "complete",
        };
        const { data, error } = await db
          .from("leads")
          .update({
            intelligence,
            review_reason: "Contact evidence refreshed " + new Date().toISOString(),
            verified_until: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", body.leadId)
          .eq("workspace_id", lead.workspace_id)
          .eq("updated_at", lead.updated_at)
          .select("id")
          .maybeSingle();
        if (error || !data)
          return Response.json(
            {
              error: "Could not update this contact. Refresh the opportunity and retry.",
            },
            { status: 409 },
          );
        return Response.json({
          message: "Saved to Contacts. Verify the source before outreach.",
          saved: true,
        });
      }
      const saved = body.task === "qualify";
      if (saved && !lead.research_facts?.trim())
        return Response.json({ error: "Save company research first." }, { status: 409 });
      const research = saved
        ? {
            summary: lead.research_facts,
            hypothesis: lead.research_hypothesis || "No hypothesis recorded.",
            intel: {
              ...lead.intelligence,
              pages: lead.intelligence?.pages?.length
                ? lead.intelligence.pages
                : [
                    {
                      title: lead.source_title,
                      url: lead.source_url,
                      snippet: lead.source_snippet,
                    },
                  ],
            },
          }
        : await researchCompany(
            {
              company,
              source: {
                url: lead.source_url,
                title: lead.source_title,
                snippet: lead.source_snippet,
              },
              signal: "",
              kind: "manual",
            },
            "Any market",
            lead.service,
            tools,
          );
      if (body.task === "research")
        return Response.json({
          summary: research.summary,
          hypothesis: research.hypothesis,
          intelligence: research.intel,
        });
      const opportunity = await qualifyOpportunity(company, lead.service, research, tools);
      const { reasons } = opportunity;
      return Response.json({
        summary: research.summary,
        hypothesis: research.hypothesis,
        nextAction: opportunity.nextAction,
        intelligence: opportunity.intel,
        sources: Object.fromEntries(reasons.map((r) => [r.criterion, r.source])),
        ratings: Object.fromEntries(reasons.map((r) => [r.criterion, r.rating])),
        evidence: Object.fromEntries(reasons.map((r) => [r.criterion, r.evidence])),
      });
    } catch (error) {
      if (body.task === "contact") {
        const status = error instanceof ProviderError ? error.status : 502;
        return Response.json(
          {
            error:
              status === 429
                ? "Search or AI limit reached. Retry later."
                : "Contact lookup failed. Existing records were kept.",
          },
          { status },
        );
      }
      if (error instanceof ProviderError) return providerFailure(error);
      return Response.json(
        {
          error:
            "The research or rating could not be linked to the sources. Review the evidence manually.",
        },
        { status: 502 },
      );
    }
  }
  if (
    typeof body?.query !== "string" ||
    !body.query.trim() ||
    body.query.length > 240 ||
    !buildDiscoverySearch(body.query, body.market, body.service) ||
    (body.maxResults !== undefined && !validSourceLimit(body.maxResults)) ||
    (body.sourcePage !== undefined &&
      (!Number.isInteger(body.sourcePage) ||
        body.sourcePage < 0 ||
        body.sourcePage >=
          sourcePageCount(options(body.growth ?? {}), body.maxResults ?? defaultSources))) ||
    typeof body.workspace_id !== "string"
  )
    return Response.json({ error: "Enter a search and select a workspace." }, { status: 400 });
  const { data } = await auth.db
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", body.workspace_id)
    .eq("user_id", auth.userId)
    .maybeSingle();
  if (!data) return Response.json({ error: "Access denied" }, { status: 403 });
  try {
    const result = await run({ ...body, user_id: auth.userId }, auth.db);
    return Response.json(result, { status: "error" in result ? 502 : 200 });
  } catch {
    return Response.json(
      { error: "Check worker configuration and database migration." },
      { status: 503 },
    );
  }
}
export async function GET(request: Request) {
  if (
    process.env.VERCEL_ENV === "preview" ||
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 401 });
  const start = Date.now();
  let count = 0,
    failed = 0;
  while (Date.now() - start < 30000 && count < 15) {
    const job = await worker("claim");
    if (!job) break;
    try {
      const result = await run(job);
      const ok = !("error" in result) && !result.outcomes.some((row) => row.status === "failed");
      const scored =
        "outcomes" in result ? result.outcomes.filter((row) => row.status === "scored") : [];
      const issues =
        "outcomes" in result ? result.outcomes.filter((row) => row.status === "failed") : [];
      await worker("finish", job, {
        ok,
        partial: !ok && scored.length > 0,
        message:
          "error" in result
            ? result.error
            : result.message + " " + issues.map((row) => row.message).join(" "),
        discovered: "discovered" in result ? result.discovered : 0,
        qualified: scored.filter((row) => row.qualified).length,
        failed: issues.length || Number(!ok),
        deferred: "deferred" in result ? result.deferred : 0,
      });
      if (!ok) failed++;
    } catch {
      await worker("finish", job, {
        ok: false,
        message: "Worker interrupted or unavailable.",
      }).catch(() => {});
      failed++;
    }
    count++;
  }
  return Response.json({ count, failed }, { status: failed ? 502 : 200 });
}
