import test from "node:test";
import assert from "node:assert/strict";
import { router, order, searchOrder, valid, Unavailable } from "../src/lib/v3/router.mts";
import { independent, uniqueBuyers } from "../src/lib/v3/discovery.mts";
import { catalog } from "../src/lib/v3/config.mts";

test("routing uses task intent and rejects invalid output", () => {
  for (const task of ["campaign", "requirements", "outreach", "eligibility", "reasoning"])
    assert.deepEqual(order(task), ["Gemini", "Groq", "Ollama"]);
  for (const task of [
    "company",
    "signals",
    "website",
    "role",
    "industry",
    "extraction",
    "reply",
    "followup",
  ])
    assert.deepEqual(order(task), ["Groq", "Ollama", "Gemini"]);
  assert.equal(searchOrder({ query: "RFP", discovery: { sector: "government" } })[0], "Tavily");
  assert.equal(searchOrder({ query: "Expansion", discovery: { sector: "private" } })[0], "Exa");
  assert.equal(valid("signals", { candidates: [{ company: "made up" }] }), false);
  assert.equal(valid("eligibility", { ratings: [{ rating: 99 }] }), false);
  assert.equal(valid("company", { summary: true }), false);
  assert.equal(valid("reply", { category: "SEND" }), false);
  assert.equal(valid("outreach", { question: "Visit https://example.org" }), false);
  assert.equal(
    catalog({ GROQ_API_KEY: "x", V3_FREE_ONLY: "false" }).find((x) => x.name === "Groq").available,
    false,
  );
});
test("no duplicate reservations, malformed output and quota errors advance to safe fallback", async (t) => {
  const env = { ...process.env };
  t.after(() => {
    process.env = env;
  });
  for (const name of ["GEMINI", "GROQ", "OLLAMA"]) {
    process.env[name + "_API_KEY"] = "mock";
    process.env["V3_" + name + "_FREE_CONFIRMED"] = "true";
  }
  delete process.env.OLLAMA_BASE_URL;
  const log = [],
    metrics = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const host = new URL(url).host;
    const body = JSON.parse(options.body);
    if (host === "ollama.com") return new Response("", { status: 402 });
    const value = body.messages[0].content.includes("Respond with")
      ? { ok: true }
      : host.includes("groq")
        ? { invalid: true }
        : { summary: "Public evidence", hypothesis: "Review" };
    return Response.json({
      choices: [{ finish_reason: "stop", message: { content: JSON.stringify(value) } }],
      usage: { total_tokens: 7 },
    });
  });
  const g = router(
    "one",
    async (n) => log.push(n),
    async (...args) => metrics.push(args),
  );
  const run = () => g.ai("company", "Review", { example: true });
  const [a, b] = await Promise.all([run(), run()]);
  assert.deepEqual(a, b);
  assert.equal(a.summary, "Public evidence");
  assert.deepEqual(log, ["Groq", "Groq", "Ollama", "Gemini", "Gemini"]);
  assert.deepEqual(
    metrics.map((x) => x[1]),
    [200, 502, 402, 200, 200],
  );
  assert.equal(metrics.at(-1)[3], 7);
  const denied = router(
    "two",
    async () => {
      throw new Error("Budget");
    },
    async () => {},
  );
  await assert.rejects(denied.ai("company", "Review", {}), Unavailable);
  assert.equal(fetch.mock.callCount(), 5);
});
test("syndication collapses without losing independent evidence or distinct locations", () => {
  const page = (domain, snippet) => ({ title: "Example", url: "https://" + domain + "/news", snippet });
  const a = page("example.org", "A buyer seeks software for a new office");
  const b = page("syndicated.org", a.snippet);
  const c = page("press.org", "Additional independent details for this project");
  assert.deepEqual(independent([a, b, c]), [a, c]);
  const buyer = { company: "Example", source: a, kind: "expansion", signal: "new office" };
  const result = uniqueBuyers([buyer, { ...buyer, source: c }]);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].evidence, [c]);
  assert.equal(
    uniqueBuyers([
      { ...buyer, address: "Austin" },
      { ...buyer, source: c, address: "Denver" },
    ]).length,
    2,
  );
});
test("an invalid or rejected domain never consumes a verification credit", async () => {
  const { verify } = await import("../src/lib/v3/verification.mts");
  let spent = 0;
  const check = async () => {
    spent++;
    return {};
  };
  for (const email of [
    "broken",
    "bad..address@fixture.org",
    "hello@mailinator.com",
    "owner@fixture.org",
  ]) {
    const result = await verify(
      { email, source: "https://fixture.org/contact", inferred: false },
      check,
      async () => "No MX",
    );
    assert.notEqual(result.status, "VERIFIED");
  }
  assert.equal(spent, 0);
});

test("private search falls back only on a miss and reuses the successful result", async (t) => {
  const env = { ...process.env };
  t.after(() => {
    process.env = env;
  });
  Object.assign(process.env, {
    TAVILY_API_KEY: "mock",
    EXA_API_KEY: "mock",
    FREE_TIER_ONLY: "true",
    EXA_FREE_ONLY_CONFIRMED: "true",
    V3_TAVILY_FREE_CONFIRMED: "true",
  });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const host = new URL(url).host;
    calls.push(host);
    return Response.json({
      results:
        host === "api.exa.ai"
          ? []
          : [
              {
                title: "Example Co",
                content: "Example Co seeks a business contact",
                url: "https://example.org/contact",
              },
            ],
    });
  });
  const g = router(
    "search-case",
    async () => {},
    async () => {},
  );
  const q = { query: "Example Co", purpose: "contact" };
  const result = await g.search(q, "Any market");
  assert.equal(result[0].provider, "Tavily");
  await g.search(q, "Any market");
  assert.deepEqual(calls, ["api.exa.ai", "api.tavily.com"]);
});
