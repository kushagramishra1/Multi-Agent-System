import assert from "node:assert/strict";
import test from "node:test";
import { buildDiscoverySearch } from "../src/lib/discovery-query.mts";

test("builds a market-aware query from the selected Kryntel service", () => {
  const result = buildDiscoverySearch(
    "companies hiring an AI partner",
    "India",
    "AI and machine learning",
  );

  assert.ok(result);
  assert.equal(result.countryCode, "IN");
  assert.match(result.query, /companies hiring an AI partner/);
  assert.match(result.query, /AI implementation/);
  assert.match(result.query, /India/);
});

test("does not apply an arbitrary country when searching any market", () => {
  const result = buildDiscoverySearch(
    "SaaS teams seeking a development partner",
    "Any market",
    "Software development",
  );

  assert.ok(result);
  assert.equal(result.countryCode, undefined);
  assert.match(result.query, /SaaS MVP/);
});

test("rejects unsupported markets, services, and blank searches", () => {
  assert.equal(buildDiscoverySearch("buyers", "Unconfigured market", "Software development"), null);
  assert.equal(buildDiscoverySearch("buyers", "India", "Unapproved service"), null);
  assert.equal(buildDiscoverySearch("  ", "India", "Software development"), null);
});
