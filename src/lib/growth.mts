import { assess, normalize } from "./signals.mts";
import type { Source } from "./agents.mts";
import type { Reason } from "./qualification.mts";

export type Sector = "private" | "government";
export type Options = { sector: Sector | "both"; share: number | null; target: number; strict: boolean };
export type Seller = Record<string, string>;
export const fields = [
  "Company name",
  "Company type",
  "Country",
  "Locations",
  "Services",
  "Technology",
  "Team size",
  "Years",
  "Portfolio",
  "Completed projects",
  "Minimum budget INR",
  "Maximum budget INR",
  "Turnover INR",
  "GST",
  "MSME",
  "GeM",
  "Vendor registrations",
  "Certifications",
  "EMD INR",
  "International delivery",
  "Preferred industries",
  "Delivery capacity",
  "Excluded industries",
  "Customer types",
];
export function options(value: Partial<Options> = {}): Options {
  return {
    sector: value.sector === "private" || value.sector === "government" ? value.sector : "both",
    share: value.share === null ? null : Number.isInteger(value.share) ? Math.min(90, Math.max(10, value.share!)) : 70,
    target: [5, 10, 20].includes(value.target!) ? value.target! : 5,
    strict: value.strict === true,
  };
}
export function plan(o: Options, total: number): [Options["sector"], number][] {
  if (o.sector !== "both" || o.share === null) return [[o.sector, total]];
  const n = Math.max(1, Math.min(total - 1, Math.round((total * o.share) / 100)));
  return [
    ["private", n],
    ["government", total - n],
  ];
}
export function sectorOf(s: Source): Sector {
  return /(?:^|\.)(gov(?:\.[a-z]{2})?|nic\.in|mil|govt\.nz)$/i.test(new URL(s.url).hostname) ||
    /\b(government of|public sector|municipal|city of|public university|ministry of|district council|state department|NHS|public authority|public hospital)\b/i.test(
      s.title + " " + s.snippet,
    )
    ? "government"
    : "private";
}
export function matchesSector(source: Source, sector: Options["sector"]) {
  return sector === "both" || sectorOf(source) === sector;
}

export function sectorQuery(topic: string, sector: Options["sector"], batch = 0) {
  if (sector === "both") {
    const terms = [
      '("seeking a vendor" OR "request for proposal" OR "looking for a partner")',
      "invitation to submit proposals",
      "seeking an implementation partner",
      "request for quotation",
      "looking for a service provider",
      "supplier registration opportunities",
      "seeking proposals from qualified vendors",
      "outsourcing requirements",
      "expression of interest",
      "accepting bids for services",
    ];
    return (terms[batch % terms.length] + " " + topic).slice(0, 400);
  }
  const intent =
    sector === "government"
      ? '(government OR municipality OR "public university") (tender OR "invites bids" OR RFP)'
      : '("seeking a vendor" OR "looking for" OR "outsource" OR "vendor onboarding" OR "implementation partner" OR "private RFP" OR "expanding" OR "hiring") (company OR startup) -site:gov.in -site:gov -tender';
  if (batch > 0) {
    const alternatives =
      sector === "government"
        ? [
            "public university supplier invitation",
            "public sector tender documents",
            "municipal procurement bid notice",
            "government vendor empanelment",
            "public institution RFP",
            "ministry request for proposal",
            "government hospital request for quotation",
            "public agency open vendor applications",
            "public utility technology procurement",
          ]
        : [
            "startup seeking external development partner",
            "company vendor onboarding redesign implementation",
            "private company request for proposals",
            "business expansion digital transformation seeking consultants",
            "outsourcing requirements service provider wanted",
            "startup hiring contract agency partner",
            "company seeking AI automation implementation provider",
            "commercial website redesign vendor proposals",
            "enterprise supplier onboarding software outsourcing",
          ];
    const focus = alternatives[(batch - 1) % alternatives.length];
    return (
      focus +
      " " +
      topic +
      (sector === "private" ? " -tender -site:gov.in -site:gov" : "")
    ).slice(0, 400);
  }
  return intent + " " + topic.slice(0, 399 - intent.length);
}
const weights: Readonly<Record<string, number>> = {
  service_fit: 15,
  requirement_evidence: 15,
  buying_signals: 15,
  seller_eligibility: 15,
  budget: 10,
  decision_maker_access: 10,
  delivery_feasibility: 8,
  urgency: 5,
  company_suitability: 4,
  repeat_business: 3,
};

