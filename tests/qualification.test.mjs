import assert from "node:assert/strict";
import test from "node:test";
import { qualificationCriteria, qualificationScoreFor } from "../src/lib/qualification.mts";

test("seven equal criteria round consistently across the entire rubric", () => {
  assert.equal(new Set(qualificationCriteria.map(c => c.id)).size, 7);
  for (let total = 0; total <= 28; total++) {
    const ratings = Object.fromEntries(qualificationCriteria.map(({id}, i) =>
      [id, Math.min(4, Math.max(0, total - i * 4))]));
    assert.equal(qualificationScoreFor(ratings), Math.round(total * 100 / 28));
  }
  assert.equal(qualificationScoreFor({ unrelated: 4 }), 0);
  assert.equal(qualificationScoreFor({ service_fit: 4 }), 14);
});
