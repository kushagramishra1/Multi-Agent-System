import type { SupabaseClient } from "@supabase/supabase-js";
import type { Seller } from "@/lib/growth.mts";
import type { Plan } from "@/lib/v3/plan.mts";
import { verify } from "@/lib/v3/verification.mts";
import { validateDeal } from "@/lib/v3/deals.mts";
import { verifyBearerUser } from "@/lib/server-auth";
import { catalog, flags, limit } from "@/lib/v3/config.mts";
import { allocate, validatePlan } from "@/lib/v3/plan.mts";
import { osmRows, type Buyer } from "@/lib/v3/discovery.mts";
import { service, runtime, ensure, candidates, maxCount, region, type Job } from "@/lib/v3/runtime";
import { displayContact } from "@/lib/contacts.mts";

export const maxDuration = 240;
const fail = (error: string, status = 400) => Response.json({ error }, { status });
const uuid = (v: unknown) =>
  typeof v === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);

export async function POST(request: Request) {
  const f = flags();
  if (!f.enabled) return fail("Disabled", 404);
  const auth = await verifyBearerUser(request);
  if (!("db" in auth)) return fail(auth.error, auth.status);
  const raw = await request.text();
  if (raw.length > 500000) return fail("Use a smaller import", 413);
  const body = await Promise.resolve()
    .then(() => JSON.parse(raw))
    .catch(() => null);
  const { workspace: w, action, run, job } = body ?? {};
  if (!uuid(w) || typeof action !== "string") return fail("Choose a workspace");
  const db = auth.db;
  const member = await db
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", w)
    .eq("user_id", auth.userId)
    .maybeSingle();
  if (member.data?.role !== "owner" || (await db.rpc("is_founder", { w })).data !== true)
    return fail("Founder required", 403);
  try {
    if (action === "settings")
      return Response.json({
        providers: catalog({ ...process.env, V3_FREE_ONLY: "true" }),
        max: maxCount(),
        regions: Object.keys(JSON.parse(process.env.V3_REGIONS ?? "{}")),
      });
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
      return fail("Configure V3 server storage and migrations", 503);
    const admin = service();
    const tools = runtime(admin, w);
    const seller =
      ensure(await db.from("seller_profiles").select("profile").eq("workspace_id", w).maybeSingle())
        ?.profile ?? {};
    const runs = () => admin.from("v3_runs");
    const jobs = () => admin.from("v3_jobs");
    const now = new Date().toISOString();
    if (
      action === "plan" &&
      f.CAMPAIGN_PLANNER &&
      typeof body.prompt === "string" &&
      body.prompt.length <= 240
    ) {
      if (!ensure(await admin.rpc("v3_reserve", { w, p: "Planner", daily: 100, monthly: 1000 })))
        return fail("Planner limit reached", 429);
      return Response.json(await tools.planFor(body.prompt, seller));
    }
    if (action === "start" && f.CAMPAIGN_PLANNER) {
      const plan = validatePlan(body.plan, maxCount());
      if (plan.threshold < limit("MIN_QUALIFICATION_SCORE", 70, 100)) return fail("Below minimum score");
      if (plan.sector !== "government" && !f.PRIVATE_DISCOVERY)
        return fail("Private discovery is disabled");
      if (plan.frequency !== "once" && !f.AUTOMATED_DISCOVERY) return fail("Scheduling disabled");
      if (plan.frequency !== "once" && body.elements)
        return fail("Use a self-hosted provider for repeated searches");
      const box = region(plan);
      const hasImport = Array.isArray(body.elements) && body.elements.length > 0;
      if (hasImport && !box) return fail("Select an operator-configured location for imports");
      const counts = allocate(
        plan,
        !!box &&
          (hasImport ||
            catalog({ ...process.env, V3_FREE_ONLY: "true" }).some(
              (p) => p.name === "Overpass" && p.available,
            )),
      );
      const imports = hasImport && counts[0] ? osmRows(body.elements, plan, box!, counts[0]) : undefined;
      if (hasImport && !imports?.length) return fail("No matching businesses in this area and category");
      const initial = ["map", "intent", "government"].flatMap((kind, i) =>
        counts[i]
          ? [
              {
                kind,
                dedup: kind,
                input: { count: counts[i], imports: i === 0 ? imports : undefined },
              },
            ]
          : [],
      );
      const id = ensure(
        await admin.rpc("v3_start", { w, actor_id: auth.userId, settings: plan, initial }),
      );
      return Response.json({ run: id });
    }
    if (action === "emergency" && f.EMAIL_SENDING) {
      ensure(
        await admin
          .from("v3_suppression")
          .upsert({ workspace_id: w, recipient: "*", reason: "Emergency stop" }),
      );
      return Response.json({
        message: "Workspace sending stopped. An administrator must review before reactivation.",
      });
    }
    if (action === "list") {
      const history = ensure(
        await runs()
          .select("id,state,plan,created_at")
          .eq("workspace_id", w)
          .order("created_at", { ascending: false })
          .limit(30),
      );
      const id = uuid(run) ? run : history?.[0]?.id;
      const rows = id
        ? ensure(
            await jobs()
              .select("id,state,kind,result,last_error,attempts,due")
              .eq("workspace_id", w)
              .eq("run_id", id)
              .order("created_at"),
          )
        : [];
      const usage = ensure(
        await admin
          .from("v3_usage")
          .select("provider,day,calls,updated_at,last_error,last_success,rate_limited")
          .eq("workspace_id", w)
          .eq("day", now.slice(0, 10)),
      );
      const replies = f.INBOX_SYNC
        ? ensure(
            await db
              .from("v3_replies")
              .select("lead_id,created_at,classification")
              .eq("workspace_id", w)
              .order("created_at", { ascending: false })
              .limit(100),
          )
        : [];
      const outbox = f.EMAIL_SENDING
        ? ensure(
            await db
              .from("v3_outbox")
              .select("job_id,lead_id,state,step,content")
              .eq("workspace_id", w)
              .order("created_at", { ascending: false })
              .limit(500),
          )
        : [];
      const deals = f.SALES_PIPELINE
        ? ensure(
            await db
              .from("v3_deal_events")
              .select("stage,lead_id,detail,created_at,assignee")
              .eq("workspace_id", w)
              .order("created_at", { ascending: false })
              .limit(500),
          )
        : [];
      const members = f.SALES_PIPELINE
        ? ensure(await db.from("workspace_members").select("user_id").eq("workspace_id", w))
        : [];
      return Response.json({
        history,
        run: id,
        rows,
        usage,
        daily: limit("DAILY_LIMIT", 30, 5000),
        replies,
        outbox,
        deals,
        members: members?.map((m) => m.user_id),
      });
    }
    if (!uuid(run)) return fail("Select a saved run");
    const scoped = { workspace_id: w, run_id: run };
    const campaign = ensure(await runs().select("*").eq("workspace_id", w).eq("id", run).single());
    const plan = validatePlan(campaign.plan, maxCount());
    if (["pause", "resume", "cancel"].includes(action) && campaign.state !== "cancelled") {
      ensure(
        await runs()
          .update({
            state: action === "pause" ? "paused" : action === "resume" ? "active" : "cancelled",
            updated_at: now,
          })
          .match({ workspace_id: w, id: run })
          .neq("state", "cancelled"),
      );
      return Response.json({ ok: true });
    }
    if (action === "deal" && f.SALES_PIPELINE && uuid(job)) {
      const row = ensure(
        await jobs()
          .select("lead_id,result")
          .match({ ...scoped, id: job, state: "done" })
          .single(),
      );
      if (!row?.lead_id || (body.assignee && !uuid(body.assignee))) return fail("Check assignment");
      const update = validateDeal(body.stage, body.detail);
      if (update.stage === "Unsubscribed") {
        const emails = (row.result.contacts ?? []).map((c: { email: string }) => c.email.toLowerCase());
        if (emails.length)
          ensure(
            await admin
              .from("v3_suppression")
              .upsert(
                emails.map((recipient: string) => ({
                  workspace_id: w,
                  recipient,
                  reason: "Unsubscribed",
                })),
              ),
          );
      }
      ensure(
        await admin
          .from("v3_deal_events")
          .insert({
            ...update,
            workspace_id: w,
            actor: auth.userId,
            assignee: body.assignee || null,
            lead_id: row.lead_id,
          }),
      );
      return Response.json({ message: "Sales update recorded." });
    }
    if (campaign.state !== "active") return fail("Campaign inactive");
    if (action === "stop" && uuid(job) && f.EMAIL_SENDING) {
      const row = ensure(
        await jobs()
          .select("lead_id")
          .match({ ...scoped, id: job, state: "done" })
          .single(),
      );
      if (!row?.lead_id) return fail("Select a researched opportunity");
      ensure(
        await admin
          .from("v3_outbox")
          .update({ state: "stopped", updated_at: now })
          .match({ workspace_id: w, lead_id: row.lead_id, state: "approved" }),
      );
      return Response.json({ message: "Stopped approved steps." });
    }
    if (action === "retry" && uuid(job)) {
      ensure(
        await jobs()
          .update({ state: "pending", attempts: 0, due: now, last_error: null, updated_at: now })
          .match({ ...scoped, id: job, state: "dead" }),
      );
      return Response.json({ ok: true });
    }
    if (
      action === "routing" &&
      f.EMAIL_VERIFICATION &&
      Array.isArray(body.selected) &&
      body.selected.length > 0 &&
      body.selected.length <= 20 &&
      body.selected.every(uuid)
    ) {
      const selected = ensure(
        await jobs()
          .select("id,result,updated_at")
          .match({ ...scoped, state: "done" })
          .in("id", body.selected),
      );
      let processed = 0;
      for (const row of selected ?? []) {
        if (!row.result.contacts?.length || row.result.verification?.provider === "Reoon") continue;
        const verification = await verify(row.result.contacts[0]);
        ensure(
          await jobs()
            .update({ result: { ...row.result, verification }, updated_at: now })
            .match({ ...scoped, id: row.id, updated_at: row.updated_at })
            .select("id")
            .single(),
        );
        processed++;
      }
      return Response.json({
        message: processed + " routing checks. Mailbox verification requires individual review.",
      });
    }
    if (action === "verify" && uuid(job) && f.EMAIL_VERIFICATION) {
      const row = ensure(
        await jobs()
          .select("*")
          .match({ ...scoped, id: job, state: "done" })
          .single(),
      );
      const contact = ensure(
        await db
          .from("activity")
          .select("kind,detail")
          .match({ workspace_id: w, lead_id: row.lead_id })
          .in("kind", ["Contact verified", "Contact rejected"])
          .order("created_at", { ascending: false })
          .order("id")
          .limit(1)
          .maybeSingle(),
      );
      const email = displayContact(undefined, contact ?? undefined).email;
      const address =
        row.result.contacts?.find((c: { email: string }) => c.email === email?.toLowerCase()) ??
        row.result.contacts?.[0];
      if (!address || contact?.kind === "Contact rejected") return fail("No public email");
      const verification = await tools.check(address);
      ensure(
        await jobs()
          .update({ result: { ...row.result, verification }, updated_at: now })
          .match({ ...scoped, id: job }),
      );
      return Response.json({ verification });
    }
    if (action !== "next" || !f.CAMPAIGN_PLANNER) return fail("Unsupported action");
    return await processNext(admin, db, w, run, plan, seller);
  } catch {
    return fail(
      "Unable to process this request. Check the campaign fields, workspace migrations and provider limits.",
      422,
    );
  }
}

