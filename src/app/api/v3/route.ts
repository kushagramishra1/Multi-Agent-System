import { verifyBearerUser } from "@/lib/server-auth";
import { management } from "@/lib/v3/management";
export async function POST(request: Request) {
  const auth = await verifyBearerUser(request);
  if (!("db" in auth)) return Response.json({ error: auth.error }, { status: auth.status });
  const body = await request.json().catch(() => null);
  if (body?.action !== "providers" || typeof body.workspace !== "string")
    return new Response(null, { status: 404 });
  const { db, userId } = auth;
  const w = body.workspace;
  const member = await db
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", w)
    .eq("user_id", userId)
    .maybeSingle();
  if (member.data?.role !== "owner" || (await db.rpc("is_founder", { w })).data !== true)
    return Response.json({ error: "Founder required" }, { status: 403 });
  return Response.json(await management(db, userId, body.test));
}
