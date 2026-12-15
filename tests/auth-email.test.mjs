import assert from "node:assert/strict";
import test from "node:test";
import { authError, requestEmail } from "../src/lib/auth-email.mts";

test("email actions use distinct Supabase flows and cannot register a user through login", async () => {
  const calls = [];
  const auth = {
    resetPasswordForEmail: (...args) => calls.push(["reset", ...args]),
    resend: (...args) => calls.push(["resend", ...args]),
    signInWithOtp: (...args) => calls.push(["login", ...args]),
  };
  const email = "account@example.invalid";
  const url = "https://app.example.invalid";
  for (const mode of ["recovery", "signup", "email"]) await requestEmail(auth, mode, email, url);
  assert.deepEqual(calls, [
    ["reset", email, { redirectTo: url }],
    ["resend", { email, type: "signup", options: { emailRedirectTo: url } }],
    ["login", { email, options: { shouldCreateUser: false, emailRedirectTo: url } }],
  ]);
});

test("auth errors explain delivery, verification and credential failures without raw provider details", () => {
  assert.match(authError({ code: "email_address_not_authorized" }), /SMTP/);
  assert.match(authError({ status: 429 }), /quota/);
  assert.match(authError({ code: "otp_expired" }), /newest/);
  assert.match(authError({ code: "invalid_credentials" }), /Forgot password/);
  assert.match(authError({ code: "email_not_confirmed" }), /Confirm/);
  assert.doesNotMatch(authError({ status: 500, message: "private" }), /private/);
});