export async function GET(request: Request) {
  const f = flags();
  if (!f.AUTOMATED_DISCOVERY || !f.CAMPAIGN_PLANNER) return fail("Disabled", 404);
  if (
    process.env.VERCEL_ENV === "preview" ||
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return fail("Unauthorized", 401);
  try {
    const admin = service();
    const target = ensure(await admin.rpc("v3_due"))?.[0];
    if (!target) return Response.json({ idle: true });
    const { workspace_id: w, id, actor } = target;
    const run = ensure(
      await admin
        .from("v3_runs")
        .select("plan")
        .match({ workspace_id: w, id, actor, state: "active" })
        .single(),
    );
    const plan = validatePlan(run?.plan, maxCount());
    const seller =
      ensure(await admin.from("seller_profiles").select("profile").eq("workspace_id", w).maybeSingle())
        ?.profile ?? {};
    return await processNext(admin, admin, w, id, plan, seller);
  } catch {
    return fail("Worker unavailable", 503);
  }
}

async function processNext(
  admin: SupabaseClient,
  db: SupabaseClient,
  w: string,
  run: string,
  plan: Plan,
  seller: Seller,
) {
  const jobs = () => admin.from("v3_jobs");
  const runs = () => admin.from("v3_runs");
  const scoped = { workspace_id: w, run_id: run };
  const tools = runtime(admin, w);
  const f = flags();
  if (plan.frequency !== "once" && !f.AUTOMATED_DISCOVERY) return fail("Scheduling disabled");
  const claim = ensure(await admin.rpc("v3_claim", { w, r: run }));
  if (!claim?.length) return Response.json({ idle: true });
  const item = claim[0];
  const filter = { ...scoped, id: item.id, lease: item.lease, state: "working" };
  const active = async () =>
    ensure(await runs().select("state").match({ workspace_id: w, id: run }).single())?.state ===
      "active" &&
    !!ensure(
      await jobs().select("id").match(filter).gt("lease_until", new Date().toISOString()).maybeSingle(),
    );
  try {
    let result: Record<string, unknown>;
    if (item.kind === "research") {
      const buyer = item.input.buyer as Buyer;
      if (!f.PRIVATE_DISCOVERY && plan.sector !== "government") throw Error();
      result = await tools.research(db, plan, seller, buyer, active);
    } else {
      const buyers = await tools.search(plan, seller, item.kind, item.input.count, item.input.imports);
      const previous = ensure(
        await jobs()
          .select("input")
          .match({ ...scoped, kind: "research" }),
      ) as Pick<Job, "input">[];
      const todo = candidates(
        buyers,
        plan,
        previous.map((j) => j.input.buyer!),
      ).slice(0, item.input.count);
      if (!(await active())) throw Error();
      if (todo.length)
        ensure(
          await jobs().upsert(
            todo.map((row) => ({ ...scoped, ...row })),
            { onConflict: "workspace_id,run_id,dedup", ignoreDuplicates: true },
          ),
        );
      result = { found: buyers.length, queued: todo.length };
    }
    if (!(await active())) throw Error();
    ensure(
      await jobs()
        .update({
          state: result.skipped ? "skipped" : "done",
          result,
          lead_id: result.leadId ?? null,
          lease: null,
          lease_until: null,
          updated_at: new Date().toISOString(),
          last_error: null,
        })
        .match(filter)
        .select("id")
        .single(),
    );
    return Response.json({ ok: true });
  } catch {
    ensure(
      await jobs()
        .update({
          state: item.attempts >= item.max_attempts ? "dead" : "pending",
          lease: null,
          lease_until: null,
          last_error: "Review provider configuration, limits and source availability.",
          updated_at: new Date().toISOString(),
          due: new Date(Date.now() + 30000 * 2 ** item.attempts).toISOString(),
        })
        .match(filter),
    );
    return Response.json({ deferred: true });
  }
}
