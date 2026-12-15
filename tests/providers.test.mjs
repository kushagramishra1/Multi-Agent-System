import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoverySearch } from "../src/lib/discovery-query.mts";
import { generateJson, providers, searchWeb } from "../src/lib/providers.mts";
import { validateReview } from "../src/lib/review.mts";

test("Tavily basic search keeps evidence and removes unsafe or tracking duplicates", async (t) => {
  process.env.TAVILY_API_KEY = "test-search";
  process.env.BRAVE_SEARCH_API_KEY = "unused";
  const row = { title: "Title", content: "Evidence", url: "https://example.org/a" };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.tavily.com/search");
    assert.equal(init.headers.Authorization, "Bearer test-search");
    const body = JSON.parse(init.body);
    assert.equal(body.search_depth, "basic");
    assert.equal(body.country, "india");
    return Response.json({ results: [row, { ...row, url: row.url + "?utm_medium=x#top" },
      { ...row, url: "javascript:void(0)" }, null] });
  });
  assert.equal(providers().search, "Tavily");
  assert.deepEqual(await searchWeb({ query: "test", countryCode: "IN" }, "India"),
    [{ title: row.title, url: row.url, snippet: row.content, pageAge: null }]);
});

test("Gemini uses a server key, rejects incomplete responses and never retries through OpenAI", async (t) => {
  process.env.GEMINI_API_KEY = "test-model";
  process.env.OPENAI_API_KEY = "unused";
  const responses = [
    Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"ok":true}' } }] }),
    Response.json({ choices: [{ finish_reason: "length", message: { content: "{}" } }] }),
    new Response(null, { status: 429 }),
  ];
  const calls = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(new URL(url).hostname, "generativelanguage.googleapis.com");
    assert.equal(init.headers.Authorization, "Bearer test-model");
    return responses.shift();
  });
  assert.equal(providers().ai, "Gemini");
  assert.deepEqual(await generateJson("JSON", {}), { ok: true });
  await assert.rejects(generateJson("JSON", {}), { status: 502 });
  await assert.rejects(generateJson("JSON", {}), { status: 429 });
  assert.equal(calls.mock.callCount(), 3);
});

test("review requires unique known criteria and exact snippet quotes", () => {
  const source = "Seeking a development partner";
  const rating = { criterion: "buying_signals", rating: 3, evidence: source };
  const review = { summary: "Summary", hypothesis: "Possible fit", nextAction: "Check source", ratings: [rating] };
  assert.equal(validateReview(review, source).ratings.buying_signals, 3);
  for (const ratings of [[rating, rating], [null], [{ ...rating, rating: 5 }],
    [{ ...rating, criterion: "unknown" }], [{ ...rating, evidence: "Funded project" }]]) {
    assert.equal(validateReview({ ...review, ratings }, source), null);
  }
});

test("India IT support search works with only Tavily configured and never requests Brave", async (t) => {
  delete process.env.BRAVE_SEARCH_API_KEY;
  process.env.TAVILY_API_KEY = "test-tavily";
  const search = buildDiscoverySearch("it support", "India", "IT consulting and digital transformation");
  const calls = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.tavily.com/search");
    assert.match(JSON.parse(init.body).query, /it support/);
    return Response.json({ results: [] });
  });
  assert.deepEqual(await searchWeb(search, "India"), []);
  delete process.env.TAVILY_API_KEY;
  await assert.rejects(searchWeb(search, "India"), { status: 503 });
  assert.equal(calls.mock.callCount(), 1);
});
test("Gemini accepts fenced JSON, rejects invalid output and distinguishes network failures", async (t) => {
  process.env.GEMINI_API_KEY = "test";
  const results = ["```json\n{\"subject\":\"Test\"}\n```", "{bad", "null"];
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ finish_reason: "stop", message: { content: results.shift() } }] }));
  assert.deepEqual(await generateJson("JSON", {}), { subject: "Test" });
  await assert.rejects(generateJson("JSON", {}), /Gemini returned malformed JSON/);
  await assert.rejects(generateJson("JSON", {}), /Gemini returned malformed JSON/);
  mock.mock.mockImplementation(async () => { throw new DOMException("timeout", "TimeoutError"); });
  await assert.rejects(generateJson("JSON", {}), { status: 504 });
  mock.mock.mockImplementation(async () => { throw new TypeError("private"); });
  await assert.rejects(generateJson("JSON", {}), /Could not connect to Gemini/);
  mock.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await assert.rejects(generateJson("JSON", {}), /Gemini is temporarily unavailable/);
});
test("unwrap one Gemini record and reject ambiguous or nested records", async (t) => {
  process.env.GEMINI_API_KEY = "test";
  const record = { summary: "Bus operator", hypothesis: "Verify scope" };
  const outputs = [[record], [], [record, record], [[record]], [null]];
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(outputs.shift()) } }] }));
  assert.deepEqual(await generateJson("Research", {}), record);
  for (let i = 0; i < 4; i++)
    await assert.rejects(generateJson("Research", {}), /malformed JSON/);
});
