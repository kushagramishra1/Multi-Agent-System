import type { SupabaseClient } from "@supabase/supabase-js";

export type Challenge = "signup" | "recovery";
type Client = SupabaseClient["auth"];

export const duplicateEmail = "This email is already registered. Sign in or reset your password.";

export function signupAlreadyRegistered(user: { identities?: unknown[] } | null) {
  return user?.identities?.length === 0;
}

export async function passwordLogin(auth: Client, identifier: string, password: string) {
  const username = identifier.trim();
  if (!username || !password) return "Invalid credentials.";
  if (username.includes("@")) {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(username)) return "Invalid credentials.";
    const { error } = await auth.signInWithPassword({ email: username, password });
    return error ? authError(error) : "";
  }
  const response = await fetch("/api/auth/username", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (response.status === 401) return "Invalid credentials.";
  if (!response.ok) return response.status === 429 ? authError({ status: 429 }) :
    "Username sign-in is unavailable. Try your full email address.";
  const { error } = await auth.setSession(await response.json());
  return error ? authError(error) : "";
}

export async function requestEmail(auth: Client, type: Challenge, email: string, redirect: string) {
  if (type === "recovery") return auth.resetPasswordForEmail(email, { redirectTo: redirect });
  return auth.resend({ type, email, options: { emailRedirectTo: redirect } });
}

export function verifyEmailCode(auth: Client, type: Challenge, email: string, input: string) {
  const token = input.replace(/\s/g, "");
  if (!/^[0-9]{6}$/.test(token)) throw new RangeError("Enter the 6-digit code from the latest email.");
  return auth.verifyOtp({ type, email: email.trim(), token });
}

export function authError(error: { code?: string; status?: number; message?: string }) {
  if (error.status === 429 || error.code === "over_email_send_rate_limit")
    return "Too many requests. Wait before trying again. Repeated failures may mean the email quota is exhausted.";
  switch (error.code) {
    case "user_already_exists":
    case "email_exists":
      return duplicateEmail;
    case "invalid_credentials":
    case "user_not_found":
    case "email_address_invalid":
      return "Invalid credentials.";
    case "email_not_confirmed":
      return "Confirm your email before signing in. You can request another confirmation below.";
    case "otp_expired":
      return "Verification failed or expired. Use the newest email or request another one.";
    case "email_address_not_authorized":
      return "Email delivery is restricted. Ask the workspace administrator to check the Supabase SMTP settings.";
    case "same_password":
      return "Choose a different password from your current one.";
    case "weak_password":
      return "Choose a stronger password with at least 8 characters, including letters, numbers and symbols.";
    case "otp_disabled":
    case "signup_disabled":
      return "Email sign-in is unavailable for this request. Check your email address and try again.";
    default:
      if (error.status && error.status >= 500)
        return "The authentication service could not complete this request. Ask the administrator to check Auth and email delivery logs.";
      return "Could not complete authentication. Check your details and connection, then try again.";
  }
}
