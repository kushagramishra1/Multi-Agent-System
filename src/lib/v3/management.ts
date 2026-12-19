import type { SupabaseClient } from "@supabase/supabase-js";
import { catalog, limit } from "./config.mts";
import { models, modelId, order, searchOnce, type AI } from "./router.mts";
import { runtime, ensure } from "./runtime";
import { openSeal } from "../mail.mts";
import { verify } from "./verification.mts";

const names = ["Gemini", "Groq", "Ollama", "Tavily", "Exa", "Reoon", "Overpass", "Supabase", "Gmail"];
export async function management(db: SupabaseClient, w: string, user: string, test?: string) {
  const providers = catalog().filter((p) => names.includes(p.name));
  const now = new Date().toISOString(),
    day = now.slice(0, 10);
  let message = "";
  let credits: number | null = null;
  const checked = providers.find((p) => p.name === test);
  if (test && checked) {
    try {
      if (test === "Reoon") {
        const mock = await verify(
          { email: "team@fixture.example", source: "https://fixture.example/contact", inferred: false },
          async (email) => ({ email, verification_mode: "power", status: "invalid" }),
          async () => "MX published",
        );
        message = mock.status === "INVALID" ? "Mock passed. No live mailbox checked." : "Mock failed.";
      } else {
        const { gateway: g } = runtime(db, w);
        if (!checked.available) throw Error();
        if (models.includes(test as AI)) await g.check(test as AI);
        else if (test === "Tavily" || test === "Exa") {
          await g.call(test, "search-test", async () => {
            const rows = await searchOnce(
              test,
              { query: "OpenStreetMap Foundation official website", limit: 1 },
              "Any market",
            );
            if (!rows.length) throw Error();
            return true;
          });
          if (test === "Tavily")
            credits = await g
              .call(test, "usage", async () => {
                const res = await fetch("https://api.tavily.com/usage", {
                  headers: { Authorization: "Bearer " + process.env.TAVILY_API_KEY },
                  redirect: "error",
                  signal: AbortSignal.timeout(8000),
                });
                if (!res.ok) throw Error();
                const { account: a } = await res.json();
                return Number.isFinite(a?.plan_limit) && Number.isFinite(a?.plan_usage)
                  ? Math.max(0, a.plan_limit - a.plan_usage)
                  : null;
              })
              .catch(() => null);
        } else
          await g.call(test, ["connection", user], async () => {
            if (test === "Supabase") {
              ensure(await db.from("v3_runs").select("id").eq("workspace_id", w).limit(1));
              return true;
            }
            if (test === "Overpass") {
              const url = new URL(process.env.OVERPASS_API_URL!);
              if (url.protocol !== "https:" || /(^|\.)overpass-api\.de$/.test(url.hostname))
                throw Error();
              const res = await fetch(url, {
                method: "POST",
                body: new URLSearchParams({ data: "[out:json][timeout:5];node(1);out ids 1;" }),
                redirect: "error",
                signal: AbortSignal.timeout(8000),
              });
              if (!res.ok || !Array.isArray((await res.json()).elements)) throw Error();
              return true;
            }
            const row = ensure(
              await db
                .from("mail_connections")
                .select("lead_id,sealed")
                .match({ user_id: user, workspace_id: w, paused: false })
                .limit(1)
                .single(),
            );
            if (!row) throw Error("Connect an inbox first");
            const scope = JSON.stringify({ user_id: user, workspace_id: w, lead_id: row.lead_id });
            const { refresh } = openSeal(
              row.sealed,
              Buffer.from(process.env.MAIL_KEY!, "base64"),
              scope,
            );
            const token = await fetch("https://oauth2.googleapis.com/token", {
              method: "POST",
              redirect: "error",
              signal: AbortSignal.timeout(8000),
              body: new URLSearchParams({
                client_id: process.env.GMAIL_CLIENT_ID!,
                client_secret: process.env.GMAIL_CLIENT_SECRET!,
                refresh_token: refresh,
                grant_type: "refresh_token",
              }),
            });
            if (!token.ok) throw Error();
            const profile = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
              headers: { Authorization: "Bearer " + (await token.json()).access_token },
              redirect: "error",
              signal: AbortSignal.timeout(8000),
            });
            if (!profile.ok) throw Error();
            return true;
          });
        message = "Check passed. Recent results may be cached.";
      }
    } catch {
      message = "Check unavailable. Review access, free allowance and provider limits.";
    }
  }
  const { data } = await db
    .from("v3_usage")
    .select(
      "provider,day,calls,measured,elapsed_ms,failures,tokens,token_samples,last_error,last_success",
    )
    .eq("workspace_id", w)
    .gte("day", day.slice(0, 7) + "-01")
    .order("day", { ascending: false });
  return {
    message:
      message || (!data ? "V3 usage unavailable. Check the server credential and migrations." : ""),
    providers: providers.map((p) => {
      const rows = data?.filter((r) => r.provider === p.name) ?? [];
      const sum = (key: keyof (typeof rows)[number]) =>
        rows.reduce((s, r) => s + Number(r[key] ?? 0), 0);
      const total = sum("measured");
      const latest = rows.find((r) => r.last_success || r.last_error);
      const ai = models.includes(p.name as AI);
      const chain = ai
        ? p.name === "Ollama"
          ? ["Gemini"]
          : order(p.name === "Gemini" ? "campaign" : "company").slice(1)
        : p.name === "Tavily"
          ? ["Exa"]
          : p.name === "Exa"
            ? ["Tavily"]
            : [];
      const fallback = chain.find((n) => providers.some((row) => row.name === n && row.available));
      const configured =
        p.name === "Reoon"
          ? !!process.env.REOON_API_KEY
          : p.name === "Gmail"
            ? !!(process.env.GMAIL_CLIENT_ID && process.env.GMAIL_CLIENT_SECRET && process.env.MAIL_KEY)
            : p.configured;
      return {
        name: p.name,
        configured,
        available: p.available,
        model: ai ? modelId(p.name as AI) : "",
        fallback,
        connection: latest?.last_error
          ? "Last check failed"
          : latest?.last_success
            ? "Last check passed"
            : "Untested this month",
        today: data ? (rows.find((r) => r.day === day)?.calls ?? 0) : null,
        month: data ? sum("calls") : null,
        remaining: p.name === "Tavily" ? credits : null,
        success: rows.find((r) => r.last_success)?.last_success,
        latency: total ? Math.round(sum("elapsed_ms") / total) : null,
        errors: total ? Math.round((100 * sum("failures")) / total) : null,
        tokens: sum("token_samples") ? sum("tokens") : null,
        daily: limit(p.name.toUpperCase() + "_DAILY_LIMIT", limit("DAILY_LIMIT", 30, 5000), 5000),
        monthly: limit(
          p.name.toUpperCase() + "_MONTHLY_LIMIT",
          limit("MONTHLY_LIMIT", 300, 100000),
          100000,
        ),
      };
    }),
  };
}
export type ProviderData = Awaited<ReturnType<typeof management>>;
