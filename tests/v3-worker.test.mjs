import test from "node:test";
import assert from "node:assert/strict";
import { authorizedTick, workerKinds } from "../src/lib/v3/worker.mts";
test("dedicated worker credential and explicit capabilities are required", () => {
  const env = {
    ENABLE_V3: "true",
    ENABLE_V3_WORKER: "true",
    ENABLE_AUTOMATED_DISCOVERY: "true",
    ENABLE_CAMPAIGN_PLANNER: "true",
    ENABLE_INBOX_SYNC: "true",
    ENABLE_EMAIL_VERIFICATION: "true",
    ENABLE_CONTACT_ENRICHMENT: "true",
    V3_WORKER_SECRET: "x".repeat(48),
  };
  assert.deepEqual(workerKinds({}), []);
  assert.deepEqual(workerKinds({ ...env, VERCEL_ENV: "preview" }), []);
  assert.deepEqual(workerKinds(env), ["queue", "verify", "sync"]);
  assert.ok(authorizedTick(env, "Bearer " + env.V3_WORKER_SECRET));
  assert.equal(authorizedTick(env, "Bearer incorrect"), false);
  assert.equal(authorizedTick({}, "Bearer undefined"), false);
  const live = {
    ...env,
    ENABLE_V3_QUALIFICATION: "true",
    ENABLE_V3_OUTREACH: "true",
    ENABLE_EMAIL_SENDING: "true",
    ENABLE_FOLLOWUPS: "true",
    V3_DRY_RUN: "false",
    V3_LIVE_SENDING: "true",
    VERCEL_ENV: "production",
  };
  assert.ok(!workerKinds(live).includes("followup"));
  assert.ok(workerKinds({ ...live, V3_BACKGROUND_FOLLOWUPS: "true" }).includes("followup"));
  assert.ok(
    !workerKinds({ ...live, V3_BACKGROUND_FOLLOWUPS: "true", V3_DRY_RUN: "true" }).includes("followup"),
  );
});
