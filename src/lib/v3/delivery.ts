import type { SupabaseClient } from "@supabase/supabase-js";
import { flags, catalog, limit } from "./config.mts";
import { service, ensure } from "./runtime";
import { blockers, dispatch, sameEnvelope, type Envelope } from "./mail.mts";

type Ids = { workspace_id: string; lead_id: string; user_id: string };
export async function deliver(
  db: SupabaseClient,
  ids: Ids,
  action: string,
  m: Envelope,
  access: string,
  recipient: string,
  sender: string,
  background?: string,
) {
  const f = flags(),
    w = ids.workspace_id,
    l = ids.lead_id;
  const result = (message: string) => Response.json({ message });
  if (
    !f.EMAIL_SENDING ||
    !f.INBOX_SYNC ||
    !f.EMAIL_VERIFICATION ||
    !f.V3_OUTREACH ||
    !f.V3_QUALIFICATION ||
    !catalog().some((p) => p.name === "Gmail" && p.available)
  )
    return result("Gmail delivery is disabled.");
  if (
    !m ||
    m.live !== f.live ||
    typeof m.zone !== "string" ||
    !m.zone ||
    typeof m.to !== "string" ||
    typeof m.subject !== "string" ||
    typeof m.body !== "string" ||
    typeof m.due !== "string" ||
    !m.due ||
    !Number.isInteger(m.step) ||
    m.step < 0 ||
    m.step > 2 ||
    (m.step && !f.FOLLOWUPS) ||
    recipient.toLowerCase() !== m.to.toLowerCase() ||
    m.sender !== sender
  )
    return result("Review sender, recipient and sequence.");
  const admin = service();
  const pair = { workspace_id: w, lead_id: l };
  const row = ensure(
    await db
      .from("v3_jobs")
      .select("*")
      .match({ ...pair, id: m.job, state: "done" })
      .single(),
  );
  const campaign = ensure(
    await db.from("v3_runs").select("state").match({ workspace_id: w, id: row.run_id }).single(),
  );
  const contact = ensure(
    await db
      .from("activity")
      .select("id,kind,detail")
      .match(pair)
      .in("kind", ["Contact verified", "Contact rejected"])
      .order("created_at", { ascending: false })
      .order("id")
      .limit(1)
      .single(),
  );
  const approved = ensure(
    await db
      .from("outreach_drafts")
      .select("*")
      .match({ ...pair, id: m.draft, status: "approved", superseded: false })
      .single(),
  );
  const connection = ensure(
    await db
      .from("mail_connections")
      .select("synced_at")
      .match({ ...ids, paused: false })
      .single(),
  );
  const suppression = ensure(
    await db
      .from("v3_suppression")
      .select("recipient")
      .eq("workspace_id", w)
      .in("recipient", ["*", recipient.toLowerCase(), recipient.toLowerCase().split("@")[1]]),
  );
  const deal = ensure(
    await db
      .from("v3_deal_events")
      .select("stage")
      .match(pair)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
  if (deal && !["Qualified", "Outreach drafted", "Approved", "Contacted"].includes(deal.stage))
    return result("Sales stage blocks outreach.");
  const follow = row.result.draft?.followups?.[m.step - 1];
  const exact = m.subject === approved.subject && m.body === (m.step ? follow?.body : approved.body);
  const eligible =
    row.result.review?.qualified === true &&
    row.result.review?.eligibility === "ELIGIBLE" &&
    !row.result.review?.portal;
  const workerScope = { token: background, w, j: m.job, actor_id: ids.user_id, step_no: m.step };
  const current = background
    ? m.step > 0 && ensure(await db.rpc("v3_background_current", workerScope))
    : ensure(await db.rpc("can_open_draft", { target: m.draft, recipient: contact?.id }));
  if (
    !current ||
    !exact ||
    !eligible ||
    campaign?.state !== "active" ||
    suppression?.length ||
    !contact?.detail.includes(" | Permission - confirmed | ") ||
    contact.kind !== "Contact verified"
  )
    return result(
      "Check eligibility, source freshness, approval, permission, suppression and campaign status.",
    );
  const issues = blockers(m, row.result.verification, Date.parse(connection?.synced_at ?? ""));
  if (issues.length) return result(issues.join(". "));
  const identity = { ...pair, step: m.step };
  if (m.step) {
    const first = ensure(
      await db
        .from("v3_outbox")
        .select("*")
        .match({ ...pair, step: 0, state: "accepted" })
        .maybeSingle(),
    );
    if (
      !first ||
      first.job_id !== m.job ||
      first.draft_id !== m.draft ||
      first.sender !== sender ||
      first.recipient !== recipient.toLowerCase() ||
      Date.parse(first.updated_at) + follow.day * 86400000 > Date.now() ||
      Date.parse(first.updated_at) < Date.now() - 29 * 86400000
    )
      return result("Wait for the approved follow-up interval.");
  }
  if (action === "approveEnvelope") {
    const prior = ensure(await db.from("v3_outbox").select("state").match(identity).maybeSingle());
    if (prior) {
      if (prior.state !== "approved" || !f.live)
        return result("This step is already " + prior.state + ".");
      const updated = ensure(
        await admin
          .from("v3_outbox")
          .update({
            job_id: m.job,
            draft_id: m.draft,
            recipient: recipient.toLowerCase(),
            actor: ids.user_id,
            sender,
            content: m,
            due: m.due,
          })
          .match({ ...identity, state: "approved" })
          .eq("content->>live", "false")
          .select("step"),
      );
      return result(
        updated?.length ? "Live approval recorded. No message sent." : "A live approval already exists.",
      );
    }
    ensure(
      await admin.from("v3_outbox").insert({
        ...identity,
        job_id: m.job,
        draft_id: m.draft,
        recipient: recipient.toLowerCase(),
        actor: ids.user_id,
        sender,
        content: m,
        due: m.due,
      }),
    );
    return result("Approval recorded. No message sent.");
  }
  const saved = ensure(
    await db
      .from("v3_outbox")
      .select("*")
      .match({ ...identity, state: "approved", actor: ids.user_id })
      .maybeSingle(),
  );
  if (!saved || !sameEnvelope(saved.content, m, f.live))
    return result("Approve this exact message and schedule first.");
  const outcome = await dispatch(
    m,
    f.live,
    async () =>
      ensure(
        background
          ? await admin.rpc("v3_background_dispatch", {
              ...workerScope,
              cap: limit("SEND_LIMIT", 5, 50),
            })
          : await admin.rpc("v3_dispatch", { w, l, step_no: m.step, cap: limit("SEND_LIMIT", 5, 50) }),
      ) === true,
    async (raw) => {
      const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
        body: JSON.stringify({ raw }),
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw Error();
      return response.json();
    },
  );
  if (outcome.state === "accepted")
    ensure(
      await admin
        .from("v3_outbox")
        .update({ ...outcome, updated_at: new Date().toISOString() })
        .match({ ...identity, state: "uncertain" })
        .select("step")
        .single(),
    );
  return result(
    (
      {
        accepted: "Accepted by Gmail. Delivery is unconfirmed.",
        uncertain: "Uncertain acceptance. Inspect Gmail before any further action.",
        blocked: "Dispatch blocked. Check limits, replies, pause and previous attempts.",
        "dry-run": "Dry run passed. No message sent.",
      } as Record<string, string>
    )[outcome.state],
  );
}
