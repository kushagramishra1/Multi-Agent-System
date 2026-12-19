import { useState } from "react";
import type { Draft } from "./dashboard";
import type { Job } from "@/lib/v3/runtime";
import type { Envelope } from "@/lib/v3/mail.mts";
import { getSupabaseClient } from "@/lib/supabase";
export type Delivery = {
  job_id: string;
  lead_id: string;
  state: string;
  step: number;
  content: Envelope;
};
type Props = {
  job: Job;
  workspace: string;
  draft: Draft;
  live: boolean;
  follow: boolean;
  outbox: Delivery[];
  reload: () => void;
};
export function Dispatch({ job, workspace, draft, live, follow, outbox, reload }: Props) {
  const [status, setStatus] = useState("");
  const [sender, setSender] = useState("");
  const [zone, setZone] = useState("");
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const previous = outbox.find(
    (o) => o.step === step && (o.state !== "approved" || o.content.live === live),
  );
  const to = job.result.verification?.email;
  const body = step ? job.result.draft?.followups[step - 1]?.body : draft.body;
  async function run(action: string) {
    if (!to || !body) return;
    const envelope: Envelope = previous?.content ?? {
      live,
      step,
      due: new Date().toISOString(),
      zone,
      sender,
      to,
      subject: draft.subject,
      body,
      job: job.id,
      draft: draft.id,
    };
    if (
      action !== "status" &&
      !confirm(
        (action === "approveEnvelope"
          ? live
            ? "Approve this exact step for LIVE delivery?"
            : "Approve this dry-run step?"
          : live
            ? "Send this exact email now?"
            : "Run checks without sending?") +
          "\n\n" +
          envelope.sender +
          " → " +
          envelope.to +
          "\n" +
          envelope.zone +
          " · " +
          envelope.due +
          "\n" +
          envelope.subject +
          "\n\n" +
          envelope.body,
      )
    )
      return;
    setBusy(true);
    try {
      const session = (await getSupabaseClient()!.auth.getSession()).data.session;
      if (!session) throw Error();
      const res = await fetch("/api/mail", {
        method: "POST",
        headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ action, workspace, lead: draft.lead_id, envelope }),
      });
      const result = await res.json();
      if (action === "status") setSender(result.sender ?? "");
      setStatus(result.message);
      if (res.ok && action !== "status") reload();
    } catch {
      setStatus("Check Gmail and saved status before any further action.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>Gmail · {live ? "Live sending" : "Dry run"}</summary>
      <p>
        Connect a sending mailbox in Activity. Approval checks sync Gmail. Each step requires separate
        review, a verified address and a current source check.
      </p>
      <button disabled={busy} className="crm-link" onClick={() => run("status")}>
        Check sender
      </button>
      {sender && (
        <>
          <p>
            {sender} → {to}
          </p>
          <select
            aria-label="Sequence step"
            value={step}
            onChange={(e) => setStep(Number(e.target.value))}
          >
            <option value={0}>Introduction</option>
            {follow &&
              job.result.draft?.followups.map((m, i) => (
                <option key={m.day} value={i + 1}>
                  Follow-up · day {m.day}
                </option>
              ))}
          </select>
          <label className="field">
            Recipient time zone
            <input
              placeholder="Asia/Kolkata"
              disabled={!!previous}
              value={previous?.content.zone ?? zone}
              onChange={(e) => setZone(e.target.value)}
            />
          </label>
          <p>{previous?.content.subject ?? draft.subject}</p>
          <p className="draft-body">{previous?.content.body ?? body}</p>
          <button
            className="button button-outline"
            disabled={busy || (!previous && !zone) || (!!previous && previous.state !== "approved")}
            onClick={() => run(previous ? "dispatch" : "approveEnvelope")}
          >
            {previous
              ? previous.state === "approved"
                ? live
                  ? "Review and send"
                  : "Check dry run"
                : previous.state
              : "Approve this step"}
          </button>
        </>
      )}
      <p role="status">{status}</p>
    </details>
  );
}
