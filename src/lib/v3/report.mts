import type { Job } from "./runtime";
import type { Lead, Draft } from "../../components/dashboard";
import type { Entry } from "../../components/operations";
export function cell(value: unknown) {
  const text = String(value ?? "").replace(/[\r\n\t]/g, " ");
  return '"' + (/^\s*[=+\-@＝＋－＠]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
}
export function exportRows(rows: Job[]) {
  return [
    [
      "Company",
      "Source",
      "Score",
      "Eligibility",
      "Signal",
      "Email",
      "Verification",
      "Next action",
      "Introduction",
    ],
    ...rows.map(({ result: r }) => [
      r.company,
      r.source,
      r.review?.score,
      r.review?.eligibility,
      r.review?.signals[0]?.strength,
      r.verification?.email,
      r.verification?.status,
      r.draft?.next,
      r.draft?.intro,
    ]),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
}
export function report(rows: Job[], leads: Lead[], events: Entry[], drafts: Draft[]) {
  const results = rows.map((r) => r.result).filter((r) => r.leadId);
  const ids = new Set(results.map((r) => r.leadId));
  const history = events.filter((e) => e.lead_id && ids.has(e.lead_id));
  const selected = leads.filter((l) => ids.has(l.id));
  const contacts = new Set(results.flatMap((r) => r.contacts?.map((c) => c.email) ?? []));
  const approved = new Set(
    drafts
      .filter((d) => ids.has(d.lead_id) && d.status === "approved" && !d.superseded)
      .map((d) => d.lead_id),
  );
  const sent = new Set(history.filter((e) => e.kind === "Sent").map((e) => e.lead_id));
  const after = (...kinds: string[]) =>
    new Set(history.filter((e) => sent.has(e.lead_id) && kinds.includes(e.kind)).map((e) => e.lead_id))
      .size;
  const rate = (n: number, total: number) =>
    total ? n + " / " + total + " (" + Math.round((100 * n) / total) + "%)" : "Unavailable";
  const verified = new Set(
    results.filter((r) => r.verification?.status === "VERIFIED").map((r) => r.verification?.email),
  );
  const ready = results.filter((r) => r.review?.qualified);
  const groups = new Map<string, { total: number; qualified: number }>();
  for (const lead of selected) {
    const match = ready.some((r) => r.leadId === lead.id);
    for (const key of [
      lead.service,
      lead.country,
      lead.intelligence?.industry,
      lead.source_url.split("/")[2],
    ]) {
      if (!key) continue;
      const current = groups.get(key) ?? { total: 0, qualified: 0 };
      groups.set(key, { total: current.total + 1, qualified: current.qualified + Number(match) });
    }
  }
  return {
    companies: new Set(selected.map((l) => l.company_name.toLowerCase().trim())).size,
    opportunities: ids.size,
    contacts: contacts.size,
    qualified: ready.length,
    rates: {
      "Contact found per opportunity": rate(results.filter((r) => r.contacts?.length).length, ids.size),
      "Verified per unique email": rate(verified.size, contacts.size),
      "Approved per opportunity": rate(approved.size, ids.size),
      "Reply per recorded send": rate(after("Reply", "Positive reply", "Negative reply"), sent.size),
      "Positive per recorded send": rate(after("Positive reply"), sent.size),
      "Meeting per recorded send": rate(after("Meeting", "Meeting completed"), sent.size),
      "Proposal per recorded send": rate(after("Proposal"), sent.size),
      "Won per recorded send": rate(after("Won"), sent.size),
    },
    groups: [...groups].map(([key, v]) => [key, rate(v.qualified, v.total)]),
    revenue: history
      .filter((e) => e.kind === "Revenue" && e.amount != null)
      .reduce<number | null>((a, e) => (a ?? 0) + e.amount!, null),
  };
}
