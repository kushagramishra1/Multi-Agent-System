export const stages = [
  "Discovered",
  "Researched",
  "Qualified",
  "Needs review",
  "Outreach drafted",
  "Approved",
  "Contacted",
  "Replied",
  "Interested",
  "Meeting scheduled",
  "Proposal sent",
  "Negotiation",
  "Won",
  "Lost",
  "Disqualified",
  "Unsubscribed",
];
export const feedback = [
  "Relevant",
  "Irrelevant",
  "Incorrect contact",
  "Incorrect requirement",
  "Incorrect eligibility",
  "Duplicate",
  "Good opportunity",
  "Converted",
  "Lost",
];
export const fields = [
  "notes",
  "next action",
  "follow-up date",
  "meeting details",
  "expected value",
  "actual value",
  "currency",
  "outcome reason",
  "feedback",
];
export type Deal = {
  lead_id: string;
  stage: string;
  created_at: string;
  assignee?: string;
  detail: Record<string, string>;
};
export function validateDeal(stage: string, input: unknown) {
  if (!stages.includes(stage) || !input || typeof input !== "object") throw Error("Invalid stage");
  const detail: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!fields.includes(key) || typeof value !== "string" || value.length > 500)
      throw Error("Check deal fields");
    if (!value.trim()) continue;
    if (key.includes("value") && !/^\d{1,12}(\.\d\d?)?$/.test(value)) throw Error("Check amount");
    if (key === "currency" && !/^[A-Z]{3}$/.test(value)) throw Error("Enter currency code");
    if (key === "feedback" && !feedback.includes(value)) throw Error("Check feedback");
    if (
      key === "follow-up date" &&
      (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value)))
    )
      throw Error("Check date");
    detail[key] = value.trim();
  }
  if ((detail["actual value"] || detail["expected value"]) && !detail.currency)
    throw Error("Currency required");
  if (["Won", "Lost"].includes(stage) && !detail["outcome reason"])
    throw Error("Outcome reason required");
  return { stage, detail };
}
