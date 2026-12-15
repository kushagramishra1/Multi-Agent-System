import test from "node:test";
import assert from "node:assert/strict";
import {
  orchestrate,
  outreachReady,
  searchAndQualify,
} from "../src/lib/agents.mts";
import { dailyReport } from "../src/lib/report.mts";
import { qualificationCriteria } from "../src/lib/qualification.mts";

const snippet =
  "Example Ltd requests a software development partner for a portal";
const selection = {
  candidates: [
    {
      index: 0,
      company: "Example Ltd",
      signal: "software development partner",
    },
  ],
};
function run(outputs) {
  return orchestrate("portal", "India", "Software development", [], {
    search: async () => [
      { title: "Request", url: "https://example.invalid", snippet },
    ],
    model: async () => outputs.shift(),
    log: async () => {},
  });
}
const review = {
  summary: snippet,
  hypothesis: "Check fit",
  nextAction: "Check source",
  contactIndex: 0,
  person: "Fake Person",
  email: "ghost@example.invalid",
  project: snippet,
  budget: "500",
  ratings: qualificationCriteria.map(({ id }) => ({
    criterion: id,
    rating: 3,
    evidence: snippet,
  })),
};
test("Reject unsupported buyers and evidence", async () => {
  assert.equal(
    await run([
      { candidates: [{ ...selection.candidates[0], company: "False" }] },
    ]),
    null,
  );
  await assert.rejects(
    run([
      selection,
      review,
      {
        ...review,
        ratings: [{ ...review.ratings[0], evidence: "invented text" }],
      },
    ]),
  );
});
test("Qualify a supported buyer and discard unsupported budget and contact", async () => {
  const result = await run([
    selection,
    review,
    review,
    { subject: "Portal", body: "word ".repeat(80) },
  ]);
  assert.equal(result.score, 75);
  assert.equal(result.intel.budget, "");
  assert.equal(result.intel.email, "");
  assert.equal(result.subject, "Portal");
});
test("Low signals and model failure leave evidence available without a draft", async () => {
  for (const ratings of [[], review.ratings]) {
    const result = await run([selection, review, { ...review, ratings }]);
    assert.equal(result.body, undefined);
    assert.equal(result.intel.signal, "software development partner");
  }
});
test("Report separates expenses from revenue and respects follow-up dates", () => {
  const event = {
    lead_id: "one",
    created_at: "2026-12-14T00:00Z",
    detail: "test",
    due: "2026-12-15",
    kind: "Follow-up",
  };
  const events = [
    event,
    { ...event, kind: "Revenue", amount: 500 },
    { ...event, kind: "Expense", amount: 20 },
    { ...event, kind: "Completed", created_at: "2026-12-16T00:00Z" },
  ];
  assert.match(dailyReport("2026-12-14", [], events).text, /500.00.*20.00/);
  assert.equal(dailyReport("2026-12-15", [], events).due.length, 1);
  assert.equal(dailyReport("2026-12-16", [], events).due.length, 0);
});

test("four separate agents hand validated facts, quotes and next actions downstream", async () => {
  const trace = [];
  const result = await orchestrate(
    "portal",
    "India",
    "Software development",
    [],
    {
      search: async () => [
        { title: "Request", url: "https://example.invalid", snippet },
      ],
      model: async (prompt, data) => {
        trace.push(data);
        return [
          selection,
          { ...review, ratings: [], summary: "Research summary" },
          { ...review, roleToApproach: "CTO", followUp: "Ask about scope" },
          { subject: "Portal", body: "word ".repeat(80) },
        ][trace.length - 1];
      },
      log: async () => {},
    },
  );
  assert.equal(trace.length, 4);
  assert.equal(trace[1].company, "Example Ltd");
  assert.equal(trace[2].summary, "Research summary");
  assert.equal(trace[3].target, "CTO");
  assert.equal(trace[3].score, 75);
  assert.equal(trace[3].reasons[0].source, "https://example.invalid");
  assert.equal(result.intel.followUp, "Ask about scope");
});
test("outreach needs company research, fit, requirement evidence and a qualified score", () => {
  assert.equal(outreachReady(null, 90, review.ratings), false);
  assert.equal(outreachReady(snippet, 59, review.ratings), false);
  for (const id of ["service_fit", "requirement_evidence"])
    assert.equal(
      outreachReady(
        snippet,
        90,
        review.ratings.filter((r) => r.criterion !== id),
      ),
      false,
    );
  assert.equal(outreachReady(snippet, 60, review.ratings), true);
});
test("invalid research prevents downstream model calls", async () => {
  const responses = [
    selection,
    { summary: "", hypothesis: "Check fit" },
    review,
  ];
  await assert.rejects(run(responses), /Invalid research/);
  assert.equal(responses.length, 1);
});

