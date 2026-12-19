// Compare calendar dates in UTC. Publication dates and question deadlines aren't bid cutoffs.
const labels =
  /\b(?:(?:extended|amended|revised|new|final)\s+)?(?:(?:proposals?|bids?|tenders?|responses?|submissions?|rfp)(?:\s+submission)?\s+(?:deadline|due(?:\s+date)?|must\s+be\s+(?:received|submitted))|deadline(?:\s+for\s+(?:bids?|proposals?|submissions?|responses?))?|closing\s+date|due\s+by|closes|closing\s+in\s+\d+\s+days\s+left)\b/gi;
const afterLabel =
  /^[\s:·|*–—-]*(?:(?:is|remains|has been|extended|moved|to|until|by|at|on|no later than)\s+)*(?:\d{1,2}:\d\d\s*(?:am|pm)?(?:\s+[a-z]{2,5})?[, ]+\s*)?(?:on\s+)?(?:[a-z]+day,\s*)?(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{1,2}\s+[a-z]+\s+\d{4}|[a-z]+\s+\d{1,2},?\s+\d{4})\b/i;

function calendar(value: string, market: string) {
  const parts = value.split(/[./-]/);
  let year: number, month: number, day: number;
  if (parts.length === 3) {
    if (parts[0].length === 4) [year, month, day] = parts.map(Number);
    else {
      const [first, second, y] = parts.map(Number);
      year = y;
      const dayFirst =
        first > 12 ||
        (second <= 12 &&
          ["India", "United Kingdom", "Australia", "United Arab Emirates"].includes(market));
      [month, day] = dayFirst ? [second, first] : [first, second];
    }
  } else {
    const date = new Date(value + " UTC");
    year = date.getUTCFullYear();
    month = date.getUTCMonth() + 1;
    day = Number(value.match(/\b\d{1,2}\b/)?.[0]);
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    return null;
  return date.toISOString().slice(0, 10);
}

export function submission(text: string, market = "Any market") {
  let best: { date: string; excerpt: string; priority: number } | undefined;
  for (const match of text.matchAll(labels)) {
    const start = match.index;
    if (
      /\b(?:questions?|clarifications?|inquiries|enquiries|registration|q&a)(?:\s+submission)?\s*$/i.test(
        text.slice(Math.max(0, start - 45), start),
      )
    )
      continue;
    const rest = text.slice(start + match[0].length, start + match[0].length + 140);
    const found = rest.match(afterLabel);
    if (!found) continue;
    const date = calendar(found[1], market);
    if (!date) continue;
    const excerpt = match[0] + found[0];
    const priority = /\b(?:extended|amended|revised|moved|new)\b/i.test(excerpt)
      ? 3
      : /\b(?:final|proposals?|bids?|tenders?|responses?|submissions?|rfp)\b/i.test(match[0])
        ? 2
        : 1;
    if (!best || priority > best.priority) best = { date, excerpt, priority };
  }
  return best;
}

export function closingDate(text: string, market?: string) {
  return submission(text, market)?.date ?? null;
}

export function isProcurementDocument(url: string, text: string) {
  return (
    (/\bsubmission instructions\b/i.test(text) || /\.(?:pdf|docx?)(?:[?#]|$)/i.test(url)) &&
    /\b(?:rfps?|rfqs?|tenders?|procurement|request for (?:proposals?|quotations?)|invitation to bid|submission instructions|proposal deadline)\b/i.test(
      text + " " + url.replace(/[_-]/g, " "),
    )
  );
}

export type DeadlineLead = {
  source_title?: string;
  source_snippet?: string;
  source_url?: string;
  country?: string | null;
  intelligence?: {
    deadline?: string;
    market?: string;
    pages?: { title: string; snippet: string }[];
    growth?: { status?: string };
  } | null;
};
export function leadDeadline(lead: DeadlineLead, recorded?: string | null) {
  const info = lead.intelligence;
  const market = info?.market || lead.country || "Any market";
  const page = info?.pages?.[0];
  const text = [lead.source_title, lead.source_snippet, page?.title, page?.snippet].join("\n");
  const date =
    (recorded && closingDate("Deadline " + recorded, market)) ||
    closingDate(text, market) ||
    (info?.deadline && closingDate("Deadline " + info.deadline, market)) ||
    null;
  const expired =
    info?.growth?.status === "EXPIRED" || (!!date && date < new Date().toISOString().slice(0, 10));
  const unverified = !date && isProcurementDocument(lead.source_url ?? "", text);
  return { date, expired, unverified };
}
