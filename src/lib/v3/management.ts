import type { SupabaseClient } from "@supabase/supabase-js";
import { availableProviders } from "../providers.mts";
import { reserveCall } from "../server-auth";
import { models, type AI } from "./order.mts";
import { modelId, probe, searchOnce } from "./router.mts";
import { verify } from "./verification.mts";

const names = ["Gemini", "Groq", "Ollama", "Tavily", "Exa", "Reoon", "Overpass", "Supabase", "Gmail"];
export async function management(db: SupabaseClient, user: string, test?: string) {
  const today = new Date().toISOString().slice(0, 10);
  const enabled = [...availableProviders(), "Supabase"];
  const usage = await db
    .from("provider_usage")
    .select("provider,attempts,usage_day")
    .eq("user_id", user)
    .gte("usage_day", today.slice(0, 7) + "-01");
  const sample: { tokens?: number } = {};
  let message = "",
    passed = false;
  const start = Date.now();
  if (test && names.includes(test)) {
    try {
      if (test === "Reoon") {
        const result = await verify(
          { email: "team@fixture.example", source: "https://fixture.example/contact", inferred: false },
          async (email) => ({ email, verification_mode: "power", status: "invalid" }),
          async () => "MX published",
        );
        if (result.status !== "INVALID") throw Error();
        message = "Mock passed. No mailbox submitted.";
      } else if (test === "Supabase") {
        if (usage.error) throw Error();
        message = "Usage read passed.";
      } else {
        if (!enabled.includes(test) || (await reserveCall(db, test))) throw Error();
        if (models.includes(test as AI)) await probe(test as AI, sample);
        else if (
          !(
            await searchOnce(
              test,
              { query: "OpenStreetMap Foundation official website", limit: 1 },
              "Any market",
            )
          ).length
        )
          throw Error();
        message = "Check passed.";
      }
      passed = true;
    } catch {
      message = "Check unavailable. Review access and free allowances.";
    }
  }
  return {
    message,
    providers: names.map((name) => {
      const rows = usage.data?.filter((row) => row.provider === name);
      const available = enabled.includes(name),
        checked = name === test && name !== "Reoon";
      const configured =
        name === "Supabase"
          ? true
          : name === "Overpass"
            ? !!process.env.OVERPASS_API_URL
            : name === "Gmail"
              ? !!process.env.GMAIL_CLIENT_ID
              : !!process.env[name.toUpperCase() + "_API_KEY"];
      const fallback: Record<string, string> = {
        Gemini: "Groq",
        Groq: "Gemini",
        Tavily: "Exa",
        Exa: "Tavily",
      };
      const metered = available && name !== "Supabase";
      return {
        name,
        configured,
        available,
        model: models.includes(name as AI) ? modelId(name as AI) : "",
        connection: checked ? (passed ? "Check passed" : "Check failed") : "Untested",
        fallback: available && enabled.includes(fallback[name]) ? fallback[name] : null,
        today: metered && rows ? (rows.find((r) => r.usage_day === today)?.attempts ?? 0) : null,
        month: metered && rows ? rows.reduce((n, r) => n + r.attempts, 0) : null,
        daily: metered ? 15 : "—",
        remaining: null,
        success: checked && passed ? new Date().toISOString() : null,
        latency: checked ? Date.now() - start : null,
        errors: null,
        tokens: checked ? sample.tokens : null,
      };
    }),
  };
}
export type ProviderData = Awaited<ReturnType<typeof management>>;
