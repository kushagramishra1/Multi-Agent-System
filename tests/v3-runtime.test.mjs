import { test } from "node:test";
import assert from "node:assert/strict";
import { runtime, candidates } from "../src/lib/v3/runtime.ts";
import { osmRows } from "../src/lib/v3/discovery.mts";

test("local campaign to map research persists an unqualified lead only in the requested workspace", async () => {
  const env = { ...process.env };
  try {
    process.env.ENABLE_V3 = "true";
    process.env.ENABLE_PRIVATE_DISCOVERY = "true";
    process.env.ENABLE_V3_QUALIFICATION = "true";
    process.env.ENABLE_BUYING_SIGNALS = "true";
    process.env.ENABLE_CONTACT_ENRICHMENT = "true";
    process.env.ENABLE_V3_OUTREACH = "true";
    for (const k of [
      "GEMINI_API_KEY",
      "TAVILY_API_KEY",
      "OLLAMA_MODEL",
      "ENABLE_EMAIL_VERIFICATION",
      "ENABLE_WEBSITE_RESEARCH",
    ])
      delete process.env[k];
    let record;
    const db = {
      from(name) {
        assert.equal(name, "leads");
        return {
          insert: async (row) => {
            record = row;
            return { error: null };
          },
          select() {
            return this;
          },
          eq(k, v) {
            assert.equal(record[k], v);
            return this;
          },
          maybeSingle: async () => ({ data: { id: "fixture", revision: 0 } }),
        };
      },
    };
    const t = runtime(db, "tenant-a");
    const { plan } = await t.planFor("Find 5 private schools in Delhi", {});
    const imports = osmRows(
      [
        {
          id: 1,
          type: "node",
          lat: 28.6,
          lon: 77.2,
          tags: { name: "Sample school", amenity: "school", email: "office@school.example" },
        },
      ],
      plan,
      [28, 77, 29, 78],
      5,
    );
    const buyers = await t.search(plan, {}, "map", 5, imports);
    const todo = candidates(buyers, plan, []);
    assert.equal(todo.length, 1);
    assert.equal(candidates(buyers, plan, buyers).length, 0);
    await assert.rejects(t.research(db, plan, {}, todo[0].input.buyer, async () => false));
    assert.equal(record, undefined);
    const r = await t.research(db, plan, {}, todo[0].input.buyer, async () => true);
    assert.equal(record.workspace_id, "tenant-a");
    assert.equal(r.contacts[0].email, "office@school.example");
    assert.equal(r.review.qualified, false);
    assert.equal(r.draft, undefined);
  } finally {
    process.env = env;
  }
});
