import type { Lead, Draft } from "../components/dashboard";
import type { Entry } from "../components/operations";
import { displayContact, hasRoute } from "./contacts.mts";
import { ready } from "./grounded.mts";
import { closingDate } from "./signals.mts";

function introduction(lead: Lead, procurement: boolean) {
  const company = lead.company_name.trim();
  if (!company || company.length > 160 || /[\r\n@]|https?:|ignore|instructions|system prompt/i.test(company + lead.service))
    return;
  const topic = lead.service;
  return {
    subject: procurement ? `Supplier enquiries about ${topic}` : `${topic} at ${company}`,
    body: [
      `Hello ${company} team,`,
      procurement
        ? `I’m writing from Kryntel.ai about ${topic}. Could you point me to the official supplier guidance and the approved channel for questions about this opportunity?`
        : `Is ${topic} a priority for your team? At Kryntel.ai, we can help scope a small pilot and agree on a measurable result before you commit to a wider rollout.`,
      procurement
        ? "If there is a supplier briefing, where can we find registration details?"
        : "Would you be open to a 15-minute call next week to discuss your goals and whether a pilot would help?",
      "Best regards,\nKryntel.ai",
    ].join("\n\n"),
  };
}

// Activity arrives newest first. Keep the latest contact decision and project deadline.
export function prospectReviews(leads: Lead[], drafts: Draft[], events: Entry[]) {
  const history = new Map<string, Entry[]>();
  for (const event of events) {
    if (!event.lead_id) continue;
    if (!history.has(event.lead_id)) history.set(event.lead_id, []);
    history.get(event.lead_id)!.push(event);
  }
  const saved = new Set(drafts.map(d => d.lead_id));
  // Workspace leads only arrive after sign-in, outside the static prerender.
  const today = leads.length ? new Date().toISOString().slice(0, 10) : "";
  return new Map(leads.map(lead => {
    const rows = history.get(lead.id) ?? [];
    const has = (...kinds: string[]) => rows.some(e => kinds.includes(e.kind));
    const contact = rows.find(e => e.kind.startsWith("Contact "));
    const info = lead.intelligence;
    const route = displayContact(info, contact);
    const growth = info?.growth;
    const deadline = rows.find(e => e.kind === "Project" && e.due)?.due || info?.deadline;
    const date = deadline && closingDate("Deadline " + deadline);
    const procurement = growth?.sector === "government" ||
      /\b(NHS|school district|government|tender|procurement|RFP|invitation to bid)\b|\.gov\b/i.test(
        [lead.company_name, lead.source_title, lead.source_url, info?.opportunityType].join(" ")
      );
    const won = lead.status === "won" || has("Won");
    const lost = lead.status === "lost" || has("Lost");
    const stop = won || lost ? "Opportunity closed"
      : growth?.status === "EXPIRED" || (date && date < today) ? "Deadline passed"
      : growth?.status === "INELIGIBLE" ? "Seller ineligible"
      : info?.contradiction ? "Conflicting evidence"
      : has("Negative reply", "Mailbox hold", "Contact rejected") ? "Outreach on hold"
      : !hasRoute(route) ? "Contact needed" : "";
    const scheduled = lead.status === "meeting_scheduled" || has("Meeting");
    const advanced = ["proposal_submitted", "negotiation"].includes(lead.status) || has("Proposal", "Proposal accepted");
    const positive = has("Positive reply");
    const score = growth?.score ?? lead.lead_score;
    const strong = score != null && score >= 70;
    const weak = score != null && score < 50;
    const meeting = has("Meeting completed") ? "Completed" : scheduled ? "Scheduled"
      : stop ? "—" : positive ? "Promising" : procurement ? "Uncertain"
      : route.verified && strong ? "Possible" : weak ? "Low" : "Uncertain";
    const sale = won ? "Won" : lost ? "Lost" : stop ? "On hold"
      : has("Proposal accepted") ? "Promising"
      : advanced || (strong && ready(lead) && (positive || scheduled)) ? "Promising"
      : strong ? "Possible" : weak ? "Low" : "Uncertain";
    const reason = stop || (procurement ? "Check procurement rules and use the official supplier channel."
      : advanced ? "Proposal or negotiation recorded."
      : positive ? "Positive reply recorded."
      : !route.verified ? "Verify the business contact."
      : strong ? "Strong fit. Confirm buyer interest." : "Confirm the requirement and fit.");
    const initial = ["discovered", "under_research", "qualified", "awaiting_approval"].includes(lead.status);
    const preview = !stop && initial && !saved.has(lead.id) && !scheduled && !advanced &&
      !has("Preview rejected", "Sent", "Positive reply", "Meeting completed")
      ? (!procurement && info?.preview) || introduction(lead, procurement)
      : undefined;
    return [lead.id, { meeting, sale, reason, preview, contact, procurement }] as const;
  }));
}

export type Reviews = ReturnType<typeof prospectReviews>;
