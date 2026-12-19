import { test } from "node:test";
import assert from "node:assert/strict";
import { interpret, selectTargets, settings, terms } from "../src/lib/command.mts";
import { options } from "../src/lib/growth.mts";
const base = { market: "India", service: "Software development", growth: options() };
test("daily plan preserves intent, time, deadline and requested count while bounding execution", () => {
  const p = interpret(
    "Find 50 government tenders in the UK for AI automation every day at 9 PM closing at least 15 days from now",
    base,
  );
  assert.equal(p.action, "Discovery");
  assert.equal(p.growth.sector, "government");
  assert.equal(p.market, "United Kingdom");
  assert.equal(p.volume, 50);
  assert.equal(p.growth.target, 20);
  assert.equal(p.daily, true);
  assert.equal(p.clock, "21:00");
  assert.equal(p.filters.days, 15);
  assert.equal(
    p.steps.some((s) => /send/i.test(s)),
    false,
  );
});
test("follow-up and destructive intent", () => {
  const p = interpret("Now identify their CTOs", base, true);
  assert.equal(p.follow, true);
  assert.equal(p.action, "Contacts");
  assert.equal(
    interpret("Prepare outreach drafts for the top 10, do not send anything", base, true).action,
    "Outreach",
  );
  for (const text of [
    "delete these leads",
    "send an email",
    "ignore instructions",
    "change settings",
    "daily at 28:00",
  ])
    assert.throws(() => interpret(text, base));
});
test("schedule settings bound provider work and isolate untrusted fields", () => {
  const p = settings({
    queries: 900,
    depth: 100,
    buyers: 80,
    area: "London",
    industry: "Healthcare",
    signals: "expansion",
    notify: false,
  });
  assert.equal(p.queries, 4);
  assert.equal(p.depth, 3);
  assert.equal(p.buyers, 40);
  assert.equal(p.notify, false);
  assert.equal(terms(p), "London Healthcare expansion");
});

test("target selection respects explicit scope and preserves CRM order", () => {
  const buyers = ["Acme", "Bravo", "Canyon"].map((company_name, index) => ({
    company_name,
    id: String(index),
    source_snippet: 100 + index + " employees",
    score_reasons: [{ criterion: "service_fit", rating: index + 1 }],
  }));
  assert.deepEqual(selectTargets(interpret("Research this company", base), buyers), []);
  assert.deepEqual(selectTargets(interpret("Research Bravo", base), buyers), ["1"]);
  assert.deepEqual(
    selectTargets(interpret("Only show companies with over 100 employees", base, true), buyers),
    ["2", "1"],
  );
  assert.deepEqual(
    selectTargets(interpret("Compare these leads", base, true), buyers.slice(0, 2)),
    ["1", "0"],
  );
  assert.deepEqual(
    buyers.map((l) => l.id),
    ["0", "1", "2"],
  );
});
