import { sourceKey } from "@/lib/evidence.mts";
import { NextResponse } from "next/server";
import { buildDiscoverySearch } from "@/lib/discovery-query.mts";
import { markets, services } from "@/lib/services";
import { verifyBearerUser } from "@/lib/server-auth";

type BraveResult = {
  title?: string;
  url?: string;
  description?: string;
  page_age?: string;
};

export async function POST(request: Request) {
  const auth = await verifyBearerUser(request);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const apiKey = process.env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Discovery is unavailable: configure BRAVE_SEARCH_API_KEY to search public web sources." },
      { status: 503 },
    );
  }

  let input: { query?: unknown; market?: unknown; service?: unknown };
  try {
    input = await request.json();
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const query = typeof input.query === "string" ? input.query.trim() : "";
  const market = input.market === undefined ? "Any market" : input.market;
  const service = typeof input.service === "string" ? input.service : "";
  if (!query || query.length > 240) {
    return NextResponse.json({ error: "Enter a search topic between 1 and 240 characters." }, { status: 400 });
  }
  if (typeof market !== "string" || !markets.includes(market as (typeof markets)[number])) {
    return NextResponse.json({ error: "Choose a supported market." }, { status: 400 });
  }
  if (!services.includes(service as (typeof services)[number])) {
    return NextResponse.json({ error: "Choose a Kryntel service from the project brief." }, { status: 400 });
  }

  const search = buildDiscoverySearch(query, market, service);
  if (!search) return NextResponse.json({ error: "The search criteria are invalid." }, { status: 400 });

  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.searchParams.set("q", search.query);
  url.searchParams.set("count", "10");
  if (search.countryCode) url.searchParams.set("country", search.countryCode);

  try {
    const response = await fetch(url, {
      headers: { "X-Subscription-Token": apiKey, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      return NextResponse.json(
        { error: `Web discovery provider returned HTTP ${response.status}. Check the Brave API account and key.` },
        { status: 502 },
      );
    }

    const payload: { web?: { results?: BraveResult[] } } = await response.json();
    const results = [];
    const seen = new Set<string>();
    for (const result of payload.web?.results ?? []) {
      if (typeof result?.title !== "string" || !result.title.trim() || result.title.length > 500 ||
          typeof result.description !== "string" || !result.description.trim() || result.description.length > 4000 ||
          typeof result.url !== "string") continue;
      const key = sourceKey(result.url);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      results.push({
        title: result.title,
        url: result.url,
        snippet: result.description,
        pageAge: typeof result.page_age === "string" ? result.page_age : null,
      });
    }

    return NextResponse.json({ results, discoveredAt: new Date().toISOString() });
  } catch {
    return NextResponse.json({ error: "Web discovery failed. Try again shortly." }, { status: 502 });
  }
}
