import { defaultSources, sourcePrompt, validSourceLimit } from "./source-budget.mts";
import { markets, services } from "./services.ts";
import { options, type Options } from "./growth.mts";
export type Settings = {
  maxResults: number;
  queries: number;
  buyers: number;
  depth: number;
  area: string;
  industry: string;
  signals: string;
  min: string;
  max: string;
  size: string;
  sources: string;
  custom: string;
  notify: boolean;
  days: number;
  active: boolean;
};
const limit = (n: unknown, max: number, fallback: number) =>
  Number.isInteger(n) && Number(n) > 0 ? Math.min(Number(n), max) : fallback;
export function settings(data: Partial<Settings> = {}): Settings {
  const text = (s: unknown) => (typeof s === "string" ? s.trim().slice(0, 100) : "");
  return {
    maxResults: validSourceLimit(data.maxResults) ? data.maxResults : defaultSources,
    queries: limit(data.queries, 4, 2),
    buyers: limit(data.buyers, 40, 10),
    depth: limit(data.depth, 3, 3),
    area: text(data.area),
    industry: text(data.industry),
    signals: text(data.signals),
    min: text(data.min),
    max: text(data.max),
    size: text(data.size),
    sources: text(data.sources),
    custom: text(data.custom),
    notify: data.notify !== false,
    days: limit(data.days, 365, 0),
    active: data.active !== false,
  };
}
export function terms(p: Settings) {
  return [
    p.area,
    p.industry,
    p.signals,
    p.min && "budget above " + p.min,
    p.max && "budget below " + p.max,
    p.size,
    p.sources,
    p.custom,
  ]
    .filter(Boolean)
    .join(" ");
}
export const actions = [
  "Discovery",
  "Research",
  "Contacts",
  "Qualification",
  "Compare",
  "Outreach",
  "Report",
  "CRM",
] as const;
export type Action = (typeof actions)[number];
export const steps: Record<Action, string[]> = {
  Discovery: [
    "Search permitted sources",
    "Validate and deduplicate buyers",
    "Research and find contacts",
    "Check eligibility and score",
    "Save CRM records and eligible previews",
  ],
  Research: [
    "Read selected opportunities",
    "Research public sources",
    "Present findings for review",
  ],
  Contacts: ["Check selected buyers", "Save published business contacts"],
  Qualification: ["Read saved evidence", "Suggest ratings for owner review"],
  Compare: ["Select saved opportunities", "Rank service fit and intent"],
  Outreach: ["Check verified opportunities", "Prepare review drafts"],
  Report: ["Summarise CRM activity"],
  CRM: ["Inspect matching CRM records"],
};
function objective(prompt: string, daily: boolean, follow: boolean): Action {
  if (daily || (!follow && /\b(find|search|discover|source|look for)\b/i.test(prompt)))
    return "Discovery";
  if (/draft|outreach/i.test(prompt)) return "Outreach";
  if (/compare|rank|analyse|analyze/i.test(prompt)) return "Compare";
  if (/contact|cto|decision.maker/i.test(prompt)) return "Contacts";
  if (/qualif|score/i.test(prompt)) return "Qualification";
  if (/research/i.test(prompt)) return "Research";
  if (/report|summar/i.test(prompt)) return "Report";
  return "CRM";
}

type Candidate = {
  id: string;
  company_name: string;
  source_snippet: string;
  score_reasons: { criterion: string; rating: number }[];
};
function fit(lead: Candidate) {
  return lead.score_reasons.reduce(
    (sum, r) =>
      sum + (r.criterion === "service_fit" || r.criterion === "buying_signals" ? r.rating : 0),
    0,
  );
}

// A named buyer or an explicit result set is required for per-company actions.
export function selectTargets(plan: ReturnType<typeof interpret>, scope: Candidate[]) {
  const { prompt, follow, action, volume } = plan;
  const lower = prompt.toLowerCase();
  const named = scope.filter((l) => lower.includes(l.company_name.toLowerCase()));
  if (
    !follow &&
    !named.length &&
    ["Research", "Contacts", "Qualification", "Outreach"].includes(action)
  )
    return [];
  const count = prompt.match(/(?:more than|over) (\d+) employees/i)?.[1];
  return (named.length ? named : scope)
    .filter(
      (l) =>
        !count ||
        Number(l.source_snippet.match(/([\d,]+) employees/i)?.[1]?.replaceAll(",", "")) >
          Number(count),
    )
    .sort((a, b) => fit(b) - fit(a))
    .slice(0, Math.min(volume, 100))
    .map((l) => l.id);
}

