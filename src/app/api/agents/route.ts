import { createClient } from "@supabase/supabase-js";
import { verifyBearerUser } from "@/lib/server-auth";
import { orchestrate } from "@/lib/agents.mts";
import { providers, searchWeb, generateJson } from "@/lib/providers.mts";

export const maxDuration = 240;
type Job = {
  workspace_id: string;
  user_id: string;
  query: string;
  market: string;
  service: string;
};
async function worker(op: string, job?: Job, p: object = {}) {
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await db.rpc("agent_worker", {
    secret: process.env.CRON_SECRET,
    op,
    w: job?.workspace_id ?? null,
    u: job?.user_id ?? null,
    p,
  });
  if (error) throw Error("Worker unavailable");
  return data;
}
async function run(job: Job) {
  const log = async (message: string) => {
    await worker("log", job, { message });
  };
  let stage = "Discovery";
  const reserve = async (provider: string | null) => {
    if (!provider || !(await worker("quota", job, { provider })))
      throw Error("Quota");
  };
  try {
    const result = await orchestrate(
      job.query,
      job.market,
      job.service,
      await worker("existing", job),
      {
        log,
        search: async (search, market) => {
          await reserve(providers().search);
          return searchWeb(search, market);
        },
        model: async (prompt, data) => {
          await reserve(providers().ai);
          stage = "Research and qualification";
          return generateJson(prompt, data);
        },
      },
    );
    if (result) {
      stage = "Saving evidence";
      if (await worker("save", job, result))
        return { message: result.company + " · " + result.message };
    }
    const message =
      "No new evidence-backed buyer found. Refine the search or try another market.";
    await log(message);
    return { message };
  } catch (error) {
    const message =
      error instanceof Error && error.message === "Quota"
        ? "Provider unavailable or daily quota reached."
        : stage + " failed. Check provider availability and retry.";
    await log(message);
    return { error: message };
  }
}
export async function POST(request: Request) {
  const auth = await verifyBearerUser(request);
  if (!("db" in auth))
    return Response.json({ error: auth.error }, { status: auth.status });
  const body = await request.json().catch(() => null);
  if (
    typeof body?.query !== "string" ||
    !body.query.trim() ||
    body.query.length > 240 ||
    typeof body.workspace_id !== "string"
  )
    return Response.json(
      { error: "Enter a search and select a workspace." },
      { status: 400 },
    );
  const { data } = await auth.db
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", body.workspace_id)
    .eq("user_id", auth.userId)
    .maybeSingle();
  if (!data) return Response.json({ error: "Access denied" }, { status: 403 });
  try {
    const result = await run({ ...body, user_id: auth.userId });
    return Response.json(result, { status: result.error ? 502 : 200 });
  } catch {
    return Response.json(
      { error: "Check worker configuration and database migration." },
      { status: 503 },
    );
  }
}
export async function GET(request: Request) {
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 401 });
  const start = Date.now();
  let count = 0,
    failed = 0;
  while (Date.now() - start < 85000 && count < 15) {
    const job = await worker("claim");
    if (!job) break;
    if ((await run(job)).error) failed++;
    count++;
  }
  return Response.json({ count, failed }, { status: failed ? 502 : 200 });
}
