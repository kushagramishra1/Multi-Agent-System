import { authorizedTick, workerKinds } from "@/lib/v3/worker.mts";
import { ensure, service, runtime, maxCount } from "@/lib/v3/runtime";
import { processNext } from "@/lib/v3/process";
import { validatePlan } from "@/lib/v3/plan.mts";
import { mailboxAction } from "@/lib/v3/mailbox";
import { displayContact } from "@/lib/contacts.mts";
import { businessHours, type Envelope } from "@/lib/v3/mail.mts";

export const maxDuration = 240;
type Work = {
  workspace_id: string;
  run_id: string;
  actor: string;
  lease: string;
  target: string;
  step: number;
  kind: string;
};
type Status = "done" | "blocked" | "failed";

async function execute(admin: ReturnType<typeof service>, t: Work, url: string): Promise<Status> {
  const { workspace_id: w, run_id: r, actor, lease: token, target: j, step: step_no } = t;
  const scope = { token, w, j, actor_id: actor, step_no };
  const current = async () => ensure(await admin.rpc("v3_background_current", scope)) === true;
  if (!(await current())) return "blocked";
  const run = ensure(
    await admin
      .from("v3_runs")
      .select("plan")
      .match({ workspace_id: w, id: r, actor, state: "active" })
      .single(),
  );
  if (t.kind === "queue") {
    const plan = validatePlan(run?.plan, maxCount());
    const seller =
      ensure(await admin.from("seller_profiles").select("profile").eq("workspace_id", w).maybeSingle())
        ?.profile ?? {};
    const result = await processNext(admin, admin, w, r, plan, seller, current);
    if (!result.ok) return "failed";
    return (await result.json()).paused ? "blocked" : "done";
  }
  const job = ensure(
    await admin
      .from("v3_jobs")
      .select("lead_id,result,updated_at")
      .match({ workspace_id: w, run_id: r, id: j, state: "done", kind: "research" })
      .single(),
  );
  if (!job?.lead_id) return "blocked";
  const lead = job.lead_id;
  if (t.kind === "verify") {
    const contact = ensure(
      await admin
        .from("activity")
        .select("kind,detail")
        .match({ workspace_id: w, lead_id: lead })
        .in("kind", ["Contact verified", "Contact rejected"])
        .order("created_at", { ascending: false })
        .order("id")
        .limit(1)
        .maybeSingle(),
    );
    const email = displayContact(undefined, contact ?? undefined).email?.toLowerCase();
    const address = job.result.contacts?.find(
      (c: { email: string; inferred: boolean }) => !c.inferred && c.email === email,
    );
    if (!address || !email || contact?.kind !== "Contact verified") return "blocked";
    const verification = await runtime(admin, w, r).check(address);
    if (!(await current())) return "blocked";
    ensure(
      await admin
        .from("v3_jobs")
        .update({ result: { ...job.result, verification }, updated_at: new Date().toISOString() })
        .match({ workspace_id: w, run_id: r, id: j, updated_at: job.updated_at })
        .select("id")
        .single(),
    );
    return verification.status === "UNKNOWN" ? "failed" : "done";
  }
  if (t.kind !== "sync" && t.kind !== "followup") return "blocked";
  const identity = { workspace_id: w, job_id: j, actor, lead_id: lead, step: step_no };
  let envelope: Envelope | undefined;
  if (t.kind === "followup") {
    const row = ensure(
      await admin
        .from("v3_outbox")
        .select("content")
        .match({ ...identity, state: "approved" })
        .single(),
    );
    const m: Envelope = row?.content;
    if (
      !m ||
      !m.live ||
      m.job !== j ||
      m.step !== step_no ||
      ![1, 2].includes(step_no) ||
      !businessHours(Date.now(), m.zone)
    )
      return "blocked";
    envelope = m;
  }
  const response = await mailboxAction(
    { db: admin, userId: actor },
    url,
    { lead, workspace: w, action: envelope ? "dispatch" : "sync", envelope },
    token,
  );
  if (!response.ok) return "failed";
  if (!envelope) return "done";
  const result = ensure(await admin.from("v3_outbox").select("state").match(identity).single());
  return result?.state === "accepted" ? "done" : "blocked";
}

export async function POST(request: Request) {
  const allowed = workerKinds(process.env);
  if (!allowed.length) return new Response(null, { status: 404 });
  if (!authorizedTick(process.env, request.headers.get("authorization")))
    return new Response(null, { status: 401 });
  try {
    const admin = service();
    const work: Work = ensure(await admin.rpc("v3_background_claim", { allowed }));
    if (!work) return Response.json({ idle: true });
    let outcome: Status = "failed";
    try {
      if (allowed.includes(work.kind)) outcome = await execute(admin, work, request.url);
    } finally {
      if (!ensure(await admin.rpc("v3_background_finish", { token: work.lease, outcome })))
        throw Error("Lease expired");
    }
    return Response.json({ kind: work.kind, outcome }, { status: outcome === "failed" ? 503 : 200 });
  } catch {
    return Response.json({ error: "Background step incomplete" }, { status: 503 });
  }
}
