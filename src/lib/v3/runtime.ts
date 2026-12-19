import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { limit, flags } from "./config.mts";
import { parseCampaign, validatePlan, type Plan } from "./plan.mts";
import { discoverLeads, processBuyer, type Tools, type Source } from "../agents.mts";
import { router, digest, Unavailable } from "./router.mts";
import { randomUUID } from "node:crypto";
import { ProviderError } from "../providers.mts";
import { corroboration } from "../signals.mts";
import { independent } from "./discovery.mts";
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
export function runtime(admin: SupabaseClient, w: string, run: string | null = null) {
  const f = flags();
  let calls = 0;
  const gateway = router(
    w,
    async (name) => {
      if (++calls > limit("REQUEST_LIMIT", 16, 50)) throw new Unavailable();
      const cap = (kind: string, base: number, max: number) =>
        limit(name.toUpperCase() + "_" + kind, limit(kind, base, max), max);
      const ok = ensure(
        await admin.rpc("v3_provider_reserve", {
          w,
          r: run,
          p: name,
          daily: cap("DAILY_LIMIT", 30, 5000),
          monthly: cap("MONTHLY_LIMIT", 300, 100000),
          budget: limit("CAMPAIGN_LIMIT", 100, 100000),
        }),
      );
      if (!ok) throw new Unavailable();
    },
    async (name, status, ms, tokens) => {
      ensure(
        await admin.rpc("v3_provider_record", { w, p: name, status, ms, consumed: tokens ?? null }),
      );
    },
  );
  const { available, ai, call } = gateway;
  const model = (instruction: string, data: object) =>
    ai(
      "candidates" in data ? "signals" : "excerpts" in data ? "eligibility" : "company",
      instruction,
      data,
    );
  async function planFor(prompt: string, seller: Seller) {
    const local = parseCampaign(prompt, maxCount(), limit("MIN_QUALIFICATION_SCORE", 70, 100));
    try {
      const result = await ai(
        "campaign",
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
    const pre = await verify(address);
    if (pre.status !== "UNVERIFIED" || !available("Reoon")) return pre;
    const k = digest([w, pre.email]),
      t = randomUUID();
    const cached = ensure(await admin.rpc("v3_mailbox_cache", { w, k, t, value: null }));
    if (cached)
      return cached.busy
        ? { ...pre, status: "UNKNOWN", reason: "Check already in progress" }
        : ({ ...pre, ...cached, email: pre.email, source: address.source } as typeof pre);
    const result = await verify(
      address,
      (email) =>
        call("Reoon", email, async () => {
          const raw = await reoon(email);
          if (raw.email !== email || raw.verification_mode !== "power" || typeof raw.status !== "string")
            throw Error();
          return raw;
        }),
      async () => "MX published" as const,
    );
    if (result.status !== "UNKNOWN")
      ensure(await admin.rpc("v3_mailbox_cache", { w, k, t, value: result }));
    return result;
  }
  function tools(plan: Plan, seller: Seller, sector: "private" | "government" | "both"): Tools {
    return {
      version: "v2",
      growth: { sector, strict: false, share: null, target: plan.count },
      seller,
      model,
      search: (q, m) =>
        q.purpose === "contact" && !f.CONTACT_ENRICHMENT ? Promise.resolve([]) : gateway.search(q, m),
      log: async () => {},
    };
  }
  async function search(plan: Plan, seller: Seller, kind: string, count: number, imports?: Buyer[]) {
    if (kind === "map") {
      if (!f.PRIVATE_DISCOVERY) throw Error("Disabled");
      if (imports?.length) return imports;
      const box = region(plan)!;
      const { query } = mapQuery(plan, box, count);
      return call(
        "Overpass",
        query,
        async () => {
          const endpoint = new URL(process.env.OVERPASS_API_URL!);
          if (
            endpoint.protocol !== "https:" ||
            endpoint.hostname === "overpass-api.de" ||
            endpoint.hostname.endsWith(".overpass-api.de")
          )
            throw Error("Use a permitted instance");
          const res = await fetch(endpoint, {
            method: "POST",
            redirect: "error",
            body: new URLSearchParams({ data: query }),
            signal: AbortSignal.timeout(12000),
          });
          if (!res.ok) throw new ProviderError(res.status, "Map unavailable");
          const payload = await res.json();
          if (payload.remark) throw Error();
          return osmRows(payload.elements, plan, box, count);
        },
        3600000,
      );
    }
    const gov = kind === "government";
    if (!gov && !f.PRIVATE_DISCOVERY) throw Error("Disabled");
    if (!["Gemini", "Groq", "Ollama"].some(available)) throw new Unavailable();
    const query = [
      plan.query,
      plan.industry,
      plan.location,
      plan.signals,
      gov
        ? "RFQ tender procurement"
        : kind === "business"
          ? "companies matching this industry and location with recent expansion or operational needs"
          : "seeking implementation partner",
    ]
      .join(" ")
      .slice(0, 240);
    const discovery = tools(plan, seller, gov ? "government" : "private");
    const retrieved: Source[] = [];
    const fetchSources = discovery.search;
    discovery.search = async (q, m) => {
      const rows = await fetchSources(q, m);
      retrieved.push(...rows);
      return rows;
    };
    const result = await discoverLeads(query, plan.market, plan.service, [], discovery, [], count).catch(
      (error) => {
        if (error instanceof Unavailable && retrieved.length)
          throw new Unavailable({ evidence: independent(retrieved).slice(0, 30) });
        throw error;
      },
    );
    return result.buyers.map((b) => ({
      ...b,
      evidence: result.sources
        .filter(
          (s) => s.url !== b.source.url && sourceMentionsCompany(b.company, s.title, s.snippet, s.url),
        )
        .slice(0, 5),
    }));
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
        ? await call("Website", website, async () => {
            const report = await inspectSite(website, limit("MAX_PAGES_PER_COMPANY", 5, 8));
            if (!report.pages.length) throw Error();
            return report;
          }).catch(() => undefined)
        : undefined;
    const context = tools(plan, seller, plan.sector as "government" | "private" | "both");
    const remote = context.search;
    const preliminary = independent([buyer.source, ...(site?.pages ?? []), ...(buyer.evidence ?? [])]);
    const promising = preliminary.some((page) => {
      const check = assess(page, plan.service, plan.market);
      return !check.reject && check.rank >= 2;
    });
    const collected: Source[] = [];
    context.search = async (q, m) => {
      const local = preliminary.slice(1);
      if (q.purpose === "contact" && (!f.CONTACT_ENRICHMENT || publishedContacts(preliminary).length))
        return local;
      const confirm =
        q.purpose === "company" &&
        assess(buyer.source, plan.service, plan.market).rank >= 3 &&
        !sourceMentionsCompany(buyer.company, "", "", buyer.source.url) &&
        local.length < 2;
      if (local.length && !confirm && q.purpose !== "contact") return local;
      const extra = await remote(
        confirm
          ? {
              ...q,
              query:
                buyer.company +
                " official procurement requirement cancellation " +
                buyer.signal.slice(0, 100),
              limit: 3,
            }
          : q,
        m,
      ).catch(() => []);
      collected.push(
        ...extra.filter((page) =>
          sourceMentionsCompany(buyer.company, page.title, page.snippet, page.url),
        ),
      );
      return independent([...local, ...extra]);
    };
    const useModel = promising && ["Gemini", "Groq", "Ollama"].some(available);
    let interrupted = promising && !useModel;
    const result = useModel
      ? await processBuyer(buyer, plan.query, plan.market, plan.service, context).catch((error) => {
          interrupted = error instanceof Unavailable;
          return undefined;
        })
      : undefined;
    if (interrupted && run)
      throw new Unavailable({
        evidence: independent([...preliminary, ...collected]),
        depth: "Paused before completing research",
      });
    const pages = independent([...preliminary, ...collected, ...(result?.intel.pages ?? [])]);
    const cross = corroboration(buyer.company, pages, plan.service, plan.market);
    const evidence = pages.filter(
      (p) =>
        sourceMentionsCompany(buyer.company, p.title, p.snippet, p.url) ||
        (website && new URL(website).hostname === new URL(p.url).hostname),
    );
    const contacts = f.CONTACT_ENRICHMENT
      ? publishedContacts(evidence, limit("MAX_CONTACTS_PER_COMPANY", 2, 5))
      : [];
    const verification =
      inlineVerification && f.EMAIL_VERIFICATION && contacts[0] ? await verify(contacts[0]) : undefined;
    const review =
      f.V3_QUALIFICATION && f.BUYING_SIGNALS
        ? qualify(
            pages,
            plan,
            seller,
            result?.reasons ?? [],
            !!contacts.length,
            !!result?.intel.contradiction || !!cross.contradiction,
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
    if (draft && (await active())) {
      const facts = {
        company: buyer.company,
        service: plan.service,
        evidence: review?.breakdown[1].evidence,
      };
      for (const task of ["outreach", "followup"] as const) {
        const answer = await ai(
          task,
          "Return JSON {question:string}. Write one short, specific, low-pressure question about the published requirement for a " +
            task +
            ". No promises, numbers, new facts, links or names.",
          facts,
        ).catch(() => null);
        if (!answer) continue;
        const question = String(answer.question);
        if (task === "outreach")
          draft.intro = draft.intro.replace(/Would a 15-minute call[^?]*\?/, question);
        else draft.followups[0].body = draft.followups[0].body.replace(/Would it help[^?]*\?/, question);
      }
    }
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
      const row = await db.from("leads").insert({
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
      evidence: pages.map((page) => ({ ...page, observedAt: new Date().toISOString() })),
      corroboration: cross,
      depth: result
        ? "Reviewed"
        : promising
          ? "Partial research. Review provider availability."
          : "Lightweight review",
    };
  }
  return { planFor, check, search, research, gateway };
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