export function evaluate(
  s: Source,
  service: string,
  market: string,
  p: Seller,
  reasons: Reason[],
  channel: boolean,
  contradiction = false,
  strict = false,
) {
  const sector = sectorOf(s),
    a = assess(s, service, market),
    text = s.title + " " + s.snippet;
  const value = (key: string) =>
    typeof p[key] === "string" &&
    !/^(?:unknown|unavailable|not applicable|n\/a)$/i.test(p[key].trim())
      ? p[key].trim()
      : "";
  const checks: {
    requirement: string;
    comparison: "pass" | "fail" | "unknown";
    capability: string;
  }[] = [];
  function check(requirement: string, field: string, result?: boolean) {
    checks.push({
      requirement,
      capability: field,
      comparison: result === undefined ? "unknown" : result ? "pass" : "fail",
    });
  }
  const services = value("Services")
    .split(/[,;\n]/)
    .map(normalize);
  check(service, "Services", value("Services") ? services.includes(normalize(service)) : undefined);
  const yes = (field: string) =>
    /^yes$/i.test(value(field)) ? true : /^no$/i.test(value(field)) ? false : undefined;
  check("Available for delivery", "Delivery capacity", yes("Delivery capacity"));
  if (market !== "Any market" && normalize(market) !== normalize(value("Country")))
    check("Cross-border delivery", "International delivery", yes("International delivery"));
  if (
    value("Excluded industries")
      .split(",")
      .some((i) => i.trim() && text.toLowerCase().includes(i.trim().toLowerCase()))
  )
    check("Excluded industry", "Excluded industries", false);
  const number = (key: string) =>
    /^\d+(\.\d+)?$/.test(value(key)) ? Number(value(key)) : undefined;
  const clauses = (s.title + ";" + s.snippet)
    .replace(/no (?:additional )?(?:eligibility|vendor) restrictions/gi, "")
    .split(/[;\n]|[.!?]\s+/);
  for (const clause of clauses) {
    if (
      /\b(exempt|waiv|except|unless|or\b)/i.test(clause) &&
      /registration|experience|turnover|EMD|exempt|waiv/i.test(clause)
    ) {
      check(clause, "Check alternatives and exemptions");
      continue;
    }
    if (
      !/\b(must|mandatory|required|minimum|at least|only|eligib\w*|shall|certifi\w+|EMD|turnover|deposit|exempt\w*|restriction\w*|within \d+|GST|MSME|GeM|registered|ISO|prior experience|prequalif\w*)\b/i.test(
        clause,
      )
    )
      continue;
    let residual = clause
      .replace(
        /\b(?:minimum |at least )?(\d+)\s*(?:years?(?: of)? experience|similar projects)\b/gi,
        (term, n) => {
          const key = /years/i.test(term) ? "Years" : "Completed projects";
          const actual = number(key);
          check(
            term,
            key,
            actual === undefined || (key === "Completed projects" && actual >= +n)
              ? undefined
              : actual >= +n,
          );
          return "";
        },
      )
      .replace(
        /\b(EMD|(?:annual )?turnover)\s*(?:of|:)?\s*(?:INR|Rs\.?)\s*([\d,]+)(?![\d,.]|\s*(?:lakh|crore|million|k\b))/gi,
        (term, k, n) => {
          const key = /emd/i.test(k) ? "EMD INR" : "Turnover INR",
            actual = number(key);
          check(
            term,
            key,
            actual === undefined ? undefined : actual >= Number(n.replaceAll(",", "")),
          );
          return "";
        },
      )
      .replace(/\b(GST|MSME|GeM) registration\b/gi, (term, k) => {
        const key = fields.find((f) => f.toLowerCase() === k.toLowerCase())!;
        check(term, key, yes(key));
        return "";
      });
    residual = residual.replace(/\b(mandatory|minimum|required|and|is|of|at least)\b/gi, "").trim();
    if (residual || /exempt|waiv|except|\bor\b/i.test(clause))
      check(clause, "Review published conditions");
  }
  const official = /(?:^|\.)(gov(?:\.[a-z]{2})?|nic\.in)$/i.test(new URL(s.url).hostname);
  const openNotice =
    official &&
    a.deadline &&
    /no (?:additional )?(?:eligibility|vendor) restrictions/i.test(text) &&
    /submit (?:via|through) (?:the )?portal/i.test(text);
  if (
    !openNotice &&
    (sector === "government" ||
      /\b(tender|rfp|request for proposal|procurement|portal only|no direct contact|no solicitation)\b/i.test(
        text,
      ))
  ) {
    check("Verify original terms, exemptions and submission channel", "Formal procurement");
  }
  if (s.pageAge && !a.deadline && Date.parse(s.pageAge) < Date.now() - 90 * 86400000)
    check("Older than 90 days", "Confirm still open");
  if (
    contradiction ||
    a.rank < 3 ||
    a.reject ||
    !/\b(seek\w*|looking for|outsourc\w*|invites?|request\w*|need\w*|requires?)\b/i.test(text)
  )
    check("Confirm current direct demand", "Buyer evidence");
  if (strict && !a.deadline) check("Published deadline needed", "Deadline");
  const status = a.expired
    ? "EXPIRED"
    : checks.some((c) => c.comparison === "fail")
      ? "INELIGIBLE"
      : checks.some((c) => c.comparison === "unknown")
        ? "NEEDS_VERIFICATION"
        : "ELIGIBLE";
  const budget = text.match(
    /\bbudget\s*(?:of|:)?\s*INR\s*([\d,]+)(?![\d,.]|\s*(?:lakh|crore|million|k\b))/i,
  );
  const min = number("Minimum budget INR"),
    max = number("Maximum budget INR");
  const amount = Number(budget?.[1].replaceAll(",", ""));

  const extra: Record<string, number | null> = {
    seller_eligibility: status === "ELIGIBLE" ? 4 : status === "NEEDS_VERIFICATION" ? null : 0,
    budget:
      budget && min !== undefined && max !== undefined
        ? Number(amount >= min && amount <= max) * 4
        : null,
    urgency: a.deadline
      ? a.expired
        ? 0
        : Date.parse(a.deadline) - Date.now() < 30 * 86400000
          ? 4
          : 2
      : null,
  };
  const breakdown = Object.entries(weights).map(([criterion, weight]) => {
    const r = reasons.find((row) => row.criterion === criterion);
    const rating =
      criterion === "decision_maker_access" && !channel
        ? null
        : r?.evidence
          ? r.rating
          : (extra[criterion] ?? null);
    return {
      criterion,
      weight,
      rating,
      evidence:
        r?.evidence ||
        (
          { budget: budget?.[0], urgency: a.deadline, seller_eligibility: status } as Record<
            string,
            string | undefined
          >
        )[criterion],
      source: r?.source || s.url,
    };
  });
  const score = Math.round(breakdown.reduce((sum, r) => sum + (r.weight * (r.rating ?? 0)) / 4, 0));
  const coverage = breakdown.reduce((sum, r) => sum + (r.rating === null ? 0 : r.weight), 0);
  const classification =
    score >= 85
      ? "Hot"
      : score >= 70
        ? "Qualified"
        : score >= 55
          ? "Further research"
          : score >= 40
            ? "Watchlist"
            : "Poor fit";
  return {
    version: "v3",
    sector,
    status,
    checks,
    score,
    classification,
    coverage,
    breakdown,
    source: s.url,
    checkedAt: new Date().toISOString(),
    potential:
      status !== "ELIGIBLE"
        ? "On hold"
        : !channel
          ? "Contact needed"
          : score >= 70
            ? "Promising"
            : "Uncertain",
  };
}
