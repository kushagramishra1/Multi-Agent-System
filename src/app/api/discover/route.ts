import { providers, searchWeb, providerFailure } from "@/lib/providers.mts";
import { NextResponse } from "next/server";
import { buildDiscoverySearch } from "@/lib/discovery-query.mts";
import { markets, services } from "@/lib/services";
import { verifyBearerUser, reserveCall } from "@/lib/server-auth";


export async function POST(request: Request) {
  const auth = await verifyBearerUser(request);
  if (!("db" in auth)) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const provider = providers().search;
  if (!provider) {
    return NextResponse.json(
      { error: "Discovery is unavailable: configure Tavily or Brave to search public web sources." },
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

  try {
    const limit = await reserveCall(auth.db, provider);
    if (limit) return limit;
    const results = await searchWeb(search, market);
    return NextResponse.json({ results, discoveredAt: new Date().toISOString() });
  } catch (error) {
    return providerFailure(error);
  }
}
