import type { SupabaseClient } from "@supabase/supabase-js";
import type { Seller } from "../growth.mts";
import type { Plan } from "./plan.mts";
import { independent, identifiers, type Buyer } from "./discovery.mts";
import { Unavailable } from "./router.mts";
import { flags } from "./config.mts";
import { runtime, ensure, candidates, type Job } from "./runtime";
export async function processNext(
  admin: SupabaseClient,
  db: SupabaseClient,
  w: string,
  run: string,
  plan: Plan,
  seller: Seller,
  authorized?: () => Promise<boolean>,
) {
  const jobs = () => admin.from("v3_jobs");
  const runs = () => admin.from("v3_runs");
  const scoped = { workspace_id: w, run_id: run };
  const tools = runtime(admin, w, run);
  const f = flags();
  if (plan.frequency !== "once" && !f.AUTOMATED_DISCOVERY)
    return Response.json({ error: "Scheduling disabled" }, { status: 400 });
  const claim = ensure(await admin.rpc("v3_claim", { w, r: run }));
  if (!claim?.length) return Response.json({ idle: true });
  const item = claim[0];
  const filter = { ...scoped, id: item.id, lease: item.lease, state: "working" };
  const active = async () =>
    (!authorized || (await authorized())) &&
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
      // Central runs verify only through the separately enrolled verification job.
      result = await tools.research(db, plan, seller, buyer, active, !authorized);
    } else {
      const buyers = await tools.search(plan, seller, item.kind, item.input.count, item.input.imports);
      const previous = ensure(
        await jobs()
          .select("id,input,state")
          .match({ ...scoped, kind: "research" }),
      ) as Pick<Job, "id" | "input" | "state">[];
      const todo = candidates(
        buyers,
        plan,
        previous.map((j) => j.input.buyer!),
      ).slice(0, item.input.count);
      if (!(await active())) throw Error();
      // Searches can independently find evidence for the same queued buyer.
      // Never replace completed research or invalidate reviewed content here.
      for (const previousJob of previous) {
        const original = previousJob.input.buyer;
        if (!original || previousJob.state !== "pending") continue;
        const keys = new Set(identifiers(original));
        const matches = buyers.filter((row) => identifiers(row).some((key) => keys.has(key)));
        if (!matches.length) continue;
        const evidence = independent([
          original.source,
          ...(original.evidence ?? []),
          ...matches.flatMap((b) => [b.source, ...(b.evidence ?? [])]),
        ]).slice(1, 9);
        if (evidence.length > (original.evidence?.length ?? 0)) {
          ensure(
            await jobs()
              .update({ input: { ...previousJob.input, buyer: { ...original, evidence } } })
              .match({ ...scoped, id: previousJob.id, state: "pending" }),
          );
        }
      }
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
  } catch (error) {
    const paused = error instanceof Unavailable;
    if (paused)
      ensure(
        await runs().update({ state: "paused" }).match({ workspace_id: w, id: run, state: "active" }),
      );
    ensure(
      await jobs()
        .update({
          ...(paused
            ? { attempts: item.attempts - 1, ...(error.partial ? { result: error.partial } : {}) }
            : {}),
          state: !paused && item.attempts >= item.max_attempts ? "dead" : "pending",
          lease: null,
          lease_until: null,
          last_error: paused
            ? "Paused. Review free allowances and provider availability."
            : "Review provider configuration, limits and source availability.",
          updated_at: new Date().toISOString(),
          due: new Date(Date.now() + 30000 * 2 ** item.attempts).toISOString(),
        })
        .match(filter),
    );
    return Response.json({ deferred: true, paused });
  }
}
