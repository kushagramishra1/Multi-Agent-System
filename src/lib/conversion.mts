type Prospect = {
  id: string;
  service: string;
  intelligence?: { growth?: { sector: string; checkedAt: string }; opportunityType?: string };
};
type Activity = { lead_id: string | null; created_at: string; kind: string };
const windows: [string, string, number][] = [
  ["Sent", "Positive reply", 30],
  ["Sent", "Meeting", 60],
  ["Proposal", "Proposal accepted", 60],
  ["Sent", "Won", 180],
];

// A workspace supplies only its own CRM rows. Freeze every cohort before this lead's assessment.
export function estimate(target: Prospect, leads: Prospect[], events: Activity[]) {
  const g = target.intelligence?.growth;
  if (!g) return [];
  const cutoff = Date.parse(g.checkedAt);
  const cohort = new Map<string, Activity[]>();
  for (const lead of leads) {
    if (
      lead.id === target.id ||
      lead.service !== target.service ||
      lead.intelligence?.growth?.sector !== g.sector ||
      lead.intelligence?.opportunityType !== target.intelligence?.opportunityType
    )
      continue;
    cohort.set(lead.id, []);
  }
  for (const e of events)
    if (e.lead_id && Date.parse(e.created_at) < cutoff) cohort.get(e.lead_id)?.push(e);
  return windows.map(([start, end, days]) => {
    const rows: { at: number; until: number; y: number }[] = [];
    for (const history of cohort.values()) {
      const at = Math.min(
        ...history.filter((e) => e.kind === start).map((e) => Date.parse(e.created_at)),
      );
      const until = at + days * 86400000;
      if (!(until < cutoff)) continue;
      const y = Number(
        history.some(
          (e) =>
            e.kind === end && Date.parse(e.created_at) > at && Date.parse(e.created_at) <= until,
        ),
      );
      rows.push({ at, until, y });
    }
    rows.sort((a, b) => a.at - b.at);
    const n = rows.length;
    const label =
      end + " within " + days + " days of first " + start.toLowerCase() + " (n=" + n + ")";
    if (n < 100) return label + " / insufficient history";
    const hold = rows.slice(Math.floor(n * 0.8));
    const train = rows.filter((r) => r.until < hold[0].at);
    const rate = (set: typeof rows) => set.reduce((v, r) => v + r.y, 0) / set.length;
    const gap = Math.abs(rate(train) - rate(hold));
    if (train.length < 60 || gap > 0.1) return label + " / validation pending";
    const p = rate(rows),
      z = 1.96;
    const center = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
    const radius = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
    const pct = (v: number) => Math.round(100 * v) + "%";
    return (
      label +
      " / " +
      pct(p) +
      " (95% interval " +
      pct(center - radius) +
      " to " +
      pct(center + radius) +
      ", validation gap " +
      pct(gap) +
      ")"
    );
  });
}
