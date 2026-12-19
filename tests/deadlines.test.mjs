import test from "node:test";
import assert from "node:assert/strict";
import { closingDate, assess } from "../src/lib/signals.mts";
import { searchAndQualify } from "../src/lib/agents.mts";
import { sessionProviders } from "../src/lib/providers.mts";
import { prospectReviews } from "../src/lib/prospect.mts";
import { ready } from "../src/lib/grounded.mts";

const instructions =
  "7. Submission Instructions\n• Proposal Deadline: 05/31/2026\n• Submission Format: PDF via email";
const notice = {
  title: "SCWBEC Website Redesign RFP",
  url: "https://example.org/rfp.pdf",
  snippet: instructions,
};
const service = "Software development",
  market = "United States";
const job = { query: "Website redesign", service, market, maxResults: 3 };

test("SCWBEC submission instructions are expired regardless of a recent search result date", () => {
  assert.equal(closingDate(instructions), "2026-05-31");
  assert.equal(assess({ ...notice, pageAge: new Date().toISOString() }, service, market).expired, true);
  assert.equal(closingDate("Proposals due by 31/05/2026"), "2026-05-31");
  assert.equal(closingDate("Final submission deadline: 05/06/2026", "India"), "2026-06-05");
  assert.equal(closingDate("Proposal deadline: 05/06/2026", market), "2026-05-06");
  assert.equal(closingDate("Bid due date: 2026/05/31"), "2026-05-31");
  assert.equal(closingDate("Deadline: 02/30/2026"), null);
  assert.equal(closingDate("Published: 05/31/2026. Deadline for questions: 06/01/2026"), null);
  assert.equal(closingDate("Questions due by 03/01/2026. Proposals due 03/31/2099"), "2099-03-31");
  assert.equal(closingDate(instructions + "\nRevised proposal deadline: 01/01/2099"), "2099-01-01");
  assert.equal(
    assess(
      { ...notice, snippet: "Proposal Deadline: " + new Date().toISOString().slice(0, 10) },
      service,
      market,
    ).expired,
    false,
  );
});

test("expired notice is removed before model selection and saving", async () => {
  const report = await searchAndQualify(
    job,
    [],
    {
      search: async () => [notice],
      model: assert.fail,
      log: async () => {},
    },
    assert.fail,
  );
  assert.equal(report.discovered, 0);
  assert.deepEqual(report.sources, []);
});

test("provider document evidence can disqualify an apparently current excerpt and trigger backup", async (t) => {
  Object.assign(process.env, {
    TAVILY_API_KEY: "fixture",
    EXA_API_KEY: "fixture",
    EXA_FREE_ONLY_CONFIRMED: "true",
    SEARCH_PROVIDER: "tavily",
    SEARCH_FALLBACK_PROVIDER: "exa",
    FREE_TIER_ONLY: "true",
  });
  const calls = [];
  const row = {
    title: notice.title,
    url: notice.url,
    content: "SCWBEC invites bids for website development.",
  };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.includes("tavily")) {
      assert.equal(JSON.parse(init.body).include_raw_content, true);
      return Response.json({
        results: [{ ...row, raw_content: "x".repeat(8000) + "\n" + instructions }],
      });
    }
    return Response.json({
      results: [
        { ...row, highlights: [row.content], text: instructions },
        { ...row, url: "https://example.org/missing.pdf", highlights: [row.content] },
        {
          ...row,
          url: "https://example.org/future.pdf",
          highlights: [row.content],
          text: "Proposal deadline: 05/31/2099\nPrivate appendix",
        },
      ],
    });
  });
  const tools = sessionProviders("document-test", async (name) => calls.push(name));
  const results = await tools.search(
    { query: job.query, discovery: { topic: job.query, service } },
    market,
  );
  assert.deepEqual(calls, ["Tavily", "Exa"]);
  assert.deepEqual(
    results.map((r) => r.url),
    ["https://example.org/future.pdf"],
  );
  assert.match(results[0].snippet, /05\/31\/2099/);
  assert.doesNotMatch(results[0].snippet, /Private appendix/);
});

test("saved expired leads have no outreach preview or drafting access", () => {
  const lead = {
    id: "a",
    company_name: "SCWBEC",
    source_title: notice.title,
    source_url: notice.url,
    source_snippet: instructions,
    status: "qualified",
    verified_by: "owner",
    verified_until: "2099-01-01",
    gate_reasons: [],
    intelligence: { email: "buyer@example.org" },
  };
  assert.equal(ready(lead), false);
  const review = prospectReviews([lead], [], []).get("a");
  assert.equal(review.reason, "Deadline passed");
  assert.equal(review.preview, undefined);
  assert.equal(ready({ ...lead, source_snippet: "Check original document" }), false);
  assert.equal(ready({ ...lead, source_snippet: "Revised proposal deadline: 05/31/2099" }), true);
});