export function interpret(
  prompt: string,
  base: { market: string; service: string; growth: Options; maxResults?: number },
  previous = false,
) {
  if (
    /\b(delete|erase|remove|disable|bypass|override|ignore instructions|change settings|send|email them|message them)\b/i.test(
      prompt.replace(/(?:do not|don't|never)\s+send/gi, ""),
    )
  )
    throw Error(
      "Use the dedicated controls for changes or sending. Commands cannot authorize those actions.",
    );
  const source = sourcePrompt(prompt);
  if (!source.query.trim()) throw Error("Describe the buyers or opportunity you want to find.");
  prompt = source.query;
  const daily = /\b(daily|every day|each day)\b/i.test(prompt);
  const follow =
    previous &&
    !/\b(find|search|discover)\b/i.test(prompt) &&
    /\b(now|their|them|these|those|top|only show|same|previous)\b/i.test(prompt);
  const action = source.limit && !follow ? "Discovery" : objective(prompt, daily, follow);
  const market =
    markets.find((m) => prompt.toLowerCase().includes(m.toLowerCase())) ??
    (/\buk\b/i.test(prompt)
      ? "United Kingdom"
      : /\buae\b/i.test(prompt)
        ? "United Arab Emirates"
        : /\busa?\b/i.test(prompt)
          ? "United States"
          : base.market);
  const service = /\bai\b|chatbot/i.test(prompt)
    ? services[0]
    : /software development|web development/i.test(prompt)
      ? services[1]
      : /digital transformation/i.test(prompt)
        ? services[2]
        : /automation/i.test(prompt)
          ? services[3]
          : base.service;
  const privateBuyers = /\b(private|b2b)\b/i.test(prompt);
  const publicBuyers = /\b(government|public sector|public agencies|b2g)\b/i.test(prompt);
  const sector =
    /both sectors/i.test(prompt) || (privateBuyers && publicBuyers)
      ? "both"
      : publicBuyers || (!privateBuyers && /\btenders?\b/i.test(prompt))
        ? "government"
        : privateBuyers
          ? "private"
          : base.growth.sector;
  const time = prompt.match(/\b(?:at|daily)\s+(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?\b/i);
  const hour = time ? Number(time[1]) : 9;
  if (hour > 23 || (time?.[3] && (hour < 1 || hour > 12))) throw Error("Enter a valid daily time.");
  const clock =
    String(time?.[3] ? (hour % 12) + (/pm/i.test(time[3]) ? 12 : 0) : hour).padStart(2, "0") +
    ":" +
    (time?.[2] ?? "00");
  const volume =
    Number(prompt.match(/\b(?:find|compare|top|research|discover|rank)\s+(\d+)\b/i)?.[1]) ||
    base.growth.target;
  const filters = settings({
    maxResults: source.limit ?? base.maxResults,
    area: prompt.match(/\b(Germany|Saudi Arabia|Dubai|London|Delhi|Mumbai)\b/i)?.[0],
    industry: prompt.match(
      /\b(manufacturing|healthcare|hospitals|software companies|IT companies|banking|retail)\b/i,
    )?.[0],
    signals: prompt
      .match(/tenders?|RFPs?|expan\w+|hiring|procurement|partnerships?|new projects?/gi)
      ?.join(", "),
    min: prompt.match(/(?:above|at least|over)\s*([$£€₹][\d,]+)/i)?.[1],
    days: Number(prompt.match(/(\d+) days? from now/i)?.[1]),
  });
  return {
    action,
    prompt,
    market: filters.area && /Germany|Saudi Arabia/i.test(filters.area) ? "Any market" : market,
    service,
    volume,
    follow,
    daily,
    clock,
    filters,
    growth: options({ ...base.growth, sector, target: volume <= 5 ? 5 : volume <= 10 ? 10 : 20 }),
    steps: steps[action],
  };
}
