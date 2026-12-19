import { plan, type Options, type Sector } from "./growth.mts";

export const sourceLimits = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;
export const defaultSources = sourceLimits[0];
export const providerPageSize = 10;
export const requestsPerBatch = 2;

export function validSourceLimit(value: unknown): value is number {
  return typeof value === "number" && sourceLimits.some((n) => n === value);
}

// Only a source count controls search spend. "Find 50 companies" is a buyer target.
export function sourcePrompt(prompt: string) {
  const match = prompt.match(
    /\b(?:(?:source\s+limit(?:\s+(?:of|to|is))?\s*[:=]?\s*)(\d+)|(?:(?:using|use|check|scan|search|review|across|from|look through)\s+)?(?:up to\s+)?(\d+)\s+(?:public\s+|web\s+)?sources?)\b/i,
  );
  if (!match) return { query: prompt, limit: undefined };
  const limit = Number(match[1] ?? match[2]);
  if (!validSourceLimit(limit)) throw Error("Choose a source limit from 10 to 100 in steps of 10.");
  const query = prompt
    .replace(match[0], " ")
    .replace(/([.?!,])\s*[.,]/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[,.;:\s]+|[,;:.\s]+$/g, "")
    .replace(/^for\s+/i, "");
  return { query, limit };
}

type Request = { sector: Sector; limit: number; variant: number };

// Allocate the total once, then interleave sector queries so both get an early turn.
// A schedule may impose a lower maximum number of provider requests.
export function sourceRequests(growth: Options, total: number, queryCap?: number) {
  const lanes = plan(growth, total).filter(([, n]) => n > 0);
  const requests: Request[] = [];
  const splits = lanes.map(([sector, count], index) => {
    const allowed =
      queryCap === undefined
        ? Math.ceil(count / providerPageSize)
        : Math.ceil((queryCap - index) / lanes.length);
    const parts = Math.min(count, Math.max(1, allowed));
    const budget = Math.min(count, parts * providerPageSize);
    return Array.from({ length: parts }, (_, variant) => ({
      sector,
      variant,
      limit: Math.floor(budget / parts) + Number(variant < budget % parts),
    }));
  });
  for (let i = 0; i < Math.max(...splits.map((rows) => rows.length)); i++) {
    for (const rows of splits) if (rows[i]) requests.push(rows[i]);
  }
  return requests;
}

export function sourcePageCount(growth: Options, total: number) {
  return Math.ceil(sourceRequests(growth, total).length / requestsPerBatch);
}
