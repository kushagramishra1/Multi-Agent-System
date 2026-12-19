import { businessEmail } from "../contacts.mts";
import type { Verification } from "./verification.mts";
const categories: [string, RegExp][] = [
  [
    "UNSUBSCRIBE",
    /\bunsubscribe|remove me|do not (email|contact)|stop (emailing|contacting)|opt[- ]out|take me off/i,
  ],
  ["COMPLAINT", /\bspam|reported you|complaint/i],
  ["BOUNCE", /undeliverable|delivery (failed|status notification)|permanent failure|address not found/i],
  ["OUT_OF_OFFICE", /out of (the )?office|automatic reply|on leave/i],
  ["WRONG_PERSON", /wrong (person|department)|no longer work/i],
  ["NOT_INTERESTED", /not interested|no thanks|not a fit|no thank you/i],
  ["FOLLOW_UP_LATER", /later|next quarter|reach out again/i],
  ["PRICING_REQUEST", /\b(price|pricing|discount|quote|cost|contract|legal|terms)\b/i],
  ["OBJECTION", /too expensive|already have|concern/i],
  ["MEETING_REQUEST", /\b(meet|meeting|calendar|schedule a call|book a call)\b/i],
  ["REQUEST_FOR_INFORMATION", /more (information|details)|send (details|a proposal)/i],
  ["INTERESTED", /\binterested|sounds good|yes please/i],
];
export function classifyReply(text: string) {
  const category = categories.find(([, pattern]) => pattern.test(text))?.[0] ?? "UNKNOWN";
  return {
    category,
    confidence: category === "UNKNOWN" ? "low" : "rule match",
    suppress: ["UNSUBSCRIBE", "BOUNCE", "COMPLAINT"].includes(category),
    response:
      category === "MEETING_REQUEST"
        ? "Thank you for your interest. Which time and time zone would work for a short call?"
        : ["INTERESTED", "REQUEST_FOR_INFORMATION"].includes(category)
          ? "Thank you for getting back to us. Which part of the project would you like us to outline first?"
          : "",
    action:
      category === "OUT_OF_OFFICE"
        ? "Review the return date before rescheduling."
        : "Pause the sequence for human review.",
  };
}
export function businessHours(time: number, zone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    hour: "2-digit",
    weekday: "short",
  }).formatToParts(time);
  const hour = Number(parts.find((p) => p.type === "hour")?.value);
  return (
    hour >= 9 &&
    hour < 17 &&
    !parts.some((p) => p.type === "weekday" && ["Sun", "Sat"].includes(p.value))
  );
}
export type Envelope = {
  live: boolean;
  subject: string;
  body: string;
  to: string;
  sender: string;
  zone: string;
  due: string;
  step: number;
  draft: string;
  job: string;
};
export function blockers(m: Envelope, v: Verification | undefined, synced: number, now = Date.now()) {
  return [
    (!v ||
      v.status !== "VERIFIED" ||
      v.inferred ||
      v.provider !== "Reoon" ||
      v.email !== m.to.toLowerCase() ||
      !(Date.parse(v.expires) > now)) &&
      "Verify the published recipient again",
    (!businessEmail(m.to) ||
      !m.subject.trim() ||
      m.subject.length > 250 ||
      /[\r\n]/.test(m.subject + m.sender + m.to) ||
      !m.body.trim() ||
      m.body.length > 5000 ||
      !/unsubscribe|opt out/i.test(m.body)) &&
      "Check the address, headers and opt-out text",
    !(synced <= now && synced >= now - 300000) && "Sync the inbox again",
    !(Date.parse(m.due) <= now) && "Scheduled time has not arrived",
    !businessHours(now, m.zone) && "Outside recipient business hours",
  ].filter(Boolean);
}
export function mime(m: Envelope) {
  if (!businessEmail(m.to) || !/^[\w.+-]+@[\w.-]+$/.test(m.sender) || /[\r\n]/.test(m.subject + m.to))
    throw Error("Invalid header");
  const subject = Array.from(m.subject)
    .reduce<string[]>((parts, ch, i) => {
      if (i % 14 === 0) parts.push("");
      parts[parts.length - 1] += ch;
      return parts;
    }, [])
    .map((s) => "=?UTF-8?B?" + Buffer.from(s).toString("base64") + "?=")
    .join("\r\n ");
  const raw = [
    "From: " + m.sender,
    "To: " + m.to,
    "Subject: " + subject,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(m.body)
      .toString("base64")
      .match(/.{1,76}/g)
      ?.join("\r\n"),
  ].join("\r\n");
  return Buffer.from(raw).toString("base64url");
}
export async function dispatch(
  m: Envelope,
  live: boolean,
  claim: () => Promise<boolean>,
  send: (raw: string) => Promise<{ id: string; threadId: string }>,
) {
  const raw = mime(m);
  if (!live) return { state: "dry-run" };
  if (!(await claim())) return { state: "blocked" };
  try {
    const reply = await send(raw);
    if (!reply.id || !reply.threadId) throw Error();
    return { state: "accepted", provider_id: reply.id, thread_id: reply.threadId };
  } catch {
    return { state: "uncertain" };
  }
}

export function sameEnvelope(saved: Envelope, current: Envelope, live: boolean) {
  return (
    saved.live === live &&
    current.live === live &&
    Object.keys(saved).length === Object.keys(current).length &&
    Object.entries(saved).every(([k, v]) => v === current[k as keyof Envelope])
  );
}
