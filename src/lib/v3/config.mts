const switches = [
  "PRIVATE_DISCOVERY",
  "BUYING_SIGNALS",
  "CONTACT_ENRICHMENT",
  "EMAIL_VERIFICATION",
  "CAMPAIGN_PLANNER",
  "EMAIL_SENDING",
  "FOLLOWUPS",
  "INBOX_SYNC",
  "AUTOMATED_DISCOVERY",
  "SALES_PIPELINE",
  "V3_ANALYTICS",
  "WEBSITE_RESEARCH",
  "V3_OUTREACH",
  "V3_QUALIFICATION",
] as const;
type Switch = (typeof switches)[number];
export function flags(env: Record<string, string | undefined> = process.env) {
  const enabled = env.ENABLE_V3 === "true";
  const features = Object.fromEntries(
    switches.map((k) => [k, enabled && env["ENABLE_" + k] === "true"]),
  ) as Record<Switch, boolean>;
  return {
    enabled,
    ...features,
    live:
      features.EMAIL_SENDING &&
      features.INBOX_SYNC &&
      env.V3_DRY_RUN === "false" &&
      env.V3_LIVE_SENDING === "true" &&
      env.VERCEL_ENV === "production",
    freeOnly: true,
  };
}
export type Flags = ReturnType<typeof flags>;
export function limit(name: string, fallback: number, max: number) {
  const n = Number(process.env["V3_" + name]);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : fallback;
}
export type Capability =
  | "discovery"
  | "search"
  | "research"
  | "ai"
  | "contact"
  | "verification"
  | "send"
  | "inbox"
  | "scheduling";
export type Provider<T, R> = {
  name: string;
  capabilities: Capability[];
  configured: boolean;
  cost: number | null;
  remaining: number | null;
  request: (input: T, signal: AbortSignal) => Promise<R>;
};
export function catalog(env: Record<string, string | undefined> = process.env) {
  const config = flags(env);
  const gmail = !!(
    env.GMAIL_CLIENT_ID &&
    env.GMAIL_CLIENT_SECRET &&
    env.MAIL_KEY &&
    env.GMAIL_STANDARD_ONLY === "true"
  );
  const providers: [string, Capability[], boolean, number | null][] = [
    ["OSM import", ["discovery"], config.PRIVATE_DISCOVERY, 0],
    ["Overpass", ["discovery"], config.PRIVATE_DISCOVERY && !!env.OVERPASS_API_URL, null],
    ["Tavily", ["search", "research"], !!env.TAVILY_API_KEY, null],
    ["Gemini", ["ai"], !!env.GEMINI_API_KEY, null],
    ["Groq", ["ai"], !!env.GROQ_API_KEY, null],
    [
      "Ollama",
      ["ai"],
      env.OLLAMA_BASE_URL ? !!env.OLLAMA_MODEL : !!env.OLLAMA_API_KEY,
      env.OLLAMA_BASE_URL ? 0 : null,
    ],
    ["Exa", ["search", "research"], !!env.EXA_API_KEY, null],
    ["Supabase", ["scheduling"], !!(env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY), 0],
    ["Website", ["research", "contact"], config.WEBSITE_RESEARCH, 0],
    ["DNS", ["verification"], config.EMAIL_VERIFICATION, 0],
    ["Reoon", ["verification"], config.EMAIL_VERIFICATION && !!env.REOON_API_KEY, null],
    ["Gmail", ["send", "inbox"], gmail && config.INBOX_SYNC, null],
    ["Queue", ["scheduling"], !!env.SUPABASE_SERVICE_ROLE_KEY, 0],
  ];
  return providers.map(([name, capabilities, configured, cost]) => ({
    name,
    capabilities,
    configured,
    cost,
    available:
      configured &&
      (cost === 0 ||
        (env.FREE_TIER_ONLY !== "false" &&
          (env["V3_" + name.toUpperCase() + "_FREE_CONFIRMED"] === "true" ||
            (name === "Exa" && env.EXA_FREE_ONLY_CONFIRMED === "true")))),
  }));
}
export type Reserve = (name: string) => Promise<void>;
const cache = new Map<string, { expires: number; result: Promise<unknown> }>();
const failures = new Map<string, { count: number; until: number }>();
// Only idempotent reads are eligible for shared caching and fallback.
export async function readProvider<T, R>(
  scope: string,
  key: string,
  input: T,
  choices: Provider<T, R>[],
  reserve: Reserve,
) {
  for (const p of choices) {
    const id = JSON.stringify([scope, p.name]),
      k = JSON.stringify([id, key]);
    const hit = cache.get(k);
    if (hit && hit.expires > Date.now()) return structuredClone((await hit.result) as R);
    if (!p.configured || p.remaining === 0 || (failures.get(id)?.until ?? 0) > Date.now()) continue;
    const result = (async () => {
      await reserve(p.name);
      const signal = AbortSignal.timeout(12000);
      return p.request(input, signal);
    })();
    if (cache.size >= 200) cache.delete(cache.keys().next().value!);
    cache.set(k, { expires: Date.now() + 120000, result });
    try {
      const value = await result;
      failures.delete(id);
      return structuredClone(value);
    } catch {
      cache.delete(k);
      const count = (failures.get(id)?.count ?? 0) + 1;
      if (failures.size >= 500) failures.delete(failures.keys().next().value!);
      failures.set(id, { count, until: count >= 3 ? Date.now() + 60000 : 0 });
    }
  }
  throw Error("No available provider or quota. Resume later.");
}
