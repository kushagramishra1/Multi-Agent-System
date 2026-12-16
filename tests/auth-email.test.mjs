import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { passwordLogin, signupAlreadyRegistered, duplicateEmail, authError, requestEmail, verifyEmailCode } from "../src/lib/auth-email.mts";

for (const template of ["confirmation", "magic_link", "recovery", "reauthentication"]) test(template + " emails contain a one-time code and no verification link", () => {
  const html = readFileSync(new URL("../supabase/templates/" + template + ".html", import.meta.url), "utf8");
  assert.match(html, /{{\s*\.Token\s*}}/);
  assert.doesNotMatch(html, /ConfirmationURL|TokenHash|<a\b|https?:\/\//i);
});

test("signup and recovery send only to the entered email", async () => {
  const calls = [];
  const auth = {
    resetPasswordForEmail: (...args) => calls.push(["reset", ...args]),
    resend: (...args) => calls.push(["resend", ...args]),
  };
  const email = "account@example.invalid";
  const url = "https://app.example.invalid";
  for (const mode of ["recovery", "signup"]) await requestEmail(auth, mode, email, url);
  assert.deepEqual(calls, [
    ["reset", email, { redirectTo: url }],
    ["resend", { email, type: "signup", options: { emailRedirectTo: url } }],
  ]);
});

test("auth errors explain delivery, verification and credential failures without raw provider details", () => {
  assert.match(authError({ code: "email_address_not_authorized" }), /SMTP/);
  assert.match(authError({ status: 429 }), /quota/);
  assert.match(authError({ code: "otp_expired" }), /newest/);
  assert.match(authError({ code: "invalid_credentials" }), /Invalid credentials/);
  assert.match(authError({ code: "email_not_confirmed" }), /Confirm/);
  assert.doesNotMatch(authError({ status: 500, message: "private" }), /private/);
});

test("code verification preserves leading zeros and separates signup and password recovery", async () => {
  const calls = [];
  const auth = { verifyOtp: data => calls.push(data) };
  for (const type of ["recovery", "signup"]) {
    await verifyEmailCode(auth, type, " test@example.invalid ", "01 23 45");
    assert.deepEqual(calls.at(-1), { type, email: "test@example.invalid", token: "012345" });
  }
  for (const token of ["12345", "1234567", "12345678", "1234567890", "12x456", ""]) {
    assert.throws(() => verifyEmailCode(auth, "signup", "test@example.invalid", token), RangeError);
  }
  assert.equal(calls.length, 2);
});

test("duplicate registrations never prompt for an unsent signup code", () => {
  assert.equal(signupAlreadyRegistered({ identities: [] }), true);
  assert.equal(signupAlreadyRegistered({ identities: [{}] }), false);
  for (const code of ["email_exists", "user_already_exists"])
    assert.equal(authError({ code }), duplicateEmail);
});

test("password sign-in trims only the identifier and uses a single credentials error", async () => {
  const auth = { signInWithPassword: async values => {
    assert.deepEqual(values, { email: "test@example.invalid", password: " pass " });
    return { error: { code: "invalid_credentials" } };
  }};
  for (const input of [" test@example.invalid ", "bad@", " "])
    assert.equal(await passwordLogin(auth, input, " pass "), "Invalid credentials.");
  assert.equal(authError({ code: "user_not_found" }), "Invalid credentials.");
});

test("username sign-in only installs a successful session", async t => {
  const tokens = { access_token: "access", refresh_token: "refresh" };
  let sessions = 0;
  const auth = { setSession: async data => {
    assert.deepEqual(data, tokens);
    sessions++;
    return { error: null };
  }};
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "/api/auth/username");
    return JSON.parse(init.body).username === "test" ? Response.json(tokens) : new Response(null, { status: 401 });
  });
  assert.equal(await passwordLogin(auth, "unknown", "pass"), "Invalid credentials.");
  assert.equal(await passwordLogin(auth, "test", "pass"), "");
  assert.equal(sessions, 1);
});
