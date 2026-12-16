import { qualificationCriteria,rubrics } from "./qualification.mts";

export const reviewInstructions = [
  "Review only the supplied public evidence. Do not infer budgets, contacts or projects.",
  "Include nextAction and ratings in JSON. Use short English strings.",
  "Rate service_fit only when the snippet supports the selected service. Evaluate evidence for all seven criteria. For directories and general guides do not assume the publisher is a buyer.",
  "Give a practical verification step in nextAction. Never suggest sending without human approval.",
  "ratings is an array of {criterion,rating,excerptId}. Omit unsupported criteria. Use [] if there is no support.",
  "Each rating is an integer from 1 (weak) to 4 (explicit). Set excerptId to the integer id of one supporting excerpt from the excerpts list. Never invent IDs.",
  "Rubric from 1 to 4, use zero by omission when unknown: "+ qualificationCriteria.map(({id},i)=>id+" "+rubrics[i]).join("; "),
  "Allowed criteria: " + qualificationCriteria.map(item => item.id).join(", "),
].join(" ");

function bounded(value: unknown, limit: number): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= limit;
}

export function validateReview(value: unknown, source: string) {
  if (!value || typeof value !== "object" ||
    !("summary" in value) || !bounded(value.summary, 2000) ||
    !("hypothesis" in value) || !bounded(value.hypothesis, 1000) ||
    !("nextAction" in value) || !bounded(value.nextAction, 500) ||
    !("ratings" in value) || !Array.isArray(value.ratings) ||
    value.ratings.length > qualificationCriteria.length) return null;
  const ratings: Record<string, number> = {};
  const evidence: Record<string, string> = {};
  for (const row of value.ratings) {
    if (!qualificationCriteria.some(c => c.id === row?.criterion) || row.criterion in ratings ||
      !Number.isInteger(row.rating) || row.rating < 1 || row.rating > 4 ||
      !bounded(row.evidence, 500) || row.evidence.trim().length < 8 || !source.includes(row.evidence)) return null;
    ratings[row.criterion] = row.rating;
    evidence[row.criterion] = row.evidence;
  }
  return { summary: value.summary, hypothesis: value.hypothesis, nextAction: value.nextAction, ratings, evidence };
}
