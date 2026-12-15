type Lead = {
  id: string;
  company_name: string;
  source_url: string;
  next_action: string | null;
  lead_score: number | null;
  discovered_at: string;
  intelligence?: {
    project?: string;
    signal?: string;
    person?: string;
    deadline?: string;
  };
};
type Entry = {
  created_at: string;
  kind: string;
  lead_id: string | null;
  detail: string;
  amount: number | null;
  due: string | null;
};
export function dailyReport(day: string, leads: Lead[], events: Entry[]) {
  const today = events.filter((e) => e.created_at.startsWith(day));
  const due = events.filter(
    (e) =>
      e.kind === "Follow-up" &&
      e.due &&
      e.due <= day &&
      e.created_at.slice(0, 10) <= day &&
      !events.some(
        (c) =>
          c.lead_id === e.lead_id &&
          ["Completed", "Won", "Lost"].includes(c.kind) &&
          c.created_at > e.created_at &&
          c.created_at.slice(0, 10) <= day,
      ),
  );
  const company = (e: Entry) =>
    leads.find((l) => l.id === e.lead_id)?.company_name || "Workspace";
  const fresh = leads.filter((l) => l.discovered_at.startsWith(day));
  const totals = (kind: string) =>
    today
      .filter((e) => e.kind === kind)
      .reduce((a, e) => a + (e.amount || 0), 0)
      .toFixed(2);
  const lines = [
    "Kryntel · " + day + " UTC",
    "New companies " +
      fresh.length +
      " · Project signals " +
      fresh.filter((l) => l.intelligence?.project).length +
      " · Contact candidates " +
      fresh.filter((l) => l.intelligence?.person).length,
    [
      "Contact verified",
      "Project",
      "Draft",
      "Approved",
      "Sent",
      "Reply",
      "Positive reply",
      "Meeting",
      "Proposal",
      "Won",
      "Lost",
    ]
      .map((k) => k + " " + today.filter((e) => e.kind === k).length)
      .join(" · "),
    "Revenue ₹" + totals("Revenue") + " · Expenses ₹" + totals("Expense"),
    "",
    "Follow-ups due (" + due.length + ")",
    ...due.map((e) => company(e) + " · " + e.due + " · " + e.detail),
    "",
    "New prospects and current scores",
    ...fresh.map(
      (l) =>
        l.company_name +
        " · " +
        (l.lead_score ?? "Unscored") +
        " · " +
        (l.intelligence?.signal || l.source_url),
    ),
    "",
    "Current qualified prospects by score",
    ...leads
      .filter((l) => (l.lead_score ?? 0) >= 60)
      .sort((a, b) => b.lead_score! - a.lead_score!)
      .map(
        (l) =>
          (l.lead_score! >= 80 ? "High" : "Medium") +
          " · " +
          l.company_name +
          " · " +
          (l.intelligence?.signal || l.source_url) +
          " · " +
          l.next_action,
      ),
    "",
    "Activity by source",
    ...today
      .filter((e) => e.kind !== "Agents")
      .map((e) => {
        const url = leads.find((l) => l.id === e.lead_id)?.source_url;
        return (
          (url ? new URL(url).hostname : "General") +
          " · " +
          company(e) +
          " · " +
          e.kind +
          " · " +
          e.detail +
          (e.amount ? " ₹" + e.amount : "") +
          (e.due ? " · " + e.due : "")
        );
      }),
  ];
  return { due, text: lines.join("\n") };
}
