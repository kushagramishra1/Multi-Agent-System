import test from "node:test";
import assert from "node:assert/strict";
import { evaluate, options, plan, sectorOf } from "../src/lib/growth.mts";
import { estimate } from "../src/lib/conversion.mts";
import { discoverLeads } from "../src/lib/agents.mts";
const service = "Software development";
const profile = { Services: service, "Delivery capacity": "Yes", Country: "India", Years: "3" };
const privatePage = {
  title: "Alpha Labs",
  snippet: "Alpha Labs is seeking a software development vendor.",
  url: "https://alpha.example/request",
};
const official = {
  title: "Ministry of Transport",
  url: "https://example.gov.in/bid",
  snippet:
    "Ministry of Transport invites bids for software development. No eligibility restrictions. Submit via portal. Deadline 2099-01-01",
};
const score = (page, extra = "", seller = profile) =>
  evaluate({ ...page, snippet: page.snippet + " " + extra }, service, "India", seller, [], false);
test("private / explicit demand, missing contact, indirect hiring and missing capacity", () => {
  assert.equal(score(privatePage).status, "ELIGIBLE");
  assert.equal(score(privatePage).potential, "Contact needed");
  assert.equal(
    score({ ...privatePage, snippet: "Hiring software engineers after funding" }).status,
    "NEEDS_VERIFICATION",
  );
  assert.equal(score(privatePage, "", {}).status, "NEEDS_VERIFICATION");
  assert.equal(score(privatePage, "Minimum 4 years experience").status, "INELIGIBLE");
  assert.equal(score(privatePage, "ISO certification required").status, "NEEDS_VERIFICATION");
  assert.equal(
    score(privatePage).breakdown.reduce((n, r) => n + r.weight, 0),
    100,
  );
});
test("government / portal, turnover, deposit, experience and expired terms", () => {
  assert.equal(sectorOf(official), "government");
  assert.equal(score(official).status, "ELIGIBLE");
  assert.equal(score(official, "Minimum turnover INR 50000").status, "NEEDS_VERIFICATION");
  assert.equal(
    score(official, "EMD INR 10000", { ...profile, "EMD INR": "0" }).status,
    "INELIGIBLE",
  );
  assert.equal(score(official, "Minimum 5 years experience").status, "INELIGIBLE");
  assert.equal(
    score({ ...official, snippet: official.snippet.replace("2099", "2001") }).status,
    "EXPIRED",
  );
});
test("separate budgets and buyer selection withstand reversed model ranking", async () => {
  assert.deepEqual(plan(options(), 10), [
    ["private", 7],
    ["government", 3],
  ]);
  const calls = [];
  const tools = {
    growth: options(),
    version: "v2",
    log: async () => {},
    search: async (q) => {
      calls.push(q.limit);
      return [official, privatePage];
    },
    model: async () => ({
      candidates: [
        { index: 1, company: official.title, signal: official.snippet },
        { index: 0, company: privatePage.title, signal: privatePage.snippet },
        { index: 0, company: "Invented", signal: privatePage.snippet },
      ],
    }),
  };
  const result = await discoverLeads("software", "India", service, [], tools);
  assert.deepEqual(calls, [7, 3]);
  assert.deepEqual(
    result.buyers.map((b) => b.company),
    [privatePage.title, official.title],
  );
});
test("historical estimates use mature, pre-assessment outcomes and abstain on sparse cohorts", () => {
  const target = {
    id: "new",
    service,
    intelligence: { growth: { sector: "private", checkedAt: "2026-01-01" } },
  };
  const leads = Array.from({ length: 100 }, (_, i) => ({ ...target, id: String(i) }));
  const events = leads.flatMap(({ id }, i) => [
    { lead_id: id, kind: "Sent", created_at: i < 80 ? "2020-01-01" : "2023-01-01" },
    {
      lead_id: id,
      kind: "Positive reply",
      created_at: i % 2 ? "2027-01-01" : i < 80 ? "2020-01-02" : "2023-01-02",
    },
  ]);
  assert.match(estimate(target, leads, events)[0], /50%/);
  assert.match(estimate(target, leads.slice(1), events)[0], /insufficient/);
});

test("private pipeline saves a grounded preview only for a qualified seller", async () => {
  const { searchAndQualify } = await import("../src/lib/agents.mts");
  const project =
    "Alpha Labs is seeking a software development vendor for API integration and ongoing support";
  const source = { ...privatePage, snippet: project + ". Contact business@alpha.example" };
  for (const capacity of ["Yes", "No", "Unknown"]) {
    let saved;
    const tools = {
      version: "v2",
      growth: options({ sector: "private" }),
      seller: { ...profile, "Delivery capacity": capacity, "Company name": "Fixture Studio" },
      log: async () => {},
      search: async (q) => (q.discovery ? [source] : []),
      model: async (_, data) => {
        if (data.candidates)
          return { candidates: [{ index: 0, company: source.title, signal: project }] };
        if (data.pages)
          return {
            summary: project,
            hypothesis: "Review API scope",
            project,
            contactIndex: 0,
            email: "business@alpha.example",
          };
        assert.ok(data.excerpts);
        return {
          nextAction: "Verify scope",
          ratings: [
            "service_fit",
            "requirement_evidence",
            "buying_signals",
            "delivery_feasibility",
            "repeat_business",
            "company_suitability",
            "decision_maker_access",
          ].map((criterion) => ({
            criterion,
            rating: 4,
            excerptId: criterion === "decision_maker_access" ? 2 : 1,
          })),
        };
      },
    };
    const report = await searchAndQualify(
      { query: "software", market: "India", service },
      [],
      tools,
      async (result) => {
        saved = result;
        return true;
      },
    );
    assert.equal(report.outcomes[0].status, "scored");
    assert.equal(saved.intel.email, "business@alpha.example");
    assert.equal(Boolean(saved.intel.preview), capacity === "Yes");
    if (saved.intel.preview) {
      assert.ok(saved.intel.preview.body.includes(project));
      assert.ok(saved.intel.preview.body.endsWith("Fixture Studio"));
    }
    assert.equal(saved.body, undefined);
  }
});
