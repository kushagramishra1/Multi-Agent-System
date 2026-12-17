import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type AuthResult =
  | { userId: string; db: SupabaseClient; error?: never; status?: never }
  | { userId?: never; error: string; status: number };

export async function verifyBearerUser(request: Request): Promise<AuthResult> {
  const authorization = request.headers.get("authorization");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (process.env.NEXT_PUBLIC_PREVIEW_BLOCKED==="true" || !url || !anonKey) {
    return { error: "Configure Supabase URL and publishable key before using authenticated workspace features.", status: 503 };
  }
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) {
    return { error: "Sign in to use workspace features.", status: 401 };
  }

  try {
    const response = await fetch(`${url.replace(/\/$/, "")}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: authorization },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status >= 500 || response.status === 429) throw new Error();
    if (!response.ok) return { error: "Your session is invalid or expired. Sign in again.", status: 401 };
    const user: { id?: unknown } = await response.json();
    if (typeof user.id !== "string") {
      return { error: "Supabase returned an invalid user session.", status: 502 };
    }
    const db = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await db.from("workspace_members").select("workspace_id")
      .eq("user_id", user.id).limit(1).abortSignal(AbortSignal.timeout(10000)).maybeSingle();
    if (error) throw error;
    if (!data) return { error: "A workspace membership is required.", status: 403 };
    return { userId: user.id, db };
  } catch {
    return { error: "Could not verify your Supabase session. Try again shortly.", status: 502 };
  }
}

export async function reserveCall(db: SupabaseClient, provider: string) {
  const { data, error } = await db.rpc("reserve_provider_call", { provider_name: provider })
    .abortSignal(AbortSignal.timeout(8000));
  if (error) return Response.json({ error: "Could not check provider quota. Verify database migrations." }, { status: 503 });
  if (data !== true) return Response.json({ error: "Daily provider limit reached. Try again tomorrow (UTC)." }, { status: 429 });
  return null;
}

import { sessionProviders, ProviderError } from "./providers.mts";
export function authorizedProviders(auth:{userId:string;db:SupabaseClient}){
  return sessionProviders(auth.userId,async provider=>{
    const limit=await reserveCall(auth.db,provider);
    if(limit)throw new ProviderError(limit.status,(await limit.json()).error);
  });
}
