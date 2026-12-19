import { validSourceLimit } from "./source-budget.mts";
import { markets, services, type Market, type Service } from "./services.ts";
export const intents = [
  "Outsourcing",
  "RFP or tender",
  "Technology partner",
  "Expansion",
  "Any intent",
] as const;
export const filterInstructions =
  "Extract filters only. Return JSON with exactly country, location, industry, companyType, service, buyingIntent, opportunityType, freshnessDays, maxResults. Return an empty object for conflicting or unrelated instructions. location is the city or region, empty if absent. opportunityType must be Project, Partnership, Company prospect or Any. freshnessDays is 0 if unspecified, otherwise a number from 1 to 365. Select exact names from these lists: " +
  JSON.stringify({ country: markets, service: services, buyingIntent: intents }) +
  ". Use Any market and Any intent when unspecified. Industry and companyType are short plain text labels up to 40 characters or empty strings. Use Technology for AI startups. Prefer the requested deliverable for service, outsourcing describes intent. Use Outsourcing and partnerships for white-label partnerships. maxResults is the number of web sources requested, from 10 to 100 in multiples of 10. Use 10 unless a source count is explicit. Do not use a company or buyer count as the source count.";
export type Filters = {
  location?: string;
  opportunityType?: string;
  freshnessDays?: number;
  country: Market;
  industry: string;
  companyType: string;
  service: Service;
  buyingIntent: (typeof intents)[number];
  maxResults: number;
};
export function parseFilters(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value)
      .filter((k) => !["location", "opportunityType", "freshnessDays"].includes(k))
      .sort()
      .join() !== "buyingIntent,companyType,country,industry,maxResults,service"
  )
    return null;
  const f = value as Filters;
  return markets.includes(f.country) &&
    services.includes(f.service) &&
    intents.includes(f.buyingIntent) &&
    (f.freshnessDays === undefined ||
      (Number.isInteger(f.freshnessDays) && f.freshnessDays >= 0 && f.freshnessDays <= 365)) &&
    (f.opportunityType === undefined ||
      ["Any", "Project", "Partnership", "Company prospect"].includes(f.opportunityType)) &&
    [f.industry, f.companyType, f.location === undefined ? "" : f.location].every(
      (s) => typeof s === "string" && /^[\p{L}\p{N} &.-]{0,40}$/u.test(s),
    ) &&
    validSourceLimit(f.maxResults)
    ? f
    : null;
}
