import type { SupabaseClient } from "@supabase/supabase-js";
import type { Seller } from "../growth.mts";
import type { Plan } from "./plan.mts";
import type { Buyer } from "./discovery.mts";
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
  const tools = runtime(admin, w);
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
