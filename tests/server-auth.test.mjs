import test from "node:test";
import assert from "node:assert/strict";
import { verifyBearerUser } from "../src/lib/server-auth.ts";

test("workspace authorization checks Supabase identity and membership with the caller token", async (t) => {
  const env = { ...process.env };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.example.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-key";
  t.after(() => {
    for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
  });

  const calls = [];
  const responses = [
    new Response(null, { status: 401 }),
    new Response(null, { status: 503 }),
    Response.json({ id: "user" }), Response.json([]),
    Response.json({ id: "user" }), Response.json([{ workspace_id: "workspace" }]),
  ];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: new URL(url), authorization: new Headers(init.headers).get("authorization") });
    return responses.shift();
  });
  const request = new Request("https://example.invalid", { headers: { Authorization: "Bearer test-token" } });
  assert.equal((await verifyBearerUser(new Request(request.url))).status, 401);
  assert.equal(calls.length, 0);
  assert.equal((await verifyBearerUser(request)).status, 401);
  assert.equal((await verifyBearerUser(request)).status, 502);
  assert.equal((await verifyBearerUser(request)).status, 403);
  assert.equal((await verifyBearerUser(request)).userId, "user");
  assert.equal(calls.length, 6);
  assert.ok(calls.every(call => call.authorization === "Bearer test-token"));
  assert.equal(calls[5].url.pathname, "/rest/v1/workspace_members");
  assert.equal(calls[5].url.searchParams.get("user_id"), "eq.user");
});
