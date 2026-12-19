import { interpret } from "../command.mts";
import { services, markets } from "../services.ts";

export const templates = [
  "Website development",
  "AI chatbot development",
  "Custom software development",
  "ERP and CRM development",
  "Digital marketing",
  "Educational technology",
  "Business process automation",
  "Mobile application development",
  "Government procurement",
  "International IT outsourcing",
];
export const profileFields = [
  "Website",
  "Business description",
  "Target markets",
  "Operating countries",
  "Supported languages",
  "Remote delivery",
  "On-site delivery",
  "Sales contact",
];
export const defaults = {
  name: "New campaign",
  query: "",
  service: services[1] as string,
  sector: "both",
  market: "Any market",
  industry: "",
  location: "",
  size: "",
  signals: "",
  roles: "",
  exclusions: "",
  requirements: "",
  language: "English",
  tone: "professional",
  count: 20,
  threshold: 70,
  budgetMin: 0,
  budgetMax: 0,
  currency: "",
  business: 40,
  intent: 30,
  government: 30,
  frequency: "once",
  freeOnly: true,
};
export type Plan = typeof defaults;
export function validatePlan(value: unknown, max = 30): Plan {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid campaign");
  const plan = { ...defaults };
  for (const [key, v] of Object.entries(value)) {
    if (
      !Object.hasOwn(plan, key) ||
      typeof v !== typeof defaults[key as keyof Plan] ||
      (typeof v === "number" && (!Number.isSafeInteger(v) || v < 0)) ||
      (typeof v === "string" &&
        (v.length > 240 || /[\u0000-\u001f]|https?:|ignore previous|system prompt/i.test(v)))
    )
      throw Error("Invalid campaign field");
    Object.assign(plan, { [key]: typeof v === "string" ? v.trim() : v });
  }
  if (
    !plan.name ||
    !plan.query ||
    !plan.language ||
    !plan.tone ||
    !plan.freeOnly ||
    !["government", "private", "both"].includes(plan.sector) ||
    !["once", "daily", "weekly"].includes(plan.frequency) ||
    !services.some((s) => s === plan.service) ||
    !markets.some((m) => m === plan.market) ||
    plan.count < 1 ||
    plan.count > max ||
    plan.threshold < 1 ||
    plan.threshold > 100 ||
    plan.business + plan.intent + plan.government !== 100 ||
    (plan.budgetMax && plan.budgetMin > plan.budgetMax)
  )
    throw Error("Review campaign limits and allocation");
  return plan;
}
export function parseCampaign(prompt: string, max = 30, minimum = 70) {
  const p = interpret(prompt, {
    market: "Any market",
    service: services[1],
    growth: { sector: "both", target: 20, strict: false, share: null },
  });
  const location =
    prompt.match(/\bin ([\p{L} ]+?)(?= that | who | seeking | looking |[,.]|$)/iu)?.[1] ||
    p.filters.area;
  const school = /school|college|universit/i.test(prompt);
  return validatePlan(
    {
      ...defaults,
      name: prompt.slice(0, 65),
      query: prompt,
      service: p.service,
      sector: p.growth.sector,
      market: p.market,
      count: Math.min(p.volume, max),
      threshold: minimum,
      industry: school ? "education" : p.filters.industry,
      location,
      signals: p.filters.signals,
      roles: school ? "Principal, Director, IT Head" : "Founder, CIO, Operations Manager",
      frequency: p.daily ? "daily" : /weekly/i.test(prompt) ? "weekly" : "once",
    },
    max,
  );
}
export function allocate(plan: Plan, canMap: boolean) {
  const weights = [
    canMap && plan.sector !== "government" ? plan.business : 0,
    plan.sector === "government" ? 0 : plan.intent,
    plan.sector === "private" ? 0 : plan.government,
  ];
  const total = weights.reduce((a, b) => a + b, 0);
  if (!total) throw Error("Select an available channel");
  const fractions = weights.map((w) => (w * plan.count) / total);
  const counts = fractions.map(Math.floor);
  for (let left = plan.count - counts.reduce((a, b) => a + b, 0); left > 0; left--) {
    const remainder = fractions.map((v, i) => v - counts[i]);
    counts[remainder.indexOf(Math.max(...remainder))]++;
  }
  return counts;
}
