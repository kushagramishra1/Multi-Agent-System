export const qualificationCriteria = [
  { id: "service_fit", label: "Service fit" },
  { id: "requirement_evidence", label: "Evidence of requirement" },
  { id: "buying_signals", label: "Buying signals" },
  { id: "company_suitability", label: "Company suitability" },
  { id: "decision_maker_access", label: "Decision-maker accessibility" },
  { id: "delivery_feasibility", label: "Delivery feasibility" },
  { id: "repeat_business", label: "Repeat-business potential" },
] as const;

export function qualificationScoreFor(ratings: Record<string, number>) {
  const total = qualificationCriteria.reduce((sum, { id }) => sum + (ratings[id] ?? 0), 0);
  return Math.round(total * 100 / (qualificationCriteria.length * 4));
}
