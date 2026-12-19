import type { DiscoveryReport, Source } from "./agents.mts";
import type { Options } from "./growth.mts";
import { sourceKey } from "./evidence.mts";
import { sourcePageCount } from "./source-budget.mts";

// Search new pages first. A repeat of the same page can finish deferred buyers
// after the server deduplicates against records saved by earlier batches.
export async function runDiscoveryBatches(
  growth: Options,
  limit: number,
  stopped: () => boolean,
  fetchPage: (page: number, remaining: number) => Promise<DiscoveryReport>,
  saveProgress: (report: DiscoveryReport) => Promise<void>,
) {
  const pageCount = sourcePageCount(growth, limit);
  const queue = Array.from({ length: pageCount }, (_, i) => i);
  const sources = new Map<string, Source>();
  const deferred = new Map<number, number>();
  let report: DiscoveryReport = {
    sources: [],
    outcomes: [],
    message: "",
    deferred: 0,
    discovered: 0,
  };
  let saved = 0;
  while (queue.length && saved < growth.target && !stopped()) {
    const page = queue.shift()!;
    const batch = await fetchPage(page, growth.target - saved);
    for (const source of batch.sources) {
      const key = sourceKey(source.url);
      if (key && sources.size < limit && !sources.has(key)) sources.set(key, source);
    }
    const scored = batch.outcomes.filter((row) => row.status === "scored").length;
    saved += scored;
    deferred.set(page, batch.deferred);
    const pending = Array.from(deferred.values()).reduce((sum, n) => sum + n, 0);
    const outcomes = [...report.outcomes, ...batch.outcomes];
    const failed = batch.outcomes.some((row) => row.status === "failed");
    report = {
      sources: Array.from(sources.values()),
      outcomes,
      deferred: pending,
      discovered: outcomes.length + pending,
      message:
        pageCount === 1 && report.outcomes.length === 0
          ? batch.message
          : sources.size +
            " of up to " +
            limit +
            " unique sources reviewed. " +
            saved +
            " of " +
            growth.target +
            " buyers saved." +
            (failed ? " Some research failed. Check the results below." : ""),
    };
    await saveProgress(report);
    if (failed) break;
    if (batch.deferred && scored) queue.push(page);
  }
  return report;
}
