import test from "node:test";
import assert from "node:assert/strict";
import { orchestrate, outreachReady } from "../src/lib/agents.mts";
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
