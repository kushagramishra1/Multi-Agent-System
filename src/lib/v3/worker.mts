import { flags } from "./config.mts";
export function workerKinds(env: Record<string, string | undefined>) {
  const f = flags(env);
  if (!f.enabled || env.ENABLE_V3_WORKER !== "true" || env.VERCEL_ENV === "preview") return [];
  const kinds: string[] = [];
  if (f.CAMPAIGN_PLANNER && f.AUTOMATED_DISCOVERY) kinds.push("queue");
  if (f.CONTACT_ENRICHMENT && f.EMAIL_VERIFICATION) kinds.push("verify");
  if (f.INBOX_SYNC) {
    kinds.push("sync");
    if (
      f.live &&
      f.FOLLOWUPS &&
      f.EMAIL_VERIFICATION &&
      f.V3_QUALIFICATION &&
      f.V3_OUTREACH &&
      env.V3_BACKGROUND_FOLLOWUPS === "true"
    )
      kinds.push("followup");
  }
  return kinds;
}
export function authorizedTick(env: Record<string, string | undefined>, authorization: string | null) {
  const key = env.V3_WORKER_SECRET;
  return !!key && /^[A-Za-z0-9_-]{43,128}$/.test(key) && authorization === "Bearer " + key;
}