test("resolve numbered evidence from original pages and reject nonexistent references", async () => {
  const withExcerpt = (excerptId) => ({
    ...review,
    ratings: [{ criterion: "service_fit", rating: 3, excerptId }],
  });
  const result = await run([selection, review, withExcerpt(0)]);
  assert.equal(result.reasons[0].evidence, snippet);
  assert.equal(result.reasons[0].source, "https://example.invalid");
  await assert.rejects(
    run([selection, review, withExcerpt(999)]),
    /Invalid qualification/,
  );
});

test("Gemini numeric evidence references resolve even when the index is zero", async () => {
  const result = await run([
    selection,
    review,
    {
      ...review,
      ratings: [{ criterion: "service_fit", rating: 3, evidence: 0 }],
    },
  ]);
  assert.equal(result.reasons[0].evidence, snippet);
});

const campaign = {
  query: "portal",
  market: "India",
  service: "Software development",
};
test("automatic discovery deduplicates buyers, isolates failures and drafts only after qualification", async () => {
  const names = [
    "Existing",
    "Saved",
    "Alpha",
    "Weak",
    "Failure",
    "Later",
    "Alpha",
  ];
  const sources = names.map((company, index) => ({
    title: company,
    url: "https://example.invalid/" + index,
    snippet: company + " requests a software development partner for a portal",
  }));
  const saved = [];
  const trace = [];
  const report = await searchAndQualify(
    campaign,
    [
      {
        company_name: " existing ",
        source_url: sources[1].url + "?utm_source=x",
      },
    ],
    {
      search: async () => sources,
      log: async () => {},
      model: async (prompt, data) => {
        if (data.candidates)
          return {
            candidates: names.map((company, index) => ({
              company,
              index,
              signal: "software development partner",
            })),
          };
        const { company } = data;
        trace.push(company);
        assert.ok(["Alpha", "Weak", "Failure"].includes(company));
        if (data.pages) {
          assert.equal(data.pages[0].title, company);
          if (company === "Failure") throw Error("private provider response");
          return {
            summary: company + " public facts",
            hypothesis: "Check scope",
          };
        }
        assert.equal(data.summary, company + " public facts");
        if (data.excerpts)
          return {
            nextAction: "Review public evidence",
            ratings:
              company === "Weak"
                ? []
                : review.ratings.map((r) => ({
                    ...r,
                    evidence: sources[2].snippet,
                  })),
          };
        assert.equal(company, "Alpha");
        assert.equal(data.score, 75);
        return { subject: "Portal", body: "word ".repeat(80) };
      },
    },
    async (result) => {
      saved.push(result);
      return true;
    },
  );
  assert.deepEqual(
    report.outcomes.map((r) => r.status),
    ["scored", "scored", "failed"],
  );
  assert.equal(report.outcomes[0].qualified, true);
  assert.equal(report.outcomes[1].qualified, false);
  assert.equal(report.deferred, 1);
  assert.equal(report.sources.length, 7);
  assert.equal(trace.length, 6);
  assert.doesNotMatch(JSON.stringify(report), /private provider response/);
  assert.equal(saved.length, 2);
  assert.equal(saved.find((r) => r.company === "Alpha").subject, "Portal");
  assert.equal(saved.find((r) => r.company === "Weak").body, undefined);
});

test("a guide without a named buyer is retained as a source only", async () => {
  const source = {
    title: "Modernisation guide",
    snippet: "Learn about legacy software upgrades",
    url: "https://example.invalid/guide",
  };
  let calls = 0;
  const report = await searchAndQualify(
    campaign,
    [],
    {
      search: async () => [source],
      log: async () => {},
      model: async () => {
        calls++;
        return {
          candidates: [
            { company: "Invented buyer", index: 0, signal: source.snippet },
          ],
        };
      },
    },
    async () => assert.fail("Must not save"),
  );
  assert.equal(calls, 1);
  assert.deepEqual(report.sources, [source]);
  assert.deepEqual(report.outcomes, []);
});

test("provider limits defer unstarted buyers and preserve earlier scores", async () => {
  let calls = 0;
  const report = await searchAndQualify(
    campaign,
    [],
    {
      search: async () =>
        ["One", "Two", "Three"].map((company) => ({
          title: company,
          snippet,
          url: "https://example.invalid/" + company,
        })),
      log: async () => {},
      model: async (prompt, data) => {
        calls++;
        if (data.candidates)
          return {
            candidates: ["One", "Two", "Three"].map((company, index) => ({
              company,
              index,
              signal: "software development partner",
            })),
          };
        if (data.company === "Two")
          throw Object.assign(Error("rate limit"), { status: 429 });
        return { ...review, ratings: [] };
      },
    },
    async () => true,
  );
  assert.equal(calls, 4);
  assert.deepEqual(
    report.outcomes.map((row) => row.status),
    ["scored", "failed"],
  );
  assert.match(report.outcomes[1].message, /limit reached/);
  assert.equal(report.deferred, 1);
});
