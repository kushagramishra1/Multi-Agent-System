import test from "node:test";
import assert from "node:assert/strict";
import { ProviderError, sessionProviders } from "../src/lib/providers.mts";

Object.assign(process.env, {
  TAVILY_API_KEY: "fixture", EXA_API_KEY: "fixture", EXA_FREE_ONLY_CONFIRMED: "true",
  GEMINI_API_KEY: "fixture", GROQ_API_KEY: "fixture", FREE_TIER_ONLY: "true",
  SEARCH_PROVIDER: "tavily", LLM_PROVIDER: "groq",
});
delete process.env.LLM_FALLBACK_PROVIDER;
delete process.env.SEARCH_FALLBACK_PROVIDER;

const evidence = { title: "Buyer", url: "https://buyer.example/project", highlights: ["Buyer evidence"] };
const answer = { choices: [{ finish_reason: "stop", message: { content: '{"summary":"Buyer evidence"}' } }] };
const search = { query: "Buyer", purpose: "company" };
const model = (session, company) => session.model("Research", { pages: [], company });

test("denied research quotas leave the entire outbound call budget for the backups", async t => {
  process.env.MAX_PROVIDER_CALLS = "2";
  const reserved = [], sent = [];
  t.mock.method(globalThis, "fetch", async url => {
    sent.push(new URL(url).hostname);
    return Response.json(url.includes("exa.ai") ? { results: [evidence] } : answer);
  });
  const session = sessionProviders("daily", async name => {
    reserved.push(name);
    if (["Tavily", "Groq"].includes(name)) throw new ProviderError(429, "Daily limit");
  });
  const pages = await session.search(search, "Canada");
  assert.equal(pages[0].snippet, "Buyer evidence");
  assert.deepEqual(await session.model("Research", { pages }), { summary: "Buyer evidence" });
  assert.deepEqual(reserved, ["Tavily", "Exa", "Groq", "Gemini"]);
  assert.deepEqual(sent, ["api.exa.ai", "generativelanguage.googleapis.com"]);
  await assert.rejects(model(session, "another buyer"), /Run limit reached/);
});

for (const status of [429, 503, 504]) {
  test("research switches immediately on HTTP " + status + " and skips failed providers for the run", async t => {
    process.env.MAX_PROVIDER_CALLS = "6";
    const reserved = [];
    t.mock.method(globalThis, "fetch", async url => {
      if (url.includes("tavily") || url.includes("groq")) return new Response(null, { status });
      return Response.json(url.includes("exa.ai") ? { results: [evidence] } : answer);
    });
    const session = sessionProviders("offline-" + status, async name => reserved.push(name));
    for (const company of ["Buyer", "Another"]) {
      const pages = await session.search({ ...search, query: company }, "Canada");
      assert.deepEqual(await session.model("Research", { pages, company }), { summary: "Buyer evidence" });
    }
    assert.deepEqual(reserved, ["Tavily", "Exa", "Groq", "Gemini", "Exa", "Gemini"]);
  });
}

test("no network calls when both quotas are exhausted or a scheduled backup lacks permission", async t => {
  process.env.MAX_PROVIDER_CALLS = "4";
  const fetch = t.mock.method(globalThis, "fetch", async () => assert.fail());
  for (const allowed of [undefined, ["Groq"]]) {
    const reserved = [];
    const session = sessionProviders("limited", async name => {
      reserved.push(name);
      throw new ProviderError(429, "Daily limit");
    }, allowed);
    await assert.rejects(model(session, "Buyer"), { status: 429 });
    assert.deepEqual(reserved, allowed ?? ["Groq", "Gemini"]);
  }
  assert.equal(fetch.mock.callCount(), 0);
});
