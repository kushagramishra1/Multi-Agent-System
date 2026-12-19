import test from "node:test";
import assert from "node:assert/strict";
import {
  sourceLimits,
  sourceRequests,
  sourcePrompt,
  validSourceLimit,
} from "../src/lib/source-budget.mts";
import { runDiscoveryBatches } from "../src/lib/discovery-batches.mts";
import { interpret, settings } from "../src/lib/command.mts";
import { parseFilters } from "../src/lib/filters.mts";
import { options, sectorQuery } from "../src/lib/growth.mts";
import { discoverLeads, searchAndQualify } from "../src/lib/agents.mts";

const base = { service: "Software development", market: "India", growth: options() };
test("only the dropdown's 10–100 budgets are valid for filters and API requests", () => {
  const filters = {
    service: base.service,
    country: base.market,
    buyingIntent: "Any intent",
    companyType: "",
    industry: "",
  };
  for (const maxResults of [...sourceLimits, 0, 5, 11, 99, 101, 110, "100", null, NaN]) {
    const valid =
      typeof maxResults === "number" &&
      maxResults > 0 &&
      maxResults <= 100 &&
      maxResults % 10 === 0;
    assert.equal(validSourceLimit(maxResults), valid);
    assert.equal(!!parseFilters({ ...filters, maxResults }), valid);
  }
});
test("a source budget never sets a lead target and can be edited independently", () => {
  const p = interpret(
    "Find 5 private hospitals in Canada looking for software development. Check 100 sources.",
    base,
  );
  assert.equal(p.filters.maxResults, 100);
  assert.equal(p.growth.target, 5);
  assert.equal(p.market, "Canada");
  assert.equal(p.growth.sector, "private");
  assert.doesNotMatch(p.prompt, /100 sources/);
  assert.equal(interpret("Find 100 companies in the UK", base).filters.maxResults, 10);
  assert.equal(
    interpret("Find companies in India", { ...base, maxResults: 80 }).filters.maxResults,
    80,
  );
  assert.equal(sourcePrompt("Search 40 sources for AI projects").query, "AI projects");
  assert.equal(sourcePrompt("Find hospitals, source limit: 30").limit, 30);
  const mixed = interpret("Find private and government buyers. Check 40 sources. Healthcare", base);
  assert.equal(mixed.growth.sector, "both");
  assert.equal(mixed.prompt, "Find private and government buyers. Healthcare");
  assert.equal(interpret("Find private tenders in Canada", base).growth.sector, "private");
  assert.throws(() => sourcePrompt("Scan 101 sources"), /source limit/);
});
test("no fixed split shares the full source limit and preserves manual percentages", () => {
  const mixed = options({ share: null });
  assert.deepEqual(options(JSON.parse(JSON.stringify(mixed))), mixed);
  assert.equal(interpret("Find buyers in both sectors", { ...base, growth: mixed }).growth.share, null);
  assert.deepEqual(sourceRequests(mixed, 10, 1), [{ sector: "both", limit: 10, variant: 0 }]);
  for (const total of sourceLimits) {
    const requests = sourceRequests(mixed, total);
    assert.ok(requests.every(r => r.sector === "both" && r.limit === 10));
    const queries = requests.map(r => sectorQuery("software", r.sector, r.variant));
    assert.equal(new Set(queries).size, total / 10);
    assert.ok(queries.every(q => !q.includes("-site:gov") && !q.includes("-tender")));
  }
  assert.deepEqual(sourceRequests(options({ share: 90 }), 20).map(r => r.limit), [9, 2, 9]);
  for (const sector of ["private", "government"]) {
    assert.deepEqual(sourceRequests(options({ sector, share: null }), 10), [{ sector, limit: 10, variant: 0 }]);
  }
});
test("a mixed query accepts both sectors and keeps relevance order", async () => {
  const pages = [
    {title: "City of Dallas", url: "https://dallas.gov/rfp"},
    {title: "City of Boston", url: "https://boston.gov/rfp"},
    {title: "Alpha Labs", url: "https://alpha.example/rfp"},
  ].map(p => ({ ...p, snippet: p.title + " invites bids for software development." }));
  const calls = [];
  const result = await discoverLeads("software", base.market, base.service, [], {
    growth: options({ share: null }),
    log: async () => {},
    search: async request => { calls.push(request); return pages; },
    model: async (_, { candidates }) => ({
      candidates: candidates.map(({index, title, snippet}) => ({ index, company: title, signal: snippet })),
    }),
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].discovery.sector, "both");
  assert.deepEqual(result.buyers.map(b => b.company), pages.map(p => p.title));
});
test("each budget uses distinct provider queries of at most ten results", () => {
  for (const sector of ["both", "private", "government"])
    for (const total of sourceLimits) {
      const requests = sourceRequests(options({ sector }), total);
      assert.equal(
        requests.reduce((n, r) => n + r.limit, 0),
        total,
      );
      assert.ok(requests.every((r) => r.limit > 0 && r.limit <= 10));
      const queries = requests.map((r) => sectorQuery("software", r.sector, r.variant));
      assert.equal(new Set(queries).size, queries.length);
      if (sector === "both")
        assert.equal(
          requests.filter((r) => r.sector === "private").reduce((n, r) => n + r.limit, 0),
          (total * 7) / 10,
        );
    }
  assert.equal(sourceRequests(options(), 100, 4).length, 4);
});
test("scheduled candidate limits apply after source review and query limits still apply", async () => {
  let queries = 0;
  let reviewed = 0;
  const { sources, buyers } = await discoverLeads(
    "software",
    base.market,
    base.service,
    [],
    {
      settings: settings({ queries: 2, buyers: 1 }),
      growth: options({ sector: "private" }),
      log: async () => {},
      search: async ({ limit }) => {
        const page = ++queries;
        return Array.from({ length: limit }, (_, i) => ({
          title: page === 1 ? "Supplier directory" : i === 0 ? "Acme" : "Beta",
          snippet: "Seeking software vendor",
          url: "https://buyer.example/" + page + "/" + i,
        }));
      },
      model: async (_, { candidates }) => {
        reviewed += candidates.length;
        return {
          candidates: candidates
            .filter((c) => c.title !== "Supplier directory")
            .map((c) => ({
              index: c.index,
              company: c.title,
              signal: c.snippet,
              kind: "project",
            })),
        };
      },
    },
    [],
    100,
  );
  assert.equal(queries, 2);
  assert.equal(reviewed, 20);
  assert.equal(sources.length, 20);
  assert.equal(buyers.length, 1);
  assert.equal(buyers[0].source.url, "https://buyer.example/2/0");
});
test("100-source interactive discovery actually checks all 100 with bounded model inputs", async () => {
  let sequence = 0,
    reviewed = 0;
  const pages = [];
  const report = await runDiscoveryBatches(
    base.growth,
    100,
    () => false,
    async (sourcePage) => {
      pages.push(sourcePage);
      return searchAndQualify(
        { ...base, query: "software", maxResults: 100 },
        [],
        {
          version: "v2",
          growth: base.growth,
          sourcePage,
          log: async () => {},
          search: async ({ limit, discovery }) =>
            Array.from({ length: limit }, () => ({
              title: "Fixture company",
              snippet: "Seeking software vendor",
              url:
                "https://buyer." +
                (discovery.sector === "private" ? "example" : "gov") +
                "/" +
                ++sequence,
            })),
          model: async (_, data) => {
            assert.ok(data.candidates.length <= 10);
            reviewed += data.candidates.length;
            return { candidates: [] };
          },
        },
        async () => assert.fail("No candidates should be invented"),
      );
    },
    async () => {},
  );
  assert.deepEqual(pages, [0, 1, 2, 3, 4]);
  assert.equal(reviewed, 100);
  assert.equal(report.sources.length, 100);
  assert.equal(report.outcomes.length, 0);
});
test("tracking duplicates, cancellation and a failed buyer do not cause extra searches", async () => {
  const page = {
    sources: [{ url: "https://a.example/" }, { url: "https://a.example/?utm_campaign=1" }],
    message: "",
    outcomes: [],
    deferred: 1,
  };
  let count = 0;
  const result = await runDiscoveryBatches(
    options(),
    100,
    () => count === 1,
    async () => {
      count++;
      return page;
    },
    async () => {},
  );
  assert.equal(count, 1);
  assert.equal(result.sources.length, 1);
  await runDiscoveryBatches(
    options(),
    100,
    () => false,
    async () => {
      count++;
      return { ...page, outcomes: [{ status: "failed" }] };
    },
    async () => {},
  );
  assert.equal(count, 2);
});
