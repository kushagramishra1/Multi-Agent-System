import type { SupabaseClient } from "@supabase/supabase-js";

export type Challenge = "signup" | "recovery" | "email";
type Client = SupabaseClient["auth"];

export async function requestEmail(auth: Client, type: Challenge, email: string, redirect: string) {
  if (type === "recovery") return auth.resetPasswordForEmail(email, { redirectTo: redirect });
  if (type === "signup") return auth.resend({ type, email, options: { emailRedirectTo: redirect } });
  return auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirect } });
}

export function verifyEmailCode(auth: Client, type: Challenge, email: string, input: string) {
  const token = input.replace(/\s/g, "");
  if (!/^[0-9]{6,10}$/.test(token)) throw new RangeError("Enter the numeric code from the latest email.");
  return auth.verifyOtp({ type, email: email.trim(), token });
}

export function authError(error: { code?: string; status?: number; message?: string }) {
  if (error.status === 429 || error.code === "over_email_send_rate_limit")
    return "Too many requests. Wait before trying again. Repeated failures may mean the email quota is exhausted.";
  switch (error.code) {
    case "invalid_credentials":
      return "Check your email and password, or use Forgot password. New users must confirm their email first.";
    case "email_not_confirmed":
      return "Confirm your email before signing in. You can request another confirmation below.";
    case "otp_expired":
      return "That code or link is invalid or expired. Use the newest email or request another one.";
    case "email_address_not_authorized":
      return "Email delivery is restricted. Ask the workspace administrator to check the Supabase SMTP settings.";
    case "same_password":
      return "Choose a different password from your current one.";
    case "weak_password":
      return "Choose a stronger password with at least 8 characters, including letters, numbers and symbols.";
    case "user_not_found":
    case "otp_disabled":
    case "signup_disabled":
      return "Email sign-in is unavailable for this request. Check the address or use password sign-in.";
    default:
      if (error.status && error.status >= 500)
        return "The authentication service could not complete this request. Ask the administrator to check Auth and email delivery logs.";
      return "Could not complete authentication. Check your details and connection, then try again.";
  }
}
