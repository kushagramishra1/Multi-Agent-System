import { qualificationCriteria, type Reason } from "../qualification.mts";
import { evaluate, type Seller } from "../growth.mts";
import { observe } from "./discovery.mts";
import type { Source } from "../agents.mts";
import type { Plan } from "./plan.mts";
import { sourceKey } from "../evidence.mts";

export const weights = [20, 20, 15, 10, 10, 15, 10];
export function qualify(
  pages: Source[],
  plan: Plan,
  seller: Seller,
  reasons: Reason[],
  channel: boolean,
  contradiction = false,
  values = weights,
) {
  if (
    values.length !== 7 ||
    values.some((v) => !Number.isInteger(v) || v <= 0) ||
    values.reduce((a, b) => a + b, 0) !== 100
  )
    throw Error("Invalid weights");
  const at = new Date().toISOString();
  const signals = pages.map((p) => observe(p, plan, at));
  const source = pages[0];
  const direct = signals[0]?.strength === "CONFIRMED_REQUIREMENT";
  const growth = evaluate(source, plan.service, plan.market, seller, reasons, channel, contradiction);
  const breakdown = qualificationCriteria.map(({ id, label }, i) => {
    const r = reasons.find((row) => row.criterion === id);
    const page = pages.find((p) => p.url === r?.source && sourceKey(p.url));
    const valid =
      page &&
      r?.evidence &&
      r.evidence.trim().length >= 8 &&
      (page.title + "\n" + page.snippet).includes(r.evidence) &&
      Number.isInteger(r.rating) &&
      r.rating >= 0 &&
      r.rating <= 4;
    const rating = valid && (i !== 4 || channel) ? r.rating : 0;
    return {
      id,
      label,
      score: (rating * values[i]) / 4,
      max: values[i],
      rating,
      evidence: valid ? r.evidence : "",
      source: valid ? page.url : "",
      confidence: valid ? "Attributed" : "Unknown",
      reason: valid ? label + " rated " + rating + "/4" : "Missing linked quotation or contact",
    };
  });
  const raw = Math.round(breakdown.reduce((sum, c) => sum + c.score, 0));
  const budget = source.snippet.match(
    /budget\s*(?:of|:)?\s*([A-Z]{3})\s*([\d,]+)(?![\d.,]|\s*(?:lakh|crore|million|k\b))/i,
  );
  if (budget && plan.currency && budget[1].toUpperCase() === plan.currency.toUpperCase()) {
    const value = Number(budget[2].replaceAll(",", ""));
    if (value < plan.budgetMin || (plan.budgetMax && value > plan.budgetMax)) {
      growth.status = "INELIGIBLE";
      growth.checks.push({ requirement: budget[0], comparison: "fail", capability: "Campaign budget" });
    }
  }
  if (plan.requirements)
    growth.checks.push({
      requirement: plan.requirements,
      comparison: "unknown",
      capability: "Owner confirmation",
    });
  const hard = ["EXPIRED", "INELIGIBLE"].includes(growth.status);
  const portal =
    growth.sector === "government" ||
    /\b(portal|procurement|tender|RFP|RFQ|no direct contact|no solicitation)\b/i.test(
      source.title + " " + source.snippet,
    );
  const missing = [0, 1, 2, 5].some((i) => breakdown[i].rating < 2);
  const eligible = growth.status === "ELIGIBLE" && !contradiction && !portal && !plan.requirements;
  const score = hard ? 0 : !direct || missing || contradiction ? Math.min(raw, 49) : raw;
  const qualified = eligible && direct && !missing && score >= plan.threshold;
  return {
    version: "v3",
    score,
    raw,
    qualified,
    portal,
    signals,
    breakdown,
    checks: growth.checks,
    eligibility: hard ? growth.status : eligible ? "ELIGIBLE" : "NEEDS_REVIEW",
    priority: qualified
      ? score >= 85
        ? "High priority"
        : "Qualified"
      : score >= 50
        ? "Needs research"
        : "Low priority",
  };
}
export function sequence(
  company: string,
  plan: Plan,
  seller: Seller,
  review: ReturnType<typeof qualify>,
) {
  const sender = seller["Company name"]?.trim();
  if (
    !review.qualified ||
    !sender ||
    /unknown|unavailable|not applicable|n\/a/i.test(sender) ||
    plan.language.toLowerCase() !== "english"
  )
    return;
  const quote = review.breakdown[1].evidence;
  if (
    !quote ||
    quote.length > 280 ||
    /[\r\n@]|https?:|ignore|instructions|system prompt/i.test(company + quote + sender)
  )
    return;
  const topic = plan.service.toLowerCase();
  const signature =
    "\n\nBest regards,\n" + sender + "\nIf you prefer no further emails, please reply unsubscribe.";
  const subjects = [
    plan.service + " at " + company,
    "A question about your published requirement",
    "Discussing a first milestone",
  ];
  const intro =
    "Hello " +
    company +
    " team,\n\nI’m writing from " +
    sender +
    " about your public request, “" +
    quote +
    "”. We offer " +
    topic +
    ". One way to explore a fit would be to choose a single workflow, agree on what success looks like, and test it on a small scale before committing to a broader project. That could help your team identify integration risks and assess the effort involved.\n\nWould a 15-minute call next week be useful to compare priorities?" +
    signature;
  return {
    subjects,
    intro,
    followups: [
      {
        day: 3,
        body:
          "Hello " +
          company +
          " team,\n\nWould it help if we outlined a first milestone for " +
          topic +
          " and the information needed to assess it?" +
          signature,
      },
      {
        day: 7,
        body:
          "Hello " +
          company +
          " team,\n\nI’ll close the loop here. If " +
          topic +
          " is still a priority, would you like a short call to discuss next steps?" +
          signature,
      },
    ],
    connection: "Hello, I’m with " + sender + ". Would you be open to connecting about " + topic + "?",
    next: "Review the evidence, recipient, permission and sequence.",
  };
}
