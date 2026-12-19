import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function evaluate(rows) {
  const seen = new Set();
  let tp = 0,
    fp = 0,
    tn = 0,
    fn = 0;
  const checks = ["eligibilityCorrect", "contactCorrect", "sourceCorrect", "duplicate"];
  const totals = Object.fromEntries(checks.map((k) => [k, 0]));
  const hits = { ...totals };
  if (!rows.length) throw Error("No independent labels");
  for (const r of rows) {
    if (
      !r.id ||
      seen.has(r.id) ||
      typeof r.reviewer !== "string" ||
      !r.reviewer.trim() ||
      !r.evidence ||
      typeof r.qualified !== "boolean" ||
      typeof r.predicted !== "boolean" ||
      r.independent !== true
    )
      throw Error("Require unique IDs and independent human judgments");
    seen.add(r.id);
    if (r.predicted) {
      if (r.qualified) tp++;
      else fp++;
    } else if (r.qualified) fn++;
    else tn++;
    for (const key of checks) {
      if (r[key] === null) continue;
      if (typeof r[key] !== "boolean") throw Error("Use a boolean or null for " + key);
      totals[key]++;
      if (r[key]) hits[key]++;
    }
  }
  const divide = (n, d) => (d ? n / d : null);
  return {
    n: rows.length,
    tp,
    fp,
    tn,
    fn,
    precision: divide(tp, tp + fp),
    recall: divide(tp, tp + fn),
    f1: divide(2 * tp, 2 * tp + fp + fn),
    falsePositiveRate: divide(fp, fp + tn),
    checks: Object.fromEntries(
      checks.map((k) => [k, { n: totals[k], rate: divide(hits[k], totals[k]) }]),
    ),
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error("Provide an independently labeled JSON file");
  console.log(JSON.stringify(evaluate(JSON.parse(readFileSync(process.argv[2], "utf8"))), null, 2));
}
