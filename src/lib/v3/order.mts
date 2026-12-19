import type { SearchInput } from "../providers.mts";
export const models = ["Gemini", "Groq", "Ollama"] as const;
export type AI = (typeof models)[number];
export type Task =
  | "campaign"
  | "eligibility"
  | "reasoning"
  | "outreach"
  | "requirements"
  | "company"
  | "signals"
  | "website"
  | "industry"
  | "role"
  | "extraction"
  | "reply"
  | "followup"
  | "probe";
export function order(task: Task): AI[] {
  return ["campaign", "eligibility", "reasoning", "outreach", "requirements"].includes(task)
    ? ["Gemini", "Groq", "Ollama"]
    : ["Groq", "Ollama", "Gemini"];
}
export function searchOrder(q: SearchInput) {
  return q.purpose === "contact" ||
    q.discovery?.sector === "private" ||
    (!q.discovery && /expansion|similar companies|buying intent|announcements/i.test(q.query))
    ? ["Exa", "Tavily"]
    : ["Tavily", "Exa"];
}
