import { NextResponse } from "next/server";

const serviceOptions = [
  "AI and machine learning",
  "Software development",
  "IT consulting and digital transformation",
  "Business automation",
  "Outsourcing and partnerships",
] as const;

const serviceQueries: Record<(typeof serviceOptions)[number], string> = {
  "AI and machine learning": '"AI development" OR "AI implementation" OR "RAG" OR chatbot',
  "Software development": '"software development" OR "SaaS MVP" OR "web application development"',
  "IT consulting and digital transformation":
    '"digital transformation" OR "legacy modernisation" OR "cloud application development"',
  "Business automation": '"workflow automation" OR "process automation" OR "document automation"',
  "Outsourcing and partnerships": '"software development partner" OR "outsourced development" OR "white-label development"',
};

const marketTerms: Record<string, string> = {
  India: "India",
  "United States": '"United States" OR US',
  "United Kingdom": '"United Kingdom" OR UK',
  "United Arab Emirates": '"United Arab Emirates" OR UAE',
  Canada: "Canada",
  Australia: "Australia",
};

type BraveResult = {
  title?: string;
  url?: string;
  description?: string;
  page_age?: string;
};

export async function POST(request: Request) {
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
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const query = typeof input.query === "string" ? input.query.trim() : "";
  const market = typeof input.market === "string" ? input.market : "Any market";
  const service = typeof input.service === "string" ? input.service : "";
  if (!query || query.length > 240) {
    return NextResponse.json({ error: "Enter a search topic between 1 and 240 characters." }, { status: 400 });
  }
  if (market !== "Any market" && !marketTerms[market]) {
    return NextResponse.json({ error: "Choose a supported market." }, { status: 400 });
  }
  if (!serviceOptions.includes(service as (typeof serviceOptions)[number])) {
    return NextResponse.json({ error: "Choose a Kryntel service from the project brief." }, { status: 400 });
  }

  const searchQuery = [
    `(${query})`,
    `(${serviceQueries[service as (typeof serviceOptions)[number]]})`,
    marketTerms[market] ? `(${marketTerms[market]})` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.searchParams.set("q", searchQuery);
  url.searchParams.set("count", "10");
  url.searchParams.set("country", market === "India" ? "IN" : "US");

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
    const results = (payload.web?.results ?? [])
      .filter((result) => {
        if (!result.title || !result.url || !result.description) return false;
        try {
          const parsed = new URL(result.url);
          return parsed.protocol === "https:" || parsed.protocol === "http:";
        } catch {
          return false;
        }
      })
      .map((result) => ({
        title: result.title!,
        url: result.url!,
        snippet: result.description!,
        pageAge: result.page_age ?? null,
      }));

    return NextResponse.json({ results, discoveredAt: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown discovery error";
    return NextResponse.json({ error: `Web discovery failed: ${message}` }, { status: 502 });
  }
}
