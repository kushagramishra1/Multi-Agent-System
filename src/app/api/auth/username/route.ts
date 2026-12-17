import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  const failure = (status: number) => Response.json({ ok: false }, { status });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return failure(415);
  const input = await request.json().catch(() => null);
  if (typeof input?.username !== "string" || !/^[^@\s]{1,64}$/.test(input.username) ||
      typeof input.password !== "string" || !input.password || input.password.length > 4096) return failure(401);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const lookupKey = process.env.LOGIN_LOOKUP_KEY?.trim();
  if (process.env.NEXT_PUBLIC_PREVIEW_BLOCKED==="true" || !url || !key || !lookupKey) return failure(503);
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: email, error: lookupError } = await client.rpc("resolve_login_name", {
    login_name: input.username, lookup_key: lookupKey,
  });
  if (lookupError) return failure(503);
  // Always let Auth perform the password check, even for unknown or ambiguous names.
  const { data, error } = await client.auth.signInWithPassword({
    email: email || "unknown@example.invalid", password: input.password,
  });
  if (error?.status === 429) return failure(429);
  if (error && (error.status ?? 0) >= 500) return failure(503);
  if (!email || !data.session) return failure(401);
  const { access_token, refresh_token } = data.session;
  return Response.json({ access_token, refresh_token }, { headers: { "Cache-Control": "no-store" } });
}
