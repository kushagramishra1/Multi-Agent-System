"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { authError, duplicateEmail, passwordLogin, requestEmail, signupAlreadyRegistered, verifyEmailCode, type Challenge } from "@/lib/auth-email.mts";

const screens = {
  password: ["Welcome back", "Sign in"],
  register: ["Create your workspace", "Create account"],
  recovery: ["Forgot password?", "Send reset code"],
  signup: ["Confirm your account", "Resend signup code"],
  verify: ["Check your inbox", "Verify code"],
  reset: ["Choose a new password", "Update password"],
} as const;

type Screen = keyof typeof screens;
type Props = { onClose: () => void; initialMessage?: string; recoveryEmail?: string };

export function AuthDialog({ onClose, initialMessage = "", recoveryEmail }: Props) {
  const client = getSupabaseClient();
  const [screen, setScreen] = useState<Screen>(recoveryEmail ? "reset" : "password");
  const [email, setEmail] = useState(recoveryEmail ?? "");
  const [workspace, setWorkspace] = useState("");
  const [visibleScreen, reveal] = useState<Screen|null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [challenge, setChallenge] = useState<Challenge>("signup");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(initialMessage);
  const [wait, setWait] = useState(0);
  const [title, submitLabel] = screens[screen];

  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  function change(next: Screen) {
    if (screen === "password" && !email.includes("@")) setEmail("");
    setMessage("");
    setPassword("");
    setConfirm("");
    setToken("");
    setScreen(next);
  }

  function checkInbox(type: Challenge) {
    setChallenge(type);
    setEmail(email.trim());
    setWait(60);
    change("verify");
  }

  async function resend() {
    if (!client || wait || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await requestEmail(client.auth, challenge, email.trim(),
        process.env.NEXT_PUBLIC_APP_URL || window.location.origin);
      if (error) return setMessage(authError(error));
      checkInbox(challenge);
      setMessage("Use the code in the newest email.");
    } catch {
      setMessage("Could not reach the authentication service. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || busy) return;
    const address = email.trim();
    const auth = client.auth;
    const redirect = process.env.NEXT_PUBLIC_APP_URL || window.location.origin;
    setBusy(true);
    setMessage("");
    try {
      if (screen === "reset") {
        if (password !== confirm) return setMessage("The passwords do not match.");
        const { data, error } = await auth.getUser();
        if (error || data.user?.email !== recoveryEmail) {
          return setMessage("This reset session expired. Cancel and request a fresh reset email.");
        }
        const updated = await auth.updateUser({ password });
        if (updated.error) return setMessage(authError(updated.error));
        onClose();
        return;
      }
      if (screen === "verify") {
        const { data, error } = await verifyEmailCode(auth, challenge, address, token);
        if (error) return setMessage(authError(error));
        if (!data.session) setMessage("The session could not be established. Request a new email.");
        // PASSWORD_RECOVERY opens the reset form in Dashboard. Other events sign in.
        return;
      }
      if (screen === "password") {
        setMessage(await passwordLogin(auth, address, password));
        return;
      }
      if (screen === "register") {
        const { data, error } = await auth.signUp({
          email: address, password, options: {
            data: { workspace_name: workspace.trim() || address.split("@")[0] + "'s workspace" },
            emailRedirectTo: redirect,
          },
        });
        if (error) return setMessage(authError(error));
        if (!data.session && signupAlreadyRegistered(data.user)) return setMessage(duplicateEmail);
        if (!data.session) checkInbox("signup");
        return;
      }
      const { error } = await requestEmail(auth, screen, address, redirect);
      if (error) return setMessage(authError(error));
      checkInbox(screen);
    } catch {
      setMessage("Could not reach the authentication service. Check your connection and retry.");
    } finally {
      setBusy(false);
    }
  }

  const sending = screen === "recovery" || screen === "signup";
  return <div className="modal-backdrop">
    <section className="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      {screen !== "reset" && <button className="modal-close" disabled={busy} onClick={onClose} aria-label="Close">&times;</button>}
      <div className="modal-mark">K</div>
      <p className="eyebrow">KRYNTEL WORKSPACE</p>
      <h2 id="auth-title">{title}</h2>
      <p className="modal-subtitle">
        {!client ? "Sign-in is unavailable until Supabase is configured."
          : screen === "verify" ? "Check " + email + " for a 6-digit code. Check spam if it is missing."
          : screen === "reset" ? "Updating the password for " + recoveryEmail
          : screen === "recovery" ? "Enter your account email. We will send a 6-digit code so you can choose a new password."
          : screen === "register" ? "We will email you a 6-digit code to verify your work email."
          : screen === "signup" ? "Use the email from your original signup."
          : "Your username is the part before @ in your email. If shared, use your full email."}
      </p>
      <form onSubmit={submit} className="auth-form">
        {screen === "register" && <label className="field">Workspace name
          <input autoComplete="organization" value={workspace} maxLength={100} onChange={e => setWorkspace(e.target.value)} />
        </label>}
        {screen === "password" && <label className="field">Username or email
          <input autoComplete="username" autoCapitalize="none" value={email} onChange={e => setEmail(e.target.value)} disabled={busy} required />
        </label>}
        {(sending || screen === "register") && <label className="field">Work email
          <input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} disabled={busy} required />
        </label>}
        {screen === "verify" && <label className="field">6-digit code
          <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" title="Enter exactly 6 digits"
            value={token} onChange={e => setToken(e.target.value.replace(/\s/g, ""))} required />
        </label>}
        {(screen === "password" || screen === "register" || screen === "reset") && <label className="field">
          {screen === "reset" ? "New password" : "Password"}
          <input type={visibleScreen===screen?"text":"password"} autoComplete={screen === "password" ? "current-password" : "new-password"}
            minLength={screen === "password" ? 1 : 8} disabled={busy} value={password} onChange={e => setPassword(e.target.value)} required />
        </label>}
        {screen === "reset" && <label className="field">Confirm new password
          <input type={visibleScreen===screen?"text":"password"} autoComplete="new-password" minLength={8} value={confirm} onChange={e => setConfirm(e.target.value)} required />
        </label>}
        {["password","register","reset"].includes(screen)&&<button type="button" className="visibility-control" aria-pressed={visibleScreen===screen} onClick={()=>reveal(visibleScreen===screen?null:screen)}>{visibleScreen===screen?"Hide password":"Show password"}</button>}
        <button className="button button-primary auth-submit" disabled={busy || !client || (sending && wait > 0)}>
          {busy ? "Please wait..." : sending && wait ? "Try again in " + wait + "s" : submitLabel}
        </button>
      </form>
      {message && <p className="auth-message" role="status">{message}</p>}
      {screen === "password" && <>
        <button className="auth-toggle" disabled={busy} onClick={() => change("recovery")}>Forgot password?</button>
        <button className="auth-toggle" disabled={busy} onClick={() => change("signup")}>Resend signup code</button>
        <button className="auth-toggle" disabled={busy} onClick={() => change("register")}>New here? Create an account</button>
      </>}
      {sending && <button className="auth-toggle" disabled={busy} onClick={() => {
        if (!/^[^@\s]+@[^@\s]+$/.test(email.trim())) return setMessage("Enter the email address that received the code.");
        setEmail(email.trim());
        setChallenge(screen);
        change("verify");
      }}>I already have a code</button>}
      {screen === "verify" && <button className="auth-toggle" disabled={busy || wait > 0} onClick={resend}>
        Resend code{wait ? " in " + wait + "s" : ""}
      </button>}
      {screen !== "password" && screen !== "reset" &&
        <button className="auth-toggle" disabled={busy} onClick={() => change("password")}>Back to sign in</button>}
      {screen === "reset" && <button className="auth-toggle" disabled={busy} onClick={async () => {
        const result = await client?.auth.signOut({ scope: "local" });
        if (result?.error) setMessage(authError(result.error));
      }}>Cancel and sign out</button>}
    </section>
  </div>;
}
