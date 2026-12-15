import test from "node:test";
import assert from "node:assert/strict";
import { sourceKey, validDraft } from "../src/lib/evidence.mts";

test("source keys preserve path and query but ignore fragments and host case", () => {
  assert.equal(sourceKey("https://EXAMPLE.org#about"), sourceKey("https://example.org/"));
  assert.notEqual(sourceKey("https://example.org/A"), sourceKey("https://example.org/a"));
  assert.notEqual(sourceKey("https://example.org/?id=1"), sourceKey("https://example.org/?id=2"));
  for (const value of ["javascript:void(0)", "https://user:pass@example.org", "invalid", "https://"]) {
    assert.equal(sourceKey(value), null);
  }
});

test("draft validator enforces the requested word count and a single-line subject", () => {
  const draft = { subject: "Review", body: "word ".repeat(70) };
  assert.equal(validDraft(draft), true);
  assert.equal(validDraft({ ...draft, body: "word ".repeat(120) }), true);
  for (const body of [null, {}, "word ".repeat(69), "word ".repeat(121)]) {
    assert.equal(validDraft({ ...draft, body }), false);
  }
  for (const subject of [" ", "a\nb", "a".repeat(251)]) {
    assert.equal(validDraft({ ...draft, subject }), false);
  }
});
test("flag unrelated company evidence while accepting a matching domain", async () => {
  const { sourceMentionsCompany } = await import("../src/lib/evidence.mts");
  assert.equal(sourceMentionsCompany("Kryntel.ai", "IT", "Softura cuts costs", "https://softura.com"), false);
  assert.equal(sourceMentionsCompany("Kryntel.ai", "IT", "Legacy systems", "https://www.kryntel.ai/"), true);
});
