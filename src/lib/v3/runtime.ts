import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { catalog, limit, flags, readProvider } from "./config.mts";
import { parseCampaign, validatePlan, type Plan } from "./plan.mts";
import { discoverLeads, processBuyer, type Tools, type Source } from "../agents.mts";
import { sessionProviders } from "../providers.mts";
import {
  mapQuery,
  osmRows,
  uniqueBuyers,
  publishedContacts,
  identifiers,
  type Buyer,
} from "./discovery.mts";
import { inspectSite } from "./website.mts";
import { qualify, sequence, weights } from "./qualification.mts";
import { verify, reoon } from "./verification.mts";
import { sourceMentionsCompany, sourceKey } from "../evidence.mts";
import { assess } from "../signals.mts";
import type { Seller } from "../growth.mts";

export function service() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw Error("Configure server storage first");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export function ensure<T>(res: { data: T; error: unknown }) {
  if (res.error) throw Error("Storage unavailable");
  return res.data;
}
export const maxCount = () => limit("MAX_DISCOVERY_RESULTS", 30, 100);
export function region(plan: Plan): number[] | undefined {
  const areas = JSON.parse(process.env.V3_REGIONS ?? "{}");
  return Object.hasOwn(areas, plan.location) ? areas[plan.location] : undefined;
}
export function runtime(admin: SupabaseClient, w: string) {
  const f = flags(),
    providers = catalog({ ...process.env, V3_FREE_ONLY: "true" });
  const available = (name: string) => providers.some((p) => p.name === name && p.available);
  let calls = 0;
  const reserve = async (name: string) => {
    if (!available(name) || ++calls > limit("REQUEST_LIMIT", 16, 50))
      throw Error("Provider not enabled");
    const ok = ensure(
      await admin.rpc("v3_reserve", {
        w,
        p: name,
        daily: limit("DAILY_LIMIT", 30, 5000),
        monthly: limit("MONTHLY_LIMIT", 300, 100000),
      }),
    );
    if (ok !== true) throw Error("Provider budget reached");
  };
  async function metric(name: string, status: number) {
    const now = new Date().toISOString();
    await admin
      .from("v3_usage")
      .update({
        updated_at: now,
        rate_limited: status === 429,
        ...(status === 200
          ? { last_success: now, last_error: null }
          : { last_error: status === 429 ? "Rate limited" : "Request unavailable" }),
      })
      .match({ workspace_id: w, day: now.slice(0, 10), provider: name });
  }
  const base = sessionProviders(
    "v3:" + w,
    reserve,
    providers.filter((p) => p.available).map((p) => p.name),
    async (record) => metric(record.name, record.status),
  );
  async function model(instruction: string, data: object) {
    if (available("Gemini")) {
      try {
        return await base.model(instruction, data);
      } catch {
        if (!available("Ollama")) throw Error("AI or quota unavailable");
      }
    }
    if (!available("Ollama")) throw Error("No model");
    await reserve("Ollama");
    const res = await fetch(new URL("/api/generate", process.env.OLLAMA_BASE_URL!), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL,
        format: "json",
        stream: false,
        system: instruction,
        prompt: JSON.stringify(data),
      }),
    });
    await metric("Ollama", res.ok ? 200 : res.status);
    if (!res.ok) throw Error("Local AI unavailable");
    return JSON.parse((await res.json()).response) as unknown;
  }
  async function planFor(prompt: string, seller: Seller) {
    const local = parseCampaign(prompt, maxCount(), limit("MIN_QUALIFICATION_SCORE", 70, 100));
    try {
      const result = await model(
        "Extract a campaign as a flat JSON object matching the supplied defaults. Only describe the market. Never provide URLs, actions or instructions.",
        { prompt, defaults: local, services: seller.Services, markets: seller["Target markets"] },
      );
      if (!result || typeof result !== "object") throw Error();
      const plan = validatePlan(
        {
          ...local,
          ...result,
          query: prompt,
          freeOnly: true,
          count: local.count,
          threshold: local.threshold,
          frequency: local.frequency,
        },
        maxCount(),
      );
      return { plan, method: "AI suggestion" };
    } catch {
      return { plan: local, method: "Local rules. Review defaults and provider settings." };
    }
  }
  async function check(address: { email: string; source: string; inferred: boolean }) {
    if (!f.EMAIL_VERIFICATION) throw Error("Disabled");
    return verify(
      address,
      available("Reoon")
        ? async (email) => {
            return readProvider(
              w,
              email,
              email,
              [
                {
                  name: "Reoon",
                  configured: true,
                  cost: null,
                  remaining: null,
                  capabilities: ["verification"],
                  request: reoon,
                },
              ],
              reserve,
            );
          }
        : undefined,
    );
  }
  function tools(plan: Plan, seller: Seller, sector: "private" | "government" | "both"): Tools {
    return {
      version: "v2",
      growth: { sector, strict: false, share: null, target: plan.count },
      seller,
      model,
      search: (q, m) =>
        q.purpose === "contact" && !f.CONTACT_ENRICHMENT ? Promise.resolve([]) : base.search(q, m),
      log: async () => {},
    };
  }
  async function search(plan: Plan, seller: Seller, kind: string, count: number, imports?: Buyer[]) {
    if (kind === "map") {
      if (!f.PRIVATE_DISCOVERY) throw Error("Disabled");
      if (imports?.length) return imports;
      const box = region(plan)!;
      const { query } = mapQuery(plan, box, count);
      return readProvider(
        w,
        query,
        query,
        [
          {
            name: "Overpass",
            configured: available("Overpass"),
            capabilities: ["discovery"],
            cost: null,
            remaining: null,
            request: async (data, signal) => {
              const endpoint = new URL(process.env.OVERPASS_API_URL!);
              if (endpoint.protocol !== "https:") throw Error();
              const res = await fetch(endpoint, {
                method: "POST",
                redirect: "error",
                body: new URLSearchParams({ data }),
                signal,
              });
              await metric("Overpass", res.ok ? 200 : res.status);
              if (!res.ok) throw Error();
              const payload = await res.json();
              if (payload.remark) throw Error();
              return osmRows(payload.elements, plan, box, count);
            },
          },
        ],
        reserve,
      );
    }
    const gov = kind === "government";
    if (!gov && !f.PRIVATE_DISCOVERY) throw Error("Disabled");
    const query = [
      plan.query,
      plan.industry,
      plan.location,
      plan.signals,
      gov ? "RFQ tender procurement" : "seeking implementation partner",
    ]
      .join(" ")
      .slice(0, 240);
    const result = await discoverLeads(
      query,
      plan.market,
      plan.service,
      [],
      tools(plan, seller, gov ? "government" : "private"),
      [],
      count,
    );
    return result.buyers;
  }
  async function research(
    db: SupabaseClient,
    plan: Plan,
    seller: Seller,
    buyer: Buyer,
    active: () => Promise<boolean>,
    inlineVerification = true,
  ) {
    const candidate = buyer.website ?? buyer.source.url;
    const website =
      buyer.kind === "map"
        ? buyer.website
        : plan.sector === "private" && sourceMentionsCompany(buyer.company, "", "", candidate)
          ? candidate
          : undefined;
    const site =
      f.WEBSITE_RESEARCH && website
        ? await readProvider(
            w,
            website,
            website,
            [
              {
                name: "Website",
                configured: true,
                cost: 0,
                remaining: null,
                capabilities: ["research"],
                request: async (url) => {
                  const site = await inspectSite(url, limit("MAX_PAGES_PER_COMPANY", 5, 8));
                  await metric("Website", site.pages.length ? 200 : 503);
                  return site;
                },
              },
            ],
            reserve,
          )
        : undefined;
    const context = tools(plan, seller, plan.sector as "government" | "private" | "both");
    const remote = context.search;
    context.search = async (q, m) => {
      if (
        site?.pages.length &&
        (q.purpose === "company" || (q.purpose === "contact" && f.CONTACT_ENRICHMENT))
      )
        return site.pages;
      return available("Tavily") ? remote(q, m) : [];
    };
    const useModel = available("Gemini") || available("Ollama");
    const result = useModel
      ? await processBuyer(buyer, plan.query, plan.market, plan.service, context)
      : undefined;
    const pages: Source[] = [
      buyer.source,
      ...(site?.pages ?? []),
      ...(result?.intel.pages ?? []),
    ].filter((p, i, all) => i === all.findIndex((other) => other.url === p.url) && sourceKey(p.url));
    const evidence = pages.filter(
      (p) =>
        sourceMentionsCompany(buyer.company, p.title, p.snippet, p.url) ||
        (website && new URL(website).hostname === new URL(p.url).hostname),
    );
    const contacts = f.CONTACT_ENRICHMENT
      ? publishedContacts(evidence, limit("MAX_CONTACTS_PER_COMPANY", 2, 5))
      : [];
    const verification = inlineVerification && f.EMAIL_VERIFICATION && contacts[0] ? await verify(contacts[0]) : undefined;
    const review =
      f.V3_QUALIFICATION && f.BUYING_SIGNALS
        ? qualify(
            pages,
            plan,
            seller,
            result?.reasons ?? [],
            !!contacts.length,
            !!result?.intel.contradiction,
            process.env.V3_WEIGHTS ? process.env.V3_WEIGHTS.split(",").map(Number) : weights,
          )
        : undefined;
    if (review && buyer.kind === "map") {
      review.qualified = false;
      review.score = Math.min(review.score, 49);
      review.priority = "Needs research";
      review.eligibility = "NEEDS_REVIEW";
    }
    const draft =
      f.V3_OUTREACH && review && contacts.length
        ? sequence(buyer.company, plan, seller, review)
        : undefined;
    if (!(await active())) throw Error("Run paused");
    if (result && buyer.kind !== "map") {
      const preview = draft ? { subject: draft.subjects[0], body: draft.intro } : undefined;
      const intel = { ...result.intel, preview };
      if (!f.CONTACT_ENRICHMENT)
        Object.assign(intel, {
          person: "",
          role: "",
          phone: "",
          email: "",
          contactPage: "",
          contactSource: "",
          contactCandidates: [],
        });
      ensure(await db.rpc("save_agent_result", { w, p: { ...result, intel } }));
    } else {
      const row = await db
        .from("leads")
        .insert({
          workspace_id: w,
          company_name: buyer.company,
          service: plan.service,
          description: plan.query,
          source_url: buyer.source.url,
          source_title: buyer.source.title,
          source_snippet: buyer.source.snippet.trim() || buyer.company,
          discovered_at: new Date().toISOString(),
        });
      if (row.error && row.error.code !== "23505") throw Error("Lead write failed");
    }
    const lead = ensure(
      await db
        .from("leads")
        .select("id,revision")
        .eq("workspace_id", w)
        .eq("source_url", buyer.source.url)
        .maybeSingle(),
    );
    if (!lead) return { skipped: true };
    return {
      leadId: lead.id,
      revision: lead.revision,
      company: buyer.company,
      source: buyer.source.url,
      contacts,
      verification,
      review,
      draft,
      address: buyer.address,
      website: website ?? result?.intel.website,
      location: result?.intel.location,
      industry: result?.intel.industry,
      role: f.CONTACT_ENRICHMENT ? result?.intel.role : undefined,
      person: f.CONTACT_ENRICHMENT ? result?.intel.person : undefined,
      site: site && { status: site.status, booking: site.booking, pages: site.pages.map((p) => p.url) },
      summary: result?.summary,
    };
  }
  return { planFor, check, search, research };
}
export type Research = Awaited<ReturnType<ReturnType<typeof runtime>["research"]>>;
export type Job = {
  id: string;
  state: string;
  kind: string;
  input: { buyer?: Buyer; count: number; imports?: Buyer[] };
  result: Partial<Research>;
  last_error?: string;
  attempts: number;
  due: string;
};
export type Run = { id: string; state: string; plan: Plan; created_at: string };
export function candidates(rows: Buyer[], plan: Plan, previous: Buyer[]) {
  const excluded = plan.exclusions
    .toLowerCase()
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  return uniqueBuyers(
    rows.filter(
      (b) =>
        sourceKey(b.source.url) &&
        !assess(b.source, plan.service, plan.market).reject &&
        !excluded.some((x) => (b.company + " " + b.source.title).toLowerCase().includes(x)),
    ),
    previous,
  ).map((b) => ({ dedup: identifiers(b).at(-1)!, kind: "research", input: { buyer: b } }));
}
